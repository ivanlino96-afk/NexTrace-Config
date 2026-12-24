import { useState, useCallback, useMemo, ReactNode, useEffect, useRef, Fragment } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Search, AlertCircle, CheckCircle2, ChevronDown, ChevronRight,
  Download, RefreshCw, Loader2, Database, Zap, Settings, Settings2,
  Copy, Check, BarChart3, FileText, Clock,
  AlertTriangle, MoreHorizontal, ArrowUpRight, Table2, Activity,
  XCircle, Timer, TrendingUp, TrendingDown, Pencil, ArrowUpDown, Eye, EyeOff, List, Wrench, Minus, Plus,
  Layers, X, Play, Wand2, Minimize2, Link2
} from 'lucide-react';

import { ApiService } from '../../data/datasources/api';
import {
  TraceBufferTotals, TraceBufferByStation, TraceActiveError, TraceStationInfo,
  TraceMappingAnalysis, TraceDataRow, TraceErrorSample,
  TraceMappingRow, TraceAuditGroup, TraceBufferDataSample,
  TraceBufferRecord, TraceErrorCodeSummary, JobHistoryRecord, JobStepHistoryRecord,
  IndexFragmentationRecord, AssemblyDef, ErrorVariantDetail, LookupQueryResult, LookupFilter, RecordPullSource,
  LineCell, StructureTimelineResponse, StructureTimelineSegment, StructureTimelineProgress, DrainDateRange, IndividualRecordPullJob,
  WizardErrorSummary, TraceBufferDataScope, EmptyHeaderBufferScope
} from '../../domain/entities';
import { ERROR_CATALOG_MAP, TraceErrorEntry, CATEGORY_LABELS } from '../../domain/traceErrorCatalog';
import { recordPullProgressPercent, recordPullStationKey } from '../../domain/recordPull';
import {
  mergeKnownSplitHeaders, repairGluedTokensInParts, findKnownSplitHeaderPairs, SplitHeaderPair,
} from '../../domain/dataStringParser';
import { ToastType } from '../components/Toast';
import FixAdvisorAgent from '../components/FixAdvisorAgent';
import IndividualRecordPullJobEditModal from '../components/IndividualRecordPullJobEditModal';
import IndividualRecordPullWizardModal from '../components/IndividualRecordPullWizardModal';
import ParseJobProgressPanel from '../components/ParseJobProgressPanel';
import PlcHeaderEditPanel from '../components/PlcHeaderEditPanel';
import PlcHeaderRepair from '../components/PlcHeaderRepair';
import StationHeaderSearch from '../components/StationHeaderSearch';
import QueuedEmptyTokenRepair from '../components/QueuedEmptyTokenRepair';
import OtherBufferHeaderRepair from '../components/OtherBufferHeaderRepair';
import { useAuth } from '../context/AuthContext';
import { useParseJobProgress } from '../viewmodels/useParseJobProgress';
import { useAssemblyStations } from '../viewmodels/useAssemblyStations';
import { useIndividualRecordPullJobs } from '../viewmodels/useIndividualRecordPullJobs';
import { useRecordPullPendingByStation } from '../viewmodels/useRecordPullPendingByStation';
import { applyMappedHeaders, buildSegmentOptions } from '../viewmodels/structureTimelineRange';
import { formatStructureScanProgress, shouldApplyScanProgressPoll } from '../viewmodels/structureTimelineProgress';
import { useStructureMappedHeaders } from '../viewmodels/useStructureSegments';
import { useWizardErrorAnalysis } from '../viewmodels/useWizardErrorAnalysis';
import { describeWizardErrorProgress } from '../viewmodels/wizardErrorProgress';
import StructureSegmentCard from '../components/StructureSegmentCard';
import { pausedDrainForRepair, runningDrainsByOp, type DrainActivityInput, type PausedDrainInput } from '../viewmodels/drainActivity';
import { buildMappedRetryFilter, scopeHeaderVariant } from '../viewmodels/mappingVariant';
import { getDuplicateBufferScope, planDuplicateRepair, simulateHeaderRepair, suggestDuplicateEdits } from '../viewmodels/duplicateHeaderRepair';
import { buildScopedHeaderUpdate, buildEmptyHeaderRepairSql, buildHeaderStructureGuard, canAnalyzeMissingHeader, getDetectedPlcMarker, getEmptyHeaderRepairScope, getOtherBufferHeaderScope, getPlcHeaderTarget } from '../viewmodels/emptyHeaderRepair';
import type { TaskTray } from '../viewmodels/useTaskTray';
import { bindRemotePause, createAnalysisPause } from '../viewmodels/processPause';
import { getMappingAuditStateUseCase, setMappingAuditReadyUseCase } from '../../di';

interface Props {
  onToast: (msg: string, type: ToastType) => void;
  dbName: string;
  onRunParse?: (stationOp: number, stationId: string, dateRange?: DrainDateRange) => void;
  onOpenStructureTimeline: (stationOp: string) => void;
  drains?: DrainActivityInput[];
  taskTray: TaskTray;
  openWizard: (initialOp?: string) => void;
  registerLoadStations?: (fn: () => void) => void;
  onConfirmSql: (sql: string, onConfirm: () => Promise<void>) => void;
}

interface IndexFragmentationReading {
  database: string;
  rows: IndexFragmentationRecord[];
  error?: string;
}

interface ParseJobStatus {
  database: string;
  exists: boolean;
  name?: string;
}

// ── Constants ────────────────────────────────────────────────────────────────

const BUFFER_RECORDS_TOP = 500;

function formatJobDuration(seconds: number): string {
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

// ── Glosario de tablas del SP _TA_PARSE_RESULT_NHC ───────────────────────────

const TABLA_GLOSARIO: { tabla: string; schema: string; op: string; opBadge: string; desc: string }[] = [
  { tabla: 'TA_BUFFER_TABLE',                  schema: 'dbo', op: 'READ / DELETE', opBadge: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',      desc: 'Input table. The wrapper SP reads pending records (PROCESSING_ERROR=0) ordered by ID. The child deletes the record once it finishes successfully.' },
  { tabla: 'TA_BUFFER_TABLE_DONE',             schema: 'dbo', op: 'INSERT',        opBadge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300', desc: 'Buffer history archive. When the record is processed successfully, a full copy is inserted here before it is deleted from TA_BUFFER_TABLE.' },
  { tabla: '_TRACEABILITY',                    schema: 'dbo', op: 'INSERT',        opBadge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300', desc: 'Main results table. Receives the parsed record with all fixed fields (Timestamp, Serial, StationOP, FTQ, Model, PN…) and up to 399 dynamic DataXXX columns.' },
  { tabla: '_TRACEABILITY_EXT',                schema: 'dbo', op: 'INSERT',        opBadge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300', desc: 'Extension of _TRACEABILITY for operations with more than 400 Data columns. Only used for stations with high data density.' },
  { tabla: '_GEN_TRACEABILITY',                schema: 'dbo', op: 'READ / INSERT', opBadge: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',   desc: 'Traceability genealogy. READ: looks up the previous cycle to calculate FTQ (First Time Quality). INSERT: records the new trace with Group_ID, Serial and Timestamp.' },
  { tabla: '_GEN_ASSEMBLY',                    schema: 'dbo', op: 'READ',          opBadge: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',          desc: 'Assembly genealogy. Read to validate assembled components in Assembly-type operations.' },
  { tabla: '_ASSEMBLY_TABLE',                  schema: 'dbo', op: 'READ / WRITE',  opBadge: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',   desc: 'Assembly catalog and log. Queried to get the parent assembly name and updated with newly detected components.' },
  { tabla: 'GUID_TRACEABILITY_CROSS_REFERENCE',schema: 'dbo', op: 'READ / WRITE',  opBadge: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',   desc: 'GUID cross-reference table. Links PLC identifiers to product serials for cross-system traceability.' },
  { tabla: 'NexTrace_summary',                 schema: 'dbo', op: 'WRITE',         opBadge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300', desc: 'Summary table. Accumulates production metrics per station and shift: good parts, rejected parts and first-time quality.' },
  { tabla: 'TA_LINE_GROUP',                    schema: 'dbo', op: 'READ',          opBadge: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',          desc: 'Line group configuration. Defines the StationOP, AssemblyName, and control flags (Force_UTT, FTC, etc.) associated with the station.' },
  { tabla: 'TA_LINE_OPERATION',                schema: 'dbo', op: 'READ',          opBadge: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',          desc: 'Individual operation configuration. Contains StationID, StationName, complex-FTQ flags and the relation to the group.' },
  { tabla: 'TA_LINE_OPERATION_MAPPING',        schema: 'dbo', op: 'READ',          opBadge: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',          desc: 'Data column mapping. Defines which DATA string position corresponds to which DataXXX column in _TRACEABILITY. The core of the dynamic parsing.' },
  { tabla: 'TA_ASSEMBLY_DEF',                  schema: 'dbo', op: 'READ',          opBadge: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',          desc: 'Assembly definition. Specifies component hierarchy (Parent/Child), serial length and whether it is the master serial.' },
  { tabla: '_TA_Parameter',                    schema: 'dbo', op: 'READ',          opBadge: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',          desc: 'Global NexTrace system parameters (timeouts, behavior flags, SP version). Read at the start of processing.' },
  { tabla: 'TX_Log',                           schema: 'dbo', op: 'INSERT',        opBadge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300', desc: 'Transaction log. Records important processing events: errors, configuration warnings and critical assembly operations.' },
  { tabla: 'Pre_Proc_Asm_Messages',            schema: 'dbo', op: 'READ',          opBadge: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',          desc: 'Assembly pre-processing messages. Defines the validation rules that must be met before registering an assembled component.' },
  { tabla: 'Alerts',                           schema: 'psm', op: 'WRITE',         opBadge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300', desc: 'PSM module alerts (Process Statistical Monitoring). The SP writes an alert when a numeric value falls outside the control limits.' },
  { tabla: 'ControlLimits',                    schema: 'psm', op: 'READ',          opBadge: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',          desc: 'Statistical control limits (UCL/LCL). Queried for each numeric column to determine whether the value requires raising an alert.' },
  { tabla: 'ControlLimits_Params',             schema: 'psm', op: 'READ',          opBadge: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',          desc: 'Control limit parameters (mean, sigma, control chart type). Complements ControlLimits with statistical metadata.' },
  { tabla: 'ControlLimits_Values',             schema: 'psm', op: 'WRITE',         opBadge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300', desc: 'Historical values for statistical control calculation. Each processed value is inserted to update the control charts in real time.' },
];

const _NUMERIC_KW = new Set([
  "TORQUE", "ANGLE", "FORCE", "CURRENT", "PRESSURE", "SPEED",
  "TEMPERATURE", "TEMP", "TIME", "DISTANCE", "HEIGHT", "WIDTH",
  "WEIGHT", "LOAD", "VOLTAGE", "POWER", "RPM", "FLOW", "STROKE",
  "COUNT", "CYCLE", "DEPTH", "DIAMETER", "RADIUS", "POSITION",
  "VALUE", "MEASURE", "DISPLACEMENT", "GRADIENT", "FREQ",
  "FREQUENCY", "AMPLITUDE", "DURATION", "RATE", "RATIO",
  "LEVEL", "LIMIT", "RESISTANCE", "MASS", "LENGTH", "AREA",
]);

const _FTQ_KW = new Set([
  "RESULT", "STATUS", "PASS", "FAIL", "OK", "NG", "ERROR", "TEST",
  "QUALITY", "JUDGMENT", "JUDGE", "DECISION", "VERDICT",
]);

// ── Utility functions ─────────────────────────────────────────────────────────

function parseDataString(raw: string, knownHeaders?: Set<string>): TraceDataRow[] {
  const rawParts = raw.split(',').map(t => t.trim());
  const { parts: mergedParts } = mergeKnownSplitHeaders(rawParts, knownHeaders ?? new Set());
  const { parts, repairedIdx } = repairGluedTokensInParts(mergedParts, knownHeaders);
  const rows: TraceDataRow[] = [];
  for (let i = 0; i < parts.length - 1; i += 2) {
    const header = parts[i] ?? '';
    const value = parts[i + 1] ?? '';
    const issue = !header
      ? 'Empty header'
      : /^\d+$/.test(header)
        ? 'Numeric header'
        : rows.some(r => r.header === header)
          ? 'Duplicate'
          : repairedIdx.has(i)
            ? 'Missing comma (auto-repaired)'
            : null;
    rows.push({
      pos: i / 2,
      header,
      value,
      is_numeric: !isNaN(Number(value)) && value !== '',
      issue,
    });
  }
  // Odd total token count leaves one trailing header with no value (e.g. a genuinely
  // unmapped column name the station appended without a reading) — surface it as a
  // row instead of silently dropping it, so it still shows up as a missing column.
  // Guarded on rows.length > 0 so a DATA string with no real pairs at all (NULL/''
  // or a single stray token) keeps falling into the existing "no_headers" handling.
  if (parts.length % 2 === 1 && rows.length > 0) {
    const header = parts[parts.length - 1] ?? '';
    rows.push({
      pos: rows.length,
      header,
      value: '',
      is_numeric: false,
      issue: header
        ? (rows.some(r => r.header === header) ? 'Duplicate' : 'Missing value (trailing header)')
        : 'Empty header',
    });
  }
  return rows;
}

function autoDetectNumeric(header: string, sampleValue: string): boolean {
  const up = header.toUpperCase();
  if (_NUMERIC_KW.has(up)) return true;
  if ([..._NUMERIC_KW].some(k => up.includes(k))) return true;
  if (/\[.+\]/.test(header)) return true;
  if (!isNaN(Number(sampleValue)) && sampleValue !== '') return true;
  return false;
}

function autoDetectFtq(header: string): boolean {
  const up = header.toUpperCase();
  return _FTQ_KW.has(up) || [..._FTQ_KW].some(k => up.includes(k));
}

function calcNameInTable(offset: number, idx: number): string {
  return String(offset + idx).padStart(3, '0');
}

function buildInsertSql(
  groupId: number | null,
  rows: EditableMapRow[],
  offset: number,
  dbName: string
): string {
  const cols = [
    'id_GROUP', 'NAME_IN_HEADER', 'NAME_IN_TABLE', 'DISPLAY_NAME', 'POSITION',
    'FTC', 'TYPE', 'FTQ_Error', 'FTQ_ErrorGroup', 'FTQ_TestOrder',
    'Report', 'AssemblyName', 'Numeric', 'Multiplier', 'UOMCode', 'Y_Axis', 'X_Axis',
  ];
  const v = (val: string | number | null | boolean): string => {
    if (val === null || val === undefined || val === '') return 'NULL';
    if (typeof val === 'boolean') return val ? '1' : '0';
    if (typeof val === 'number') return String(val);
    const s = String(val).trim();
    if (s === '' || s.toUpperCase() === 'NONE') return 'NULL';
    return "'" + s.replace(/'/g, "''") + "'";
  };
  const groupIdToken = groupId !== null && groupId !== undefined ? String(groupId) : '@group_id';
  const colList = cols.map(c => `[${c}]`).join(',\n         ');
  const valueRows = rows.map((row, idx) => {
    const name_in_table = calcNameInTable(offset, idx);
    const vals = [
      groupIdToken,
      v(row.NAME_IN_HEADER),
      v(name_in_table),
      v(row.DISPLAY_NAME || row.NAME_IN_HEADER),
      String(offset + idx),
      row.FTC ? '1' : '0',
      v(row.TYPE || null),
      row.FTQ_Error ? '1' : '0',
      v(row.FTQ_ErrorGroup || null),
      v(row.FTQ_TestOrder ? Number(row.FTQ_TestOrder) : null),
      row.Report ? '1' : '0',
      v(row.AssemblyName || null),
      row.Numeric ? '1' : '0',
      v(row.Multiplier || '1.0'),
      v(row.UOMCode || null),
      row.Y_Axis ? '1' : '0',
      row.X_Axis ? '1' : '0',
    ];
    return '    (' + vals.join(', ') + ')';
  });
  return `INSERT INTO [${dbName}].[dbo].[TA_LINE_OPERATION_MAP]\n       (${colList})\nVALUES\n${valueRows.join(',\n')};`;
}

function buildResetSql(
  stationOp: number | string,
  errorCode: number,
  dbName: string,
  dataFilterSql?: string | null,
  recordCount?: number | null
): string {
  const countComment = recordCount != null ? `-- ${recordCount.toLocaleString()} records in this variant\n` : '';
  const filterLine = dataFilterSql
    ? `  AND  (${dataFilterSql})\n`
    : '';
  return (
    countComment +
    `UPDATE [${dbName}].[dbo].[TA_BUFFER_TABLE] WITH (ROWLOCK)\n` +
    `SET    PROCESSING_ERROR = 0\n` +
    `WHERE  StationOP        = ${parseInt(String(stationOp))}\n` +
    `  AND  PROCESSING_ERROR = ${errorCode}\n` +
    filterLine +
    `;`
  );
}

function buildTrimDataSql(
  stationOp: number | string,
  errorCode: number,
  dbName: string,
  _trailingCommaCount: number,
  dataFilterSql?: string | null
): string {
  const variantLine = dataFilterSql ? `  AND  ${dataFilterSql}\n` : '';
  // PATINDEX finds the last non-comma/space character from the right.
  // LEFT(..., LEN - PATINDEX + 1) strips all trailing commas and spaces.
  // The PATINDEX > 1 guard ensures only records with trailing junk are modified.
  return (
    `UPDATE [${dbName}].[dbo].[TA_BUFFER_TABLE] WITH (ROWLOCK)\n` +
    `SET    DATA = LEFT(CAST(DATA AS NVARCHAR(MAX)),\n` +
    `              LEN(CAST(DATA AS NVARCHAR(MAX)))\n` +
    `              - PATINDEX('%[^, ]%', REVERSE(CAST(DATA AS NVARCHAR(MAX)))) + 1)\n` +
    `WHERE  StationOP        = ${parseInt(String(stationOp))}\n` +
    `  AND  PROCESSING_ERROR = ${errorCode}\n` +
    variantLine +
    `  AND  PATINDEX('%[^, ]%', REVERSE(CAST(DATA AS NVARCHAR(MAX)))) > 1;\n\n` +
    `-- PATINDEX('%[^, ]%', REVERSE(DATA)) > 1 guarantees that only\n` +
    `-- records ending in empty tokens (commas/spaces) are modified.`
  );
}

function detectError12Variant(
  dataRows: TraceDataRow[],
  result: TraceMappingAnalysis,
  mappingRows: TraceMappingRow[] | null = null,
): 'no_mapping' | 'missing_columns' | 'duplicate_columns' | 'no_headers' | 'trailing_empty_tokens' | 'empty_headers' {
  const lastRealIdx = [...dataRows].map((r, i) => (r.header?.trim() ? i : -1)).filter(i => i >= 0).pop() ?? -1;
  // Empty headers embebidos tienen prioridad sobre trailing tokens
  const hasEmptyHeaderWithValue = dataRows.some(r => r.issue === 'Empty header' && r.value?.trim());
  const hasEmptyHeaderInMiddle  = dataRows.some((r, i) => r.issue === 'Empty header' && i <= lastRealIdx);
  if (hasEmptyHeaderWithValue || hasEmptyHeaderInMiddle) return 'empty_headers';
  // Solo trailing puro (sin empty headers embebidos en posiciones no-trailing)
  const trailingEmpty = lastRealIdx >= 0 ? dataRows.slice(lastRealIdx + 1) : [];
  if (trailingEmpty.length > 0 && trailingEmpty.every(r => !r.header?.trim() && !r.value?.trim())) {
    return 'trailing_empty_tokens';
  }
  // dataRows vacío (DATA NULL/'') también cae aquí: .every() en [] es vacuously true.
  if (dataRows.every(r => r.issue === 'Empty header' || r.issue === 'Numeric header')) return 'no_headers';
  if (dataRows.some(r => r.issue === 'Duplicate')) return 'duplicate_columns';
  if (!result.group_id || mappingRows?.length === 0) return 'no_mapping';
  return 'missing_columns';
}

// Para un grupo con cientos de miles de registros dispersos (IDs no contiguos),
// el pattern_sql/data_filter_sql de agrupación (rangos de ID/Timestamp) puede
// degenerar en miles de cláusulas OR que SQL Server no puede compilar.
// El patrón glued-token es puramente estructural (el header aparece pegado a
// su valor, sin la coma), así que se valida con CHARINDEX en vez de una lista
// de IDs — el guard queda del mismo tamaño sin importar cuántos registros matcheen.
function buildGluedHeaderGuard(h: string): string {
  const hEsc = h.replace(/'/g, "''");
  const wrapped = "',' + CAST(DATA AS NVARCHAR(MAX))";
  // Token glued: empieza con el header justo tras una coma, pero NO existe como
  // par exacto ",header," — si existiera, el header ya estaría bien mapeado.
  return (
    `(CHARINDEX(',${hEsc},', ${wrapped} + ',') = 0 ` +
    `AND CHARINDEX(',${hEsc}', ${wrapped}) > 0)`
  );
}

function buildGluedTokenFixSql(
  raw: string,
  gluedHeaders: string[],
  stationOp: number | string,
  errorCode: number,
  dbName: string
): string {
  // Orden derecha-a-izquierda (mismo patrón que buildFixDataSql): el header que aparece
  // más a la derecha en el string original se inserta primero (innermost), así el CHARINDEX
  // de los headers a su izquierda —calculado siempre sobre la columna DATA original— sigue
  // siendo válido pese al anidamiento.
  const ordered = [...new Set(gluedHeaders)]
    .map(h => ({ h, idx: raw.indexOf(h) }))
    .filter(o => o.idx >= 0)
    .sort((a, b) => b.idx - a.idx);

  let expr = 'CAST(DATA AS NVARCHAR(MAX))';
  for (const { h } of ordered) {
    const hEsc = h.replace(/'/g, "''");
    expr = `STUFF(${expr}, CHARINDEX('${hEsc}', CAST(DATA AS NVARCHAR(MAX))) + ${h.length}, 0, ',')`;
  }
  const guard = ordered.map(o => buildGluedHeaderGuard(o.h)).join('\n  AND  ');
  return (
    `UPDATE [${dbName}].[dbo].[TA_BUFFER_TABLE] WITH (ROWLOCK)\n` +
    `SET    DATA = ${expr}\n` +
    `WHERE  StationOP        = ${parseInt(String(stationOp))}\n` +
    `  AND  PROCESSING_ERROR = ${errorCode}\n` +
    (guard ? `  AND  ${guard}\n` : '') +
    `;\n\n` +
    `-- Inserts the missing comma right after: ${ordered.map(o => o.h).join(', ')}.\n` +
    `-- Guard is structural (CHARINDEX on the glued pattern), not an ID list —\n` +
    `-- stays compact no matter how many records match.`
  );
}

// Opposite defect: the station inserted an EXTRA comma inside a mapped header's
// own name (e.g. "SPARE 1" sent as "SPARE,1"), splitting it into two tokens and
// shifting every pair after it. Fix is a plain REPLACE (order-independent,
// unlike the glued-token STUFF chain) guarded by the exact split pattern —
// structural, not an ID list, so it stays cheap regardless of match count.
function buildSplitHeaderFixSql(
  pairs: SplitHeaderPair[],
  stationOp: number | string,
  errorCode: number,
  dbName: string
): string {
  if (!pairs.length) return '';
  // The station's own formatting is inconsistent — a token may or may not carry
  // a leading space right after its comma (seen on the real buffer data) — so
  // match/replace all 4 combinations; whichever isn't present is a harmless no-op.
  const base = "',' + CAST(DATA AS NVARCHAR(MAX)) + ','";
  let expr = base;
  const guardParts: string[] = [];
  for (const { first, second, merged } of pairs) {
    const fEsc = first.replace(/'/g, "''");
    const sEsc = second.replace(/'/g, "''");
    const mEsc = merged.replace(/'/g, "''");
    const spaceVariants: [string, string][] = [
      [fEsc, sEsc], [` ${fEsc}`, sEsc], [fEsc, ` ${sEsc}`], [` ${fEsc}`, ` ${sEsc}`],
    ];
    for (const [f, s] of spaceVariants) {
      const pattern = `,${f},${s},`;
      expr = `REPLACE(${expr}, '${pattern}', ',${mEsc},')`;
      guardParts.push(`CHARINDEX('${pattern}', ${base}) > 0`);
    }
  }
  return (
    `UPDATE [${dbName}].[dbo].[TA_BUFFER_TABLE] WITH (ROWLOCK)\n` +
    `SET    DATA = SUBSTRING(${expr}, 2, LEN(${expr}) - 2)\n` +
    `WHERE  StationOP        = ${parseInt(String(stationOp))}\n` +
    `  AND  PROCESSING_ERROR = ${errorCode}\n` +
    `  AND  (${guardParts.join(' OR ')})\n` +
    `;\n\n` +
    `-- Merges header name split by an extra comma: ` +
    pairs.map(p => `"${p.first}"+"${p.second}" -> "${p.merged}"`).join(', ') + `.\n` +
    `-- Guard is structural (CHARINDEX on the split pattern), not an ID list.`
  );
}

function buildPatternSql(
  variant: string | null,
  emptyRows: { value: string }[]
): string | null {
  if (variant === 'trailing_empty_tokens') {
    return "PATINDEX('%[^, ]%', REVERSE(CAST(DATA AS NVARCHAR(MAX)))) > 1";
  }
  if (variant === 'empty_headers') {
    if (emptyRows.length > 0) {
      return `CHARINDEX(',,', ',' + CAST(DATA AS NVARCHAR(MAX))) > 0`;
    }
  }
  return null;
}

// DATA NULL/'' es una condición de contenido inequívoca — evita el filtro
// por lista de IDs (data_filter_sql), que puede volverse enorme y fallar al ejecutarse.
const NULL_DATA_FILTER = "DATA IS NULL OR DATA = ''";

function buildClearDataSql(
  stationOp: number | string,
  errorCode: number,
  dbName: string,
  dataFilterSql?: string | null
): string {
  const filterLine = dataFilterSql ? `  AND  (${dataFilterSql})\n` : '';
  return (
    `UPDATE [${dbName}].[dbo].[TA_BUFFER_TABLE] WITH (ROWLOCK)\n` +
    `SET    DATA             = ''\n` +
    `WHERE  StationOP        = ${parseInt(String(stationOp))}\n` +
    `  AND  PROCESSING_ERROR = ${errorCode}\n` +
    filterLine +
    `;`
  );
}

function buildInsertMissingHeaderSql(
  stationOp: number | string,
  errorCode: number,
  dbName: string,
  orphanTokenIdx: number,
  headerName: string
): string {
  function nthCommaExpr(n: number): string {
    if (n <= 0) return '0';
    if (n === 1) return "CHARINDEX(',', CAST(DATA AS NVARCHAR(MAX)))";
    return `CHARINDEX(',', CAST(DATA AS NVARCHAR(MAX)), ${nthCommaExpr(n - 1)} + 1)`;
  }
  const hEsc = headerName.replace(/'/g, "''");
  return (
    `UPDATE [${dbName}].[dbo].[TA_BUFFER_TABLE] WITH (ROWLOCK)\n` +
    `SET    DATA = STUFF(\n` +
    `               CAST(DATA AS NVARCHAR(MAX)),\n` +
    `               ${nthCommaExpr(orphanTokenIdx)} + 1,\n` +
    `               0,\n` +
    `               '${hEsc},'\n` +
    `             )\n` +
    `WHERE  StationOP        = ${parseInt(String(stationOp))}\n` +
    `  AND  PROCESSING_ERROR = ${errorCode};`
  );
}

// Error 11 "trailing_missing_value" variant — DATA ends with a header token that has
// no value at all (station omits the delimiter+value instead of sending an empty
// string like it does for the fields before it; confirmed dominant pattern in
// production: ~100% of a 2000-record sample ended this way). Appends ",<value>" —
// scoped by RIGHT(DATA, LEN(header)) so only records whose DATA truly ends with this
// exact header are touched, never records from a different trailing-header variant.
function buildAppendMissingValueSql(
  stationOp: number | string,
  dbName: string,
  headerName: string,
  value: string
): string {
  const hEsc = headerName.replace(/'/g, "''");
  const vEsc = value.replace(/'/g, "''");
  return (
    `UPDATE [${dbName}].[dbo].[TA_BUFFER_TABLE] WITH (ROWLOCK)\n` +
    `SET    DATA = CAST(DATA AS NVARCHAR(MAX)) + ',' + '${vEsc}'\n` +
    `WHERE  StationOP        = ${parseInt(String(stationOp))}\n` +
    `  AND  PROCESSING_ERROR = 11\n` +
    `  AND  RIGHT(CAST(DATA AS NVARCHAR(MAX)), LEN('${hEsc}')) = '${hEsc}';`
  );
}

interface FixOp { pos: number; header: string; occNum: number; type: 'delete' | 'rename'; newHeader?: string; }

// Nth-occurrence header position, resolved per-row in SQL (same pattern as nthCommaExpr
// above). Computed against the base DATA column independently per op — not nested inside
// other ops' expressions — so the query stays flat regardless of how many duplicate
// headers are being fixed (avoids the quadratic growth a fully-nested CHARINDEX chain
// across ops would cause).
function nthTokenPosExpr(tokenEsc: string, occNum: number): string {
  const dataExpr = 'CAST(DATA AS NVARCHAR(MAX))';
  if (occNum <= 1) return `CHARINDEX('${tokenEsc}', ${dataExpr})`;
  return `CHARINDEX('${tokenEsc}', ${dataExpr}, ${nthTokenPosExpr(tokenEsc, occNum - 1)} + LEN('${tokenEsc}'))`;
}

// Existence guard shared by buildFixDataSql's WHERE and the fix-preview badge's
// /validate-fix call — so "confirmed" count and real UPDATE reach can never diverge.
function buildFixGuardSql(ops: FixOp[]): string | null {
  if (!ops.length) return null;
  const clauses = ops.map(op => {
    const hEsc = op.header.replace(/'/g, "''");
    const posExpr = nthTokenPosExpr(`${hEsc},`, op.occNum);
    // No value-end guard here: deleting the LAST pair in DATA (nothing follows it,
    // no trailing comma) is valid and handled by buildFixDataSql's end-of-string
    // fallback — requiring CHARINDEX(...) > 0 would wrongly zero out that case.
    return `${posExpr} > 0`;
  });
  return clauses.join('\n  AND ');
}

// Shared by buildFixDataSql (the executed UPDATE) and the fix-preview badge validation —
// both must target the exact same set of ops so their row counts can never diverge.
function deriveFixOps(raw: string, edits: FixDataEdit[]): FixOp[] {
  const parts = raw.split(',');
  const pairs: [string, string][] = [];
  for (let i = 0; i < parts.length - 1; i += 2) {
    pairs.push([parts[i]?.trim() ?? '', parts[i + 1]?.trim() ?? '']);
  }

  const ops: FixOp[] = [];
  const seen = new Set<string>();

  for (const edit of edits) {
    if (edit.pos >= pairs.length) continue;
    const [rawH] = pairs[edit.pos];
    const occNum = pairs.slice(0, edit.pos).filter(p => p[0] === rawH).length + 1;
    const key = `${rawH}:${occNum}`;
    if (seen.has(key)) continue;
    if (edit.delete) {
      seen.add(key);
      ops.push({ pos: edit.pos, header: rawH, occNum, type: 'delete' });
    } else if (edit.newHeader && edit.newHeader !== rawH) {
      seen.add(key);
      ops.push({ pos: edit.pos, header: rawH, occNum, type: 'rename', newHeader: edit.newHeader });
    }
  }
  return ops;
}

function buildFixDataSql(
  raw: string,
  edits: FixDataEdit[],
  stationOp: number | string,
  errorCode: number,
  dbName: string
): string {
  const ops = deriveFixOps(raw, edits);
  if (!ops.length) return '-- No changes selected';

  // Apply right-to-left (highest pos first = innermost STUFF). Each op's position is a
  // CHARINDEX expression against the base DATA column (nthTokenPosExpr), not nested inside
  // the other ops' expressions, so the query stays flat regardless of how many duplicate
  // headers are being fixed — same guarantee the old literal-offset version relied on.
  ops.sort((a, b) => b.pos - a.pos);

  let expr = 'DATA';
  for (const op of ops) {
    const hEsc = op.header.replace(/'/g, "''");
    const posExpr = nthTokenPosExpr(`${hEsc},`, op.occNum);

    if (op.type === 'delete') {
      const afterHeaderExpr = `(${posExpr} + ${op.header.length + 1})`;
      const rawValueEndExpr = `CHARINDEX(',', CAST(DATA AS NVARCHAR(MAX)), ${afterHeaderExpr})`;
      // Fallback to end-of-string when the pair is the LAST one in DATA (no comma
      // follows the value) — CHARINDEX returns 0 there, which used to make the
      // whole UPDATE silently match 0 rows (guard required > 0).
      const valueEndExpr = `CASE WHEN ${rawValueEndExpr} > 0 THEN ${rawValueEndExpr} ELSE LEN(CAST(DATA AS NVARCHAR(MAX))) + 1 END`;
      const lenExpr = `(${valueEndExpr} - ${posExpr} + 1)`;
      expr = `STUFF(${expr}, ${posExpr}, ${lenExpr}, '')`;
    } else {
      const newHEsc = op.newHeader!.replace(/'/g, "''");
      expr = `STUFF(${expr}, ${posExpr}, ${op.header.length + 1}, '${newHEsc},')`;
    }
  }

  // When the end-of-string fallback above fired (trailing pair had no following
  // comma to consume), a dangling comma is left from the PRECEDING pair — strip
  // it so DATA never ends in ',' (which would otherwise produce an odd/empty
  // trailing token and risk a different parse error downstream).
  expr = `CASE WHEN RIGHT(${expr}, 1) = ',' THEN LEFT(${expr}, LEN(${expr}) - 1) ELSE ${expr} END`;

  const guardSql = buildFixGuardSql(ops);
  return (
    `UPDATE [${dbName}].[dbo].[TA_BUFFER_TABLE] WITH (ROWLOCK)\n` +
    `SET    DATA             = ${expr}\n` +
    `WHERE  StationOP        = ${parseInt(String(stationOp))}\n` +
    `  AND  PROCESSING_ERROR = ${errorCode}\n` +
    (guardSql ? `  AND  (${guardSql})\n` : '') +
    `;`
  );
}

// Generates a REPLACE-based UPDATE to rename a header token inside DATA strings.
function buildHeaderRenameSql(
  stationOp: number, errorCode: number, dbName: string,
  oldName: string, newName: string
): string {
  const db = dbName || 'NexTrace_DB';
  const on = oldName.replace(/'/g, "''");
  const nn = newName.replace(/'/g, "''");
  const wrapped = `',' + CAST(DATA AS NVARCHAR(MAX)) + ','`;
  const replaced = `REPLACE(${wrapped}, ',${on},', ',${nn},')`;
  return (
    `UPDATE [${db}].[dbo].[TA_BUFFER_TABLE] WITH (ROWLOCK)\n` +
    `SET    DATA = SUBSTRING(${replaced}, 2, LEN(${replaced}) - 2)\n` +
    `WHERE  StationOP        = ${stationOp}\n` +
    `  AND  PROCESSING_ERROR = ${errorCode}\n` +
    `  AND  ${wrapped} LIKE '%,${on},%';`
  );
}

// Renames exactly one persisted mapping header. The original-value condition
// prevents an outdated wizard session from overwriting a newer mapping edit.
function buildMappingHeaderRenameSql(
  mappingId: number, groupId: number, dbName: string,
  oldName: string, newName: string
): string {
  const db = dbName || 'NexTrace_DB';
  const on = oldName.replace(/'/g, "''");
  const nn = newName.replace(/'/g, "''");
  return (
    `UPDATE [${db}].[dbo].[TA_LINE_OPERATION_MAP] WITH (ROWLOCK)\n` +
    `SET    [NAME_IN_HEADER] = N'${nn}'\n` +
    `WHERE  [ID]             = ${mappingId}\n` +
    `  AND  [id_GROUP]       = ${groupId}\n` +
    `  AND  [NAME_IN_HEADER] = N'${on}';`
  );
}

// ── Local types ───────────────────────────────────────────────────────────────

type TabKey = 'dashboard' | 'audit' | 'mapping_config' | 'job_monitor';

type RecordPullTarget =
  | { mode: 'setup'; dbName: string; op: string; stationId: string; cellName: string | null }
  | { mode: 'edit'; dbName: string; op: string; stationId: string; cellName: string | null; job: IndividualRecordPullJob };

interface EditableMapRow {
  NAME_IN_HEADER: string;
  DISPLAY_NAME: string;
  TYPE: string;
  FTC: boolean;
  FTQ_Error: boolean;
  FTQ_ErrorGroup: string;
  FTQ_TestOrder: string;
  Report: boolean;
  AssemblyName: string;
  Numeric: boolean;
  Multiplier: string;
  UOMCode: string;
  Y_Axis: boolean;
  X_Axis: boolean;
}

const EMPTY_NEW_HEADER: EditableMapRow = {
  NAME_IN_HEADER: '', DISPLAY_NAME: '', TYPE: '', FTC: false, FTQ_Error: false,
  FTQ_ErrorGroup: '', FTQ_TestOrder: '', Report: false, AssemblyName: '',
  Numeric: false, Multiplier: '1.0', UOMCode: '', Y_Axis: false, X_Axis: false,
};

interface FixDataEdit {
  pos: number;
  delete: boolean;
  newHeader: string;
}

interface EmptyHeaderAction {
  pairIndex: number;
  value: string;
  action: 'delete' | 'rename';
  newName: string;
  numeric: boolean;
}

interface AnalysisState {
  loading: boolean;
  result: TraceMappingAnalysis | null;
  rawData: string;
  dataRows: TraceDataRow[];
  error: string | null;
  insertSql: string;
  resetSql: string;
  nextOffset: number;
  editRows: EditableMapRow[];
  fixEdits: FixDataEdit[];
  fixSql: string;
  sqlExecuted: boolean;
  resetExecuted: boolean;
  fixExecuted: boolean;
  catalogEntry: TraceErrorEntry | null;
  error12Variant: 'no_mapping' | 'missing_columns' | 'duplicate_columns' | 'no_headers' | 'trailing_empty_tokens' | 'empty_headers' | null;
  trailingCommaCount: number;
  mappingRows: TraceMappingRow[] | null;
  sampleRecords: TraceErrorSample[];
  glueFixSql: string;
  glueExecuted: boolean;
  splitHeaderFixSql: string;
  splitHeaderPairs: SplitHeaderPair[];
  splitHeaderExecuted: boolean;
  emptyHeaderRepair?: ReturnType<typeof getEmptyHeaderRepairScope>;
  emptyHeaderSample?: Partial<TraceBufferDataScope>;
  emptyMeasurementSql?: string;
  duplicateFilter?: string;
  mappedRetry?: boolean;
}

function selectErrorVariant(entry: TraceActiveError, variant: ErrorVariantDetail): TraceActiveError {
  return {
    ...entry,
    detected_variant: variant.variant,
    dup_headers: variant.dup_headers,
    sample_id: variant.sample_id,
    sample_message: variant.sample_message ?? variant.message ?? entry.sample_message,
    Records: variant.Records,
    headers: variant.headers ?? [],
    data_filter_sql: variant.pattern_sql,
  };
}

function initAnalysis(): AnalysisState {
  return {
    loading: false, result: null, rawData: '', dataRows: [],
    error: null, insertSql: '', resetSql: '', nextOffset: 0,
    editRows: [], fixEdits: [], fixSql: '', sqlExecuted: false,
    resetExecuted: false, fixExecuted: false, catalogEntry: null,
    error12Variant: null, trailingCommaCount: 0, mappingRows: null, sampleRecords: [],
    glueFixSql: '', glueExecuted: false,
    splitHeaderFixSql: '', splitHeaderPairs: [], splitHeaderExecuted: false,
  };
}

// ── Sub-components ────────────────────────────────────────────────────────────

type KpiAccent = 'sky' | 'slate' | 'rose' | 'emerald' | 'amber';

const KPI_ACCENT: Record<KpiAccent, string> = {
  sky:     'bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400',
  slate:   'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400',
  rose:    'bg-red-50 dark:bg-red-900/20 text-red-500 dark:text-red-400',
  emerald: 'bg-teal-50 dark:bg-teal-900/20 text-teal-600 dark:text-teal-400',
  amber:   'bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400',
};

function KpiCard({ label, value, sub, icon, accent = 'sky', delta, invertDelta = false }: {
  label: string; value: string | number; sub?: string;
  icon: ReactNode; accent?: KpiAccent; delta?: number; invertDelta?: boolean;
}) {
  const isPositive = delta !== undefined && (invertDelta ? delta > 0 : delta < 0);
  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-5 flex items-center gap-4">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${KPI_ACCENT[accent]}`}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500 leading-none">{label}</p>
          {delta !== undefined && delta !== 0 && (
            <span className={`flex items-center gap-0.5 text-[10px] font-bold rounded-full px-1.5 py-0.5 leading-none shrink-0 ${
              isPositive
                ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400'
                : 'bg-red-50 dark:bg-red-900/30 text-red-500 dark:text-red-400'
            }`}>
              {delta > 0 ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
              {delta > 0 ? '+' : ''}{delta.toLocaleString()}
            </span>
          )}
        </div>
        <p className="text-[22px] font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums leading-tight mt-1 tracking-tight">{value}</p>
        {sub && <p className="text-[10px] text-neutral-400 font-mono truncate mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 5) return 'justo ahora';
  if (diffSec < 60) return `hace ${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `hace ${diffHr} h`;
  return `hace ${Math.floor(diffHr / 24)} d`;
}

// ── SQL syntax tokenizer ─────────────────────────────────────────────────────

type SqlToken = { t: 'kw' | 'str' | 'cmt' | 'num' | 'brk' | 'op' | 'plain'; v: string };

const SQL_KEYWORDS = new Set(
  'SELECT INSERT UPDATE DELETE FROM WHERE INTO VALUES SET AND OR NOT NULL WITH NOLOCK TOP AS ON JOIN LEFT RIGHT INNER OUTER CROSS APPLY GROUP ORDER BY HAVING DISTINCT UNION ALL CASE WHEN THEN ELSE END IS IN LIKE BETWEEN EXISTS CREATE DROP ALTER TABLE INDEX VIEW BEGIN COMMIT ROLLBACK GO EXEC EXECUTE DECLARE PRINT RETURN INT VARCHAR NVARCHAR DATETIME DATE BIT FLOAT DECIMAL CHAR NCHAR BIGINT SMALLINT TINYINT IDENTITY PRIMARY KEY FOREIGN DEFAULT UNIQUE CHECK COUNT MAX MIN SUM AVG COALESCE ISNULL CAST CONVERT GETDATE LEN SUBSTRING REPLACE UPPER LOWER TRIM LTRIM RTRIM DATEADD DATEDIFF ROW_NUMBER OVER PARTITION RANK DBO OPTION MAXDOP NOCOUNT'
    .split(' ')
);

function tokenizeSql(sql: string): SqlToken[] {
  const out: SqlToken[] = [];
  let i = 0;
  while (i < sql.length) {
    // Line comment
    if (sql[i] === '-' && sql[i + 1] === '-') {
      const end = sql.indexOf('\n', i);
      const v = end === -1 ? sql.slice(i) : sql.slice(i, end);
      out.push({ t: 'cmt', v }); i += v.length; continue;
    }
    // String literal (handles '' escape)
    if (sql[i] === "'" || (sql[i] === 'N' && sql[i + 1] === "'")) {
      const start = i;
      if (sql[i] === 'N') i++;
      i++; // opening quote
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") { i += 2; continue; }
        if (sql[i] === "'") { i++; break; }
        i++;
      }
      out.push({ t: 'str', v: sql.slice(start, i) }); continue;
    }
    // Bracket identifier [...]
    if (sql[i] === '[') {
      const end = sql.indexOf(']', i);
      if (end === -1) { out.push({ t: 'plain', v: sql[i] }); i++; continue; }
      out.push({ t: 'brk', v: sql.slice(i, end + 1) }); i = end + 1; continue;
    }
    // Word / keyword
    if (/[a-zA-Z_@#]/.test(sql[i])) {
      let j = i;
      while (j < sql.length && /[a-zA-Z0-9_@#]/.test(sql[j])) j++;
      const word = sql.slice(i, j);
      out.push({ t: SQL_KEYWORDS.has(word.toUpperCase()) ? 'kw' : 'plain', v: word });
      i = j; continue;
    }
    // Number
    if (/[0-9]/.test(sql[i])) {
      let j = i;
      while (j < sql.length && /[0-9.]/.test(sql[j])) j++;
      out.push({ t: 'num', v: sql.slice(i, j) }); i = j; continue;
    }
    // Operator / punctuation
    if (/[=<>!(),;]/.test(sql[i])) {
      out.push({ t: 'op', v: sql[i] }); i++; continue;
    }
    out.push({ t: 'plain', v: sql[i] }); i++;
  }
  return out;
}

// ── SqlBox ────────────────────────────────────────────────────────────────────

export function SqlBox({ sql, onExec, onStop, loading, done, label, onSqlChange }: {
  sql: string; onExec: () => void; onStop?: () => void; loading: boolean; done: boolean; label: string;
  onSqlChange?: (sql: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [copied,   setCopied]   = useState(false);
  const [editing,  setEditing]  = useState(false);

  const copy = () => {
    navigator.clipboard.writeText(sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const MAX_DISPLAY_CHARS = 15_000;
  const isTruncated = sql.length > MAX_DISPLAY_CHARS;
  const displaySql = isTruncated
    ? sql.slice(0, MAX_DISPLAY_CHARS) + '\n-- ... [SQL truncated — use the Copy button to see it in full]'
    : sql;

  const lines  = displaySql.split('\n');
  const tokens = useMemo(() => tokenizeSql(displaySql), [displaySql]);

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-sm">

      {/* ── Top bar — always visible ─────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800">

        {/* Left: dots + label */}
        <div className="flex items-center gap-2.5">
          <div className="flex gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#ff5f57]" />
            <span className="w-2 h-2 rounded-full bg-[#febc2e]" />
            <span className="w-2 h-2 rounded-full bg-[#28c840]" />
          </div>
          <div className="w-px h-3 bg-slate-300 dark:bg-slate-600" />
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">{label}</span>
        </div>

        {/* Right: execute + edit + expand toggle */}
        <div className="flex items-center gap-2">
          {done ? (
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-teal-600 dark:text-teal-400">
              <CheckCircle2 className="w-3.5 h-3.5" /> Executed
            </span>
          ) : loading ? (
            <button
              onClick={onStop}
              className="bg-rose-600 hover:bg-rose-700 text-white rounded-full px-3.5 py-1 text-[10px] font-bold transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Loader2 className="w-3 h-3 animate-spin" />
              Stop
            </button>
          ) : (
            <button
              onClick={onExec}
              className="bg-sky-600 hover:bg-sky-500 text-white rounded-full px-3.5 py-1 text-[10px] font-bold transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Zap className="w-3 h-3" />
              Execute
            </button>
          )}
          {onSqlChange && !done && (
            <button
              onClick={() => { setEditing(v => !v); if (!expanded) setExpanded(true); }}
              aria-label={editing ? 'View query' : 'Edit query'}
              title={editing ? 'View query' : 'Edit query'}
              className={`p-1 rounded transition-colors cursor-pointer ${
                editing
                  ? 'text-sky-500 bg-sky-50 dark:bg-sky-900/20 hover:bg-sky-100 dark:hover:bg-sky-900/40'
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={() => setExpanded(v => !v)}
            aria-label={expanded ? 'Collapse query' : 'Expand query'}
            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <ChevronDown
              className="w-3.5 h-3.5 transition-transform duration-200"
              style={{ transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
            />
          </button>
        </div>
      </div>

      {/* ── Expandable: editor + status bar ─────────────────────────────────── */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="sql-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeInOut' }}
            style={{ overflow: 'hidden' }}
          >
            {/* Editor */}
            <div className="flex bg-white dark:bg-slate-900 font-mono text-[11.5px] max-h-56 overflow-auto border-t border-slate-200 dark:border-slate-700">
              {editing && onSqlChange ? (
                <textarea
                  value={sql}
                  onChange={e => onSqlChange(e.target.value)}
                  className="flex-1 py-3.5 px-4 leading-[1.75] text-[11.5px] font-mono text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 resize-none border-0 outline-none w-full min-h-32"
                  spellCheck={false}
                  autoFocus
                />
              ) : (
                <>
                  <div
                    aria-hidden
                    className="select-none shrink-0 py-3.5 pr-3 pl-2 text-right border-r border-slate-100 dark:border-slate-800 text-slate-300 dark:text-slate-600 leading-[1.75] min-w-11 tabular-nums bg-slate-50 dark:bg-slate-900"
                  >
                    {lines.map((_, n) => <div key={n}>{n + 1}</div>)}
                  </div>
                  <pre className="flex-1 py-3.5 px-4 leading-[1.75] whitespace-pre text-slate-800 dark:text-slate-200">
                    {tokens.map((tok, idx) => {
                      if (tok.t === 'kw')  return <span key={idx} style={{ color: '#1d4ed8', fontWeight: 600 }}>{tok.v}</span>;
                      if (tok.t === 'str') return <span key={idx} style={{ color: '#059669' }}>{tok.v}</span>;
                      if (tok.t === 'cmt') return <span key={idx} style={{ color: '#6b7280', fontStyle: 'italic' }}>{tok.v}</span>;
                      if (tok.t === 'num') return <span key={idx} style={{ color: '#b45309' }}>{tok.v}</span>;
                      if (tok.t === 'brk') return <span key={idx} style={{ color: '#7c3aed' }}>{tok.v}</span>;
                      if (tok.t === 'op')  return <span key={idx} style={{ color: '#64748b' }}>{tok.v}</span>;
                      return <span key={idx}>{tok.v}</span>;
                    })}
                  </pre>
                </>
              )}
            </div>

            {/* Status bar */}
            <div className="flex items-center justify-between px-3.5 py-1.5 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-2 text-[10px] text-slate-400 dark:text-slate-500">
                <Database className="w-3 h-3" />
                <span>SQL Server</span>
                <span className="text-slate-200 dark:text-slate-700">·</span>
                <span>{lines.length} {lines.length === 1 ? 'line' : 'lines'}</span>
              </div>
              <button
                onClick={copy}
                className="flex items-center gap-1 text-[10px] font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3 h-3 text-teal-500" /> : <Copy className="w-3 h-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function TraceAuditView({ onToast, dbName, onRunParse, onOpenStructureTimeline, drains, taskTray, openWizard, registerLoadStations, onConfirmSql }: Props) {
  const { isAdmin } = useAuth();
  const drainActivity = useMemo(() => runningDrainsByOp(drains ?? [], dbName), [drains, dbName]);
  const [tab, setTab] = useState<TabKey>('dashboard');
  const { jobs: individualRecordPullJobs, refresh: refreshIndividualRecordPullJobs, updateJob: updateIndividualRecordPullJob } = useIndividualRecordPullJobs(dbName, tab === 'audit');
  const { byStation: sourcePending, complete: sourceCountsComplete, loading: loadingSourcePending, unavailable: sourcePendingUnavailable, refresh: refreshSourcePending } = useRecordPullPendingByStation(dbName, tab === 'audit');

  // Tab 1 — Dashboard
  const [totals, setTotals] = useState<TraceBufferTotals | null>(null);
  const [prevTotals, setPrevTotals] = useState<TraceBufferTotals | null>(null);
  const [traceabilityCount, setTraceabilityCount] = useState<number | null>(null);
  const [prevTraceabilityCount, setPrevTraceabilityCount] = useState<number | null>(null);
  const [loadingTotals, setLoadingTotals] = useState(false);
  const [stations, setStations] = useState<TraceBufferByStation[]>([]);
  const [loadingStations, setLoadingStations] = useState(false);
  const [bufferRecords, setBufferRecords] = useState<TraceBufferRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [errorCodeSummary, setErrorCodeSummary] = useState<TraceErrorCodeSummary[]>([]);
  const [selectedErrorCode, setSelectedErrorCode] = useState<number | null | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Tab 2 — Audit
  const [stationFilter, setStationFilter] = useState('');
  const [stationsLoadedAt, setStationsLoadedAt] = useState<Date | null>(null);

  // Stations manually flagged "mapped" in Mapping Audit (feeds the Report area calculation)
  const [mappedStationKeys, setMappedStationKeys] = useState<Set<string>>(new Set());
  useEffect(() => {
    getMappingAuditStateUseCase.execute(dbName)
      .then(state => setMappedStationKeys(new Set(state.mappedStationKeys)))
      .catch(() => {});
  }, [dbName]);

  const handleToggleMappingAudit = useCallback(async (stationKey: string, mapped: boolean) => {
    setMappedStationKeys(prev => {
      const next = new Set(prev);
      if (mapped) next.add(stationKey); else next.delete(stationKey);
      return next;
    });
    try {
      const state = await setMappingAuditReadyUseCase.execute(dbName, stationKey, mapped);
      setMappedStationKeys(new Set(state.mappedStationKeys));
    } catch (err: any) {
      setMappedStationKeys(prev => {
        const next = new Set(prev);
        if (mapped) next.delete(stationKey); else next.add(stationKey);
        return next;
      });
      onToast(err.message || 'Error updating mapping audit status', 'error');
    }
  }, [dbName, onToast]);
  const [cells, setCells] = useState<LineCell[]>([]);
  const [selectedCellFilter, setSelectedCellFilter] = useState<string>('All');
  const [searchOp, setSearchOp] = useState('');
  const [activeOp, setActiveOp] = useState<number | null>(null);
  const [errors, setErrors] = useState<TraceActiveError[]>([]);
  const [loadingErrors, setLoadingErrors] = useState(false);
  const [expandedErrors, setExpandedErrors] = useState<Set<number>>(new Set());
  const [samples, setSamples] = useState<Record<number, TraceErrorSample[]>>({});
  const [loadingSamples, setLoadingSamples] = useState<Set<number>>(new Set());
  const [analysis, setAnalysis] = useState<Record<number, AnalysisState>>({});
  const [execLoading, setExecLoading] = useState<Record<string, boolean>>({});

  const [recordPullTarget, setRecordPullTarget] = useState<RecordPullTarget | null>(null);

  // Tab 4 — Job Monitor
  const [jobStatus, setJobStatus] = useState<ParseJobStatus | null>(null);
  const selectedJobStatus = jobStatus?.database === dbName ? jobStatus : null;
  const jobExists = selectedJobStatus?.exists ?? null;
  const jobName = selectedJobStatus?.name;
  const [showCreateJobWizard, setShowCreateJobWizard] = useState(false);
  const [jobHistory, setJobHistory] = useState<JobHistoryRecord[]>([]);
  const [jobStepHistory, setJobStepHistory] = useState<JobStepHistoryRecord[]>([]);
  const [loadingJob, setLoadingJob] = useState(false);
  const jobRequest = useRef<AbortController | null>(null);
  const [jobChartRange, setJobChartRange] = useState<60 | 100 | 200>(60);
  const [jobChartHoverIdx, setJobChartHoverIdx] = useState<number | null>(null);
  const jobChartSvgRef = useRef<SVGSVGElement>(null);
  const [indexFragReading, setIndexFragReading] = useState<IndexFragmentationReading | null>(null);
  const [loadingFrag, setLoadingFrag] = useState(false);
  const indexFragRequest = useRef<AbortController | null>(null);
  const prevDbNameRef = useRef(dbName);
  const [showGlosario, setShowGlosario] = useState(false);
  const [rebuildConfirm, setRebuildConfirm] = useState<{ tabla: string; indice: string } | null>(null);
  const [rebuilding, setRebuilding] = useState<Set<string>>(new Set());
  const [reorganizeConfirm, setReorganizeConfirm] = useState<{ tabla: string; indice: string } | null>(null);
  const [reorganizing, setReorganizing] = useState<Set<string>>(new Set());
  const [agentJobNames, setAgentJobNames] = useState<Set<string>>(new Set());
  const [indexJobModal, setIndexJobModal] = useState<{ tabla: string; indice: string } | null>(null);
  const [indexJobTime, setIndexJobTime] = useState('00:00');
  const [creatingIndexJob, setCreatingIndexJob] = useState(false);

  // Tab 3 — Mapping config
  const [groups, setGroups] = useState<TraceAuditGroup[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [mappingRows, setMappingRows] = useState<TraceMappingRow[]>([]);
  const [showAddHeader, setShowAddHeader] = useState(false);
  const [newHeader, setNewHeader] = useState<EditableMapRow>(EMPTY_NEW_HEADER);
  const [loadingMapping, setLoadingMapping] = useState(false);
  const [mappingFilter, setMappingFilter] = useState('');

  // ── Tab 1 handlers ──────────────────────────────────────────────────────────

  const loadTotals = useCallback(async () => {
    setLoadingTotals(true);
    try {
      const [t, summary, tc] = await Promise.all([
        ApiService.getTraceBufferTotals(),
        ApiService.getTraceErrorCodeSummary(),
        ApiService.getTraceabilityCount(),
      ]);
      setTotals(prev => { setPrevTotals(prev); return t; });
      setErrorCodeSummary(summary);
      setTraceabilityCount(prev => { setPrevTraceabilityCount(prev); return tc.count; });
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
    } finally {
      setLoadingTotals(false);
    }
  }, [onToast]);

  const loadStations = useCallback(async () => {
    setLoadingStations(true);
    try {
      const s = await ApiService.getTraceBufferByStation();
      setStations(s);
      setStationsLoadedAt(new Date());
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
    } finally {
      setLoadingStations(false);
    }
  }, [onToast]);

  useEffect(() => {
    registerLoadStations?.(loadStations);
  }, [registerLoadStations, loadStations]);

  useEffect(() => {
    ApiService.getCells().then(setCells).catch(() => {});
  }, [dbName]);

  const loadBufferRecords = useCallback(async () => {
    setLoadingRecords(true);
    try {
      const records = await ApiService.getTraceBufferRecords(BUFFER_RECORDS_TOP);
      setBufferRecords(records);
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
    } finally {
      setLoadingRecords(false);
    }
  }, [onToast]);

  const loadIndexFrag = useCallback(async () => {
    if (prevDbNameRef.current !== dbName) return;
    indexFragRequest.current?.abort();
    const request = new AbortController();
    indexFragRequest.current = request;
    setLoadingFrag(true);
    try {
      const rows = await ApiService.getIndexFragmentation(dbName, request.signal);
      if (!request.signal.aborted) setIndexFragReading({ database: dbName, rows });
    } catch (e: unknown) {
      if (!request.signal.aborted) {
        const error = e instanceof Error ? e.message : 'Unable to load index fragmentation.';
        setIndexFragReading({ database: dbName, rows: [], error });
      }
    } finally {
      if (!request.signal.aborted) setLoadingFrag(false);
    }
  }, [dbName]);

  const loadAgentJobNames = useCallback(async () => {
    try {
      const jobs = await ApiService.getAgentJobs();
      setAgentJobNames(new Set(jobs.map(j => j.name)));
    } catch { /* non-critical */ }
  }, []);

  // Must match the naming built by POST /trace-audit/create-index-maintenance-job
  const indexJobName = useCallback((tabla: string, indice: string) => {
    return `${dbName.replace(/_/g, ' ')} - Index Maintenance - ${tabla}.${indice}`;
  }, [dbName]);

  const createIndexJob = useCallback(async () => {
    if (!indexJobModal) return;
    const [hStr, mStr] = indexJobTime.split(':');
    const hour = parseInt(hStr, 10) || 0;
    const minute = parseInt(mStr, 10) || 0;
    setCreatingIndexJob(true);
    try {
      const result = await ApiService.createIndexMaintenanceJob({
        tabla: indexJobModal.tabla,
        indice: indexJobModal.indice,
        hour, minute, enabled: true,
      });
      setAgentJobNames(prev => new Set(prev).add(result.job_name));
      onToast(`Job "${result.job_name}" created`, 'success');
      setIndexJobModal(null);
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
    } finally {
      setCreatingIndexJob(false);
    }
  }, [indexJobModal, indexJobTime, onToast]);

  const executeRebuild = useCallback(async (tabla: string, indice: string) => {
    const key = `${tabla}::${indice}`;
    setRebuildConfirm(null);
    setRebuilding(prev => new Set(prev).add(key));
    try {
      await ApiService.rebuildIndex(tabla, indice);
      onToast(`Index ${indice} rebuilt`, 'success');
      await loadIndexFrag();
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
    } finally {
      setRebuilding(prev => { const n = new Set(prev); n.delete(key); return n; });
    }
  }, [loadIndexFrag, onToast]);

  const executeReorganize = useCallback(async (tabla: string, indice: string) => {
    const key = `${tabla}::${indice}`;
    setReorganizeConfirm(null);
    setReorganizing(prev => new Set(prev).add(key));
    try {
      await ApiService.reorganizeIndex(tabla, indice);
      onToast(`Index ${indice} reorganized`, 'success');
      await loadIndexFrag();
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
    } finally {
      setReorganizing(prev => { const n = new Set(prev); n.delete(key); return n; });
    }
  }, [loadIndexFrag, onToast]);

  const loadJobHistory = useCallback(async (showLoading = true) => {
    jobRequest.current?.abort();
    const request = new AbortController();
    jobRequest.current = request;
    if (showLoading) setLoadingJob(true);
    try {
      const [history, steps] = await Promise.all([
        ApiService.getJobHistory(200, dbName, request.signal),
        ApiService.getJobStepHistory(200, dbName, request.signal),
      ]);
      if (request.signal.aborted) return false;
      setJobHistory(history);
      setJobStepHistory(steps);
      return true;
    } catch (e: unknown) {
      if (showLoading && !request.signal.aborted) onToast((e as Error).message, 'error');
      return false;
    } finally {
      if (!request.signal.aborted) setLoadingJob(false);
    }
  }, [onToast, dbName]);

  const checkJob = useCallback(async () => {
    jobRequest.current?.abort();
    const request = new AbortController();
    jobRequest.current = request;
    setJobStatus(null);
    setJobHistory([]);
    setJobStepHistory([]);
    setLoadingJob(false);
    try {
      const res = await ApiService.checkJobExists(dbName, request.signal);
      if (request.signal.aborted) return;
      setJobStatus({ database: dbName, exists: res.exists, name: res.job_name });
      if (res.exists) await loadJobHistory();
    } catch (e: unknown) {
      if (request.signal.aborted) return;
      onToast((e as Error).message, 'error');
      setJobStatus({ database: dbName, exists: false });
    }
  }, [dbName, loadJobHistory, onToast]);

  useEffect(() => () => jobRequest.current?.abort(), [dbName]);
  useEffect(() => () => indexFragRequest.current?.abort(), [dbName]);

  const refreshJobHistory = useCallback(() => loadJobHistory(false), [loadJobHistory]);
  const jobReading = useParseJobProgress(dbName, tab === 'job_monitor' && jobExists === true && !loadingJob, refreshJobHistory);

  const newestTimestamp = useMemo(() => {
    return bufferRecords.reduce<string | null>((max, r) => {
      if (!r.Timestamp) return max;
      return !max || r.Timestamp > max ? r.Timestamp : max;
    }, null);
  }, [bufferRecords]);

  const uniqueCodes = useMemo(() => {
    const codes = new Set<number>(
      bufferRecords.map(r => r.PROCESSING_ERROR).filter((c): c is number => c !== null && c > 0)
    );
    return Array.from(codes).sort((a: number, b: number) => a - b);
  }, [bufferRecords]);

  const filteredRecords = useMemo(() => {
    let recs = bufferRecords;
    if (selectedErrorCode !== 'all') {
      if (selectedErrorCode === null) {
        recs = recs.filter(r => r.PROCESSING_ERROR === null || r.PROCESSING_ERROR === 0);
      } else {
        recs = recs.filter(r => r.PROCESSING_ERROR === selectedErrorCode);
      }
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      recs = recs.filter(r =>
        (r.Serial || '').toLowerCase().includes(q) ||
        String(r.StationOP ?? '').includes(q) ||
        String(r.PROCESSING_ERROR ?? '').includes(q) ||
        (r.StationID || '').toLowerCase().includes(q)
      );
    }
    return recs;
  }, [bufferRecords, selectedErrorCode, searchQuery]);

  const errorCodeDescriptions = useMemo(() => {
    const map = new Map<number, string>();
    for (const r of bufferRecords) {
      if (r.PROCESSING_ERROR && r.PROCESSING_ERROR > 0 && !map.has(r.PROCESSING_ERROR) && r.ERROR_MESSAGE) {
        map.set(r.PROCESSING_ERROR, r.ERROR_MESSAGE.trim().toUpperCase().slice(0, 35));
      }
    }
    return map;
  }, [bufferRecords]);

  const errorCodeStats = useMemo(() => {
    const total = errorCodeSummary.reduce((s, r) => s + r.Records, 0);
    return errorCodeSummary
      .map(r => ({ code: r.Error_Code, count: r.Records, pct: Math.round((r.Records / Math.max(total, 1)) * 100) }))
      .sort((a, b) => b.count - a.count);
  }, [errorCodeSummary]);

  const handleErrorCodeFilter = useCallback((code: number | null | 'all') => {
    setSelectedErrorCode(code);
  }, []);

  // Load totals on first tab render
  const [tabInited, setTabInited] = useState<Record<TabKey, boolean>>({
    dashboard: false, audit: false, mapping_config: false, job_monitor: false,
  });

  const switchTab = (t: TabKey) => {
    setTab(t);
    if (!tabInited[t]) {
      setTabInited(prev => ({ ...prev, [t]: true }));
      if (t === 'dashboard') { loadTotals(); loadStations(); loadBufferRecords(); }
      if (t === 'audit' && !stations.length) loadStations();
      if (t === 'mapping_config') loadGroupsForTab3();
      if (t === 'job_monitor') { checkJob(); loadIndexFrag(); loadAgentJobNames(); }
    }
  };

  // auto-load dashboard on mount
  useEffect(() => {
    if (!tabInited.dashboard) {
      setTabInited(prev => ({ ...prev, dashboard: true }));
      loadTotals();
      loadStations();
      loadBufferRecords();
    }
  }, []);

  // Re-load when active database changes
  useEffect(() => {
    if (dbName === prevDbNameRef.current) return;
    prevDbNameRef.current = dbName;
    const RESET: Record<TabKey, boolean> = { dashboard: false, audit: false, mapping_config: false, job_monitor: false };
    setTabInited(RESET);
    setTotals(null);
    setStations([]);
    setBufferRecords([]);
    setErrorCodeSummary([]);
    setJobStatus(null);
    setShowCreateJobWizard(false);
    setJobHistory([]);
    setJobStepHistory([]);
    setIndexFragReading(null);
    setLoadingFrag(false);
    setRebuildConfirm(null);
    setReorganizeConfirm(null);
    setIndexJobModal(null);
    setAgentJobNames(new Set());
    setGroups([]);
    setActiveOp(null);
    setErrors([]);
    setExpandedErrors(new Set());
    setSamples({});
    setAnalysis({});
    setSearchOp('');
    setRecordPullTarget(null);
    if (tab === 'dashboard') {
      setTabInited(prev => ({ ...prev, dashboard: true }));
      loadTotals(); loadStations(); loadBufferRecords();
    } else if (tab === 'audit') {
      setTabInited(prev => ({ ...prev, audit: true }));
      loadStations();
    } else if (tab === 'mapping_config') {
      setTabInited(prev => ({ ...prev, mapping_config: true }));
      loadGroupsForTab3();
    } else if (tab === 'job_monitor') {
      setTabInited(prev => ({ ...prev, job_monitor: true }));
      checkJob(); loadIndexFrag(); loadAgentJobNames();
    }
  }, [dbName]);

  // ── Tab 2 handlers ──────────────────────────────────────────────────────────

  const loadSamples = useCallback(async (op: number, code: number) => {
    setLoadingSamples(prev => new Set(prev).add(code));
    try {
      const s = await ApiService.getTraceErrorSamples(op, code);
      setSamples(prev => ({ ...prev, [code]: s }));
    } catch { /* non-critical */ } finally {
      setLoadingSamples(prev => {
        const next = new Set(prev);
        next.delete(code);
        return next;
      });
    }
  }, []);

  const runAudit = useCallback(async (op: number) => {
    setActiveOp(op);
    setLoadingErrors(true);
    setErrors([]);
    setExpandedErrors(new Set());
    setSamples({});
    setAnalysis({});
    try {
      const e = await ApiService.getTraceActiveErrors(op);
      setErrors(e);
      setExpandedErrors(new Set(e.map(x => x.Error_Code)));
      e.forEach(x => loadSamples(op, x.Error_Code));
      if (e.length === 0) onToast(`No active errors for StationOP ${op}.`, 'info');
      setLoadingErrors(false);
      // Fetch signatures in parallel — headers appear in cards as they arrive
      Promise.allSettled(
        e.map(async (err) => {
          try {
            const variants = await ApiService.getTraceErrorSignature(op, err.Error_Code);
            const seen = new Set<string>();
            const deduped = variants.filter(v => {
              if (v.data_filter_sql) return true;
              const key = (v.headers ?? []).join('|');
              if (seen.has(key)) return false;
              seen.add(key);
              return true;
            });
            const enrichedVariants = deduped.length > 0 ? deduped : variants.slice(0, 1);
            setErrors(prev => {
              const base = prev.find(x => x.Error_Code === err.Error_Code && x.headers === undefined);
              if (!base) return prev;
              const rest = prev.filter(x => !(x.Error_Code === err.Error_Code && x.headers === undefined));
              const enriched = enrichedVariants.map(v => ({ ...base, ...v }));
              return [...rest, ...enriched].sort((a, b) => b.Records - a.Records);
            });
          } catch { /* non-critical */ }
        })
      );
    } catch (err: unknown) {
      onToast((err as Error).message, 'error');
      setLoadingErrors(false);
    }
  }, [onToast, loadSamples]);

  const searchErrors = useCallback(() => {
    const op = parseInt(searchOp.trim());
    if (isNaN(op)) { onToast('Enter a valid numeric StationOP.', 'error'); return; }
    runAudit(op);
  }, [searchOp, onToast, runAudit]);

  const toggleError = useCallback((errRow: TraceActiveError) => {
    const code = errRow.Error_Code;
    setExpandedErrors(prev => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
    if (!samples[code] && !loadingSamples.has(code) && activeOp !== null) {
      loadSamples(activeOp, code);
    }
  }, [samples, loadingSamples, activeOp, loadSamples]);

  const analyzeError = useCallback(async (errRow: TraceActiveError) => {
    const code = errRow.Error_Code;
    const catalogEntry = ERROR_CATALOG_MAP.get(code) ?? null;

    // Non-mapping errors: skip API calls, show catalog troubleshooting directly
    if (catalogEntry && catalogEntry.category !== 'mapping') {
      setAnalysis(prev => ({
        ...prev,
        [code]: { ...initAnalysis(), catalogEntry },
      }));
      return;
    }

    setAnalysis(prev => ({ ...prev, [code]: { ...initAnalysis(), loading: true, catalogEntry } }));
    try {
      const recordId = errRow.sample_id ?? errRow.Oldest_ID;
      const rawRes = await ApiService.getTraceDataRaw(recordId);
      const raw = rawRes.data;
      const dataRows = parseDataString(raw);
      const result = await ApiService.analyzeTraceMapping(recordId);

      const onlyInData = result.diff.filter(d => d.Status === 'Only in data!');
      const groupId = result.group_id;
      let nextOffset = 0;
      if (groupId && onlyInData.length > 0) {
        try {
          const nxt = await ApiService.getTraceNextPosition(groupId);
          nextOffset = nxt.next_position;
        } catch { /* use 0 */ }
      }

      const editRows: EditableMapRow[] = onlyInData.map(d => ({
        NAME_IN_HEADER: d.Name || '',
        DISPLAY_NAME: d.Name || '',
        TYPE: '',
        FTC: false,
        FTQ_Error: autoDetectFtq(d.Name || ''),
        FTQ_ErrorGroup: '',
        FTQ_TestOrder: '',
        Report: false,
        AssemblyName: '',
        Numeric: autoDetectNumeric(d.Name || '', ''),
        Multiplier: '1.0',
        UOMCode: '',
        Y_Axis: true,
        X_Axis: true,
      }));

      const insertSql = (groupId && editRows.length > 0)
        ? buildInsertSql(groupId, editRows, nextOffset, dbName)
        : '';

      const resetSql = (activeOp !== null)
        ? buildResetSql(activeOp, code, dbName, errRow.data_filter_sql ?? null, errRow.Records)
        : '';

      const fixEdits: FixDataEdit[] = dataRows.map(r => ({
        pos: r.pos,
        delete: false,
        newHeader: r.header,
      }));

      const analyzedMapping = code === 12 && groupId ? await ApiService.getTraceMappingForGroup(groupId, dbName) : null;
      const error12Variant = (code === 12) ? detectError12Variant(dataRows, result, analyzedMapping) : null;
      setAnalysis(prev => ({
        ...prev,
        [code]: {
          loading: false, result, rawData: raw, dataRows, error: null,
          insertSql, resetSql, nextOffset, editRows, fixEdits,
          fixSql: buildFixDataSql(raw, fixEdits.filter(f => f.delete || f.newHeader !== dataRows[f.pos]?.header), activeOp ?? 0, code, dbName),
          sqlExecuted: false, resetExecuted: false, fixExecuted: false, catalogEntry, error12Variant,
        },
      }));
    } catch (err: unknown) {
      setAnalysis(prev => ({
        ...prev,
        [code]: { ...initAnalysis(), error: (err as Error).message, catalogEntry },
      }));
    }
  }, [activeOp, dbName]);

  const updateEditRow = (code: number, idx: number, field: keyof EditableMapRow, val: string | boolean) => {
    setAnalysis(prev => {
      const a = prev[code];
      if (!a) return prev;
      const editRows = a.editRows.map((r, i) => i === idx ? { ...r, [field]: val } : r);
      const insertSql = (a.result?.group_id && editRows.length > 0)
        ? buildInsertSql(a.result.group_id, editRows, a.nextOffset, dbName)
        : '';
      return { ...prev, [code]: { ...a, editRows, insertSql } };
    });
  };

  const updateFixEdit = (code: number, pos: number, field: 'delete' | 'newHeader', val: boolean | string) => {
    setAnalysis(prev => {
      const a = prev[code];
      if (!a) return prev;
      const fixEdits = a.fixEdits.map(f => f.pos === pos ? { ...f, [field]: val } : f);
      const changed = fixEdits.filter(f => f.delete || f.newHeader !== (a.dataRows[f.pos]?.header ?? ''));
      const fixSql = buildFixDataSql(a.rawData, changed, activeOp ?? 0, code, dbName);
      return { ...prev, [code]: { ...a, fixEdits, fixSql } };
    });
  };

  const execSql = useCallback(async (key: string, sql: string, onDone: () => void) => {
    let alreadyRunning = false;
    setExecLoading(prev => {
      if (prev[key]) { alreadyRunning = true; return prev; }
      return { ...prev, [key]: true };
    });
    if (alreadyRunning) return;
    try {
      const res = await ApiService.runTraceAuditSql(sql);
      if (!res.success) throw new Error('SQL execution failed.');
      if (res.rows_affected <= 0) {
        onToast('No rows were changed. Refresh and review the SQL.', 'info');
        return;
      }
      onToast(`Executed successfully. Rows affected: ${res.rows_affected}.`, 'success');
      onDone();
    } catch (err: unknown) {
      onToast((err as Error).message, 'error');
    } finally {
      setExecLoading(prev => ({ ...prev, [key]: false }));
    }
  }, [onToast]);

  // ── Tab 3 handlers ──────────────────────────────────────────────────────────

  const loadGroupsForTab3 = useCallback(async () => {
    setLoadingGroups(true);
    try {
      const g = await ApiService.getTraceAuditGroups();
      setGroups(g);
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
    } finally {
      setLoadingGroups(false);
    }
  }, [onToast]);

  const loadMapping = useCallback(async () => {
    if (selectedGroupId === null) return;
    setLoadingMapping(true);
    try {
      const rows = await ApiService.getTraceMappingForGroup(selectedGroupId, dbName);
      setMappingRows(rows);
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
    } finally {
      setLoadingMapping(false);
    }
  }, [selectedGroupId, onToast, dbName]);

  const filteredMapping = useMemo(() => {
    if (!mappingFilter) return mappingRows;
    const f = mappingFilter.toLowerCase();
    return mappingRows.filter(r =>
      r.NAME_IN_HEADER.toLowerCase().includes(f) ||
      (r.DISPLAY_NAME || '').toLowerCase().includes(f)
    );
  }, [mappingRows, mappingFilter]);

  const exportCsv = () => {
    const cols = ['ID', 'NAME_IN_HEADER', 'NAME_IN_TABLE', 'DISPLAY_NAME', 'POSITION', 'TYPE', 'FTC', 'FTQ_Error', 'FTQ_ErrorGroup', 'Report', 'AssemblyName', 'Numeric', 'Multiplier', 'UOMCode'];
    const rows = [cols.join(',')];
    for (const r of filteredMapping) {
      rows.push(cols.map(c => {
        const v = (r as Record<string, unknown>)[c];
        return v === null || v === undefined ? '' : `"${String(v).replace(/"/g, '""')}"`;
      }).join(','));
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mapping_group_${selectedGroupId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddHeader = async () => {
    if (!newHeader.NAME_IN_HEADER.trim()) {
      onToast('Header name is required.', 'error');
      return;
    }
    if (selectedGroupId === null) return;
    let currentRows: TraceMappingRow[];
    try {
      currentRows = await ApiService.getTraceMappingForGroup(selectedGroupId, dbName);
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
      return;
    }
    const nextPos = currentRows.length > 0 ? Math.max(...currentRows.map(r => r.POSITION ?? 0)) + 1 : 1;
    const sql = buildInsertSql(selectedGroupId, [newHeader], nextPos, dbName);
    onConfirmSql(sql, () => execSql('add_header', sql, () => {
      setShowAddHeader(false);
      setNewHeader(EMPTY_NEW_HEADER);
      void loadMapping();
    }));
  };

  // ── Render ───────────────────────────────────────────────────────────────────

  const ALL_TABS: { key: TabKey; label: string; icon: ReactNode }[] = [
    { key: 'dashboard', label: 'Buffer Dashboard', icon: <BarChart3 className="w-4 h-4" /> },
    { key: 'audit', label: 'Mapping Audit', icon: <AlertCircle className="w-4 h-4" /> },
    { key: 'mapping_config', label: 'Mapping Config.', icon: <Settings2 className="w-4 h-4" /> },
    { key: 'job_monitor',    label: 'Job Monitor',     icon: <Activity className="w-4 h-4" /> },
  ];
  const TABS = isAdmin ? ALL_TABS : ALL_TABS.filter(t => t.key === 'dashboard');

  const bufferSegments = useMemo(() => {
    if (!totals || totals.total <= 0) return [];
    const unprocessed = totals.total - totals.with_error - totals.no_error;
    const pct = (n: number) => Math.round((n / totals.total) * 100);
    return [
      { key: 'error', label: 'With error', value: totals.with_error, color: 'bg-rose-500' },
      { key: 'pending', label: 'Duplicates', value: unprocessed, color: 'bg-blue-500' },
      { key: 'ok', label: 'No error', value: totals.no_error, color: 'bg-emerald-500' },
    ]
      .filter(s => s.value > 0)
      .map(s => ({ ...s, pct: pct(s.value) }));
  }, [totals]);

  const lastJobRun = jobExists === true && !loadingJob ? jobHistory[0] : undefined;
  const currentIndexFrag = indexFragReading?.database === dbName ? indexFragReading : null;
  const indexFrag = currentIndexFrag?.rows ?? [];

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-neutral-50 dark:bg-neutral-950">
      {/* Page header */}
      <div className="shrink-0 px-4 sm:px-8 lg:px-16 xl:px-24 pt-5 bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-[#131a2b] flex items-center justify-center shrink-0">
              <Database className="w-4 h-4 text-white" />
            </div>
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
                Trace Audit
              </h1>
              <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                TA_BUFFER_TABLE Diagnostics{dbName ? ` · ${dbName}` : ''}
              </p>
            </div>
          </div>
        </div>
        {/* Tab bar */}
        <div className="flex gap-0.5">
          {TABS.map(t => (
            <button
              key={t.key}
              onClick={() => switchTab(t.key)}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-medium transition-all cursor-pointer border-b-2 rounded-t-md ${
                tab === t.key
                  ? 'text-blue-600 dark:text-blue-400 border-blue-600 dark:border-blue-400 bg-blue-50/50 dark:bg-blue-900/10'
                  : 'text-neutral-500 dark:text-neutral-400 border-transparent hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto py-6 px-4 sm:px-8 lg:px-16 xl:px-24">
        <AnimatePresence mode="wait">
          {tab === 'dashboard' && (
            <motion.div
              key="tab_dashboard"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-5"
            >
              {/* Header */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-neutral-800 dark:text-neutral-100">Buffer Status</h2>
                  <p className="text-[12px] text-neutral-400 dark:text-neutral-500 mt-0.5">Summary of records and detected errors</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      if (bufferRecords.length === 0) return;
                      const cols = ['ID', 'Timestamp', 'StationOP', 'StationID', 'Serial', 'PROCESSING_ERROR', 'ERROR_MESSAGE'];
                      const rows = [cols.join(',')];
                      for (const r of filteredRecords) {
                        rows.push(cols.map(c => {
                          const v = (r as Record<string, unknown>)[c];
                          return v === null || v === undefined ? '' : `"${String(v).replace(/"/g, '""')}"`;
                        }).join(','));
                      }
                      const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'buffer_records.csv';
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    disabled={bufferRecords.length === 0}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-[12px] font-medium text-neutral-600 dark:text-neutral-300 hover:border-neutral-300 dark:hover:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export
                  </button>
                  <button
                    onClick={() => openWizard('')}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B192C] hover:bg-slate-800 text-white text-[12px] font-semibold transition-all active:scale-95 shadow-sm cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    Fix Error
                  </button>
                  <button
                    onClick={() => { loadTotals(); loadStations(); loadBufferRecords(); }}
                    disabled={loadingTotals || loadingStations || loadingRecords}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#d11e11] hover:bg-[#b81a0f] text-white text-[12px] font-semibold transition-all active:scale-95 shadow-sm cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${(loadingTotals || loadingStations || loadingRecords) ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
              </div>

              {/* KPI Cards */}
              {loadingTotals ? (
                <div className="flex items-center justify-center h-24">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                </div>
              ) : totals ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                  <KpiCard label="Total Records" value={totals.total.toLocaleString()} sub="in ta_buffer_table" icon={<Database className="w-4 h-4" />} accent="sky" delta={prevTotals ? totals.total - prevTotals.total : undefined} />
                  <KpiCard label="Traceability" value={traceabilityCount !== null ? traceabilityCount.toLocaleString() : '—'} sub="in ta_traceability" icon={<Table2 className="w-4 h-4" />} accent="slate" delta={prevTraceabilityCount !== null && traceabilityCount !== null ? traceabilityCount - prevTraceabilityCount : undefined} invertDelta />
                  <KpiCard label="With Error" value={totals.with_error.toLocaleString()} sub={`${totals.total > 0 ? Math.round((totals.with_error / totals.total) * 100) : 0}% of total`} icon={<AlertTriangle className="w-4 h-4" />} accent="rose" delta={prevTotals ? totals.with_error - prevTotals.with_error : undefined} />
                  <KpiCard label="No Error" value={totals.no_error.toLocaleString()} sub={`${totals.total > 0 ? Math.round((totals.no_error / totals.total) * 100) : 0}% of total`} icon={<CheckCircle2 className="w-4 h-4" />} accent="emerald" />
                  <KpiCard label="Oldest" value={totals.oldest_error ? totals.oldest_error.slice(0, 10) : '—'} sub={totals.oldest_error ? totals.oldest_error.slice(11, 23) : undefined} icon={<Clock className="w-4 h-4" />} accent="slate" />
                  <KpiCard label="Newest" value={newestTimestamp ? newestTimestamp.slice(0, 10) : '—'} sub={newestTimestamp ? formatRelativeTime(newestTimestamp) : undefined} icon={<Clock className="w-4 h-4" />} accent="emerald" />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center h-32 gap-3 text-neutral-400 dark:text-neutral-600">
                  <Database className="w-8 h-8 opacity-40" />
                  <p className="text-[12px] font-medium">No data. Load records.</p>
                </div>
              )}

              {/* Search bar */}
              <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search by serial, StationOP or error code..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-11 pr-4 py-3 rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-[13px] text-neutral-800 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 dark:focus:ring-blue-900/20 transition-all"
                />
              </div>

              {/* Filter pills */}
              {uniqueCodes.length > 0 && (
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500 shrink-0">Filter by code:</span>
                  <button
                    onClick={() => handleErrorCodeFilter('all')}
                    className={`px-4 py-1.5 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                      selectedErrorCode === 'all'
                        ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                        : 'border border-neutral-200 dark:border-neutral-700 text-neutral-400 dark:text-neutral-500 hover:border-neutral-300 dark:hover:border-neutral-600'
                    }`}
                  >
                    All
                  </button>
                  {uniqueCodes.map(code => (
                    <button
                      key={code}
                      onClick={() => handleErrorCodeFilter(code)}
                      className={`px-4 py-1.5 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                        selectedErrorCode === code
                          ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                          : 'border border-neutral-200 dark:border-neutral-700 text-neutral-400 dark:text-neutral-500 hover:border-neutral-300 dark:hover:border-neutral-600'
                      }`}
                    >
                      Error {code}{errorCodeDescriptions.get(code) ? ` — ${errorCodeDescriptions.get(code)}` : ''}
                    </button>
                  ))}
                </div>
              )}

              {/* Main 3-col grid */}
              <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,9fr)_minmax(0,5fr)_minmax(0,6fr)] gap-5 items-stretch">

                {/* Left: Registros del Buffer */}
                <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                  {/* Card header */}
                  <div className="flex items-center justify-between p-5 border-b border-neutral-100 dark:border-neutral-800">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-neutral-900 dark:bg-neutral-700 flex items-center justify-center shrink-0">
                        <Database className="w-4 h-4 text-white" />
                      </div>
                      <div>
                        <p className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100 leading-tight">Buffer Records</p>
                        <p className="text-[12px] text-neutral-400 dark:text-neutral-500 leading-tight">
                          {totals
                            ? `${totals.with_error.toLocaleString()} / ${totals.total.toLocaleString()} with mapping error`
                            : `${filteredRecords.length} of ${bufferRecords.length} records`}
                          <span className="ml-2 text-[10px] font-semibold uppercase tracking-widest text-neutral-300 dark:text-neutral-600">top {BUFFER_RECORDS_TOP.toLocaleString()}</span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <select
                          value={selectedErrorCode === 'all' ? 'all' : selectedErrorCode === null ? 'none' : String(selectedErrorCode)}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === 'all') handleErrorCodeFilter('all');
                            else if (val === 'none') handleErrorCodeFilter(null);
                            else handleErrorCodeFilter(parseInt(val));
                          }}
                          className="pl-3 pr-7 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[12px] font-medium text-neutral-700 dark:text-neutral-200 appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="all">All codes</option>
                          <option value="none">No error</option>
                          {uniqueCodes.map(code => (
                            <option key={code} value={code}>Error {code}</option>
                          ))}
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-neutral-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                      <button
                        onClick={loadBufferRecords}
                        disabled={loadingRecords}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-[12px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {loadingRecords
                          ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          : <><span>View All</span><ArrowUpRight className="w-3.5 h-3.5" /></>}
                      </button>
                      <button className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer">
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Table */}
                  {loadingRecords ? (
                    <div className="flex items-center justify-center py-10 gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                      <span className="text-[13px] text-neutral-500 dark:text-neutral-400">Loading records...</span>
                    </div>
                  ) : filteredRecords.length > 0 ? (
                    <div className="overflow-auto" style={{ maxHeight: '400px' }}>
                      <table className="w-full">
                        <thead>
                          <tr className="border-b border-neutral-100 dark:border-neutral-800">
                            {['STATION', 'SERIAL', 'CODE', 'TIMESTAMP'].map(col => (
                              <th key={col} className="sticky top-0 z-10 bg-white dark:bg-neutral-900 text-left py-3 px-4 text-[10px] font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500 whitespace-nowrap">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {filteredRecords.map(record => {
                            const errCode = record.PROCESSING_ERROR;
                            const hasError = errCode !== null && errCode > 0;
                            const badgeClass = !hasError
                              ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300'
                              : errCode === 60
                                ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300'
                                : 'bg-rose-100 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300';
                            return (
                              <tr key={record.ID} className="border-b border-neutral-50 dark:border-neutral-800/50 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors">
                                <td className="py-2.5 px-4">
                                  <div className="flex items-center gap-2.5">
                                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${hasError ? 'bg-rose-50 dark:bg-rose-900/20' : 'bg-emerald-50 dark:bg-emerald-900/20'}`}>
                                      {hasError
                                        ? <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                                        : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />}
                                    </div>
                                    <div>
                                      <p className="text-[12px] font-semibold text-neutral-900 dark:text-neutral-100 leading-tight">OP {record.StationOP ?? '—'}</p>
                                      <p className="text-[11px] text-neutral-400 dark:text-neutral-500 leading-tight font-mono">{record.StationID || '—'}</p>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 text-[12px] font-mono text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                                  {record.Serial || '—'}
                                </td>
                                <td className="py-2.5 px-4">
                                  <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeClass}`}>
                                    {hasError ? `Error ${errCode}` : 'OK'}
                                  </span>
                                </td>
                                <td className="py-2.5 px-4 text-[12px] font-mono text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                                  {record.Timestamp ? record.Timestamp.replace('T', ' ').slice(0, 16) : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-12 gap-2 text-neutral-400 dark:text-neutral-600">
                      <Database className="w-6 h-6 opacity-40" />
                      <p className="text-[12px] font-medium">
                        {bufferRecords.length === 0 ? 'Load records to view the buffer' : 'No records match this filter'}
                      </p>
                    </div>
                  )}

                  {/* Footer: Distribución del buffer */}
                  {bufferSegments.length > 0 && (
                    <div className="border-t border-neutral-100 dark:border-neutral-800 px-5 py-4">
                      <p className="text-[12px] font-semibold text-neutral-700 dark:text-neutral-300 mb-2.5">Buffer Distribution</p>
                      <div className="flex h-1.5 rounded-full overflow-hidden bg-neutral-100 dark:bg-neutral-800 mb-2">
                        {bufferSegments.map(s => (
                          <motion.div
                            key={s.key}
                            initial={{ width: 0 }}
                            animate={{ width: `${s.pct}%` }}
                            transition={{ duration: 0.5, type: 'spring', stiffness: 110, damping: 18 }}
                            className={`h-full ${s.color}`}
                          />
                        ))}
                      </div>
                      <div className="flex items-center gap-4 flex-wrap">
                        {bufferSegments.map(s => (
                          <span key={s.key} className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                            <span className={`w-2 h-2 rounded-full ${s.color}`} />
                            {s.label} <span className="font-semibold text-neutral-700 dark:text-neutral-300">{s.pct}%</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Center: Error Distribution Gauge */}
                <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5">
                  <div>
                    <h3 className="text-[15px] font-semibold text-neutral-800 dark:text-neutral-100">Top Failure</h3>
                    <p className="text-[12px] text-neutral-400 mt-0.5">Error distribution in buffer</p>
                  </div>
                  {(() => {
                    if (bufferRecords.length === 0) {
                      return (
                        <div className="flex flex-col items-center justify-center h-40 gap-2 text-neutral-300 dark:text-neutral-700 mt-4">
                          <BarChart3 className="w-7 h-7" />
                          <p className="text-[12px] font-medium text-neutral-400 dark:text-neutral-600 text-center">Load records to view distribution</p>
                        </div>
                      );
                    }
                    const GAUGE_COLORS = ['#bfdbfe', '#60a5fa', '#3b82f6', '#2563eb', '#1d4ed8', '#1e3a8a'];
                    const total = errorCodeStats.reduce((s, e) => s + e.count, 0);
                    const R = 54;
                    const C = 2 * Math.PI * R;
                    const top = errorCodeStats[0];
                    let cumulative = 0;
                    const segments = errorCodeStats.map((seg, i) => {
                      const arc = (seg.count / Math.max(total, 1)) * C;
                      const offset = C * 0.75 - cumulative;
                      cumulative += arc;
                      return { ...seg, arc, offset, color: GAUGE_COLORS[i % GAUGE_COLORS.length] };
                    });
                    return (
                      <>
                        <div className="flex justify-center mt-5">
                          <svg width="148" height="148" viewBox="0 0 148 148">
                            <circle cx="74" cy="74" r={R} fill="none" stroke="#f5f5f5" className="dark:stroke-neutral-800" strokeWidth="18" />
                            {segments.map(seg => (
                              <circle
                                key={seg.code}
                                cx="74" cy="74" r={R}
                                fill="none"
                                stroke={seg.color}
                                strokeWidth="18"
                                strokeLinecap="butt"
                                strokeDasharray={`${seg.arc} ${C - seg.arc}`}
                                strokeDashoffset={seg.offset}
                              />
                            ))}
                            {top && (
                              <>
                                <text x="74" y="78" textAnchor="middle" fontSize="22" fontWeight="700" fill={segments[0]?.color ?? '#3b82f6'}>
                                  {top.code}
                                </text>
                                <text x="74" y="93" textAnchor="middle" fontSize="10" fill="#9ca3af">{top.pct}% of total</text>
                              </>
                            )}
                            {errorCodeStats.length === 0 && (
                              <text x="74" y="80" textAnchor="middle" fontSize="12" fill="#9ca3af">No errors</text>
                            )}
                          </svg>
                        </div>
                        <div className="mt-4 space-y-2">
                          {segments.map(seg => (
                            <div key={seg.code} className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: seg.color }} />
                              <span className="text-[11px] text-neutral-500 dark:text-neutral-400 flex-1 truncate">
                                Error {seg.code}
                                {errorCodeDescriptions.get(seg.code) ? <span className="text-neutral-400 dark:text-neutral-500"> — {errorCodeDescriptions.get(seg.code)?.slice(0, 20)}</span> : ''}
                              </span>
                              <span className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-300 tabular-nums shrink-0">{seg.pct}%</span>
                            </div>
                          ))}
                        </div>
                      </>
                    );
                  })()}
                </div>

                {/* Right: Top Estaciones con Errores */}
                <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-[15px] font-semibold text-neutral-800 dark:text-neutral-100">Top Stations with Errors</h3>
                      <p className="text-[12px] text-neutral-400 mt-0.5">
                        {(() => {
                          const affected = stations.filter(s => s.With_Error > 0);
                          return affected.length > 0 ? `${Math.min(affected.length, 8)} affected stations` : 'No stations with active errors';
                        })()}
                      </p>
                    </div>
                    <button
                      onClick={loadStations}
                      disabled={loadingStations}
                      className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 cursor-pointer p-0.5 disabled:opacity-50"
                    >
                      {loadingStations
                        ? <Loader2 className="w-4 h-4 animate-spin" />
                        : <RefreshCw className="w-4 h-4" />}
                    </button>
                  </div>
                  {(() => {
                    if (loadingStations) {
                      return (
                        <div className="flex items-center justify-center h-24 mt-5">
                          <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                        </div>
                      );
                    }
                    const affected = stations.filter(s => s.With_Error > 0);
                    if (affected.length === 0) {
                      return (
                        <div className="flex flex-col items-center justify-center h-28 gap-2 text-neutral-300 dark:text-neutral-700 mt-5">
                          <BarChart3 className="w-7 h-7" />
                          <p className="text-[12px] font-medium text-neutral-400 dark:text-neutral-600">No stations with active errors</p>
                        </div>
                      );
                    }
                    const top = [...affected].sort((a, b) => b.With_Error - a.With_Error).slice(0, 8);
                    const maxErr = Math.max(...top.map(s => s.With_Error), 1);
                    const TILES = 6;
                    const shades = ['bg-[#e8f0fe]','bg-[#d2e3fc]','bg-[#669df6]','bg-[#4285f4]','bg-[#1a73e8]','bg-[#1967d2]'];
                    return (
                      <div className="mt-5 flex flex-col gap-4">
                        {top.map(s => {
                          const filled = Math.max(s.With_Error > 0 ? 1 : 0, Math.round((s.With_Error / maxErr) * TILES));
                          const auditOp = () => {
                            if (!s.StationOP) return;
                            openWizard(s.StationOP);
                          };
                          return (
                            <div key={`${s.StationOP}_${s.StationID}`} className="flex items-center gap-3 cursor-pointer group" onClick={auditOp}>
                              <div className="w-24 shrink-0">
                                <p className="text-[12px] font-medium text-neutral-500 dark:text-neutral-400 leading-tight">OP {s.StationOP}</p>
                                <p className="text-[10px] font-mono text-neutral-400 dark:text-neutral-500 truncate leading-tight">{s.StationID}</p>
                              </div>
                              <div className="flex gap-0.5 flex-1">
                                {Array.from({ length: TILES }, (_, i) => (
                                  <div key={i} className={`h-6 flex-1 rounded-md transition-colors ${i < filled ? shades[i] : 'bg-neutral-100 dark:bg-neutral-800'}`} />
                                ))}
                              </div>
                              <span className="text-[13px] font-semibold text-neutral-800 dark:text-neutral-100 w-8 text-right tabular-nums shrink-0">{s.With_Error}</span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>
            </motion.div>
          )}

          {tab === 'audit' && (
            <motion.div
              key="tab_audit"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="h-[calc(100vh-175px)] flex flex-col"
            >
              {/* Station Operations */}
              <div className="flex-1 flex flex-col bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                {/* Header */}
                <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-neutral-900 dark:bg-neutral-700 flex items-center justify-center shrink-0">
                      <Activity className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <p className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100 leading-tight">Station Operations</p>
                      <p className="text-[12px] text-neutral-400 leading-tight">
                        {stations.length} {stations.length === 1 ? 'station registered' : 'stations registered'}
                        {stations.filter(s => s.With_Error > 0).length > 0
                          ? ` · ${stations.filter(s => s.With_Error > 0).length} with records in error`
                          : ' · No active errors'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {stationsLoadedAt && (Date.now() - stationsLoadedAt.getTime()) > 5 * 60 * 1000 && (
                      <span className="text-[10px] font-bold uppercase tracking-widest text-amber-600 bg-amber-50 dark:bg-amber-900/30 px-2 py-0.5 rounded-full">
                        Outdated
                      </span>
                    )}
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-neutral-400 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Filter by OP or Station ID…"
                        value={stationFilter}
                        onChange={e => setStationFilter(e.target.value)}
                        className="pl-7 pr-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs text-neutral-700 dark:text-neutral-200 placeholder-neutral-400 outline-none w-52 focus:ring-2 focus:ring-sky-100 dark:focus:ring-sky-900/20 transition-all"
                      />
                    </div>
                    <button
                      onClick={() => { void loadStations(); refreshIndividualRecordPullJobs(); }}
                      disabled={loadingStations}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer disabled:opacity-50"
                      title="Refresh"
                    >
                      <RefreshCw className={`w-4 h-4 ${loadingStations ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>
                {cells.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap px-5 py-3 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
                    <span className="text-[11px] font-semibold text-neutral-400 mr-0.5 uppercase tracking-widest shrink-0">Filter by cell:</span>
                    <button
                      onClick={() => setSelectedCellFilter('All')}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-wide transition-all duration-200 cursor-pointer ${selectedCellFilter === 'All' ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 border border-neutral-900' : 'bg-white dark:bg-neutral-900 text-neutral-400 dark:text-neutral-500 border border-neutral-200 dark:border-neutral-700 hover:border-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'}`}
                    >All Cells</button>
                    {cells.map((cell) => (
                      <button
                        key={cell.ID}
                        onClick={() => setSelectedCellFilter(String(cell.ID))}
                        className={`px-3 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-wide transition-all duration-200 cursor-pointer ${selectedCellFilter === String(cell.ID) ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 border border-neutral-900' : 'bg-white dark:bg-neutral-900 text-neutral-400 dark:text-neutral-500 border border-neutral-200 dark:border-neutral-700 hover:border-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'}`}
                      >{cell.NAME}</button>
                    ))}
                  </div>
                )}
                {/* Table */}
                <div className="overflow-x-auto overflow-y-auto flex-1 min-h-0">
                  {loadingStations ? (
                    <div className="flex items-center justify-center py-16 gap-2 text-neutral-400">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span className="text-xs">Loading…</span>
                    </div>
                  ) : (() => {
                    const filtered = [...stations]
                      .filter(s =>
                        (selectedCellFilter === 'All' || String(s.CellID ?? '') === selectedCellFilter) &&
                        (!stationFilter ||
                          s.StationOP.toLowerCase().includes(stationFilter.toLowerCase()) ||
                          (s.StationID && s.StationID.toLowerCase().includes(stationFilter.toLowerCase())))
                      )
                      .sort((a, b) => {
                        const numA = Number(a.StationOP);
                        const numB = Number(b.StationOP);
                        if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
                        return a.StationOP.localeCompare(b.StationOP);
                      });

                    if (filtered.length === 0) return (
                      <div className="flex items-center justify-center py-16 gap-2 text-neutral-400">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        <span className="text-xs">{stationFilter ? 'Sin coincidencias' : 'Sin estaciones registradas'}</span>
                      </div>
                    );

                    return (
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-neutral-50/95 dark:bg-neutral-900/95 backdrop-blur-sm border-b border-neutral-200 dark:border-neutral-700 sticky top-0">
                          <tr>
                            <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">OP</th>
                            <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Station ID</th>
                            <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Errors</th>
                            <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">No errors</th>
                            <th scope="col" className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">
                              <div className="flex items-center gap-2 whitespace-nowrap">
                                <span title="Records still eligible for Record Pull after the group's LastRecID">Pending in source</span>
                                <button
                                  type="button"
                                  onClick={refreshSourcePending}
                                  disabled={loadingSourcePending || !dbName}
                                  title="Refresh source counts"
                                  aria-label="Refresh source counts"
                                  className="flex h-6 w-6 items-center justify-center rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer disabled:cursor-default"
                                >
                                  <RefreshCw className={`w-3.5 h-3.5 ${loadingSourcePending ? 'animate-spin' : ''}`} />
                                </button>
                              </div>
                            </th>
                            <th scope="col" className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider whitespace-nowrap"
                              title="Share of eligible source records at or before the Record Pull cursor">
                              Transfer progress
                            </th>
                            <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Most Recent</th>
                            <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Mapped</th>
                            <th className="px-4 py-3 w-8" />
                          </tr>
                        </thead>
                        <tbody className="text-xs text-neutral-700 dark:text-neutral-300">
                          {filtered.map(s => {
                            const badge = s.With_Error >= 20
                              ? 'text-rose-600 bg-rose-50 dark:bg-rose-900/30'
                              : s.With_Error >= 5
                                ? 'text-amber-600 bg-amber-50 dark:bg-amber-900/30'
                                : s.With_Error > 0
                                  ? 'text-amber-600 bg-amber-50/70 dark:bg-amber-900/20'
                                  : 'text-neutral-400 bg-neutral-100 dark:bg-neutral-800 dark:text-neutral-500';
                            const activity = drainActivity.get(s.StationOP);
                            const recordPullJobs = individualRecordPullJobs.get(recordPullStationKey(s.StationID)) ?? [];
                            const recordPullRunning = recordPullJobs.filter(job => job.running).length;
                            const pendingGroups = sourcePending?.get(recordPullStationKey(s.StationID));
                            const recordPullTitle = recordPullJobs.length
                              ? `Configure individual Record Pull · ${recordPullJobs.length} jobs · ${recordPullRunning} running`
                              : 'Configure individual Record Pull';
                            return (
                              <tr
                                key={`${s.StationOP}_${s.StationID}`}
                                onClick={() => openWizard(s.StationOP)}
                                className="group cursor-pointer transition-colors border-t border-neutral-100 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/40"
                              >
                                <td className="px-4 py-3">
                                  <span className="font-mono text-[12px] text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded">{s.StationOP}</span>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-neutral-800 dark:text-neutral-100">{s.StationID || '—'}</span>
                                    {activity && (
                                      <span
                                        title={`${activity.count > 1 ? `${activity.count} drains` : 'Drain'} running · ${activity.remaining.toLocaleString()} records left`}
                                        className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400"
                                      >
                                        <Zap className="w-3.5 h-3.5 animate-pulse fill-amber-400 text-amber-500" />
                                        {activity.count > 1 && activity.count}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full ${badge}`}>
                                    {s.With_Error > 0
                                      ? <AlertCircle className="w-3 h-3" />
                                      : <CheckCircle2 className="w-3 h-3 text-emerald-500" />}
                                    {s.With_Error.toLocaleString()}
                                  </span>
                                </td>
                                <td className="px-4 py-3">
                                  <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                                    s.No_Error > 0
                                      ? 'text-emerald-700 bg-emerald-50 dark:bg-emerald-900/30 dark:text-emerald-300'
                                      : 'text-neutral-400 bg-neutral-100 dark:bg-neutral-800 dark:text-neutral-500'
                                  }`}>
                                    <CheckCircle2 className="w-3 h-3" />
                                    {s.No_Error.toLocaleString()}
                                  </span>
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                                  {pendingGroups ? pendingGroups.map(({ groupId, description, pending }) => (
                                    <span key={groupId} className="block" title={`${description} · Group #${groupId}`}>
                                      {pendingGroups.length > 1 && <span className="mr-1.5 text-neutral-500 dark:text-neutral-400">#{groupId}</span>}
                                      {pending === null
                                        ? <span className="text-neutral-500 dark:text-neutral-400">Unavailable</span>
                                        : <span className="font-semibold">{pending.toLocaleString()}</span>}
                                    </span>
                                  )) : (
                                    <span className="text-neutral-500 dark:text-neutral-400" title={
                                      sourcePendingUnavailable ? 'Could not load Record Pull configuration' : undefined
                                    }>
                                      {loadingSourcePending ? 'Loading…' : sourcePendingUnavailable ? 'Unavailable' : sourceCountsComplete ? 'Not configured' : 'Not counted'}
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                                  {pendingGroups ? pendingGroups.map(group => {
                                    const progress = recordPullProgressPercent(group);
                                    const title = group.total != null && group.pending != null && progress != null
                                      ? `${(group.total - group.pending).toLocaleString()} of ${group.total.toLocaleString()} eligible records through the Record Pull cursor`
                                      : group.pending === 0 ? 'No pending records' : 'Source total unavailable';
                                    return (
                                      <span key={group.groupId} className="block" title={title}>
                                        {pendingGroups.length > 1 && <span className="mr-1.5 text-neutral-500 dark:text-neutral-400">#{group.groupId}</span>}
                                        {progress === null ? <span className="text-neutral-500 dark:text-neutral-400">—</span> : (
                                          <span className={progress === 100 ? 'font-semibold text-emerald-700 dark:text-emerald-300' : 'font-semibold'}>
                                            {progress.toLocaleString(undefined, { maximumFractionDigits: 1 })}%
                                          </span>
                                        )}
                                      </span>
                                    );
                                  }) : <span className="text-neutral-500 dark:text-neutral-400">—</span>}
                                </td>
                                <td className="px-4 py-3">
                                  <span className="font-mono text-[11px] text-neutral-400">{s.Most_Recent?.slice(0, 10) ?? '—'}</span>
                                </td>
                                <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                                  <input
                                    type="checkbox"
                                    checked={mappedStationKeys.has(`${s.StationOP}_${s.StationID}`)}
                                    onChange={(e) => handleToggleMappingAudit(`${s.StationOP}_${s.StationID}`, e.target.checked)}
                                    className="w-4 h-4 rounded border-neutral-300 dark:border-neutral-600 text-sky-600 focus:ring-sky-400 cursor-pointer"
                                    title="Mark this station as fully mapped"
                                  />
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <div className="flex items-center justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onOpenStructureTimeline(s.StationOP);
                                      }}
                                      title="Analyze DATA structure over time (before draining)"
                                      className="w-6 h-6 flex items-center justify-center rounded-lg text-neutral-400 hover:bg-violet-50 hover:text-violet-600 dark:hover:bg-violet-900/20 dark:hover:text-violet-400 transition-colors cursor-pointer"
                                    >
                                      <Layers className="w-3.5 h-3.5" />
                                    </button>
                                    {onRunParse && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          const op = parseInt(s.StationOP, 10);
                                          if (!isNaN(op)) onRunParse(op, s.StationID || s.StationOP);
                                        }}
                                        title="Run Parse SP for this station"
                                        className="w-6 h-6 flex items-center justify-center rounded-lg text-neutral-400 hover:bg-sky-50 hover:text-sky-600 dark:hover:bg-sky-900/20 dark:hover:text-sky-400 transition-colors cursor-pointer"
                                      >
                                        <Zap className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    {s.StationID && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setRecordPullTarget({ mode: 'setup', dbName, op: s.StationOP, stationId: s.StationID, cellName: s.CellName });
                                        }}
                                        title={recordPullTitle}
                                        aria-label={recordPullTitle}
                                        className={`relative w-6 h-6 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                                          recordPullJobs.length
                                            ? 'bg-sky-100 text-sky-700 hover:bg-sky-200 dark:bg-sky-900/40 dark:text-sky-300 dark:hover:bg-sky-900/60'
                                            : 'text-neutral-400 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-900/20 dark:hover:text-indigo-400'
                                        }`}
                                      >
                                        {recordPullJobs.length ? <Database className="w-3.5 h-3.5" /> : <Wand2 className="w-3.5 h-3.5" />}
                                        {recordPullRunning > 0 && <span className="absolute right-0 top-0 h-1.5 w-1.5 rounded-full bg-sky-600" aria-hidden="true" />}
                                      </button>
                                    )}
                                    <ChevronRight className="w-3.5 h-3.5 text-neutral-300 group-hover:text-sky-500 transition-colors inline-block" />
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    );
                  })()}
                </div>
              </div>
            </motion.div>
          )}

          {tab === 'mapping_config' && (
            <motion.div
              key="tab_config"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-5 max-w-6xl"
            >
              {/* Controls bar */}
              <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-4 flex gap-3 flex-wrap items-center">
                <select
                  value={selectedGroupId ?? ''}
                  onChange={e => setSelectedGroupId(e.target.value ? parseInt(e.target.value) : null)}
                  className="flex-1 min-w-48 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 px-3 py-2.5 focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 dark:focus:ring-blue-900/20 transition-all"
                >
                  <option value="">— Select a group —</option>
                  {groups.map(g => (
                    <option key={g.id} value={g.id}>
                      OP {g.OP} — {g.Description} ({g.AssemblyName}) · {g.Mapped_Columns} cols
                    </option>
                  ))}
                </select>
                <button
                  onClick={loadGroupsForTab3}
                  disabled={loadingGroups}
                  className="w-9 h-9 flex items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingGroups ? 'animate-spin' : ''}`} />
                </button>
                <button
                  onClick={loadMapping}
                  disabled={loadingMapping || selectedGroupId === null}
                  className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-[13px] font-semibold shadow-sm transition-all active:scale-95 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {loadingMapping ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
                  Load Mapping
                </button>
                {mappingRows.length > 0 && (
                  <button
                    onClick={exportCsv}
                    className="bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-lg px-4 py-2.5 text-[12px] font-medium transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Export CSV
                  </button>
                )}
                <button
                  onClick={() => setShowAddHeader(v => !v)}
                  disabled={selectedGroupId === null}
                  className="bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:hover:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 rounded-lg px-4 py-2.5 text-[12px] font-medium transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Header
                </button>
              </div>

              {/* Filter */}
              {mappingRows.length > 0 && (
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                  <input
                    type="text"
                    placeholder="Filter by header or display name…"
                    value={mappingFilter}
                    onChange={e => setMappingFilter(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 dark:focus:ring-blue-900/20 transition-all"
                  />
                </div>
              )}

              {showAddHeader && selectedGroupId !== null && (
                <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-4 space-y-3">
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    <input
                      type="text" placeholder="Header name (required)" value={newHeader.NAME_IN_HEADER}
                      onChange={e => setNewHeader(h => ({ ...h, NAME_IN_HEADER: e.target.value }))}
                      className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 px-3 py-2 focus:outline-none focus:border-blue-400"
                    />
                    <input
                      type="text" placeholder="Display name" value={newHeader.DISPLAY_NAME}
                      onChange={e => setNewHeader(h => ({ ...h, DISPLAY_NAME: e.target.value }))}
                      className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 px-3 py-2 focus:outline-none focus:border-blue-400"
                    />
                    <input
                      type="text" placeholder="Type" value={newHeader.TYPE}
                      onChange={e => setNewHeader(h => ({ ...h, TYPE: e.target.value }))}
                      className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 px-3 py-2 focus:outline-none focus:border-blue-400"
                    />
                    <input
                      type="text" placeholder="Multiplier" value={newHeader.Multiplier}
                      onChange={e => setNewHeader(h => ({ ...h, Multiplier: e.target.value }))}
                      className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 px-3 py-2 focus:outline-none focus:border-blue-400"
                    />
                    <input
                      type="text" placeholder="UOM code" value={newHeader.UOMCode}
                      onChange={e => setNewHeader(h => ({ ...h, UOMCode: e.target.value }))}
                      className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 px-3 py-2 focus:outline-none focus:border-blue-400"
                    />
                    <input
                      type="text" placeholder="Assembly name" value={newHeader.AssemblyName}
                      onChange={e => setNewHeader(h => ({ ...h, AssemblyName: e.target.value }))}
                      className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 px-3 py-2 focus:outline-none focus:border-blue-400"
                    />
                  </div>
                  <div className="flex items-center gap-4 text-[12px] text-neutral-600 dark:text-neutral-400">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={newHeader.FTC} onChange={e => setNewHeader(h => ({ ...h, FTC: e.target.checked }))} /> FTC
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={newHeader.FTQ_Error} onChange={e => setNewHeader(h => ({ ...h, FTQ_Error: e.target.checked }))} /> FTQ
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={newHeader.Report} onChange={e => setNewHeader(h => ({ ...h, Report: e.target.checked }))} /> Report
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={newHeader.Numeric} onChange={e => setNewHeader(h => ({ ...h, Numeric: e.target.checked }))} /> Numeric
                    </label>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => { setShowAddHeader(false); setNewHeader(EMPTY_NEW_HEADER); }}
                      className="px-4 py-2 text-[12px] font-medium text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleAddHeader}
                      disabled={execLoading['add_header']}
                      className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2 text-[13px] font-semibold shadow-sm transition-all active:scale-95 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {execLoading['add_header'] ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                      Add
                    </button>
                  </div>
                </div>
              )}

              {/* Mapping table */}
              {loadingMapping ? (
                <div className="flex items-center justify-center h-32">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                </div>
              ) : filteredMapping.length > 0 ? (
                <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full whitespace-nowrap">
                      <thead>
                        <tr className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800">
                          {['#', 'Header', 'Table Column', 'Display Name', 'Pos', 'TYPE', 'FTC', 'FTQ', 'Report', 'Num', 'Multi', 'Assembly', 'UOM'].map(h => (
                            <th key={h} className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {filteredMapping.map((r, i) => (
                          <tr key={r.ID} className="border-t border-neutral-100 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                            <td className="px-4 py-2.5 text-[12px] text-neutral-400 font-mono">{i + 1}</td>
                            <td className="px-4 py-2.5 font-mono text-[13px] font-semibold text-neutral-800 dark:text-neutral-100 max-w-xs truncate">{r.NAME_IN_HEADER}</td>
                            <td className="px-4 py-2.5 font-mono text-[12px] text-blue-600 dark:text-blue-400">{r.NAME_IN_TABLE}</td>
                            <td className="px-4 py-2.5 text-[12px] text-neutral-600 dark:text-neutral-400 max-w-xs truncate">{r.DISPLAY_NAME || '—'}</td>
                            <td className="px-4 py-2.5 text-[12px] text-neutral-500">{r.POSITION ?? '—'}</td>
                            <td className="px-4 py-2.5 text-[12px] text-neutral-500">{r.TYPE || '—'}</td>
                            <td className="px-4 py-2.5 text-center">{r.FTC ? <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 mx-auto" /> : <span className="text-neutral-300 dark:text-neutral-700">—</span>}</td>
                            <td className="px-4 py-2.5 text-center">{r.FTQ_Error ? <CheckCircle2 className="w-3.5 h-3.5 text-amber-500 mx-auto" /> : <span className="text-neutral-300 dark:text-neutral-700">—</span>}</td>
                            <td className="px-4 py-2.5 text-center">{r.Report ? <CheckCircle2 className="w-3.5 h-3.5 text-blue-500 mx-auto" /> : <span className="text-neutral-300 dark:text-neutral-700">—</span>}</td>
                            <td className="px-4 py-2.5 text-center">{r.Numeric ? <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 mx-auto" /> : <span className="text-neutral-300 dark:text-neutral-700">—</span>}</td>
                            <td className="px-4 py-2.5 text-[12px] text-neutral-500">{r.Multiplier ?? '—'}</td>
                            <td className="px-4 py-2.5 text-[12px] text-neutral-500 truncate max-w-24">{r.AssemblyName || '—'}</td>
                            <td className="px-4 py-2.5 text-[12px] text-neutral-500">{r.UOMCode || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="px-5 py-3 bg-neutral-50 dark:bg-neutral-800/50 border-t border-neutral-200 dark:border-neutral-800">
                    <span className="text-[11px] font-medium text-neutral-400">{filteredMapping.length} rows{mappingFilter ? ` (filtered from ${mappingRows.length})` : ''}</span>
                  </div>
                </div>
              ) : selectedGroupId !== null && !loadingMapping ? (
                <div className="flex flex-col items-center justify-center h-32 gap-2 text-neutral-400 dark:text-neutral-600">
                  <FileText className="w-8 h-8 opacity-40" />
                  <p className="text-[12px] font-medium">No mapping found. Click Load Mapping.</p>
                </div>
              ) : null}
            </motion.div>
          )}

          {tab === 'job_monitor' && (
            <motion.div
              key="tab_job_monitor"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-5"
            >
              {/* Header */}
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-black tracking-tight text-neutral-900 dark:text-neutral-100">
                    {jobName || `${dbName.replace(/_/g, ' ')} — Parse Results`}
                  </h2>
                  <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">SQL Server Agent Job · Every 1 minute</p>
                </div>
                <div className="flex items-center gap-2">
                  {jobExists === false && (
                    <button
                      onClick={() => setShowCreateJobWizard(true)}
                      className="flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      Create Job
                    </button>
                  )}
                  <button
                    onClick={() => setShowGlosario(g => !g)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[12px] font-bold transition-all active:scale-95 shadow-md cursor-pointer"
                  >
                    <Database className="w-3.5 h-3.5" />
                    Glossary
                  </button>
                  <button
                    onClick={checkJob}
                    disabled={loadingJob || jobExists === null}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B192C] hover:bg-slate-800 text-white text-[12px] font-semibold transition-all active:scale-95 shadow-md cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${(loadingJob || jobExists === null) ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
              </div>

              {jobExists && <ParseJobProgressPanel progress={jobReading?.progress ?? null} error={jobReading?.error ?? null} />}

              {jobExists === null ? (
                <div className="flex items-center justify-center h-32">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                </div>
              ) : jobExists === false ? (
                <div className="flex flex-col items-center justify-center h-56 gap-4 text-neutral-400 dark:text-neutral-600">
                  <div className="w-16 h-16 rounded-2xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center">
                    <Settings className="w-8 h-8 opacity-40" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-semibold text-neutral-500 dark:text-neutral-400">No job configured</p>
                    <p className="text-[11px] text-neutral-400 dark:text-neutral-600 mt-1">
                      No SQL Server Agent Job was found for <span className="font-mono font-semibold">{dbName}</span>.
                    </p>
                  </div>
                  <button
                    onClick={() => setShowCreateJobWizard(true)}
                    className="flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Create Job for {dbName}
                  </button>
                </div>
              ) : loadingJob ? (
                <div className="flex items-center justify-center h-32">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                </div>
              ) : !lastJobRun ? (
                <div className="flex flex-col items-center justify-center h-40 gap-3 text-neutral-400 dark:text-neutral-600">
                  <Activity className="w-8 h-8 opacity-40" />
                  <p className="text-[12px] font-medium">No data. Load records.</p>
                </div>
              ) : (() => {
                const last50 = jobHistory.slice(0, 50);
                const successRate = Math.round((last50.filter(r => r.run_status === 1).length / last50.length) * 100);
                const srAccent: KpiAccent = successRate >= 90 ? 'emerald' : successRate >= 70 ? 'amber' : 'rose';

                return (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <KpiCard label="Last Run"       value={lastJobRun.run_datetime.slice(11, 19)}  sub={lastJobRun.run_datetime.slice(0, 10)}          icon={<Clock className="w-4 h-4" />}        accent="sky" />
                    <KpiCard label="Last Duration"  value={formatJobDuration(lastJobRun.duration_seconds)} sub="most recent execution"                icon={<Timer className="w-4 h-4" />}        accent="slate" />
                    <KpiCard label="Success Rate"   value={`${successRate}%`}                sub="last 50 executions"                      icon={<CheckCircle2 className="w-4 h-4" />} accent={srAccent} />
                    <KpiCard label="Procesados"    value={lastJobRun.counts?.processed_count.toLocaleString('es-MX') ?? '—'} sub="última ejecución" icon={<Database className="w-4 h-4" />} accent="slate" />
                  </div>
                );
              })()}

              <div className="flex flex-col gap-4 items-stretch xl:flex-row">
                <div className="flex-[3] flex flex-col gap-4 min-w-0">
                  {lastJobRun && (() => {
                    const pts = [...jobHistory].reverse().slice(-jobChartRange);

                    // Per-step series for chart
                    const STEP_PALETTE = [
                      { line0: '#22d3ee', line1: '#0d9488', area: '#2dd4bf' },   // teal/cyan — original
                      { line0: '#0091FF', line1: '#0284C7', area: '#0284C7' },   // electric blue
                      { line0: '#FBBF24', line1: '#d97706', area: '#FBBF24' },   // amber fallback
                    ];
                    const stepGroups = jobStepHistory.reduce<Record<string, JobStepHistoryRecord[]>>((acc, r) => {
                      (acc[r.step_name] ??= []).push(r);
                      return acc;
                    }, {});
                    const stepSeries = (Object.entries(stepGroups) as [string, JobStepHistoryRecord[]][]).map(([name, records], idx) => ({
                      name,
                      palette: STEP_PALETTE[idx] ?? STEP_PALETTE[0],
                      pts: [...records].reverse().slice(-jobChartRange),
                    })).filter(s => s.pts.length > 0);

                    const W = 680, H = 200;
                    const mL = 48, mB = 36, mT = 12, mR = 16;
                    const cW = W - mL - mR, cH = H - mT - mB;
                    const refPts = stepSeries[0]?.pts ?? pts;
                    const allVals = stepSeries.flatMap(s => s.pts.map(p => p.duration_seconds));
                    const yMax = Math.max(...(allVals.length ? allVals : pts.map(p => p.duration_seconds)), 10);
                    const toX = (i: number, len: number) => mL + (i / Math.max(len - 1, 1)) * cW;
                    const toY = (v: number) => mT + cH - (v / yMax) * cH;
                    const smooth = (ps: { x: number; y: number }[]) => {
                      if (ps.length < 2) return '';
                      let d = `M ${ps[0].x} ${ps[0].y}`;
                      for (let i = 1; i < ps.length; i++) {
                        const p0 = ps[i - 2] ?? ps[0];
                        const p1 = ps[i - 1];
                        const p2 = ps[i];
                        const p3 = ps[Math.min(i + 1, ps.length - 1)];
                        const cp1x = p1.x + (p2.x - p0.x) / 6;
                        const cp1y = p1.y + (p2.y - p0.y) / 6;
                        const cp2x = p2.x - (p3.x - p1.x) / 6;
                        const cp2y = p2.y - (p3.y - p1.y) / 6;
                        d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
                      }
                      return d;
                    };
                    const ySteps = 5;
                    const yTicks = Array.from({ length: ySteps + 1 }, (_, i) => Math.round((yMax / ySteps) * i));
                    const xLabelStep = Math.max(1, Math.ceil(refPts.length / 8));
                    const xLabels = refPts.map((p, i) => i % xLabelStep === 0 || i === refPts.length - 1 ? { i, label: p.run_datetime.slice(11, 16), len: refPts.length } : null).filter(Boolean) as { i: number; label: string; len: number }[];

                    const avgDur = pts.reduce((s, p) => s + p.duration_seconds, 0) / Math.max(pts.length, 1);
                    const trendPct = avgDur > 0 ? Math.round(((lastJobRun.duration_seconds - avgDur) / avgDur) * 100) : 0;
                    const trendDown = trendPct <= 0;

                    const dateFrom = pts[0]?.run_datetime.slice(0, 16).replace('T', ' ') ?? '';
                    const dateTo = pts[pts.length - 1]?.run_datetime.slice(0, 16).replace('T', ' ') ?? '';

                    return (
                      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-5">
                        {/* Chart header */}
                        <div className="flex items-start justify-between mb-1">
                          <div>
                            <p className="text-sm font-black tracking-tight text-neutral-900 dark:text-neutral-100">Job Duration</p>
                            <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">Per-minute execution trend</p>
                          </div>
                          <div className="flex items-center gap-2">
                            {/* Range pills */}
                            <div className="flex items-center gap-1">
                              {([60, 100, 200] as const).map(r => (
                                <button
                                  key={r}
                                  onClick={() => setJobChartRange(r)}
                                  className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                                    jobChartRange === r
                                      ? 'bg-sky-600 text-white'
                                      : 'text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300'
                                  }`}
                                >
                                  {r}
                                </button>
                              ))}
                            </div>
                            {/* Date range */}
                            <span className="flex items-center gap-1.5 text-[10px] text-neutral-400 dark:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-lg px-2 py-1 whitespace-nowrap">
                              <Clock className="w-3 h-3 shrink-0" />
                              {dateFrom} — {dateTo}
                            </span>
                          </div>
                        </div>
                        {/* Big value + trend */}
                        <div className="flex items-baseline gap-2 mb-3">
                          <span className="text-4xl font-black tracking-tight text-neutral-900 dark:text-neutral-100">{formatJobDuration(Math.round(avgDur))}</span>
                          <span className={`flex items-center gap-0.5 text-[12px] font-bold ${trendDown ? 'text-emerald-500' : 'text-rose-500'}`}>
                            <span>{trendDown ? '↘' : '↗'}</span>
                            <span>{trendDown ? '' : '+'}{trendPct}%</span>
                          </span>
                          <span className="text-[11px] text-neutral-400 dark:text-neutral-500">promedio</span>
                        </div>
                        {/* SVG chart */}
                        <svg
                          ref={jobChartSvgRef}
                          width="100%"
                          viewBox={`0 0 ${W} ${H}`}
                          className="overflow-visible cursor-crosshair"
                          onMouseLeave={() => setJobChartHoverIdx(null)}
                          onMouseMove={(e) => {
                            const svg = jobChartSvgRef.current;
                            if (!svg) return;
                            const rect = svg.getBoundingClientRect();
                            const viewX = ((e.clientX - rect.left) / rect.width) * W;
                            const len = refPts.length;
                            if (len < 2) return;
                            const idx = Math.round(((viewX - mL) / cW) * (len - 1));
                            setJobChartHoverIdx(Math.max(0, Math.min(len - 1, idx)));
                          }}
                        >
                          <defs>
                            {stepSeries.map((series, idx) => (
                              <g key={series.name}>
                                <linearGradient id={`stepArea${idx}`} x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="0%" stopColor={series.palette.area} stopOpacity="0.28" />
                                  <stop offset="100%" stopColor={series.palette.area} stopOpacity="0.02" />
                                </linearGradient>
                                <linearGradient id={`stepLine${idx}`} x1={mL} y1="0" x2={W - mR} y2="0" gradientUnits="userSpaceOnUse">
                                  <stop offset="0%" stopColor={series.palette.line0} />
                                  <stop offset="100%" stopColor={series.palette.line1} />
                                </linearGradient>
                              </g>
                            ))}
                          </defs>
                          {yTicks.map(v => (
                            <g key={v}>
                              <line x1={mL} x2={W - mR} y1={toY(v)} y2={toY(v)} stroke="currentColor" strokeOpacity="0.06" strokeWidth="0.5" className="text-neutral-500" />
                              <text x={mL - 5} y={toY(v) + 3.5} textAnchor="end" fontSize="7.5" className="fill-neutral-400 dark:fill-neutral-500">{v}</text>
                            </g>
                          ))}
                          {/* Area fills first so lines render on top */}
                          {stepSeries.map((series, idx) => {
                            const coords = series.pts.map((p, i) => ({ x: toX(i, series.pts.length), y: toY(p.duration_seconds) }));
                            const lp = smooth(coords);
                            const ap = coords.length > 0
                              ? lp + ` L ${coords[coords.length - 1].x} ${mT + cH} L ${coords[0].x} ${mT + cH} Z`
                              : '';
                            return <path key={`area-${series.name}`} d={ap} fill={`url(#stepArea${idx})`} />;
                          })}
                          {/* Lines on top */}
                          {stepSeries.map((series, idx) => {
                            const coords = series.pts.map((p, i) => ({ x: toX(i, series.pts.length), y: toY(p.duration_seconds) }));
                            return (
                              <path
                                key={`line-${series.name}`}
                                d={smooth(coords)}
                                fill="none"
                                stroke={`url(#stepLine${idx})`}
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            );
                          })}
                          <line x1={mL} x2={W - mR} y1={mT + cH} y2={mT + cH} stroke="currentColor" strokeOpacity="0.10" strokeWidth="0.5" className="text-neutral-500" />
                          {xLabels.map(({ i, label, len }) => (
                            <text key={i} x={toX(i, len)} y={mT + cH + 16} textAnchor="middle" fontSize="7.5" className="fill-sky-500">{label}</text>
                          ))}
                          <text x={W / 2} y={H - 1} textAnchor="middle" fontSize="7.5" className="fill-neutral-400 dark:fill-neutral-500">Hora</text>
                          {/* Hover crosshair + tooltip */}
                          {jobChartHoverIdx !== null && (() => {
                            const hIdx = jobChartHoverIdx;
                            const hX = toX(hIdx, refPts.length);
                            const seriesData = stepSeries.map(s => {
                              if (hIdx >= s.pts.length) return null;
                              const pt = s.pts[hIdx];
                              return { name: s.name, val: pt.duration_seconds, color: s.palette.line1, cx: toX(hIdx, s.pts.length), cy: toY(pt.duration_seconds) };
                            }).filter(Boolean) as { name: string; val: number; color: string; cx: number; cy: number }[];
                            if (seriesData.length === 0 && pts[hIdx]) {
                              seriesData.push({ name: 'Duration', val: pts[hIdx].duration_seconds, color: '#0284C7', cx: hX, cy: toY(pts[hIdx].duration_seconds) });
                            }
                            const hPt = refPts[hIdx];
                            const timeLabel = hPt ? hPt.run_datetime.slice(11, 16) : '';
                            const lineH = 14;
                            const boxW = 155;
                            const boxH = 16 + seriesData.length * lineH + 4;
                            const flip = hX + boxW + 14 > W - mR;
                            const bx = flip ? hX - boxW - 10 : hX + 10;
                            const by = mT + 4;
                            return (
                              <g pointerEvents="none">
                                <line x1={hX} x2={hX} y1={mT} y2={mT + cH}
                                      stroke="#0284C7" strokeWidth="1" strokeDasharray="4 2" strokeOpacity="0.6" />
                                {seriesData.map(s => (
                                  <circle key={s.name} cx={s.cx} cy={s.cy} r="3.5"
                                          fill={s.color} stroke="white" strokeWidth="1.5" />
                                ))}
                                <rect x={bx} y={by} width={boxW} height={boxH} rx="6" ry="6" fill="#0B192C" opacity="0.96" />
                                <text x={bx + 9} y={by + 12} fontSize="8" fontWeight="bold" fill="#94A3B8">{timeLabel}</text>
                                {seriesData.map((s, i) => (
                                  <g key={s.name}>
                                    <circle cx={bx + 13} cy={by + 16 + (i + 1) * lineH - 3} r="2.5" fill={s.color} />
                                    <text x={bx + 20} y={by + 16 + (i + 1) * lineH} fontSize="8.5" fill="white">{`${s.name}: ${s.val}s`}</text>
                                  </g>
                                ))}
                              </g>
                            );
                          })()}
                        </svg>
                        {/* Legend */}
                        {stepSeries.length > 0 && (
                          <div className="flex items-center gap-3 mt-2 flex-wrap">
                            {stepSeries.map(series => (
                              <span key={series.name} className="flex items-center gap-1.5 text-[10px] font-bold text-neutral-500 dark:text-neutral-400">
                                <span className="w-3 h-1.5 rounded-full inline-block" style={{ background: `linear-gradient(90deg, ${series.palette.line0}, ${series.palette.line1})` }} />
                                {series.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <section aria-labelledby="trace-audit-index-fragmentation" className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                    <div className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
                      <div>
                        <h3 id="trace-audit-index-fragmentation" className="text-[11px] font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">Index Fragmentation</h3>
                        <p className="text-[10px] text-neutral-400 dark:text-neutral-600 mt-0.5">{dbName}</p>
                      </div>
                      <button
                        onClick={loadIndexFrag}
                        disabled={loadingFrag}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold transition-all active:scale-95 cursor-pointer disabled:opacity-60 shadow-sm"
                      >
                        <RefreshCw className={`w-3 h-3 ${loadingFrag ? 'animate-spin' : ''}`} />
                        Refresh
                      </button>
                    </div>
                    {loadingFrag ? (
                      <div className="flex items-center justify-center h-16">
                        <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                      </div>
                    ) : currentIndexFrag?.error ? (
                      <p role="alert" className="px-4 py-3 text-[12px] text-rose-600 dark:text-rose-400">
                        {currentIndexFrag.error}
                      </p>
                    ) : indexFrag.length === 0 ? (
                      <div className="flex items-center justify-center h-12 text-[12px] text-neutral-400 dark:text-neutral-600 gap-2">
                        <Table2 className="w-4 h-4 opacity-40" />
                        No data — press Refresh
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-[11px]">
                          <thead className="bg-neutral-50 dark:bg-neutral-800/60">
                            <tr className="border-b border-neutral-100 dark:border-neutral-800">
                              <th className="text-left px-3 py-2 font-bold text-[10px] uppercase tracking-widest text-neutral-400">Table</th>
                              <th className="text-left px-3 py-2 font-bold text-[10px] uppercase tracking-widest text-neutral-400">Index</th>
                              <th className="text-left px-2 py-2 font-bold text-[10px] uppercase tracking-widest text-neutral-400">Type</th>
                              <th className="text-right px-3 py-2 font-bold text-[10px] uppercase tracking-widest text-neutral-400">Frag %</th>
                              <th className="text-right px-3 py-2 font-bold text-[10px] uppercase tracking-widest text-neutral-400">Pages</th>
                              <th className="px-2 py-2" />
                              <th className="text-center px-3 py-2 font-bold text-[10px] uppercase tracking-widest text-neutral-400">Auto Job</th>
                            </tr>
                          </thead>
                          <tbody>
                            {indexFrag.map((r, i) => {
                              const pct = r.frag_pct;
                              const rbKey = `${r.tabla}::${r.indice}`;
                              const hasJob = agentJobNames.has(indexJobName(r.tabla, r.indice));
                              const isRebuilding = rebuilding.has(rbKey);
                              const isReorganizing = reorganizing.has(rbKey);
                              const anyBusy = rebuilding.size > 0 || reorganizing.size > 0;
                              const fragColor = pct >= 30
                                ? 'text-rose-600 dark:text-rose-400'
                                : pct >= 10
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400';
                              const fragBg = pct >= 30
                                ? 'bg-rose-500'
                                : pct >= 10
                                ? 'bg-amber-400'
                                : 'bg-emerald-400';
                              return (
                                <tr key={i} className="border-b border-neutral-50 dark:border-neutral-800/60 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors">
                                  <td className="px-3 py-1.5 font-mono text-[10px] text-neutral-700 dark:text-neutral-300 whitespace-nowrap">{r.tabla}</td>
                                  <td className="px-3 py-1.5 text-neutral-500 dark:text-neutral-400 text-[10px] max-w-[200px] truncate" title={r.indice}>{r.indice}</td>
                                  <td className="px-2 py-1.5 text-neutral-400 dark:text-neutral-500 text-[10px] uppercase">{r.tipo}</td>
                                  <td className="px-3 py-1.5 text-right">
                                    <span className={`font-mono font-bold text-[10px] ${fragColor}`}>{pct.toFixed(1)}%</span>
                                    <div className="mt-0.5 h-1 w-12 bg-neutral-100 dark:bg-neutral-800 rounded-full ml-auto overflow-hidden">
                                      <div className={`h-full rounded-full ${fragBg}`} style={{ width: `${Math.min(pct, 100)}%` }} />
                                    </div>
                                  </td>
                                  <td className="px-3 py-1.5 text-right font-mono text-[10px] text-neutral-500 dark:text-neutral-400">{r.page_count.toLocaleString()}</td>
                                  <td className="px-2 py-1.5">
                                    <div className="flex items-center justify-end gap-1">
                                      <button
                                        onClick={() => setReorganizeConfirm({ tabla: r.tabla, indice: r.indice })}
                                        disabled={anyBusy}
                                        title="Reorganize index"
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white hover:bg-sky-50 border border-slate-200 dark:bg-slate-800 dark:hover:bg-sky-900/30 dark:border-slate-700 text-sky-500 dark:text-sky-400 text-[10px] font-semibold transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-sm"
                                      >
                                        {isReorganizing
                                          ? <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                          : <ArrowUpDown className="w-2.5 h-2.5" />
                                        }
                                        {isReorganizing ? 'Reorg…' : 'Reorg'}
                                      </button>
                                      <button
                                        onClick={() => setRebuildConfirm({ tabla: r.tabla, indice: r.indice })}
                                        disabled={anyBusy}
                                        title="Rebuild index"
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 text-slate-400 dark:text-slate-400 text-[10px] font-semibold transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-sm"
                                      >
                                        {isRebuilding
                                          ? <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                          : <RefreshCw className="w-2.5 h-2.5" />
                                        }
                                        {isRebuilding ? 'Rebuild…' : 'Rebuild'}
                                      </button>
                                    </div>
                                  </td>
                                  <td className="px-3 py-1.5 text-center">
                                    {hasJob ? (
                                      <span title="Scheduled job created" className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-900/30 mx-auto">
                                        <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                      </span>
                                    ) : (
                                      <button
                                        onClick={() => { setIndexJobTime('00:00'); setIndexJobModal({ tabla: r.tabla, indice: r.indice }); }}
                                        title="Schedule recurring maintenance job"
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white hover:bg-indigo-50 border border-slate-200 dark:bg-slate-800 dark:hover:bg-indigo-900/30 dark:border-slate-700 text-indigo-500 dark:text-indigo-400 text-[10px] font-semibold transition-all active:scale-95 cursor-pointer shadow-sm"
                                      >
                                        <Clock className="w-2.5 h-2.5" />
                                        Create Job
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </div>

                {lastJobRun && (
                  <div className="flex-[2] min-w-0 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden flex flex-col">
                    <div className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
                      <p className="text-xs font-bold text-neutral-700 dark:text-neutral-300">Historial de ejecuciones</p>
                    </div>
                    <div className="max-h-[32rem] overflow-auto flex-1">
                      <table className="w-full text-[11px]">
                        <thead className="sticky top-0 bg-white dark:bg-neutral-900 z-10">
                          <tr className="border-b border-neutral-100 dark:border-neutral-800">
                            <th className="text-left px-4 py-2 font-bold text-[10px] uppercase tracking-widest text-neutral-400">Hora</th>
                            <th className="text-left px-2 py-2 font-bold text-[10px] uppercase tracking-widest text-neutral-400">St.</th>
                            <th className="text-left px-2 py-2 font-bold text-[10px] uppercase tracking-widest text-neutral-400">Dur.</th>
                            <th scope="col" className="px-2 py-2 text-right font-bold text-[10px] text-neutral-600 dark:text-neutral-400">Procesados</th>
                            <th scope="col" className="px-2 py-2 text-right font-bold text-[10px] text-neutral-600 dark:text-neutral-400">Con error</th>
                            <th scope="col" className="px-2 py-2 text-right font-bold text-[10px] text-neutral-600 dark:text-neutral-400">Pendientes</th>
                          </tr>
                        </thead>
                        <tbody>
                          {jobHistory.map(r => (
                            <tr key={r.instance_id} className="border-b border-neutral-50 dark:border-neutral-800/60 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors">
                              <td className="px-4 py-2 font-mono text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                                {r.run_datetime.slice(0, 16).replace('T', ' ')}
                                {r.counts?.finished === false && <span className="block text-xs text-amber-700 dark:text-amber-300">Avance parcial</span>}
                              </td>
                              <td className="px-2 py-2">
                                {r.run_status === 1
                                  ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                  : <XCircle className="w-3.5 h-3.5 text-rose-500" />
                                }
                              </td>
                              <td className="px-2 py-2 font-mono text-neutral-700 dark:text-neutral-300">{formatJobDuration(r.duration_seconds)}</td>
                              <td className="px-2 py-2 text-right tabular-nums">{r.counts?.processed_count.toLocaleString('es-MX') ?? '—'}</td>
                              <td className="px-2 py-2 text-right tabular-nums">{r.counts?.error_count.toLocaleString('es-MX') ?? '—'}</td>
                              <td className="px-2 py-2 text-right tabular-nums">{r.counts?.pending_count.toLocaleString('es-MX') ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Reorganize confirm modal */}
              <AnimatePresence>
                {reorganizeConfirm && (
                  <motion.div
                    key="reorganize-confirm-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
                    onClick={() => setReorganizeConfirm(null)}
                  >
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: 10 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: 10 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 22 }}
                      className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-2xl w-full max-w-lg mx-4 overflow-hidden"
                      onClick={e => e.stopPropagation()}
                    >
                      <div className="px-6 py-4 border-b border-neutral-100 dark:border-neutral-800 flex items-center gap-3">
                        <div className="p-2 rounded-xl bg-sky-100 dark:bg-sky-900/30">
                          <ArrowUpDown className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                        </div>
                        <div>
                          <p className="text-sm font-black tracking-tight text-neutral-900 dark:text-neutral-100">Reorganize index</p>
                          <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">Online operation — does not lock the table while it runs.</p>
                        </div>
                      </div>
                      <div className="px-6 py-4">
                        <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-sm">
                          <div className="flex items-center gap-2.5 px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800">
                            <div className="flex gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-[#ff5f57]" />
                              <span className="w-2 h-2 rounded-full bg-[#febc2e]" />
                              <span className="w-2 h-2 rounded-full bg-[#28c840]" />
                            </div>
                            <div className="w-px h-3 bg-slate-300 dark:bg-slate-600" />
                            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">ALTER INDEX · REORGANIZE</span>
                          </div>
                          <pre className="bg-[#1e293b] dark:bg-[#0f172a] px-4 py-3 text-[11px] font-mono text-slate-100 whitespace-pre overflow-x-auto">
{`ALTER INDEX [${reorganizeConfirm.indice}]
  ON [dbo].[${reorganizeConfirm.tabla}]
  REORGANIZE`}
                          </pre>
                        </div>
                      </div>
                      <div className="px-6 py-4 border-t border-neutral-100 dark:border-neutral-800 flex justify-end gap-2">
                        <button
                          onClick={() => setReorganizeConfirm(null)}
                          className="px-4 py-2 rounded-xl text-[12px] font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-all cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => executeReorganize(reorganizeConfirm.tabla, reorganizeConfirm.indice)}
                          className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[12px] font-bold transition-all active:scale-95 shadow-md cursor-pointer"
                        >
                          <ArrowUpDown className="w-3.5 h-3.5" />
                          Run Reorganize
                        </button>
                      </div>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Rebuild confirm modal */}
              <AnimatePresence>
                {rebuildConfirm && (
                  <motion.div
                    key="rebuild-confirm-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
                    onClick={() => setRebuildConfirm(null)}
                  >
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: 10 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: 10 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 22 }}
                      className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-2xl w-full max-w-lg mx-4 overflow-hidden"
                      onClick={e => e.stopPropagation()}
                    >
                      <div className="px-6 py-4 border-b border-neutral-100 dark:border-neutral-800 flex items-center gap-3">
                        <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-900/30">
                          <RefreshCw className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        </div>
                        <div>
                          <p className="text-sm font-black tracking-tight text-neutral-900 dark:text-neutral-100">Rebuild index</p>
                          <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">This operation can take several minutes on large tables.</p>
                        </div>
                      </div>
                      <div className="px-6 py-4">
                        {/* SqlBox-style preview */}
                        <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-sm">
                          <div className="flex items-center gap-2.5 px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800">
                            <div className="flex gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-[#ff5f57]" />
                              <span className="w-2 h-2 rounded-full bg-[#febc2e]" />
                              <span className="w-2 h-2 rounded-full bg-[#28c840]" />
                            </div>
                            <div className="w-px h-3 bg-slate-300 dark:bg-slate-600" />
                            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">ALTER INDEX · REBUILD</span>
                          </div>
                          <pre className="bg-[#1e293b] dark:bg-[#0f172a] px-4 py-3 text-[11px] font-mono text-slate-100 whitespace-pre overflow-x-auto">
{`ALTER INDEX [${rebuildConfirm.indice}]
  ON [dbo].[${rebuildConfirm.tabla}]
  REBUILD WITH (FILLFACTOR=90)`}
                          </pre>
                        </div>
                      </div>
                      <div className="px-6 py-4 border-t border-neutral-100 dark:border-neutral-800 flex justify-end gap-2">
                        <button
                          onClick={() => setRebuildConfirm(null)}
                          className="px-4 py-2 rounded-xl text-[12px] font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-all cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => executeRebuild(rebuildConfirm.tabla, rebuildConfirm.indice)}
                          className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0B192C] hover:bg-slate-800 text-white text-[12px] font-bold transition-all active:scale-95 shadow-md cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Run Rebuild
                        </button>
                      </div>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Create index maintenance job modal */}
              <AnimatePresence>
                {indexJobModal && (
                  <motion.div
                    key="index-job-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
                    onClick={() => !creatingIndexJob && setIndexJobModal(null)}
                  >
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: 10 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: 10 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 22 }}
                      className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-2xl w-full max-w-md mx-4 overflow-hidden"
                      onClick={e => e.stopPropagation()}
                    >
                      <div className="px-6 py-4 border-b border-neutral-100 dark:border-neutral-800 flex items-center gap-3">
                        <div className="p-2 rounded-xl bg-indigo-100 dark:bg-indigo-900/30">
                          <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        </div>
                        <div>
                          <p className="text-sm font-black tracking-tight text-neutral-900 dark:text-neutral-100">Schedule maintenance job</p>
                          <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5 font-mono truncate">
                            {indexJobModal.tabla}.{indexJobModal.indice}
                          </p>
                        </div>
                      </div>
                      <div className="px-6 py-5 space-y-4">
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
                          Creates a daily SQL Server Agent job that checks this index's fragmentation at the chosen time and runs <span className="font-semibold">REBUILD</span> (≥50%) or <span className="font-semibold">REORGANIZE</span> (≥30%) automatically.
                        </p>
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
                            Run time
                          </label>
                          <input
                            type="time"
                            value={indexJobTime}
                            onChange={e => setIndexJobTime(e.target.value)}
                            disabled={creatingIndexJob}
                            className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3.5 py-2.5 text-xs font-semibold text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all disabled:opacity-60"
                          />
                        </div>
                      </div>
                      <div className="px-6 py-4 border-t border-neutral-100 dark:border-neutral-800 flex justify-end gap-2">
                        <button
                          onClick={() => setIndexJobModal(null)}
                          disabled={creatingIndexJob}
                          className="px-4 py-2 rounded-xl text-[12px] font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={createIndexJob}
                          disabled={creatingIndexJob}
                          className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[12px] font-bold transition-all active:scale-95 shadow-md cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          {creatingIndexJob
                            ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            : <Clock className="w-3.5 h-3.5" />
                          }
                          {creatingIndexJob ? 'Creating…' : 'Create Job'}
                        </button>
                      </div>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Glosario panel */}
              <AnimatePresence>
                {showGlosario && (
                  <motion.div
                    key="glosario"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 12 }}
                    className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden"
                  >
                    <div className="px-5 py-3 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
                      <div>
                        <p className="text-sm font-black tracking-tight text-neutral-900 dark:text-neutral-100">Table Glossary</p>
                        <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">Role of each table in the _TA_PARSE_RESULT_NHC SP</p>
                      </div>
                      <button onClick={() => setShowGlosario(false)} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer">
                        <XCircle className="w-4 h-4 text-neutral-400" />
                      </button>
                    </div>
                    <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                      {TABLA_GLOSARIO.map(entry => (
                        <div key={entry.tabla} className="px-5 py-3.5 grid grid-cols-1 sm:grid-cols-[180px_80px_1fr] gap-4 items-start hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors">
                          <div>
                            <p className="font-mono text-[11px] font-bold text-sky-600 dark:text-sky-400">{entry.tabla}</p>
                            <p className="text-[10px] text-neutral-400 mt-0.5 uppercase tracking-wide">{entry.schema}</p>
                          </div>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide self-start ${entry.opBadge}`}>
                            {entry.op}
                          </span>
                          <p className="text-[11px] text-neutral-600 dark:text-neutral-300 leading-relaxed">{entry.desc}</p>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <CreateJobWizardModal
        open={showCreateJobWizard}
        dbName={dbName}
        jobName={jobName || `${dbName.replace(/_/g, ' ')} - Parse Results`}
        onClose={() => setShowCreateJobWizard(false)}
        onCreated={() => {
          setShowCreateJobWizard(false);
          setJobStatus({ database: dbName, exists: true, name: jobName });
          loadJobHistory();
        }}
        onToast={onToast}
      />
      <AnimatePresence>
        {recordPullTarget?.mode === 'setup' && recordPullTarget.dbName === dbName && (
          <IndividualRecordPullWizardModal
            dbName={recordPullTarget.dbName}
            stationOp={recordPullTarget.op}
            stationId={recordPullTarget.stationId}
            cellName={recordPullTarget.cellName}
            onClose={() => setRecordPullTarget(null)}
            onSuccess={refreshIndividualRecordPullJobs}
            onJobUpdated={job => updateIndividualRecordPullJob(recordPullTarget.stationId, job)}
            onEditJob={job => setRecordPullTarget({ ...recordPullTarget, mode: 'edit', job })}
            onConfirmSql={onConfirmSql}
            onToast={onToast}
          />
        )}
        {recordPullTarget?.mode === 'edit' && recordPullTarget.dbName === dbName && (
          <IndividualRecordPullJobEditModal
            dbName={recordPullTarget.dbName}
            stationId={recordPullTarget.stationId}
            job={recordPullTarget.job}
            onUpdated={job => updateIndividualRecordPullJob(recordPullTarget.stationId, job)}
            onClose={() => {
              refreshIndividualRecordPullJobs();
              setRecordPullTarget({ ...recordPullTarget, mode: 'setup' });
            }}
            onToast={onToast}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Analysis Panel ────────────────────────────────────────────────────────────

// ── Troubleshooting Guide ─────────────────────────────────────────────────────

const ACTION_ICONS: Record<string, ReactNode> = {
  navigate_audit:   <AlertCircle className="w-3.5 h-3.5" />,
  navigate_mapping: <Settings2 className="w-3.5 h-3.5" />,
  run_sql:          <Zap className="w-3.5 h-3.5" />,
  external_link:    <ArrowUpRight className="w-3.5 h-3.5" />,
};

function TroubleshootingGuide({ entry }: { entry: TraceErrorEntry }) {
  return (
    <div className="rounded-2xl border border-blue-100 dark:border-blue-900/40 bg-blue-50/60 dark:bg-blue-950/20 overflow-hidden">
      <div className="flex items-center gap-3 px-5 py-3.5 border-b border-blue-100 dark:border-blue-900/40">
        <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
          <FileText className="w-3.5 h-3.5 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-blue-900 dark:text-blue-200 leading-tight">Troubleshooting Guide</p>
          <p className="text-[11px] text-blue-500 dark:text-blue-400 leading-tight">{entry.messageTemplate}</p>
        </div>
        <span className="shrink-0 px-2.5 py-1 rounded-full bg-blue-100 dark:bg-blue-900/50 text-[10px] font-bold text-blue-600 dark:text-blue-300 uppercase tracking-wide">
          {CATEGORY_LABELS[entry.category]}
        </span>
      </div>
      {entry.troubleshooting.length > 0 ? (
        <div className="divide-y divide-blue-100 dark:divide-blue-900/30">
          {entry.troubleshooting.map((step, i) => (
            <div key={step.id} className="flex gap-3 px-5 py-4">
              <div className="w-5 h-5 rounded-full bg-blue-200 dark:bg-blue-800 flex items-center justify-center shrink-0 mt-0.5">
                <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300">{i + 1}</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <p className="text-[12px] font-semibold text-blue-900 dark:text-blue-200 leading-tight">{step.label}</p>
                  {step.action && (
                    <span className="flex items-center gap-1 text-[10px] font-medium text-blue-400 dark:text-blue-500">
                      {ACTION_ICONS[step.action]}
                      {step.action.replace('_', ' ')}
                    </span>
                  )}
                </div>
                <p className="text-[12px] text-blue-700 dark:text-blue-400 leading-relaxed">{step.description}</p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="px-5 py-4">
          <p className="text-[12px] text-blue-500 dark:text-blue-500 italic">No troubleshooting steps defined yet for this error code.</p>
        </div>
      )}
    </div>
  );
}

// ── Analysis Panel ────────────────────────────────────────────────────────────

function AnalysisPanel({
  code, analysis, onUpdateEditRow, onUpdateFixEdit,
  onExecInsert, onExecReset, onExecFix,
  onStopInsert, onStopReset, onStopFix,
  insertLoading, resetLoading, fixLoading,
  onInsertSqlChange, onResetSqlChange, onEdit, recordId,
}: {
  code: number;
  analysis: AnalysisState;
  recordId?: number | string;
  onUpdateEditRow: (code: number, idx: number, field: keyof EditableMapRow, val: string | boolean) => void;
  onUpdateFixEdit: (code: number, pos: number, field: 'delete' | 'newHeader', val: boolean | string) => void;
  onExecInsert: () => void;
  onExecReset: () => void;
  onExecFix: () => void;
  onStopInsert?: () => void;
  onStopReset?: () => void;
  onStopFix?: () => void;
  insertLoading: boolean;
  resetLoading: boolean;
  fixLoading: boolean;
  onInsertSqlChange?: (sql: string) => void;
  onResetSqlChange?: (sql: string) => void;
  onEdit?: () => void;
}) {
  const { result, dataRows, insertSql, resetSql, fixSql, editRows, fixEdits, sqlExecuted, resetExecuted, fixExecuted, catalogEntry } = analysis;

  // Non-mapping errors: no technical analysis, only catalog guide
  if (!result && catalogEntry) {
    return <TroubleshootingGuide entry={catalogEntry} />;
  }

  if (!result) return null;

  const onlyInData = result.diff.filter(d => d.Status === 'Only in data!');
  const hasMessage = !!result.message;
  const diffEmpty = result.diff.length === 0 || onlyInData.length === 0;
  const hasIssues = dataRows.some(r => r.issue);

  // Branch B: message with header issues
  if (hasMessage && hasIssues) {
    return (
      <div className="space-y-4">
        {catalogEntry && <TroubleshootingGuide entry={catalogEntry} />}
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20 p-4 text-[12px] font-medium text-amber-700 dark:text-amber-400 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          {result.message}
        </div>
        <DataParseTable
          dataRows={dataRows}
          fixEdits={fixEdits}
          code={code}
          recordId={recordId}
          onUpdateFixEdit={onUpdateFixEdit}
          onEdit={onEdit}
        />
        {fixSql && fixSql !== '-- No changes selected' && (
          <SqlBox sql={fixSql} onExec={onExecFix} onStop={onStopFix} loading={fixLoading} done={fixExecuted} label="Fix DATA" />
        )}
        {resetSql && (
          <SqlBox sql={resetSql} onExec={onExecReset} onStop={onStopReset} loading={resetLoading} done={resetExecuted} label="Step 2 — Reset PROCESSING_ERROR" />
        )}
      </div>
    );
  }

  // Branch C: diff empty = mapping complete, just need reset
  if (diffEmpty && !hasMessage) {
    return (
      <div className="space-y-4">
        {catalogEntry && <TroubleshootingGuide entry={catalogEntry} />}
        <div className="rounded-xl border border-teal-200 dark:border-teal-900/40 bg-teal-50 dark:bg-teal-950/20 p-4 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-teal-500 shrink-0" />
          <span className="text-[12px] font-medium text-teal-700 dark:text-teal-400">Mapping complete — only needs reset.</span>
        </div>
        {resetSql && (
          <SqlBox sql={resetSql} onExec={onExecReset} onStop={onStopReset} loading={resetLoading} done={resetExecuted} label="Reset PROCESSING_ERROR" />
        )}
      </div>
    );
  }

  // Branch D: diff has rows — show mapping editor + INSERT + RESET
  return (
    <div className="space-y-5">
      {catalogEntry && <TroubleshootingGuide entry={catalogEntry} />}
      {hasMessage && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20 p-3 text-[12px] font-medium text-amber-700 dark:text-amber-400">
          {result.message}
        </div>
      )}

      <div>
        <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500 mb-3">
          Unmapped headers ({onlyInData.length}) — OP {result.station_op} · Group {result.group_id}
        </p>
        <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800">
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Header (DATA)</th>
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Display Name</th>
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">TYPE</th>
                <th className="px-4 py-3 text-center text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Numeric</th>
                <th className="px-4 py-3 text-center text-[10px] font-semibold uppercase tracking-wider text-neutral-400">FTQ</th>
              </tr>
            </thead>
            <tbody>
              {editRows.map((row, idx) => (
                <tr key={idx} className="border-t border-neutral-100 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                  <td className="px-4 py-2.5 font-mono text-[12px] font-semibold text-neutral-700 dark:text-neutral-300">{row.NAME_IN_HEADER}</td>
                  <td className="px-4 py-2">
                    <input
                      value={row.DISPLAY_NAME}
                      onChange={e => onUpdateEditRow(code, idx, 'DISPLAY_NAME', e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-1.5 text-[12px] text-neutral-800 dark:text-neutral-100 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-50 dark:focus:ring-blue-900/20 transition-all"
                    />
                  </td>
                  <td className="px-4 py-2">
                    <input
                      value={row.TYPE}
                      onChange={e => onUpdateEditRow(code, idx, 'TYPE', e.target.value)}
                      placeholder="Float, Int…"
                      className="w-24 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-1.5 text-[12px] text-neutral-800 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-50 dark:focus:ring-blue-900/20 transition-all"
                    />
                  </td>
                  <td className="px-4 py-2 text-center">
                    <input type="checkbox" checked={row.Numeric}
                      onChange={e => onUpdateEditRow(code, idx, 'Numeric', e.target.checked)}
                      className="w-3.5 h-3.5 accent-blue-600 cursor-pointer" />
                  </td>
                  <td className="px-4 py-2 text-center">
                    <input type="checkbox" checked={row.FTQ_Error}
                      onChange={e => onUpdateEditRow(code, idx, 'FTQ_Error', e.target.checked)}
                      className="w-3.5 h-3.5 accent-blue-600 cursor-pointer" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {insertSql && (
        <SqlBox sql={insertSql} onExec={onExecInsert} onStop={onStopInsert} loading={insertLoading} done={sqlExecuted} label="Step 1 — INSERT mapping" onSqlChange={onInsertSqlChange} />
      )}
      {resetSql && (
        <SqlBox sql={resetSql} onExec={onExecReset} onStop={onStopReset} loading={resetLoading} done={resetExecuted} label="Step 2 — Reset PROCESSING_ERROR" onSqlChange={onResetSqlChange} />
      )}
    </div>
  );
}

// ── Data Parse Table ──────────────────────────────────────────────────────────

function DataParseTable({ dataRows, fixEdits, code, onUpdateFixEdit, onEdit, recordId }: {
  dataRows: TraceDataRow[];
  fixEdits: FixDataEdit[];
  code: number;
  onUpdateFixEdit: (code: number, pos: number, field: 'delete' | 'newHeader', val: boolean | string) => void;
  onEdit?: () => void;
  recordId?: number | string;
}) {
  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
      <div className="px-4 py-3 bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
          Parsed DATA string
          {recordId != null && (
            <span className="font-mono text-neutral-300 dark:text-neutral-600">· ID {recordId}</span>
          )}
        </span>
        {onEdit && (
          <button
            onClick={onEdit}
            className="flex items-center gap-1 px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-[10px] font-semibold text-neutral-300 dark:text-neutral-600 hover:text-neutral-500 dark:hover:text-neutral-400 transition-colors"
          >
            <Pencil className="w-3 h-3" />
            Edit
          </button>
        )}
      </div>
      <div className="overflow-x-auto max-h-64 overflow-y-auto">
        <table className="w-full">
          <thead className="sticky top-0 bg-white dark:bg-neutral-900 z-10">
            <tr className="border-b border-neutral-100 dark:border-neutral-800">
              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Pos</th>
              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Current Header</th>
              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Value</th>
              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Issue</th>
              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">New Header</th>
              <th className="px-4 py-2.5 text-center text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Delete</th>
            </tr>
          </thead>
          <tbody>
            {dataRows.map(r => {
              const edit = fixEdits.find(f => f.pos === r.pos);
              return (
                <tr key={r.pos} className={`border-t border-neutral-100 dark:border-neutral-800 transition-colors ${r.issue ? 'bg-red-50 dark:bg-red-950/10' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50'}`}>
                  <td className="px-4 py-2.5 font-mono text-[12px] text-neutral-400">{r.pos}</td>
                  <td className={`px-4 py-2.5 font-mono text-[12px] font-semibold ${r.issue ? 'text-red-600 dark:text-red-400' : 'text-neutral-700 dark:text-neutral-300'}`}>{r.header || '(empty)'}</td>
                  <td className="px-4 py-2.5 font-mono text-[12px] text-neutral-500 dark:text-neutral-400 truncate max-w-32">{r.value}</td>
                  <td className="px-4 py-2.5">
                    {r.issue && <span className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-[10px] font-semibold px-2 py-0.5 rounded">{r.issue}</span>}
                  </td>
                  <td className="px-4 py-2">
                    <input
                      value={edit?.newHeader ?? r.header}
                      onChange={e => onUpdateFixEdit(code, r.pos, 'newHeader', e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-1.5 text-[12px] text-neutral-800 dark:text-neutral-100 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-50 dark:focus:ring-blue-900/20 transition-all"
                    />
                  </td>
                  <td className="px-4 py-2 text-center">
                    <input
                      type="checkbox"
                      checked={edit?.delete ?? false}
                      onChange={e => onUpdateFixEdit(code, r.pos, 'delete', e.target.checked)}
                      className="w-3.5 h-3.5 accent-red-600 cursor-pointer"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Create Job Wizard Modal ───────────────────────────────────────────────────

function CreateJobWizardModal({
  open,
  dbName,
  jobName,
  onClose,
  onCreated,
  onToast,
}: {
  open: boolean;
  dbName: string;
  jobName: string;
  onClose: () => void;
  onCreated: () => void;
  onToast: (msg: string, type: 'success' | 'error' | 'info') => void;
}) {
  const [step, setStep] = useState<'confirm' | 'creating' | 'done' | 'error'>('confirm');
  const [errorMsg, setErrorMsg] = useState('');

  const handleCreate = useCallback(async () => {
    setStep('creating');
    try {
      await ApiService.createJob(dbName);
      setStep('done');
      setTimeout(() => onCreated(), 1200);
    } catch (e: unknown) {
      setErrorMsg((e as Error).message || 'Error creating the job');
      setStep('error');
      onToast((e as Error).message || 'Error creating the job', 'error');
    }
  }, [dbName, onCreated, onToast]);

  const handleClose = useCallback(() => {
    setStep('confirm');
    setErrorMsg('');
    onClose();
  }, [onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
          onClick={e => { if (e.target === e.currentTarget) handleClose(); }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            transition={{ type: 'spring', stiffness: 400, damping: 22 }}
            className="bg-white dark:bg-neutral-900 rounded-3xl shadow-2xl w-full max-w-md mx-4 overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-neutral-100 dark:border-neutral-800">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-2xl bg-sky-600 flex items-center justify-center">
                  <Settings className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h2 className="text-sm font-black tracking-tight text-neutral-900 dark:text-neutral-100">Create SQL Agent Job</h2>
                  <p className="text-[11px] text-neutral-400 mt-0.5">SQL Server · msdb</p>
                </div>
              </div>
              <button onClick={handleClose} className="p-1.5 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer">
                <XCircle className="w-4 h-4 text-neutral-400" />
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-5">
              {step === 'confirm' && (
                <div className="space-y-4">
                  <p className="text-xs text-neutral-600 dark:text-neutral-400">
                    The following SQL Server Agent Job will be created in <strong className="text-neutral-900 dark:text-neutral-100">msdb</strong>:
                  </p>
                  <div className="rounded-2xl bg-neutral-50 dark:bg-neutral-800 p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">Job Name</span>
                      <span className="font-mono text-xs font-semibold text-sky-600 dark:text-sky-400">{jobName}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">Database</span>
                      <span className="font-mono text-xs font-semibold text-neutral-700 dark:text-neutral-300">{dbName}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">Schedule</span>
                      <span className="text-xs text-neutral-500">Every 1 minute</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">Steps</span>
                      <span className="text-xs text-neutral-500">Preprocessing → Parse</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 rounded-xl px-3 py-2">
                    The job will require the SPs <span className="font-mono font-bold">_TA_PREPROCESSING</span> and <span className="font-mono font-bold">_TA_PARSE_RESULTS</span> to exist in <span className="font-mono font-bold">{dbName}</span>.
                  </p>
                </div>
              )}
              {step === 'creating' && (
                <div className="flex flex-col items-center justify-center py-8 gap-3">
                  <Loader2 className="w-8 h-8 animate-spin text-sky-500" />
                  <p className="text-sm font-semibold text-neutral-600 dark:text-neutral-400">Creating job...</p>
                </div>
              )}
              {step === 'done' && (
                <div className="flex flex-col items-center justify-center py-8 gap-3">
                  <CheckCircle2 className="w-10 h-10 text-emerald-500" />
                  <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Job created successfully</p>
                  <p className="text-[11px] text-neutral-400">Loading history...</p>
                </div>
              )}
              {step === 'error' && (
                <div className="flex flex-col items-center justify-center py-8 gap-3">
                  <AlertCircle className="w-10 h-10 text-rose-500" />
                  <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Error creating the job</p>
                  <p className="text-[11px] text-rose-500 text-center">{errorMsg}</p>
                </div>
              )}
            </div>

            {/* Footer */}
            {(step === 'confirm' || step === 'error') && (
              <div className="flex items-center justify-end gap-2 px-6 pb-6">
                <button
                  onClick={handleClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-all cursor-pointer"
                >
                  Cancel
                </button>
                {step === 'confirm' && (
                  <button
                    onClick={handleCreate}
                    className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
                  >
                    Create Job
                  </button>
                )}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}


// ── Structure Timeline Modal ───────────────────────────────────────────────────
// Pre-scan de TA_BUFFER_TABLE completo (no solo registros en error) para ver cuántas
// estructuras de DATA distintas existieron a lo largo del tiempo en una OP, y cuáles
// headers de cada una todavía no están mapeados — antes de correr Parse Results/drenar.

export function StructureTimelineModal({
  stationOp,
  dbName,
  minimized,
  suspended,
  onMinimizeChange,
  taskTray,
  onClose,
  onMapColumns,
  onRunParse,
}: {
  stationOp: string;
  dbName: string;
  minimized: boolean;
  suspended: boolean;
  onMinimizeChange: (m: boolean) => void;
  taskTray: TaskTray;
  onClose: () => void;
  onMapColumns: (segment: StructureTimelineSegment) => void;
  onRunParse?: (stationOp: number, stationId: string, dateRange?: DrainDateRange) => void;
}) {
  const opNum = parseInt(stationOp, 10);
  const taskId = `structure-timeline-${stationOp}`;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<StructureTimelineResponse | null>(null);
  const [progress, setProgress] = useState<StructureTimelineProgress | null>(null);
  const [timelineAttempt, setTimelineAttempt] = useState(0);
  const timelineRun = useRef<{ scope: string; id: string } | null>(null);
  const timelinePaused = taskTray.tasks.find(task => task.id === taskId)?.status === 'paused';
  const wasSuspended = useRef(suspended);
  const { mappedHeaders, refreshError, refreshMapped } = useStructureMappedHeaders(
    Number.isNaN(opNum) ? null : { op: opNum, dbName },
  );
  const options = useMemo(() => {
    if (!data) return [];
    return buildSegmentOptions(mappedHeaders ? applyMappedHeaders(data.segments, mappedHeaders) : data.segments);
  }, [data, mappedHeaders]);

  useEffect(() => {
    if (wasSuspended.current && !suspended) void refreshMapped();
    wasSuspended.current = suspended;
  }, [suspended, refreshMapped]);

  const retryTimeline = () => setTimelineAttempt(attempt => attempt + 1);

  useEffect(() => () => taskTray.remove(taskId), [taskId, dbName]); // eslint-disable-line react-hooks/exhaustive-deps

  // El scan corre aunque el modal esté minimizado — el componente sigue montado,
  // solo cambia lo que se renderiza (ver return). Reaparece solo al reabrir desde
  // el monitor de procesos, mismo patrón que FixErrorWizardModal.
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const op = parseInt(stationOp, 10);
    if (isNaN(op)) {
      setError('Invalid StationOP');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setData(null);
    const scope = `${dbName}:${stationOp}`;
    if (timelineRun.current?.scope !== scope) {
      timelineRun.current = { scope, id: ApiService.createProcessRunId() };
    }
    const runId = timelineRun.current.id;
    const pause = bindRemotePause(controller.signal, runId);
    const task = {
      id: taskId,
      kind: 'structure-timeline',
      title: `Structure Timeline — OP ${stationOp}`,
      dbName,
      pct: 0,
    };
    const publish = timelineAttempt === 0 ? taskTray.start : taskTray.upsert;
    publish({
      ...task,
      status: 'running',
      detail: 'Scanning TA_BUFFER_TABLE…',
      setPaused: pause.setPaused,
    });
    setProgress(null);
    let settled = false;
    const progressTimer = setInterval(() => {
      ApiService.getStructureTimelineProgress(op, runId, dbName, controller.signal)
        .then(p => {
          if (!shouldApplyScanProgressPoll({ cancelled, settled })) return;
          setProgress(p);
          taskTray.upsert({ ...task, status: 'running', detail: formatStructureScanProgress(p), setPaused: pause.setPaused });
        })
        .catch(() => {});
    }, 1500);
    ApiService.getStructureTimeline(op, dbName, controller.signal, attempt => {
      if (cancelled) return;
      taskTray.upsert({
        ...task,
        status: 'running',
        detail: `Connection lost · retry ${attempt}/2`,
        setPaused: pause.setPaused,
      });
    }, runId)
      .then(res => {
        settled = true;
        clearInterval(progressTimer);
        if (cancelled) return;
        setData(res);
        taskTray.upsert({
          ...task,
          status: 'done',
          pct: 100,
          detail: `${res.segments.length} structure${res.segments.length === 1 ? '' : 's'} found`,
          onDismiss: () => { taskTray.remove(taskId); onMinimizeChange(false); },
        });
      })
      .catch((e: unknown) => {
        settled = true;
        clearInterval(progressTimer);
        if (cancelled) return;
        pause.release();
        if (!ApiService.isConnectionFailure(e)) timelineRun.current = null;
        const msg = (e as Error).message || 'Error analyzing structure';
        setError(msg);
        taskTray.upsert({
          ...task,
          status: 'error',
          detail: msg,
          onRetry: retryTimeline,
          onDismiss: () => { taskTray.remove(taskId); onMinimizeChange(false); },
        });
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; controller.abort(); clearInterval(progressTimer); };
  }, [stationOp, dbName, timelineAttempt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reabre el modal al hacer click en su indicador de la bandeja.
  useEffect(() => {
    if (taskTray.expandedId === taskId) onMinimizeChange(false);
  }, [taskTray.expandedId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AnimatePresence>
      {!minimized && (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        style={{ visibility: suspended ? 'hidden' : undefined }}
        aria-hidden={suspended || undefined}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
        onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 16 }}
        transition={{ type: 'spring', stiffness: 400, damping: 22 }}
        className="bg-white dark:bg-neutral-900 rounded-3xl shadow-2xl w-full max-w-2xl mx-4 overflow-hidden max-h-[85vh] flex flex-col"
      >
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-violet-600 flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black tracking-tight text-neutral-900 dark:text-neutral-100">Data Structure Timeline — OP {stationOp}</h2>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                {data ? `${data.total_records.toLocaleString()} records scanned · ${data.segments.length} structure${data.segments.length === 1 ? '' : 's'} found` : timelinePaused ? 'Paused' : 'Scanning TA_BUFFER_TABLE…'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => { onMinimizeChange(true); taskTray.minimize(taskId); }}
              title="Minimize"
              className="p-1.5 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              <Minimize2 className="w-4 h-4 text-neutral-400" />
            </button>
            <button onClick={onClose} className="p-1.5 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer">
              <X className="w-4 h-4 text-neutral-400" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1 min-h-0 px-6 py-5">
          {refreshError && (
            <div role="status" className="mb-3 flex items-center justify-between gap-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
              <span>Could not refresh mapped columns. {refreshError}</span>
              <button type="button" onClick={() => void refreshMapped()} className="shrink-0 font-bold underline">Retry</button>
            </div>
          )}
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16">
              {!timelinePaused && <Loader2 className="w-6 h-6 animate-spin text-violet-400" />}
              <span className="text-xs text-neutral-400 font-semibold">{timelinePaused ? 'Resume from the Process Monitor.' : formatStructureScanProgress(progress)}</span>
              <span className="text-[10px] text-neutral-300 dark:text-neutral-600">You can minimize this and keep working.</span>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
              <AlertCircle className="w-6 h-6 text-rose-400" />
              <p className="text-[12px] font-semibold text-rose-500">{error}</p>
            </div>
          ) : !data || data.segments.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
              <Layers className="w-8 h-8 text-neutral-300 dark:text-neutral-600" />
              <p className="text-[11px] font-semibold text-neutral-400">No records found in TA_BUFFER_TABLE for this station.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {options.map(({ segment, range }, i) => (
                <Fragment key={i}>
                  <StructureSegmentCard
                    segment={segment}
                    range={range}
                    onMapColumns={onMapColumns}
                    onParseRange={onRunParse && !isNaN(opNum) ? selected => onRunParse(opNum, `OP ${stationOp}`, selected) : undefined}
                  />
                </Fragment>
              ))}
            </div>
          )}
        </div>
      </motion.div>
      </motion.div>
      )}
    </AnimatePresence>
  );
}

// ── Analysis Pipeline Overlay (fullscreen real-progress loader) ────────────────

interface PipelineState {
  phase: 'classify' | 'analyze';
  pct: number;
  label: string;
  error: string | null;
}

function AnalysisPipelineOverlay({
  state,
  paused,
  onCancel,
  onRetry,
  onMinimize,
  title,
  cancelLabel = 'Cancel',
}: {
  state: PipelineState;
  paused: boolean;
  onCancel: () => void;
  onRetry: () => void;
  onMinimize: () => void;
  title?: string;
  cancelLabel?: string;
}) {
  const { phase, pct, label, error } = state;
  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={title ?? 'Analysis progress'}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-md"
    >
      <motion.div
        initial={{ opacity: 0, y: 15, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -15, scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 400, damping: 22 }}
        className="relative w-full max-w-[420px] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-2xl p-6 sm:p-10 flex flex-col items-center gap-6 break-words"
      >
        {!error && (
          <button
            onClick={onMinimize}
            title="Minimize"
            className="absolute top-4 right-4 w-8 h-8 rounded-xl flex items-center justify-center bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-500 dark:text-neutral-300 transition-all active:scale-95 cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
        )}
        <div className="relative w-28 h-28 flex items-center justify-center">
          {!error && !paused && [0, 1].map(i => (
            <motion.span
              key={i}
              className="absolute inset-0 rounded-full border-2 border-sky-400/40"
              animate={{ scale: [1, 1.5, 1.5], opacity: [0.6, 0, 0] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut', delay: i * 0.6 }}
            />
          ))}
          <div className={`relative z-10 w-20 h-20 rounded-2xl flex items-center justify-center ${error ? 'bg-rose-50 dark:bg-rose-950/40' : 'bg-sky-50 dark:bg-sky-950/40'}`}>
            {error ? (
              <XCircle className="w-9 h-9 text-rose-500" />
            ) : (
              <motion.div
                animate={{ y: paused ? 0 : [0, -4, 0] }}
                transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
              >
                <Database className="w-9 h-9 text-sky-500" />
              </motion.div>
            )}
          </div>
          {!error && !paused && [0, 1, 2].map(i => (
            <motion.span
              key={i}
              className="absolute w-1.5 h-1.5 rounded-full bg-sky-400"
              style={{ left: '50%', top: '50%' }}
              animate={{ x: [0, (i - 1) * 36], y: [-45, 45], opacity: [0, 1, 0] }}
              transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.3, ease: 'easeIn' }}
            />
          ))}
        </div>

        {error ? (
          <div className="flex flex-col items-center gap-1.5 text-center">
            <p className="text-sm font-bold text-neutral-800 dark:text-neutral-100">
              {title ? `${title} · interrupted` : 'Could not complete analysis'}
            </p>
            <p className="text-[12px] text-rose-500 max-w-[320px]">{error}</p>
            {title && pct > 0 && <p className="text-xs font-semibold text-slate-500">Last progress {Math.round(pct)}%</p>}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1.5 text-center w-full">
            <p className="text-sm font-bold text-neutral-800 dark:text-neutral-100">
              {paused ? (title ? `${title} · paused` : 'Paused') : title ?? (phase === 'classify' ? 'Classifying error records…' : 'Analyzing error…')}
            </p>
            <p className="text-[12px] text-neutral-400">{paused ? 'Resume from the Process Monitor.' : label}</p>
            <div
              role="progressbar"
              aria-label={title ?? 'Analysis progress'}
              aria-valuenow={Math.round(pct)}
              className="w-full h-2 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden mt-2"
            >
              <motion.div
                className="h-full rounded-full bg-sky-500"
                animate={{ width: `${Math.max(4, Math.min(100, pct))}%` }}
                transition={{ type: 'spring', stiffness: 400, damping: 22 }}
              />
            </div>
            <p className="text-[11px] font-semibold text-sky-500 mt-1">{Math.round(pct)}%</p>
          </div>
        )}

        <div className="flex items-center gap-3 mt-1">
          <button
            onClick={onCancel}
            className="px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-[12px] font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-all active:scale-95 cursor-pointer"
          >
            {cancelLabel}
          </button>
          {error && (
            <button
              onClick={onRetry}
              className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0B192C] hover:bg-sky-600 text-white text-[12px] font-bold transition-all active:scale-95 cursor-pointer shadow-md"
            >
              <RefreshCw className="w-3.5 h-3.5" /> {title ? 'Resume analysis' : 'Retry'}
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}


// ── Fix Error Wizard Modal ────────────────────────────────────────────────────

const WIZARD_REQUEUE_ACTIONS = new Set([
  'plc-header', 'zero-data-selected', 'zero-data-buffer', 'edit-plc-header', 'empty_measurement',
]);

export function FixErrorWizardModal({
  open,
  minimized,
  onMinimizeChange,
  onClose,
  onDone,
  onOperationChange,
  onToast,
  initialOp = '',
  initialErrorCode,
  initialRecordId,
  initialSegmentHeaders,
  initialRecordCount,
  dbName,
  drains = [],
  linkedDrainId,
  onResumeDrain,
  taskTray,
  taskId,
  onConfirmSql,
}: {
  open: boolean;
  minimized: boolean;
  onMinimizeChange: (m: boolean) => void;
  onClose: () => void;
  onDone: () => void;
  onOperationChange?: (op: number) => void;
  onToast: (msg: string, type: ToastType) => void;
  initialOp?: string;
  initialErrorCode?: number;
  // Deep-link desde Structure Timeline: analiza directo un registro puntual (sin
  // esperar a que exista un error real en el buffer para ese StationOP).
  initialRecordId?: number;
  initialSegmentHeaders?: string[];
  initialRecordCount?: number;
  dbName: string;
  drains?: readonly PausedDrainInput[];
  linkedDrainId?: string;
  onResumeDrain?: (runId: string) => boolean;
  taskTray: TaskTray;
  taskId: string;
  onConfirmSql: (sql: string, onConfirm: () => Promise<void>) => void;
}) {
  // Deep-link desde el popup de Drain ("Fix now" en un error en vivo): auto-carga
  // los errores de initialOp y simula un click en el grupo de initialErrorCode, una
  // sola vez por sesión — mismo flujo que si el usuario lo hiciera a mano.
  const autoClassifyTriggeredRef = useRef(false);
  const autoRecordTriggeredRef = useRef(false);
  const groupHeaderRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [opInput, setOpInput] = useState('');
  const [activeOp, setActiveOp] = useState<number | null>(null);
  const [errors, setErrors] = useState<WizardErrorSummary[]>([]);
  const [loadedSummaryScope, setLoadedSummaryScope] = useState<string | null>(null);
  const [loadingErrors, setLoadingErrors] = useState(false);
  const [selectedError, setSelectedError] = useState<TraceActiveError | null>(null);
  const classificationScope = JSON.stringify([dbName.toLowerCase(), activeOp]);
  const [requeuedScope, setRequeuedScope] = useState<string | null>(null);
  const drainToResume = onResumeDrain && requeuedScope === classificationScope
    ? pausedDrainForRepair(drains, dbName, activeOp, linkedDrainId)
    : undefined;
  const summaryLoaded = loadedSummaryScope === classificationScope;
  const classificationTaskId = `${taskId}-classification`;
  const backgroundAnalysis = useWizardErrorAnalysis(dbName, classificationTaskId, taskTray);
  const backgroundPaused = taskTray.tasks.some(task =>
    task.id === classificationTaskId && task.status === 'paused');
  const selectedCode = backgroundAnalysis.status?.error_code ?? null;
  const selectedCodeProgress = selectedCode === null ? null : describeWizardErrorProgress(
    backgroundAnalysis.status, selectedCode, Boolean(backgroundAnalysis.connectionError), backgroundPaused,
  );
  const summaryRequest = useRef<AbortController | null>(null);
  const staleErrorScopes = useRef(new Set<string>());
  const [pipelineState, setPipelineState] = useState<{ phase: 'classify' | 'analyze'; pct: number; label: string; error: string | null } | null>(null);
  const pipelineRetryRef = useRef<(() => void) | null>(null);
  const pipelinePauseRef = useRef<((paused: boolean) => Promise<void>) | undefined>(undefined);
  const pipelinePaused = taskTray.tasks.find(task => task.id === taskId)?.status === 'paused';

  // Publica el progreso del pipeline (classify/analyze) en la bandeja compartida de
  // procesos en segundo plano, para poder minimizarlo (ver AnalysisPipelineOverlay).
  const publishPipelineTask = (state: { phase: 'classify' | 'analyze'; pct: number; label: string; error: string | null }) => {
    taskTray.upsert({
      id: taskId,
      kind: 'classify',
      title: activeOp ? `OP ${activeOp}` : 'Fix Wizard',
      dbName,
      status: state.error ? 'error' : 'running',
      pct: state.pct,
      detail: state.error ?? state.label,
      onRetry: state.error ? () => pipelineRetryRef.current?.() : undefined,
      setPaused: state.error ? undefined : pipelinePauseRef.current,
      onStop: () => {
        abortMapRef.current.get('pipeline')?.abort();
        abortMapRef.current.delete('pipeline');
        setFixValidLoading(false);
        setPipelineState(null);
        taskTray.remove(taskId);
        onMinimizeChange(false);
      },
    });
  };

  // minimized/onMinimizeChange (props): true = el usuario minimizó mientras un pipeline
  // corría — oculta el wizard COMPLETO (no solo el overlay), hasta que haga click en el
  // indicador de la bandeja. El padre (TraceAuditView) es quien guarda este flag, para
  // poder tener varias sesiones del wizard en paralelo.
  useEffect(() => {
    if (taskTray.expandedId === taskId || taskTray.expandedId === classificationTaskId) onMinimizeChange(false);
  }, [taskTray.expandedId]);

  // Cleanup al desmontar esta sesión (se cierra quitándola del arreglo del padre, no
  // bajando `open`): aborta el pipeline en curso y limpia su entrada de la bandeja.
  useEffect(() => {
    return () => {
      abortMapRef.current.get('pipeline')?.abort();
      taskTray.remove(taskId);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setLoadingErrors(false);
    fetchingRef.current = false;
    return () => summaryRequest.current?.abort();
  }, [dbName]);

  const finishPipelineTask = (success: boolean) => {
    pipelineRetryRef.current = null;
    pipelinePauseRef.current = undefined;
    if (success) {
      taskTray.upsert({
        id: taskId,
        kind: 'classify',
        title: activeOp ? `OP ${activeOp}` : 'Fix Wizard',
        dbName,
        status: 'done',
        pct: 100,
        detail: 'Classification complete',
        onDismiss: () => { taskTray.remove(taskId); onMinimizeChange(false); },
      });
    } else {
      taskTray.remove(taskId);
    }
  };
  const [expandedCodes, setExpandedCodes] = useState<Set<number>>(new Set());
  const [analysis, setAnalysis] = useState<AnalysisState | null>(null);
  const [execLoading, setExecLoading] = useState<Record<string, boolean>>({});
  const sqlExecuting = Object.values(execLoading).some(Boolean);
  const abortMapRef = useRef<Map<string, AbortController>>(new Map());
  const [showGlosario, setShowGlosario] = useState(false);
  const [assemblyList, setAssemblyList] = useState<AssemblyDef[]>([]);
  const [loadingAssemblyList, setLoadingAssemblyList] = useState(false);
  const [step3MissingMode, setStep3MissingMode] = useState<'add_mapping' | 'remove_from_buffer'>('add_mapping');
  const [step3NoHeadersMode, setStep3NoHeadersMode] = useState<'manual_columns' | 'clear_data'>('manual_columns');
  const [sqlOverrides, setSqlOverrides] = useState<Record<string, string>>({});
  const [dupDataSamples, setDupDataSamples] = useState<TraceBufferDataSample[]>([]);
  const [fixValidation, setFixValidation] = useState<{ total: number; matching_pattern: number | null; all_match: boolean } | null>(null);
  const [fixValidLoading, setFixValidLoading] = useState(false);
  const [fixValidationError, setFixValidationError] = useState<string | null>(null);
  const [variantValidation, setVariantValidation] = useState<{ loading: boolean; count: number | null; sampleIds: number[]; message: string } | null>(null);
  const [emptyHeaderActions, setEmptyHeaderActions] = useState<EmptyHeaderAction[]>([]);
  const [dupPreviewConfirmed, setDupPreviewConfirmed] = useState(false);
  const [dupPreviewExpanded, setDupPreviewExpanded] = useState(false);
  const [ehSamples, setEhSamples] = useState<TraceBufferDataSample[]>([]);
  const [ehPreviewConfirmed, setEhPreviewConfirmed] = useState(false);
  const [ehPreviewExpanded, setEhPreviewExpanded] = useState(false);
  const [ehExecution, setEhExecution] = useState<{ bufferScope: EmptyHeaderBufferScope | null } | null>(null);
  const [hdrEditOpen, setHdrEditOpen] = useState(false);
  const [hdrEdits, setHdrEdits] = useState<{ pos: number; oldName: string; newName: string }[]>([]);
  const [hdrEditSqlOverrides, setHdrEditSqlOverrides] = useState<Record<string, string>>({});
  const [hdrEditExecuted, setHdrEditExecuted] = useState<Record<string, boolean>>({});
  const [mappingEditOpen, setMappingEditOpen] = useState(false);
  const [mappingHeaderEdits, setMappingHeaderEdits] = useState<{ id: number; oldName: string; newName: string }[]>([]);
  const [mappingEditSqlOverrides, setMappingEditSqlOverrides] = useState<Record<string, string>>({});
  const [mappingEditExecuted, setMappingEditExecuted] = useState<Record<string, boolean>>({});
  const [e11Samples, setE11Samples] = useState<TraceBufferDataSample[]>([]);
  const [e11SamplesLoading, setE11SamplesLoading] = useState(false);
  const [e11HeaderName, setE11HeaderName] = useState('');
  const [e11OrphanTokenIdx, setE11OrphanTokenIdx] = useState<number | null>(null);
  const [e11FixDone, setE11FixDone] = useState(false);
  const [e11ResetDone, setE11ResetDone] = useState(false);
  const [e11AppendValue, setE11AppendValue] = useState('');
  const [e11AppendDone, setE11AppendDone] = useState(false);
  const [stationInfo, setStationInfo] = useState<TraceStationInfo[]>([]);
  const assemblyStations = useAssemblyStations(dbName, activeOp, analysis?.result?.group_id ?? null, stationInfo);
  // Ref to block runAnalysisPipeline if fetchErrors was called in the same event loop tick
  const fetchingRef = useRef(false);
  const [excludedHeaders, setExcludedHeaders] = useState<Set<string>>(new Set());
  const [removeSelectedPositions, setRemoveSelectedPositions] = useState<Set<number>>(new Set());
  const [samplesLoading, setSamplesLoading] = useState(false);
  const [lookupOpen, setLookupOpen]           = useState(false);
  const [lookupSources, setLookupSources]     = useState<RecordPullSource[]>([]);
  const [lookupSourceId, setLookupSourceId]   = useState<number | null>(null);
  const [lookupTop, setLookupTop]             = useState(100);
  const [lookupTsMode, setLookupTsMode]       = useState<'none'|'after'|'before'|'between'|'exact'>('none');
  const [lookupTsFrom, setLookupTsFrom]       = useState('');
  const [lookupTsTo, setLookupTsTo]           = useState('');
  const [lookupOrderDir, setLookupOrderDir]   = useState<'ASC'|'DESC'>('DESC');
  const [lookupLoading, setLookupLoading]     = useState(false);
  const [lookupResult, setLookupResult]       = useState<LookupQueryResult | null>(null);
  const [lookupSql, setLookupSql]             = useState('');
  const [lookupResultOpen, setLookupResultOpen] = useState(false);

  const loadedAssemblyDbRef = useRef<string | null>(null);
  useEffect(() => {
    if (open && loadedAssemblyDbRef.current !== dbName) {
      loadedAssemblyDbRef.current = dbName;
      ApiService.getAssemblies().then(setAssemblyList).catch(() => {});
    }
  }, [open, dbName]);

  const reloadAssemblyList = useCallback(() => {
    setLoadingAssemblyList(true);
    ApiService.getAssemblies()
      .then(setAssemblyList)
      .catch(() => {})
      .finally(() => setLoadingAssemblyList(false));
  }, []);

  useEffect(() => {
    if (!open) {
      setStep(1);
      setOpInput('');
      setActiveOp(null);
      setErrors([]);
      setLoadingErrors(false);
      setSelectedError(null);
      setLoadedSummaryScope(null);
      setRequeuedScope(null);
      backgroundAnalysis.reset();
      setExpandedCodes(new Set());
      setAnalysis(null);
      setExecLoading({});
      setStep3MissingMode('add_mapping');
      setStep3NoHeadersMode('manual_columns');
      setSqlOverrides({});
      setDupDataSamples([]);
      setFixValidation(null);
      setFixValidLoading(false);
      setFixValidationError(null);
      setEmptyHeaderActions([]);
      setDupPreviewConfirmed(false);
      setDupPreviewExpanded(false);
      setEhSamples([]);
      setEhPreviewConfirmed(false);
      setEhPreviewExpanded(false);
      setEhExecution(null);
      setHdrEditOpen(false);
      setHdrEdits([]);
      setHdrEditSqlOverrides({});
      setHdrEditExecuted({});
      setMappingEditOpen(false);
      setMappingHeaderEdits([]);
      setMappingEditSqlOverrides({});
      setMappingEditExecuted({});
      setE11Samples([]);
      setE11SamplesLoading(false);
      setE11HeaderName('');
      setE11OrphanTokenIdx(null);
      setE11FixDone(false);
      setE11ResetDone(false);
      setE11AppendValue('');
      setE11AppendDone(false);
      setStationInfo([]);
      abortMapRef.current.get('pipeline')?.abort();
      abortMapRef.current.delete('pipeline');
      setPipelineState(null);
      taskTray.remove(taskId);
      onMinimizeChange(false);
      setVariantValidation(null);
      setExcludedHeaders(new Set());
      setRemoveSelectedPositions(new Set());
      setLookupOpen(false);
      setLookupSources([]);
      setLookupSourceId(null);
      setLookupResult(null);
      setLookupSql('');
      setLookupResultOpen(false);
    } else {
      setOpInput(initialOp);
      if (initialErrorCode !== undefined && initialOp) void fetchErrors(initialOp);
      if (initialRecordId !== undefined && initialOp) {
        const op = parseInt(initialOp, 10);
        if (!isNaN(op)) setActiveOp(op);
      }
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (lookupOpen && lookupSources.length === 0) {
      ApiService.getRecordPullSources().then(setLookupSources).catch(() => {});
    }
  }, [lookupOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (step !== 2 || analysis?.catalogEntry?.code !== 11 || activeOp === null) return;
    setE11SamplesLoading(true);
    ApiService.getTraceBufferDataSamples(activeOp, 11)
      .then(s => {
        setE11Samples(s);
        if (s.length > 0) {
          const toks = s[0].data.split(',');
          if (toks.length % 2 !== 0) setE11OrphanTokenIdx(toks.length - 1);
        }
      })
      .catch(() => {})
      .finally(() => setE11SamplesLoading(false));
  }, [step, analysis?.catalogEntry?.code, activeOp]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchErrors = async (opOverride?: string) => {
    const op = parseInt((opOverride ?? opInput).trim());
    if (isNaN(op)) { onToast('Enter a valid numeric StationOP.', 'error'); return; }
    const scope = JSON.stringify([dbName.toLowerCase(), op]);
    summaryRequest.current?.abort();
    const request = new AbortController();
    summaryRequest.current = request;
    backgroundAnalysis.reset();
    fetchingRef.current = true;
    setActiveOp(op);
    onOperationChange?.(op);
    setLoadingErrors(true);
    setLoadedSummaryScope(null);
    setErrors([]);
    setStationInfo([]);
    setSelectedError(null);
    if (op !== activeOp) setExpandedCodes(new Set());
    setStep(1);
    setAnalysis(null);
    abortMapRef.current.get('pipeline')?.abort();
    abortMapRef.current.delete('pipeline');
    setPipelineState(null);
    taskTray.remove(taskId);
    onMinimizeChange(false);
    setVariantValidation(null);
    setExcludedHeaders(new Set());
    setRemoveSelectedPositions(new Set());
    setEhPreviewConfirmed(false);
    setEhExecution(null);
    setEhSamples([]);
    void ApiService.getTraceStationInfo(op).then(info => {
      if (!request.signal.aborted) setStationInfo(info);
    }).catch(() => {});
    try {
      const e = await backgroundAnalysis.getSummary(op, request.signal);
      if (request.signal.aborted) return;
      setErrors(e);
      staleErrorScopes.current.delete(scope);
      setLoadedSummaryScope(scope);
    } catch (err: unknown) {
      if (!request.signal.aborted) onToast((err as Error).message, 'error');
    } finally {
      if (!request.signal.aborted) {
        fetchingRef.current = false;
        setLoadingErrors(false);
      }
    }
  };

  const handleLoadSamples = async () => {
    if (!selectedError || activeOp === null) return;
    setSamplesLoading(true);
    try {
      const records = await ApiService.getTraceErrorSamples(
        activeOp,
        selectedError.Error_Code,
        selectedError.data_filter_sql ?? null,
      );
      setAnalysis(prev => ({ ...prev, sampleRecords: records }));
    } catch (e) {
      onToast((e as Error).message, 'error');
    } finally {
      setSamplesLoading(false);
    }
  };

  // Fase B del pipeline: analiza un error ya resuelto (variante conocida) con progreso real
  // por pasos completados. basePct/pctSpan permiten re-escalar cuando corre después de Fase A.
  const runAnalysisPipeline = async (
    errorEntry: TraceActiveError, basePct: number, pctSpan: number, reconnecting = false, headerSampleOnly = false,
  ) => {
    if (activeOp === null) return;
    if (fetchingRef.current || (reconnecting && abortMapRef.current.has('pipeline'))) return;

    abortMapRef.current.get('pipeline')?.abort();
    const ctrl = new AbortController();
    abortMapRef.current.set('pipeline', ctrl);
    const signal = ctrl.signal;
    const pause = createAnalysisPause(signal);
    pipelinePauseRef.current = pause.setPaused;
    pipelineRetryRef.current = () => { void runAnalysisPipeline(errorEntry, basePct, pctSpan, true, headerSampleOnly); };
    setFixValidation(null);
    setVariantValidation(null);
    setFixValidLoading(false);
    setFixValidationError(null);

    const publish = reconnecting ? taskTray.upsert : taskTray.start;
    publish({
      id: taskId,
      kind: 'classify',
      title: activeOp ? `OP ${activeOp}` : 'Fix Wizard',
      dbName,
      status: 'running',
      pct: basePct,
      detail: 'Starting analysis…',
      setPaused: pause.setPaused,
      onStop: () => {
        ctrl.abort();
        abortMapRef.current.delete('pipeline');
        setPipelineState(null);
        taskTray.remove(taskId);
        onMinimizeChange(false);
      },
    });

    setExcludedHeaders(new Set());
    setRemoveSelectedPositions(new Set());
    setEhPreviewConfirmed(false);
    setEhPreviewExpanded(false);
    setEhExecution(null);
    setEhSamples([]);
    setDupPreviewConfirmed(false);
    setDupPreviewExpanded(false);
    setDupDataSamples([]);
    setSqlOverrides(prev => {
      const next = { ...prev };
      delete next.eh_update;
      delete next.eh_insert;
      delete next.eh_reset;
      return next;
    });

    const code = errorEntry.Error_Code;
    const catalogEntry = ERROR_CATALOG_MAP.get(code) ?? null;
    const finish = () => {
      abortMapRef.current.delete('pipeline');
      setPipelineState(null);
      finishPipelineTask(true);
    };

    if (errorEntry.Records === 0 || !errorEntry.Oldest_ID) {
      setAnalysis({ ...initAnalysis(), catalogEntry, error: 'No active records for this error in the buffer. They may have already been processed or reset.' });
      setStep(2);
      finish();
      return;
    }

    let processed = 0;
    let total = 1;
    let lastPct = basePct;
    let analysisReady = false;
    const report = (label: string) => {
      const frac = Math.min(processed / Math.max(total, 1), 1);
      lastPct = Math.min(99, Math.max(lastPct, basePct + frac * pctSpan));
      const next = { phase: 'analyze' as const, pct: lastPct, label, error: null };
      if (!analysisReady) setPipelineState(next);
      publishPipelineTask(next);
    };
    const openAnalysis = () => {
      analysisReady = true;
      setPipelineState(null);
      setStep(2);
    };
    report('Starting analysis…');
    const onConnectionRetry = (attempt: number) => report(`Connection lost · retry ${attempt}/2`);
    const atCheckpoint = async <T,>(request: () => Promise<T>) => {
      await pause.checkpoint();
      const result = await request();
      await pause.checkpoint();
      return result;
    };
    const requestAnalysis = <T,>(request: () => Promise<T>) =>
      ApiService.retryConnection(() => atCheckpoint(request), signal, onConnectionRetry);
    const validate = async (dataFilterSql: string | null, patternSql: string | null, retryFilter?: string) => {
      setFixValidLoading(true);
      report('Validating fix pattern…');
      try {
        const result = await requestAnalysis(() => ApiService.validateFix({
          station_op: activeOp,
          error_code: code,
          db_name: dbName,
          data_filter_sql: dataFilterSql,
          pattern_sql: patternSql,
        }, signal));
        if (retryFilter) {
          if (result.total !== errorEntry.Records) throw new Error('Record count changed. Reload the error variants before retrying.');
          const eligible = await requestAnalysis(() => ApiService.validateFix({
            station_op: activeOp, error_code: code, db_name: dbName,
            data_filter_sql: retryFilter, pattern_sql: null,
          }, signal));
          if (eligible.total > result.total) throw new Error('Record count changed. Reload the error variants before retrying.');
          setFixValidation({ total: result.total, matching_pattern: eligible.total, all_match: eligible.total === result.total });
        } else {
          setFixValidation(result);
        }
      } finally {
        if (abortMapRef.current.get('pipeline') === ctrl) setFixValidLoading(false);
      }
    };

    try {
      if (errorEntry.detected_variant === 'empty_measurement') {
        const filter = errorEntry.data_filter_sql;
        if (dbName.toLowerCase() !== 'nextrace_cd6' || activeOp !== 1920 || code !== 12 || !filter) {
          throw new Error('Could not verify the scope for this empty measurement repair.');
        }
        const emptyMeasurementSql = `UPDATE [NexTrace_CD6].[dbo].[TA_BUFFER_TABLE] WITH (ROWLOCK)\nSET DATA = '', [Counter] = 0, PROCESSING_ERROR = 0\nWHERE StationOP = 1920 AND PROCESSING_ERROR = 12\n  AND (${filter});`;
        setAnalysis({ ...initAnalysis(), catalogEntry, emptyMeasurementSql });
        openAnalysis();
        await validate(filter, null);
        finish();
        return;
      }

      // Fast path for non-mapping errors: single validate-fix call
      if (!headerSampleOnly && catalogEntry && catalogEntry.category !== 'mapping') {
        const dfs = errorEntry.data_filter_sql ?? null;
        const resetSql = buildResetSql(activeOp, code, dbName, dfs, errorEntry.Records);
        setAnalysis({ ...initAnalysis(), catalogEntry, resetSql, loading: false });
        openAnalysis();
        await validate(dfs, null);
        finish();
        return;
      }

      // Mapping errors: ensure signature is available before analysis
      let dataFilterSql: string | null = errorEntry.data_filter_sql ?? null;
      const needsSignature = !headerSampleOnly && errorEntry.headers === undefined && dataFilterSql === null;
      total = 3 + (needsSignature ? 1 : 0);

      if (needsSignature) {
        report('Resolving error signature…');
        try {
          const variants = await requestAnalysis(() => ApiService.getTraceErrorSignature(activeOp, code, signal));
          dataFilterSql = variants[0]?.data_filter_sql ?? null;
          const seen = new Set<string>();
          const deduped = variants.filter(v => {
            if (v.data_filter_sql) return true;
            const key = (v.headers ?? []).join('|');
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
          const enrichedVariants = deduped.length > 0 ? deduped : variants.slice(0, 1);
          setErrors(prev => {
            const base = prev.find(x => x.Error_Code === code && x.headers === undefined);
            if (!base) return prev;
            const rest = prev.filter(x => !(x.Error_Code === code && x.headers === undefined));
            const enriched = enrichedVariants.map(v => ({ ...base, ...v }));
            return [...rest, ...enriched].sort((a, b) => b.Records - a.Records);
          });
        } catch (e) {
          if ((e as Error).name === 'AbortError' || ApiService.isConnectionFailure(e)) throw e;
        }
        processed++;
      }

      report('Fetching raw record…');
      let recordId = errorEntry.sample_id ?? errorEntry.Oldest_ID;
      let rawRes = await requestAnalysis(() => ApiService.getTraceDataRaw(recordId, signal, dbName, code === 12 || headerSampleOnly));
      if (headerSampleOnly) {
        if (!rawRes.found || !rawRes.data || (rawRes.scope?.station_op != null && rawRes.scope.station_op !== activeOp)) {
          throw new Error('No matching sample remains. Reload the error variants.');
        }
        setAnalysis({ ...initAnalysis(), catalogEntry, rawData: rawRes.data, emptyHeaderSample: rawRes.scope });
        openAnalysis();
        finish();
        return;
      }

      let rawScope: Partial<TraceBufferDataScope> | undefined = rawRes.scope;
      if (!rawRes.found || !rawRes.data) {
        const candidates = await requestAnalysis(() => ApiService.getTraceBufferDataSamples(activeOp, code, dataFilterSql, signal, dbName));
        const sample = candidates.find(candidate => candidate.data) ?? candidates[0];
        if (!sample) throw new Error('No matching sample remains in this database. Reload the error variants and try again.');
        recordId = sample.ID;
        rawRes = { data: sample.data, found: true };
        rawScope = sample;
        setSelectedError(previous => previous ? { ...previous, sample_id: sample.ID } : previous);
      }
      processed++;
      report('Analyzing mapping…');
      const raw = rawRes.data;
      const result = await requestAnalysis(() => ApiService.analyzeTraceMapping(recordId, signal, dbName));
      processed++;
      const onlyInData = result.diff.filter(d => d.Status === 'Only in data!');
      const groupId = result.group_id;

      if (groupId && onlyInData.length > 0) total++;
      if (groupId) total++;
      report('Checking mapping position…');

      let nextOffset = 0;
      if (groupId && onlyInData.length > 0) {
        try {
          const nxt = await requestAnalysis(() => ApiService.getTraceNextPosition(groupId, signal));
          nextOffset = nxt.next_position;
        } catch (e) { if ((e as Error).name === 'AbortError' || ApiService.isConnectionFailure(e)) throw e; }
        processed++;
      }
      report('Loading current mapping…');

      let mappingRows: TraceMappingRow[] = [];
      const sampleRecords: TraceErrorSample[] = [];
      if (groupId) {
        mappingRows = await requestAnalysis(() => ApiService.getTraceMappingForGroup(groupId, dbName, signal));
        processed++;
      }

      // Known mapped headers let parseDataString recognize a header name the
      // station split with an extra comma (e.g. "SPARE 1" -> "SPARE","1") instead
      // of misreading the shifted values that follow as bogus/duplicate headers.
      const mappedHeaderSet = new Set(mappingRows.map(r => r.NAME_IN_HEADER));
      const dataRows = parseDataString(raw, mappedHeaderSet);
      const splitHeaderPairs = findKnownSplitHeaderPairs(raw, mappedHeaderSet);

      const error12Variant = (code === 12) ? detectError12Variant(dataRows, result, groupId ? mappingRows : null) : null;
      setStep3NoHeadersMode(error12Variant === 'no_headers' && dataRows.length === 0 ? 'clear_data' : 'manual_columns');

      // Compute trailing empty token count for the trailing_empty_tokens variant
      const lastRealIdx12 = [...dataRows].map((r, i) => (r.header?.trim() ? i : -1)).filter(i => i >= 0).pop() ?? -1;
      const trailingEmptyRows = lastRealIdx12 >= 0 ? dataRows.slice(lastRealIdx12 + 1) : [];
      const trailingCommaCount = error12Variant === 'trailing_empty_tokens' ? trailingEmptyRows.length * 2 : 0;

      const missingDataRows = dataRows.filter(r => r.header && !mappedHeaderSet.has(r.header));
      const sourceRows = (error12Variant === 'missing_columns')
        ? missingDataRows
        : (error12Variant === 'trailing_empty_tokens' || error12Variant === 'empty_headers')
          ? []   // no INSERT mapping for these variants — handled per-row
          : dataRows.filter(r => r.header?.trim());
      const startPos = (error12Variant === 'missing_columns' && mappingRows.length > 0)
        ? Math.max(...mappingRows.map(r => r.POSITION ?? 0)) + 1
        : 1;
      const editRows: EditableMapRow[] = sourceRows.map(r => ({
        NAME_IN_HEADER: r.header,
        DISPLAY_NAME: r.header,
        TYPE: '',
        FTC: false,
        FTQ_Error: false,
        FTQ_ErrorGroup: '',
        FTQ_TestOrder: '',
        Report: false,
        AssemblyName: '',
        Numeric: !/\bBARCODE\b/i.test(r.header) && autoDetectNumeric(r.header, r.value),
        Multiplier: '1.0',
        UOMCode: '',
        Y_Axis: true,
        X_Axis: true,
      }));
      const effectiveGroupId = groupId ?? result.operation_id ?? null;
      const insertSql = (editRows.length > 0 && (effectiveGroupId !== null || error12Variant === 'no_mapping'))
        ? buildInsertSql(effectiveGroupId, editRows, startPos, dbName)
        : '';
      const dfsC = (error12Variant === 'no_headers' && dataRows.length === 0)
        ? NULL_DATA_FILTER
        : (errorEntry.data_filter_sql ?? null);
      const classifiedMapping = errorEntry.detected_variant === 'missing_columns';
      if (classifiedMapping && (!dataFilterSql || errorEntry.headers?.length !== dataRows.length
        || dataRows.some(row => row.header !== errorEntry.headers?.[row.pos]))) {
        throw new Error('The DATA structure changed. Reload the error variants before repairing.');
      }
      const retryFilter = classifiedMapping && error12Variant === 'missing_columns' && !missingDataRows.length
        && groupId && dataFilterSql && (result.station_op == null || result.station_op === activeOp)
        ? buildMappedRetryFilter(dbName, groupId, dataFilterSql) : undefined;
      const resetSql = buildResetSql(activeOp, code, dbName, retryFilter ?? dfsC, errorEntry.Records);
      const isDuplicate = error12Variant === 'duplicate_columns';
      let duplicateFilter: string | undefined;
      if (isDuplicate) {
        const scope = getEmptyHeaderRepairScope(recordId, dataFilterSql, raw, dataRows);
        const classified = errorEntry.detected_variant === 'duplicate_columns';
        if (!scope || (classified && (!dataFilterSql || errorEntry.headers?.length !== dataRows.length
          || dataRows.some(row => row.header !== errorEntry.headers?.[row.pos])))) {
          throw new Error('The DATA structure has changed. Reload the error variants before repairing.');
        }
        duplicateFilter = classified ? scope.filter : `(${scope.filter}) AND (${buildHeaderStructureGuard(scope.headers)})`;
      }
      const fixEdits: FixDataEdit[] = isDuplicate
        ? suggestDuplicateEdits(dataRows, mappingRows)
        : dataRows.map(r => ({ pos: r.pos, delete: false, newHeader: r.header }));
      const activeFixes = fixEdits.filter(f => f.delete || f.newHeader !== dataRows[f.pos]?.header);
      const gluedHeaders = dataRows.filter(r => r.issue === 'Missing comma (auto-repaired)').map(r => r.header);
      const glueFixSql = gluedHeaders.length > 0
        ? buildGluedTokenFixSql(raw, gluedHeaders, activeOp, code, dbName)
        : '';
      const splitHeaderFixSql = splitHeaderPairs.length > 0
        ? buildSplitHeaderFixSql(splitHeaderPairs, activeOp, code, dbName)
        : '';
      const emptyHeaderRows = dataRows.filter(r => r.issue === 'Empty header');
      const emptyHeaderRepair = error12Variant === 'empty_headers'
        ? getEmptyHeaderRepairScope(recordId, errorEntry.data_filter_sql, raw, dataRows)
        : null;
      if (error12Variant === 'empty_headers') {
        setEmptyHeaderActions(emptyHeaderRows.map(r => ({
          pairIndex: r.pos,
          value: r.value,
          action: 'rename',
          newName: '',
          numeric: false,
        })));
        if (emptyHeaderRepair && groupId && (result.station_op === null || result.station_op === activeOp)) {
          report('Loading matching repair samples…');
          const filter = `(${emptyHeaderRepair.filter}) AND (${buildHeaderStructureGuard(emptyHeaderRepair.headers)})`;
          try {
            const samples = await atCheckpoint(() => ApiService.getTraceBufferDataSamples(activeOp, code, filter, signal, dbName));
            signal.throwIfAborted();
            setEhSamples(samples);
          } catch (error) {
            if (signal.aborted) throw error;
          }
        }
      }
      setAnalysis({
        loading: false, result, rawData: raw, dataRows, error: null,
        insertSql, resetSql, nextOffset: startPos, editRows, fixEdits,
        duplicateFilter, mappedRetry: !!retryFilter,
        fixSql: isDuplicate ? '' : buildFixDataSql(raw, activeFixes, activeOp, code, dbName),
        sqlExecuted: false, resetExecuted: false, fixExecuted: false,
        catalogEntry, error12Variant, trailingCommaCount, mappingRows, sampleRecords,
        glueFixSql, glueExecuted: false,
        splitHeaderFixSql, splitHeaderPairs, splitHeaderExecuted: false,
        emptyHeaderRepair, emptyHeaderSample: rawScope,
      });
      if (duplicateFilter) {
        report('Loading matching duplicate samples…');
        const samples = await requestAnalysis(() => ApiService.getTraceBufferDataSamples(activeOp, code, duplicateFilter, signal, dbName));
        setDupDataSamples(samples);
      }
      openAnalysis();
      await validate(duplicateFilter ?? dataFilterSql, buildPatternSql(error12Variant, emptyHeaderRows), retryFilter);
      finish();
    } catch (err: unknown) {
      if (abortMapRef.current.get('pipeline') !== ctrl) return;
      abortMapRef.current.delete('pipeline');
      setFixValidLoading(false);
      if ((err as Error).name === 'AbortError') {
        // Cancelado externamente (Stop / cambio de estación / cierre del wizard) —
        // quien lo canceló ya limpió la bandeja; aquí solo soltamos el estado local.
        setPipelineState(null);
        return;
      }
      const failed = { phase: 'analyze' as const, pct: lastPct, label: '', error: (err as Error).message };
      if (analysisReady) setFixValidationError(failed.error);
      else setPipelineState(failed);
      publishPipelineTask(failed);
    }
  };

  const updateEditRow = (idx: number, field: keyof EditableMapRow, val: string | boolean) => {
    setAnalysis(prev => {
      if (!prev) return prev;
      // If editRows is empty (fallback case), rebuild from dataRows vs mappingRows first
      let base = prev.editRows;
      if (base.length === 0 && prev.dataRows.length > 0) {
        const mhSet = new Set((prev.mappingRows ?? []).map(r => r.NAME_IN_HEADER));
        const src = (prev.error12Variant === 'missing_columns')
          ? prev.dataRows.filter(r => r.header?.trim() && !mhSet.has(r.header))
          : prev.dataRows.filter(r => r.header?.trim());
        base = src.map(r => ({
          NAME_IN_HEADER: r.header, DISPLAY_NAME: r.header, TYPE: '',
          FTC: false, FTQ_Error: false, FTQ_ErrorGroup: '',
          FTQ_TestOrder: '', Report: false, AssemblyName: '',
          Numeric: true,
          Multiplier: '1.0', UOMCode: '', Y_Axis: true, X_Axis: true,
        }));
      }
      const editRows = base.map((r, i) => i === idx ? { ...r, [field]: val } : r);
      const currentMapping = prev.mappingRows ?? [];
      const startPos = (prev.error12Variant === 'missing_columns' && currentMapping.length > 0)
        ? Math.max(...currentMapping.map(r => r.POSITION ?? 0)) + 1
        : prev.nextOffset;
      const effectiveGroupId = prev.result?.group_id ?? prev.result?.operation_id ?? null;
      const insertSql = (editRows.length > 0 && (effectiveGroupId !== null || prev.error12Variant === 'no_mapping'))
        ? buildInsertSql(effectiveGroupId, editRows, startPos, dbName) : '';
      return { ...prev, editRows, insertSql };
    });
  };

  // Step 3 can gain new unmapped headers after a Current mapping edit. Update by
  // header (rather than the visible table index) so a newly surfaced row gets its
  // own persisted draft instead of mutating an older draft row.
  const updateEditRowByHeader = (header: string, field: keyof EditableMapRow, val: string | boolean) => {
    setAnalysis(prev => {
      if (!prev) return prev;
      const mappedHeaders = new Set((prev.mappingRows ?? []).map(row => row.NAME_IN_HEADER));
      const sourceRows = prev.error12Variant === 'missing_columns'
        ? prev.dataRows.filter(row => row.header?.trim() && !mappedHeaders.has(row.header))
        : prev.dataRows.filter(row => row.header?.trim());
      const existingRows = new Map<string, EditableMapRow>(
        prev.editRows.map(row => [row.NAME_IN_HEADER, row] as [string, EditableMapRow])
      );
      const editRows = sourceRows.map(dataRow => {
        const row: EditableMapRow = existingRows.get(dataRow.header) ?? {
          NAME_IN_HEADER: dataRow.header,
          DISPLAY_NAME: dataRow.header,
          TYPE: '',
          FTC: false,
          FTQ_Error: false,
          FTQ_ErrorGroup: '',
          FTQ_TestOrder: '',
          Report: false,
          AssemblyName: '',
          Numeric: true,
          Multiplier: '1.0',
          UOMCode: '',
          Y_Axis: true,
          X_Axis: true,
        };
        return dataRow.header === header ? { ...row, [field]: val } : row;
      });
      const currentMapping = prev.mappingRows ?? [];
      const startPos = prev.error12Variant === 'missing_columns' && currentMapping.length > 0
        ? Math.max(...currentMapping.map(row => row.POSITION ?? 0)) + 1
        : prev.nextOffset;
      const effectiveGroupId = prev.result?.group_id ?? prev.result?.operation_id ?? null;
      const insertSql = editRows.length > 0 && (effectiveGroupId !== null || prev.error12Variant === 'no_mapping')
        ? buildInsertSql(effectiveGroupId, editRows, startPos, dbName)
        : '';
      return { ...prev, editRows, insertSql };
    });
  };

  const updateFixEdit = (pos: number, field: 'delete' | 'newHeader', val: boolean | string) => {
    setDupPreviewConfirmed(false);
    setDupPreviewExpanded(false);
    const errorCode = selectedError?.Error_Code ?? 0;
    setAnalysis(prev => {
      if (!prev) return prev;
      const fixEdits = prev.fixEdits.map(f => f.pos === pos ? { ...f, [field]: val } : f);
      const changed = fixEdits.filter(f => f.delete || f.newHeader !== (prev.dataRows[f.pos]?.header ?? ''));
      if (prev.error12Variant === 'duplicate_columns') return { ...prev, fixEdits };
      return { ...prev, fixEdits, fixSql: buildFixDataSql(prev.rawData, changed, activeOp ?? 0, errorCode, dbName) };
    });
  };

  const execSqlWizard = async (key: string, sql: string, onDone: () => void) => {
    if (step !== 1 && fixValidLoading) {
      onToast('Wait for record validation to finish.', 'info');
      return;
    }
    if (abortMapRef.current.has(key)) return;
    const ctrl = new AbortController();
    abortMapRef.current.set(key, ctrl);
    setExecLoading(prev => ({ ...prev, [key]: true }));
    try {
      const res = await ApiService.runTraceAuditSql(sql, ctrl.signal);
      if (!res.success) throw new Error('SQL execution failed.');
      if (activeOp !== null) {
        staleErrorScopes.current.add(classificationScope);
        backgroundAnalysis.invalidate(activeOp);
      }
      if (res.rows_affected === 0) {
        if (step === 1 && activeOp !== null) void fetchErrors(String(activeOp));
        onToast('No rows were changed. Refresh the analysis and review the SQL.', 'info');
        return;
      }
      if (res.rows_affected < 0) {
        onToast('SQL Server did not report how many rows changed.', 'info');
        if (key === 'insert') return;
      } else {
        onToast(`Executed successfully. Rows affected: ${res.rows_affected}.`, 'success');
        if (activeOp !== null && (key.includes('reset') || WIZARD_REQUEUE_ACTIONS.has(key) || key.startsWith('station-header-'))) {
          setRequeuedScope(classificationScope);
        }
      }
      if (key.includes('reset')) {
        const fixCode = analysis?.catalogEntry?.code ?? selectedError?.Error_Code ?? null;
        if (fixCode !== null) {
          void ApiService.recordFixSuccess(fixCode, selectedError?.detected_variant ?? null).catch(() => {});
        }
      }
      onDone();
    } catch (err: unknown) {
      if ((err as Error).name === 'AbortError') return;
      onToast((err as Error).message, 'error');
    } finally {
      abortMapRef.current.delete(key);
      setExecLoading(prev => ({ ...prev, [key]: false }));
    }
  };

  const runLookup = async () => {
    const selectedSource = lookupSources.find(s => s.ID === lookupSourceId);
    if (!selectedSource) { onToast('Select a data source.', 'error'); return; }
    setLookupLoading(true);
    setLookupResult(null);
    try {
      const filters: LookupFilter[] = [];
      const sid = stationInfo[0]?.station_id;
      if (sid) filters.push({ column: 'StationID', operator: '=', value: String(sid), value2: '' });
      if (lookupTsMode !== 'none' && lookupTsFrom) {
        if (lookupTsMode === 'after')  filters.push({ column: 'Timestamp', operator: '>=', value: lookupTsFrom, value2: '' });
        if (lookupTsMode === 'before') filters.push({ column: 'Timestamp', operator: '<=', value: lookupTsFrom, value2: '' });
        if (lookupTsMode === 'exact')  filters.push({ column: 'Timestamp', operator: '=',  value: lookupTsFrom, value2: '' });
        if (lookupTsMode === 'between' && lookupTsTo)
          filters.push({ column: 'Timestamp', operator: 'BETWEEN', value: lookupTsFrom, value2: lookupTsTo });
      }
      const result = await ApiService.runLookupQuery({
        db: selectedSource.Database,
        table: selectedSource.Table,
        schema_name: selectedSource.Schema,
        filters,
        order_by: lookupTsMode !== 'none' ? 'Timestamp' : undefined,
        order_dir: lookupOrderDir,
        top: lookupTop,
      });
      setLookupResult(result);
      setLookupSql(result.sql ?? '');
      setLookupResultOpen(true);
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
    } finally {
      setLookupLoading(false);
    }
  };

  const STEPS = [
    { num: 1, label: 'Select Operation' },
    { num: 2, label: 'Analyze' },
    { num: 3, label: 'Fix' },
  ];

  const backToErrors = () => {
    if (activeOp !== null && staleErrorScopes.current.has(classificationScope)) {
      void fetchErrors(String(activeOp));
      return;
    }
    setStep(1);
    setSelectedError(null);
    setAnalysis(null);
    setFixValidation(null);
    setExcludedHeaders(new Set());
    setRemoveSelectedPositions(new Set());
  };

  const finishFix = () => {
    onDone();
    if (initialRecordId === undefined) backToErrors();
  };

  // Agrupar errors por Error_Code para el nuevo diseño de Active Errors
  const errorGroups = useMemo(() => {
    if (!summaryLoaded) return [];
    const variantsByCode = backgroundAnalysis.results;
    return errors.map(entry => ({
      code: entry.Error_Code,
      totalRecords: entry.Records,
      dateFrom: entry.Date_From,
      dateTo: entry.Date_To,
      messages: entry.messages,
      messageGroups: entry.message_groups,
      allVariants: (variantsByCode[entry.Error_Code] ?? []).map(variant =>
        entry.Error_Code === 12 ? scopeHeaderVariant(variant, entry.Latest_ID) : variant
      ),
      variantsLoaded: Object.hasOwn(variantsByCode, entry.Error_Code),
      entry,
    }));
  }, [errors, summaryLoaded, backgroundAnalysis.results]);
  const selectedErrorGroup = errorGroups.find(group => group.code === selectedError?.Error_Code);
  const detectedPlcMarker = getDetectedPlcMarker(
    [...(selectedError?.headers ?? []), ...(analysis?.dataRows.map(row => row.header) ?? [])],
    selectedError?.sample_message ?? '',
  );
  const plcRepairTarget = step !== 1 && !analysis?.mappedRetry
    ? getPlcHeaderTarget(
      dbName, activeOp, selectedError, selectedErrorGroup?.entry, selectedErrorGroup?.allVariants,
      {
        data: analysis?.rawData || undefined,
        stationId: analysis?.emptyHeaderSample?.station_id,
        hasMissingHeader: Boolean(
          analysis?.result ? analysis.error12Variant === 'empty_headers' : detectedPlcMarker,
        ),
      },
    )
    : null;
  const headerSearch = !!plcRepairTarget && 'sampleId' in plcRepairTarget;
  const plcRepairKey = headerSearch ? 'plc-header' : 'zero-data-selected';
  const OtherFixes = headerSearch ? 'details' : 'div';

  const plcPanel = plcRepairTarget && (
    <section key={JSON.stringify(plcRepairTarget)} className="space-y-2 rounded-2xl border border-slate-200 bg-white pt-4 dark:border-neutral-700 dark:bg-neutral-900">
      <h3 className="px-4 text-sm font-bold text-slate-800 dark:text-neutral-100">
        {headerSearch ? 'PLC header repair' : 'DATA cleanup'}
      </h3>
      <PlcHeaderRepair
        target={plcRepairTarget}
        guided={headerSearch}
        detectedMarker={detectedPlcMarker}
        applying={sqlExecuting || fixValidLoading}
        onReview={sql => onConfirmSql(sql, () => execSqlWizard(plcRepairKey, sql, () => {
          void fetchErrors(String(plcRepairTarget.stationOp));
        }))}
      />
    </section>
  );

  // Una vez cargados los errores de initialOp, simula el click en el grupo de
  // initialErrorCode — mismo efecto que el usuario clickeando el header a mano
  // (deep-link desde "Fix now" en el popup de Drain).
  useEffect(() => {
    if (autoClassifyTriggeredRef.current || initialErrorCode === undefined || loadingErrors) return;
    if (!errorGroups.some(g => g.code === initialErrorCode)) return;
    autoClassifyTriggeredRef.current = true;
    groupHeaderRefs.current.get(initialErrorCode)?.click();
  }, [errorGroups, loadingErrors, initialErrorCode]);

  useEffect(() => {
    if (backgroundAnalysis.status?.state !== 'done' || selectedCode === null) return;
    const variants = backgroundAnalysis.results[selectedCode];
    if (variants && (variants.length > 1 || (variants[0] && !variants[0].pattern_sql))) {
      setExpandedCodes(previous => new Set(previous).add(selectedCode));
    }
  }, [backgroundAnalysis.status?.state, backgroundAnalysis.results, selectedCode]);

  // Deep-link desde Structure Timeline ("Map these columns" de un segmento): no hay
  // un error real todavía (puede ser backlog PROCESSING_ERROR=0 sin drenar) así que
  // no esperamos errorGroups — analizamos directo el sample_id del segmento, igual
  // que un click de grupo real pero con headers ya conocidos (sin re-detectar firma).
  useEffect(() => {
    if (autoRecordTriggeredRef.current || initialRecordId === undefined || activeOp === null) return;
    autoRecordTriggeredRef.current = true;
    const entry: TraceActiveError = {
      Error_Code: 12,
      Records: initialRecordCount ?? 1,
      Oldest_ID: initialRecordId,
      Latest_ID: initialRecordId,
      Date_From: '',
      Date_To: '',
      headers: initialSegmentHeaders ?? [],
      data_filter_sql: null,
      sample_id: initialRecordId,
    };
    setSelectedError(entry);
    pipelineRetryRef.current = () => { void runAnalysisPipeline(entry, 0, 100); };
    void runAnalysisPipeline(entry, 0, 100);
  }, [activeOp, initialRecordId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AnimatePresence>
      {open && !minimized && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
          onClick={e => { if (e.target === e.currentTarget) onClose(); }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 16 }}
            transition={{ type: 'spring', stiffness: 400, damping: 28 }}
            className="relative bg-white dark:bg-neutral-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-neutral-800 w-full max-w-[95vw] lg:max-w-[75vw] flex flex-col overflow-hidden select-text"
            style={{ maxHeight: 'min(94vh, calc(100dvh - 2rem))' }}
          >
            {/* Modal header */}
            <div className="shrink-0 px-4 sm:px-8 lg:px-14 pt-6 lg:pt-8 pb-5 lg:pb-7 border-b border-slate-100 dark:border-neutral-800">
              <div className="flex items-start justify-between mb-6">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500">Buffer Error Resolution</p>
                  <h2 className="text-[20px] font-bold text-slate-900 dark:text-neutral-100 tracking-tight mt-0.5">Fix Error Wizard</h2>
                </div>
                <button
                  onClick={onClose}
                  className="w-8 h-8 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer text-[16px]"
                >
                  ✕
                </button>
              </div>

              {/* Step indicators */}
              <div className="flex items-center justify-center">
                {STEPS.map((s, i) => {
                  const done = step > s.num;
                  const active = step === s.num;
                  return (
                    <div key={s.num} className="flex items-center">
                      <div className="flex flex-col items-center gap-1.5">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-[12px] font-bold transition-all ${
                          done  ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400' :
                          active ? 'bg-sky-600 text-white shadow-md shadow-sky-600/30' :
                                   'bg-slate-100 text-slate-400 dark:bg-neutral-800 dark:text-neutral-500'
                        }`}>
                          {done ? <Check className="w-3.5 h-3.5" /> : `0${s.num}`}
                        </div>
                        <span className={`text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap ${
                          active ? 'text-sky-600 dark:text-sky-400' :
                          done   ? 'text-emerald-600 dark:text-emerald-400' :
                                   'text-slate-400 dark:text-neutral-500'
                        }`}>{s.label}</span>
                      </div>
                      {i < STEPS.length - 1 && (
                        <div className={`h-px w-48 mx-6 mb-5 transition-colors ${done ? 'bg-emerald-400' : 'bg-slate-200 dark:bg-neutral-700'}`} />
                      )}
                    </div>
                  );
                })}
              </div>
              <AnimatePresence>
                {step !== 1 && assemblyStations.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -15 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 22 }}
                    className="mt-5 flex w-fit items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300"
                  >
                    <Link2 className="h-4 w-4 shrink-0" />
                    <span className="text-xs font-semibold">
                      This station assembles another component
                      <span className="ml-2 font-mono text-[11px] font-normal">{assemblyStations.join(', ')}</span>
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Content */}
            <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 lg:px-14 py-6 lg:py-8">
              <AnimatePresence initial={false}>
                {step !== 1 && stationInfo.length > 0 && (
                  <motion.div
                    key="station-info-persistent"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                    className="flex flex-wrap gap-2 mb-6"
                  >
                    {stationInfo.map(s => (
                      <div
                        key={s.station_id}
                        className="flex items-center gap-3 px-4 py-2.5 rounded-xl border border-slate-100 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-900"
                      >
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500">Station ID</p>
                          <p className="text-[12px] font-mono font-semibold text-slate-800 dark:text-neutral-100">{s.station_id}</p>
                        </div>
                        <div className="w-px h-6 bg-slate-200 dark:bg-neutral-700" />
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500">Group ID</p>
                          <p className="text-[12px] font-mono font-semibold text-slate-800 dark:text-neutral-100">{s.id_group}</p>
                        </div>
                        {s.group_description && (
                          <>
                            <div className="w-px h-6 bg-slate-200 dark:bg-neutral-700" />
                            <div>
                              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500">Grupo</p>
                              <p className="text-[12px] font-semibold text-slate-600 dark:text-neutral-300 max-w-[160px] truncate">{s.group_description}</p>
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
              <AnimatePresence mode="wait">
                {step === 1 && (
                  <motion.div
                    key="wiz_step1"
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    transition={{ duration: 0.18 }}
                    className="space-y-6"
                  >
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 mb-2">Station OP Number</p>
                      <div className="flex gap-3">
                        <input
                          type="number"
                          placeholder="e.g. 1435"
                          value={opInput}
                          onChange={e => setOpInput(e.target.value)}
                          onKeyDown={e => {
                            if (e.key !== 'Enter') return;
                            e.preventDefault();
                            e.stopPropagation();
                            if (!loadingErrors && !sqlExecuting) void fetchErrors();
                          }}
                          className="flex-1 px-4 py-3 rounded-xl border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[14px] text-slate-800 dark:text-neutral-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-50 dark:focus:ring-sky-900/20 transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => fetchErrors()}
                          disabled={loadingErrors || sqlExecuting || !opInput.trim()}
                          className="flex items-center gap-2 px-5 py-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[13px] font-semibold transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                        >
                          {loadingErrors ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                          Fetch
                        </button>
                      </div>
                    </div>

                    {/* ── Station info pills ────────────────────────────── */}
                    <AnimatePresence>
                      {!loadingErrors && stationInfo.length > 0 && (
                        <motion.div
                          key="station-info"
                          initial={{ opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.2 }}
                          className="flex flex-wrap gap-2"
                        >
                          {stationInfo.map(s => (
                            <div
                              key={s.station_id}
                              className="flex items-center gap-3 px-4 py-2.5 rounded-xl border border-slate-100 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-900"
                            >
                              <div>
                                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500">Station ID</p>
                                <p className="text-[12px] font-mono font-semibold text-slate-800 dark:text-neutral-100">{s.station_id}</p>
                              </div>
                              <div className="w-px h-6 bg-slate-200 dark:bg-neutral-700" />
                              <div>
                                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500">Group ID</p>
                                <p className="text-[12px] font-mono font-semibold text-slate-800 dark:text-neutral-100">{s.id_group}</p>
                              </div>
                              {s.group_description && (
                                <>
                                  <div className="w-px h-6 bg-slate-200 dark:bg-neutral-700" />
                                  <div>
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500">Grupo</p>
                                    <p className="text-[12px] font-semibold text-slate-600 dark:text-neutral-300 max-w-[160px] truncate">{s.group_description}</p>
                                  </div>
                                </>
                              )}
                            </div>
                          ))}
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {!loadingErrors && summaryLoaded && activeOp !== null && stationInfo.map(station => (
                      <div key={JSON.stringify([dbName, activeOp, station.station_id])}>
                        <StationHeaderSearch
                          stationId={station.station_id} stationOp={activeOp} dbName={dbName}
                          applying={sqlExecuting}
                          onReview={sql => onConfirmSql(sql, () => execSqlWizard(`station-header-${station.station_id}`, sql, () => {
                            void fetchErrors(String(activeOp));
                          }))}
                        />
                      </div>
                    ))}

                    {/* ── Fetch loading animation ───────────────────────── */}
                    <AnimatePresence>
                      {loadingErrors && (
                        <motion.div
                          key="fetch-scanning"
                          initial={{ opacity: 0, scale: 0.96 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.96 }}
                          transition={{ duration: 0.2 }}
                          className="flex flex-col items-center gap-6 py-8"
                        >
                          {/* Radar scanner */}
                          <div className="relative w-28 h-28 shrink-0">
                            {/* Pulse ring */}
                            <motion.div
                              className="absolute inset-0 rounded-full border border-sky-400/40"
                              animate={{ scale: [1, 1.5, 1], opacity: [0.6, 0, 0.6] }}
                              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                            />
                            {/* Static rings */}
                            <div className="absolute inset-0 rounded-full border border-sky-400/10" />
                            <div className="absolute inset-4 rounded-full border border-sky-400/15" />
                            {/* Spinning sweep arc */}
                            <motion.div
                              className="absolute inset-0 rounded-full"
                              style={{ borderTop: '2px solid rgb(56 189 248)', borderRight: '2px solid transparent', borderBottom: '2px solid transparent', borderLeft: '2px solid transparent' }}
                              animate={{ rotate: 360 }}
                              transition={{ duration: 1.8, repeat: Infinity, ease: 'linear' }}
                            />
                            {/* Counter-spin arc */}
                            <motion.div
                              className="absolute inset-3 rounded-full opacity-40"
                              style={{ borderBottom: '1.5px solid rgb(56 189 248)', borderLeft: '1.5px solid transparent', borderRight: '1.5px solid transparent', borderTop: '1.5px solid transparent' }}
                              animate={{ rotate: -360 }}
                              transition={{ duration: 2.8, repeat: Infinity, ease: 'linear' }}
                            />
                            {/* Center icon */}
                            <div className="absolute inset-0 flex items-center justify-center">
                              <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-400/30 flex items-center justify-center">
                                <Database className="w-5 h-5 text-sky-400" />
                              </div>
                            </div>
                          </div>

                          {/* Title */}
                          <div className="text-center space-y-1">
                            <p className="text-[14px] font-black tracking-tight text-slate-800 dark:text-neutral-100">
                              Scanning OP {opInput}
                            </p>
                            <p className="text-[11px] text-neutral-400 dark:text-neutral-500">
                              Analyzing buffer records…
                            </p>
                          </div>

                          {/* Sequential step messages */}
                          <motion.div
                            className="w-full max-w-xs space-y-1.5"
                            initial="hidden"
                            animate="show"
                            variants={{ hidden: {}, show: { transition: { staggerChildren: 0.45, delayChildren: 0.2 } } }}
                          >
                            {[
                              'Querying TA_BUFFER_TABLE',
                              'Grouping by PROCESSING_ERROR',
                              'Sampling DATA strings (10 rec)',
                              'Detecting signature variants',
                            ].map((msg, i) => (
                              <motion.div
                                key={msg}
                                variants={{
                                  hidden: { opacity: 0, x: -10 },
                                  show: { opacity: 1, x: 0, transition: { duration: 0.3, ease: 'easeOut' } },
                                }}
                                className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-slate-50 dark:bg-neutral-800/70 border border-slate-100 dark:border-neutral-700/50"
                              >
                                <span className="text-sky-400 text-[11px] font-bold shrink-0">›</span>
                                <span className="text-[11px] font-mono text-slate-500 dark:text-neutral-400">{msg}</span>
                                <motion.div
                                  className="ml-auto w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0"
                                  animate={{ opacity: [0.3, 1, 0.3] }}
                                  transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.3 }}
                                />
                              </motion.div>
                            ))}
                          </motion.div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {summaryLoaded && !loadingErrors && activeOp !== null && errors.length === 0 && (
                      <motion.div
                        key={`no-errors-${activeOp}`}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25 }}
                        className="flex flex-col items-center gap-4 py-6 px-6 rounded-2xl border border-slate-100 dark:border-neutral-800 bg-slate-50/50 dark:bg-neutral-900/50"
                      >
                        <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-neutral-800 flex items-center justify-center">
                          <CheckCircle2 className="w-5 h-5 text-slate-400 dark:text-neutral-500" />
                        </div>
                        <div className="text-center space-y-1">
                          <p className="text-[13px] font-bold text-slate-700 dark:text-neutral-200">
                            No active errors — OP {activeOp}
                          </p>
                          <p className="text-[11px] text-slate-400 dark:text-neutral-500 leading-relaxed">
                            No records with <span className="font-mono">PROCESSING_ERROR &gt; 0</span> were found in the active buffer.
                          </p>
                        </div>
                        <div className="w-full space-y-1.5 text-[11px] text-slate-500 dark:text-neutral-400">
                          <p className="font-semibold uppercase tracking-widest text-[10px] text-slate-400 dark:text-neutral-500 mb-2">Possible causes</p>
                          {[
                            'Records were already processed successfully (PROCESSING_ERROR = 0)',
                            'The OP has no records in TA_BUFFER_TABLE — check the number',
                            'Previous errors were resolved and moved to TA_BUFFER_TABLE_DONE',
                          ].map(cause => (
                            <div key={cause} className="flex items-start gap-2">
                              <span className="text-slate-300 dark:text-neutral-600 mt-0.5 shrink-0">·</span>
                              <span>{cause}</span>
                            </div>
                          ))}
                        </div>

                      </motion.div>
                    )}

                    {errorGroups.length > 0 && (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <h3 className="text-[11px] font-bold uppercase tracking-widest text-slate-500 dark:text-neutral-400">
                            SQL error summary — OP {activeOp}
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-neutral-300">
                            Select an error to analyze its records.
                          </p>
                        </div>
                        {(() => {
                          return errorGroups.map(group => {
                            const ce = ERROR_CATALOG_MAP.get(group.code);
                            const codeProgress = describeWizardErrorProgress(
                              backgroundAnalysis.status, group.code, Boolean(backgroundAnalysis.connectionError), backgroundPaused,
                            );
                            const isLoadingThisGroup = codeProgress?.tone === 'active';
                            const isExpanded = expandedCodes.has(group.code);
                            const variant = group.allVariants[0];
                            const canExpand = group.allVariants.length > 1 || Boolean(variant && (
                              !variant.pattern_sql || (group.code === 12 && canAnalyzeMissingHeader(variant))
                            ));
                            const hasVariants = Boolean(variant);
                            const showVariantCards = isExpanded && canExpand;
                            const isGroupSelected = !showVariantCards && selectedError?.Error_Code === group.code;

                            const handleGroupHeaderClick = () => {
                              if (!group.variantsLoaded) {
                                if (activeOp !== null) backgroundAnalysis.start(activeOp, group.code);
                                return;
                              }
                              if (!variant) return;
                              if (canExpand) {
                                setExpandedCodes(prev => {
                                  const next = new Set(prev);
                                  if (next.has(group.code)) next.delete(group.code); else next.add(group.code);
                                  return next;
                                });
                                return;
                              }
                              const entry = selectErrorVariant(group.entry, variant);
                              setSelectedError(entry);
                              void runAnalysisPipeline(entry, 0, 100);
                            };

                            return (
                              <div key={group.code} className="space-y-1.5">
                                {/* Header compacto del error */}
                                <div
                                  ref={el => { if (el) groupHeaderRefs.current.set(group.code, el); }}
                                  onClick={() => handleGroupHeaderClick()}
                                  className={`flex items-center gap-3 px-4 py-2.5 rounded-xl border-2 transition-all
                                    ${isLoadingThisGroup ? 'border-sky-300 bg-sky-50/60 dark:border-sky-800 dark:bg-sky-950/20' : hasVariants || !group.variantsLoaded ? 'cursor-pointer hover:border-slate-200 dark:hover:border-neutral-700 active:scale-[0.99]' : ''}
                                    ${!isLoadingThisGroup && isGroupSelected ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/20' : ''}
                                    ${!isLoadingThisGroup && !isGroupSelected ? 'border-slate-100 dark:border-neutral-800 bg-slate-50/50 dark:bg-neutral-900/40' : ''}
                                  `}
                                >
                                  <div className="w-3.5 h-3.5 flex items-center justify-center shrink-0">
                                    {canExpand && (
                                      isExpanded
                                        ? <ChevronDown className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
                                        : <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
                                    )}
                                  </div>
                                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isGroupSelected ? 'bg-sky-100 dark:bg-sky-900/30' : 'bg-rose-50 dark:bg-rose-900/20'}`}>
                                    <AlertTriangle className={`w-3.5 h-3.5 ${isGroupSelected ? 'text-sky-600' : 'text-rose-500'}`} />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className={`text-[13px] font-black tracking-tight ${isGroupSelected ? 'text-sky-700 dark:text-sky-300' : 'text-slate-800 dark:text-neutral-100'}`}>
                                        Error {group.code}
                                      </span>
                                      {ce && (
                                        <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-neutral-800 text-[10px] font-semibold text-slate-500 dark:text-neutral-400 uppercase tracking-wide">
                                          {CATEGORY_LABELS[ce.category]}
                                        </span>
                                      )}
                                      <span className="text-[11px] font-semibold text-slate-500 dark:text-neutral-400">
                                        {group.totalRecords.toLocaleString()} records
                                      </span>
                                      <span className="text-[11px] text-slate-400 dark:text-neutral-500">
                                        {group.dateFrom?.slice(0, 10)} → {group.dateTo?.slice(0, 10)}
                                      </span>
                                      {(!group.variantsLoaded || hasVariants) && (
                                        <button
                                          type="button"
                                          aria-expanded={canExpand ? isExpanded : undefined}
                                          onClick={event => { event.stopPropagation(); handleGroupHeaderClick(); }}
                                          className="rounded px-1.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-900/40"
                                        >
                                          {group.variantsLoaded
                                            ? canExpand ? (isExpanded ? 'Hide variants' : 'View variants') : 'Review variant'
                                            : codeProgress?.tone === 'interrupted' ? 'Resume analysis'
                                            : codeProgress ? 'View progress'
                                            : `Analyze Error ${group.code}`}
                                        </button>
                                      )}
                                      {group.variantsLoaded && hasVariants && (
                                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">100% analyzed</span>
                                      )}
                                      {execLoading[`reset_all_${group.code}`] ? (
                                        <button
                                          type="button"
                                          onClick={event => { event.stopPropagation(); abortMapRef.current.get(`reset_all_${group.code}`)?.abort(); }}
                                          className="ml-auto flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl px-3 py-1.5 text-[10px] font-bold transition-all active:scale-95 shadow-md cursor-pointer"
                                        >
                                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                          Stop
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={event => {
                                            event.stopPropagation();
                                            const resetSql = buildResetSql(activeOp ?? 0, group.code, dbName, null, group.totalRecords);
                                            void execSqlWizard(`reset_all_${group.code}`, resetSql, () => {
                                              if (selectedError?.Error_Code === group.code) setSelectedError(null);
                                              void fetchErrors(activeOp?.toString());
                                            });
                                          }}
                                          className="ml-auto flex items-center gap-1.5 bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-3 py-1.5 text-[10px] font-bold transition-all active:scale-95 shadow-md cursor-pointer"
                                        >
                                          <RefreshCw className="w-3.5 h-3.5" />
                                          Reset all
                                        </button>
                                      )}
                                    </div>
                                    {codeProgress && (
                                      <div className={`mt-2 rounded-lg border px-3 py-2 text-xs ${
                                        codeProgress.tone === 'active'
                                          ? 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200'
                                          : codeProgress.tone === 'interrupted'
                                            ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200'
                                            : 'border-slate-200 bg-white text-slate-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
                                      }`}>
                                        <div className="flex items-center justify-between gap-2 font-semibold">
                                          <p className="flex items-center gap-1.5">
                                            {isLoadingThisGroup && <Loader2 aria-hidden="true" className="h-3.5 w-3.5 motion-safe:animate-spin" />}
                                            {codeProgress.label}
                                          </p>
                                          {codeProgress.records && (
                                            <span className="shrink-0 tabular-nums">{codeProgress.records.percent}%</span>
                                          )}
                                        </div>
                                        <p className="mt-0.5">{codeProgress.detail}</p>
                                        {codeProgress.records && (
                                          <progress
                                            aria-label={`Records analyzed for Error ${group.code}`}
                                            value={Math.min(codeProgress.records.checked, codeProgress.records.total)}
                                            max={codeProgress.records.total}
                                            className="mt-1.5 block h-1 w-full accent-sky-600"
                                          />
                                        )}
                                      </div>
                                    )}
                                    <div className="mt-1 space-y-1 text-[11px] text-slate-600 dark:text-neutral-400">
                                      {group.messages.map(({ station_id, message, records }) => (
                                        <div
                                          key={JSON.stringify([station_id, message])}
                                          className="flex gap-2"
                                          title={message}
                                        >
                                          {station_id && <span className="shrink-0 font-mono">{station_id}</span>}
                                          <span className="min-w-0 truncate">{message || 'No error message recorded'}</span>
                                          <span className="shrink-0 tabular-nums">{records.toLocaleString()}</span>
                                        </div>
                                      ))}
                                      {group.messageGroups > group.messages.length && (
                                        <p>Showing the {group.messages.length} most frequent of {group.messageGroups.toLocaleString()} messages.</p>
                                      )}
                                      {group.variantsLoaded && !hasVariants && <p>No matching records remained when analysis ran.</p>}
                                    </div>
                                  </div>
                                  {isGroupSelected && <Check className="w-4 h-4 text-sky-500 shrink-0" />}
                                </div>

                                {/* Cards de variante — al mismo nivel visual */}
                                {showVariantCards && (
                                  <div className="space-y-1.5 pl-3 border-l-2 border-slate-100 dark:border-neutral-800 ml-3">
                                    {group.allVariants.map((v) => {
                                      const isVarSelected = selectedError?.Error_Code === group.code
                                        && selectedError?.data_filter_sql === v.pattern_sql;
                                      const parentEntry = group.entry;
                                      const msgLabel = v.message?.trim() || v.variant;
                                      const dotColor = v.message ? 'bg-amber-400' : 'bg-slate-400';
                                      const hasPlcHeaderError = getDetectedPlcMarker(v.headers, v.sample_message ?? v.message ?? '')
                                        || (group.code === 12 && canAnalyzeMissingHeader(v));
                                      const spanishDesc = (() => {
                                        const m = v.message ?? '';
                                        if (group.code === 12) return ({
                                          no_mapping: 'No mapping configured for this station',
                                          missing_columns: 'Check current mapping against DATA',
                                          mapping_review: 'Mapping differs between stations; analyze the sample',
                                          empty_headers: 'Empty headers in the DATA string',
                                          empty_measurement: 'Empty measurement — can be reprocessed without DATA',
                                          no_headers: 'No recognizable headers in DATA',
                                          duplicate_columns: 'Duplicate headers in DATA',
                                          trailing_empty_tokens: 'Extra empty tokens at the end of DATA',
                                        })[v.variant];
                                        if (!m) return 'No error message recorded';
                                        if (group.code === 11) return 'Malformed DATA string — odd header/value token count';
                                        if (group.code === 85) return 'Assembly genealogy error';
                                        if (m.toUpperCase().startsWith('UNKNOWN COLUMN')) return 'Columns not recognized in the NexTrace mapping';
                                        if (m.toLowerCase().includes('no mapping')) return 'No mapping configured for this station';
                                        if (m.toLowerCase().includes('duplicate')) return 'Duplicate columns in the DATA string';
                                        if (m.toLowerCase().includes('empty')) return 'Empty headers in the DATA string';
                                        return 'Mapping configuration error';
                                      })();
                                      return (
                                        <div key={`${dbName}_${activeOp}_${group.code}_${v.sample_id}`} className="space-y-2">
                                          <button
                                            disabled={!v.pattern_sql && !hasPlcHeaderError}
                                            title={!v.pattern_sql && !hasPlcHeaderError ? 'This variant cannot be isolated safely. Reclassify or inspect a smaller range.' : undefined}
                                            onClick={() => {
                                              const entry = selectErrorVariant(parentEntry, v);
                                              setSelectedError(entry);
                                              if (!v.pattern_sql) {
                                                setAnalysis(null);
                                                void runAnalysisPipeline(entry, 0, 100, false, true);
                                                return;
                                              }
                                              pipelineRetryRef.current = () => { void runAnalysisPipeline(entry, 0, 100); };
                                              void runAnalysisPipeline(entry, 0, 100);
                                              if (activeOp !== null && v.variant !== 'empty_measurement' && v.variant !== 'duplicate_columns' && v.variant !== 'missing_columns') {
                                                setVariantValidation({ loading: true, count: null, sampleIds: [], message: v.message ?? '' });
                                                ApiService.validateFix({ station_op: activeOp, error_code: group.code, db_name: dbName, data_filter_sql: v.pattern_sql, pattern_sql: null })
                                                  .then(res => setVariantValidation({ loading: false, count: res.total, sampleIds: [v.sample_id], message: v.message ?? '' }))
                                                  .catch(() => setVariantValidation(prev => prev ? { ...prev, loading: false } : null));
                                              }
                                            }}
                                            className={`w-full text-left flex items-center gap-3 px-4 py-3 rounded-xl border-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                              isVarSelected
                                                ? 'border-sky-400 bg-sky-50 dark:bg-sky-950/20'
                                                : 'border-slate-100 dark:border-neutral-800 hover:border-slate-200 dark:hover:border-neutral-700 bg-white dark:bg-neutral-900'
                                            }`}
                                          >
                                            <div className={`w-2.5 h-2.5 rounded-full shrink-0 mt-0.5 ${dotColor}`} />
                                            <div className="flex-1 min-w-0">
                                              <div className="flex items-center gap-2 flex-wrap">
                                                <span title="Count at the time of classification" className="text-[12px] font-bold text-slate-700 dark:text-neutral-200">
                                                  {v.Records.toLocaleString()} records
                                                </span>
                                                <span className="text-[10px] font-medium text-slate-500 dark:text-neutral-400">
                                                  — {hasPlcHeaderError ? 'Unnamed header in DATA' : spanishDesc}
                                                </span>
                                              </div>
                                              <p className="text-[10px] font-mono text-slate-400 dark:text-neutral-500 mt-0.5 truncate">{msgLabel}</p>
                                              {v.station_id && <p className="text-[10px] font-mono text-slate-400 dark:text-neutral-500 mt-0.5">Station: {v.station_id}</p>}
                                              {v.headers && v.headers.length > 0 && <p className="text-[10px] text-slate-400 dark:text-neutral-500 mt-0.5 truncate">Headers: {v.headers.map(header => header || '(empty)').join(' · ')}</p>}
                                              {!v.pattern_sql && !hasPlcHeaderError && <p className="text-[10px] text-amber-600 mt-0.5">Cannot safely isolate this variant; reclassify or inspect a smaller range.</p>}
                                              {(v.date_from || v.date_to) && (
                                                <p className="text-[10px] text-slate-400 dark:text-neutral-500 mt-0.5 tabular-nums">
                                                  {v.date_from?.slice(0, 10) ?? '—'} → {v.date_to?.slice(0, 10) ?? '—'}
                                                </p>
                                              )}
                                            </div>
                                            {isVarSelected && <Check className="w-3.5 h-3.5 text-sky-500 shrink-0" />}
                                          </button>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          });
                        })()}
                      </div>
                    )}

                    {variantValidation && selectedError && (
                      <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-100 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-900/60 text-[11px]">
                        {variantValidation.loading ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin text-slate-400 shrink-0" />
                            <span className="text-slate-500 dark:text-neutral-400">Validating records...</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            <span className="font-semibold text-slate-700 dark:text-neutral-200">
                              {variantValidation.count?.toLocaleString()} records confirmed
                            </span>
                            {variantValidation.sampleIds.length > 0 && (
                              <span className="font-mono text-slate-400 dark:text-neutral-500 truncate">
                                · IDs: {variantValidation.sampleIds.slice(0, 5).join(', ')}{variantValidation.sampleIds.length > 5 ? ' …' : ''}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    )}

                  </motion.div>
                )}

                {step === 2 && (
                  <motion.div
                    key="wiz_step2"
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    transition={{ duration: 0.18 }}
                    className="space-y-5"
                  >
                    {/* Error summary card */}
                    {selectedError && (
                      <div className="flex items-center gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-neutral-800 border border-slate-100 dark:border-neutral-700">
                        <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-900/20 flex items-center justify-center shrink-0">
                          <AlertTriangle className="w-4 h-4 text-rose-500" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] font-bold text-slate-800 dark:text-neutral-100">
                            Error {selectedError.Error_Code} · OP {activeOp}
                          </p>
                          <p className="text-[11px] text-slate-400 dark:text-neutral-500 font-mono">
                            {selectedError.Records.toLocaleString()} records in buffer
                          </p>
                        </div>
                      </div>
                    )}
                    {headerSearch && !analysis?.result && <p className="text-sm">Continue to Fix to look up the original header in PLC history.</p>}
                    {(fixValidLoading || fixValidationError) && (
                      <div role="status" className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                        {fixValidLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <AlertTriangle className="h-4 w-4 text-amber-500" />}
                        <span>{fixValidLoading ? 'Validating records…' : fixValidationError}</span>
                        {!fixValidLoading && fixValidationError && (
                          <button type="button" onClick={() => pipelineRetryRef.current?.()} className="font-semibold text-sky-700 hover:underline dark:text-sky-400">Retry</button>
                        )}
                      </div>
                    )}
                    {analysis?.emptyMeasurementSql && (
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        {selectedError?.headers?.[0]} has an empty value. The selected records can be queued for parsing without measurements.
                      </p>
                    )}

                    {/* Error 12 — sub-variant detection result */}
                    {analysis && !analysis.loading && !analysis.error && selectedError?.Error_Code === 12 && analysis.error12Variant && (() => {
                      const variant = analysis.catalogEntry?.variants?.find(v => v.id === analysis.error12Variant);
                      const variantId = analysis.error12Variant;

                      if (variantId === 'duplicate_columns') {
                        // Compute which headers appear more than once (including first occurrence)
                        const countMap = new Map<string, number>();
                        for (const r of analysis.dataRows) countMap.set(r.header, (countMap.get(r.header) ?? 0) + 1);
                        const dupHeaders = new Set(Array.from(countMap.entries()).filter(([, c]) => c > 1).map(([h]) => h));
                        const dupGroups = Array.from(dupHeaders).map(h => ({
                          header: h,
                          positions: analysis.dataRows.filter(r => r.header === h).map(r => r.pos),
                          count: countMap.get(h) ?? 0,
                        }));
                        return (
                          <div className="space-y-4">
                            <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40">
                              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                              <div>
                                <p className="text-[12px] font-bold text-amber-700 dark:text-amber-400">{variant?.label ?? 'Duplicate Column Headers'}</p>
                                <p className="text-[11px] text-amber-600/80 dark:text-amber-500/80 mt-0.5">{variant?.description}</p>
                              </div>
                            </div>
                            <div className="space-y-2">
                              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500">
                                Duplicated headers — {dupGroups.length} affected
                              </p>
                              <div className="rounded-2xl border border-slate-200 dark:border-neutral-700 overflow-x-auto">
                                <table className="w-full text-[12px]">
                                  <thead>
                                    <tr className="bg-slate-50 dark:bg-neutral-800 border-b border-slate-200 dark:border-neutral-700">
                                      <th className="px-5 py-2.5 text-left font-semibold text-slate-500 dark:text-neutral-400 uppercase tracking-wide text-[10px]">Header Name</th>
                                      <th className="px-5 py-2.5 text-left font-semibold text-slate-500 dark:text-neutral-400 uppercase tracking-wide text-[10px]">Positions</th>
                                      <th className="px-5 py-2.5 text-right font-semibold text-slate-500 dark:text-neutral-400 uppercase tracking-wide text-[10px]">Count</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {dupGroups.map(g => (
                                      <tr key={g.header} className="border-b border-slate-100 dark:border-neutral-800 last:border-0">
                                        <td className="px-5 py-3 font-semibold text-slate-800 dark:text-neutral-100 font-mono">{g.header}</td>
                                        <td className="px-5 py-3 font-mono text-slate-500 dark:text-neutral-400">{g.positions.join(', ')}</td>
                                        <td className="px-5 py-3 text-right">
                                          <span className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 font-bold text-[11px]">×{g.count}</span>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      if (variantId === 'missing_columns') {
                        const currentMapping = analysis.mappingRows ?? [];
                        const noExistingMapping = currentMapping.length === 0;
                        const mappedHeaderSet = new Set(currentMapping.map(r => r.NAME_IN_HEADER));
                        const missingRows = analysis.dataRows.filter(r => !mappedHeaderSet.has(r.header));
                        const missingHeaderSet = new Set(missingRows.map(r => r.header));
                        const nextPos = currentMapping.length > 0
                          ? Math.max(...currentMapping.map(r => r.POSITION ?? 0)) + 1
                          : analysis.nextOffset;

                        const thCls = "px-3 py-2 text-left text-[11px] font-medium text-neutral-500 dark:text-neutral-400 bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800 border-r border-neutral-100 dark:border-neutral-800 last:border-r-0";
                        const tdCls = "px-3 py-2 border-b border-neutral-100 dark:border-neutral-800/70 border-r border-neutral-100 dark:border-neutral-800/50 last:border-r-0";

                        return (
                          <div className="space-y-5">
                            {/* Banner */}
                            <div className="flex items-start gap-3 p-4 rounded-xl bg-sky-50 dark:bg-sky-950/20 border border-sky-100 dark:border-sky-900/30">
                              <AlertCircle className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                              <div>
                                <p className="text-[12px] font-semibold text-sky-700 dark:text-sky-400">{analysis.mappedRetry ? 'All DATA headers are mapped' : variant?.label ?? 'Missing Column Entries'}</p>
                                <p className="text-[11px] text-sky-500/80 dark:text-sky-500/70 mt-0.5">
                                  {analysis.mappedRetry
                                    ? 'The stored error reflects an earlier parse. Continue to review which records can be queued with the current mapping.'
                                    : noExistingMapping
                                    ? 'No existing mapping was found in TA_LINE_OPERATION_MAP for this group. All DATA string columns need to be inserted — continue to the Fix step to configure and execute the INSERT.'
                                    : variant?.description}
                                </p>
                              </div>
                            </div>

                            {/* Record metadata */}
                            {analysis.result && (
                              <div className="flex flex-wrap gap-2">
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-neutral-100 dark:bg-neutral-800 text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                                  <span className="font-bold text-neutral-400 dark:text-neutral-500">ID</span> {selectedError?.sample_id ?? selectedError?.Oldest_ID}
                                </span>
                                {analysis.result.station_op != null && (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-neutral-100 dark:bg-neutral-800 text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                                    <span className="font-bold text-neutral-400 dark:text-neutral-500">StationOP</span> {analysis.result.station_op}
                                  </span>
                                )}
                                {analysis.result.operation_id != null && (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-neutral-100 dark:bg-neutral-800 text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                                    <span className="font-bold text-neutral-400 dark:text-neutral-500">OperationID</span> {analysis.result.operation_id}
                                  </span>
                                )}
                                {analysis.result.group_id != null && (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-neutral-100 dark:bg-neutral-800 text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                                    <span className="font-bold text-neutral-400 dark:text-neutral-500">GroupID</span> {analysis.result.group_id}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* DATA string — header / value */}
                            {analysis.dataRows.length > 0 && (
                              <div>
                                <div className="flex items-center justify-between mb-2 px-0.5">
                                  <span className="text-[12px] font-medium text-neutral-600 dark:text-neutral-300">DATA string</span>
                                  <div className="flex items-center gap-2">
                                    <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                      {analysis.dataRows.length} cols{missingRows.length > 0 ? ` · ${missingRows.length} unmapped` : ''}
                                    </span>
                                    <button
                                      onClick={() => {
                                        setHdrEdits(analysis.dataRows.filter(r => r.header).map(r => ({ pos: r.pos, oldName: r.header, newName: r.header })));
                                        setHdrEditOpen(true);
                                      }}
                                      className="flex items-center gap-1 px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-[10px] font-semibold text-neutral-300 dark:text-neutral-600 hover:text-neutral-500 dark:hover:text-neutral-400 transition-colors"
                                    >
                                      <Pencil className="w-3 h-3" />
                                      Edit
                                    </button>
                                  </div>
                                </div>
                                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto">
                                  <div className="overflow-y-auto max-h-48">
                                    <table className="w-full border-collapse text-[12px]">
                                      <thead className="sticky top-0 z-10">
                                        <tr>
                                          <th className={`${thCls} w-10`}>#</th>
                                          <th className={thCls}>Header</th>
                                          <th className={thCls}>Value</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {analysis.dataRows.map(r => {
                                          const isMissing = missingHeaderSet.has(r.header);
                                          return (
                                            <tr key={r.pos} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30 transition-colors">
                                              <td className={`${tdCls} font-mono text-[11px] text-neutral-400 w-10`}>{r.pos + 1}</td>
                                              <td className={`${tdCls} font-mono text-neutral-700 dark:text-neutral-200`}>
                                                {r.header}
                                                {isMissing && (
                                                  <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-semibold bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 tracking-wide">
                                                    unmapped
                                                  </span>
                                                )}
                                              </td>
                                              <td className={`${tdCls} font-mono text-[11px] text-neutral-400 dark:text-neutral-500`}>{r.value}</td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              </div>
                            )}

                            {noExistingMapping ? null : (
                              /* Partial mapping → side-by-side */
                              <div className="grid grid-cols-2 gap-4">
                                {/* Current mapping */}
                                <div>
                                  <div className="flex items-center justify-between mb-2 px-0.5">
                                    <span className="text-[12px] font-medium text-neutral-600 dark:text-neutral-300">Current mapping</span>
                                    <div className="flex items-center gap-2">
                                      <span className="text-[11px] text-neutral-400 dark:text-neutral-500">{currentMapping.length} cols</span>
                                      <button
                                        onClick={() => {
                                          setMappingHeaderEdits(currentMapping.map(r => ({ id: r.ID, oldName: r.NAME_IN_HEADER, newName: r.NAME_IN_HEADER })));
                                          setMappingEditSqlOverrides({});
                                          setMappingEditExecuted({});
                                          setMappingEditOpen(true);
                                        }}
                                        className="flex items-center gap-1 px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-[10px] font-semibold text-neutral-300 dark:text-neutral-600 hover:text-neutral-500 dark:hover:text-neutral-400 transition-colors"
                                      >
                                        <Pencil className="w-3 h-3" />
                                        Edit
                                      </button>
                                    </div>
                                  </div>
                                  <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto">
                                    <div className="overflow-y-auto max-h-48">
                                      <table className="w-full border-collapse text-[12px]">
                                        <thead className="sticky top-0 z-10">
                                          <tr>
                                            <th className={`${thCls} w-8`}>#</th>
                                            <th className={thCls}>Header</th>
                                            <th className={`${thCls} w-16`}>Position</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {currentMapping.map(r => (
                                            <tr key={r.ID} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30 transition-colors">
                                              <td className={`${tdCls} font-mono text-[11px] text-neutral-400 w-8`}>{r.POSITION ?? '—'}</td>
                                              <td className={`${tdCls} font-mono text-neutral-700 dark:text-neutral-200`}>{r.NAME_IN_HEADER}</td>
                                              <td className={`${tdCls} font-mono text-[11px] text-neutral-400 dark:text-neutral-500 w-16 text-center`}>{r.POSITION ?? '—'}</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                </div>

                                {/* Missing columns — DATA rows not in current mapping */}
                                <div>
                                  <div className="flex items-center justify-between mb-2 px-0.5">
                                    <span className="text-[12px] font-medium text-neutral-600 dark:text-neutral-300">Missing columns</span>
                                    <span className="text-[11px] text-neutral-400 dark:text-neutral-500">{missingRows.length} not mapped</span>
                                  </div>
                                  <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto">
                                    <div className="overflow-y-auto max-h-48">
                                      <table className="w-full border-collapse text-[12px]">
                                        <thead className="sticky top-0 z-10">
                                          <tr>
                                            <th className={`${thCls} w-8`}>#</th>
                                            <th className={thCls}>Header</th>
                                            <th className={`${thCls} w-20`}>NewPos</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {missingRows.map((r, i) => (
                                            <tr key={r.pos} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30 transition-colors">
                                              <td className={`${tdCls} font-mono text-[11px] text-neutral-400 w-8`}>{i + 1}</td>
                                              <td className={`${tdCls} font-mono text-neutral-700 dark:text-neutral-200`}>{r.header}</td>
                                              <td className={`${tdCls} font-mono text-[11px] text-neutral-400 dark:text-neutral-500 text-center`}>{nextPos + i}</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Records with this error — lazy load */}
                            <div>
                              {analysis.sampleRecords.length === 0 ? (
                                <button
                                  onClick={handleLoadSamples}
                                  disabled={samplesLoading}
                                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-neutral-700 text-xs font-semibold text-slate-600 dark:text-neutral-300 hover:border-slate-300 dark:hover:border-neutral-600 hover:bg-slate-50 dark:hover:bg-neutral-800/50 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  {samplesLoading
                                    ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading records…</>
                                    : <><List className="w-3.5 h-3.5" /> Show Records with error</>
                                  }
                                </button>
                              ) : (
                                <div>
                                  <div className="flex items-center justify-between mb-2 px-0.5">
                                    <span className="text-[12px] font-medium text-neutral-600 dark:text-neutral-300">Records with this error</span>
                                    <button
                                      onClick={() => setAnalysis(prev => ({ ...prev, sampleRecords: [] }))}
                                      className="text-[11px] text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300 transition-colors"
                                    >
                                      top {analysis.sampleRecords.length} · hide
                                    </button>
                                  </div>
                                  <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto">
                                    <table className="w-full border-collapse text-[12px]">
                                      <thead>
                                        <tr>
                                          <th className={`${thCls} w-20`}>ID</th>
                                          <th className={thCls}>Serial</th>
                                          <th className={`${thCls} w-36`}>Timestamp</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {analysis.sampleRecords.map(r => (
                                          <tr key={r.ID} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30 transition-colors">
                                            <td className={`${tdCls} font-mono text-[11px] text-neutral-400`}>{r.ID}</td>
                                            <td className={`${tdCls} font-mono text-neutral-700 dark:text-neutral-200`}>{r.Serial ?? '—'}</td>
                                            <td className={`${tdCls} font-mono text-[11px] text-neutral-400 dark:text-neutral-500`}>{r.Timestamp}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      }

                      if (variantId === 'no_mapping') {
                        return (
                          <div className="space-y-3">
                            <div className="flex items-start gap-3 p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/40">
                              <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                              <div>
                                <p className="text-[12px] font-bold text-rose-700 dark:text-rose-400">{variant?.label ?? 'No Mapping Configured'}</p>
                                <p className="text-[11px] text-rose-600/80 dark:text-rose-500/80 mt-0.5">{variant?.description}</p>
                                <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1.5 font-semibold">
                                  {analysis.dataRows.length} column{analysis.dataRows.length !== 1 ? 's' : ''} detected in DATA string — all need to be mapped.
                                </p>
                              </div>
                            </div>
                            {analysis.dataRows.length > 0 && (
                              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto">
                                <div className="px-3 py-2 bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800">
                                  <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">DATA string — columns detected</span>
                                </div>
                                <table className="w-full text-[11px]">
                                  <thead>
                                    <tr className="border-b border-neutral-100 dark:border-neutral-800">
                                      <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400 w-10">#</th>
                                      <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400">Header</th>
                                      <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400">Sample Value</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {analysis.dataRows.map(r => (
                                      <tr key={r.pos} className="border-b border-neutral-100 dark:border-neutral-800/60 last:border-b-0 hover:bg-neutral-50 dark:hover:bg-neutral-800/30 transition-colors">
                                        <td className="px-3 py-2 font-mono text-neutral-400">{r.pos + 1}</td>
                                        <td className="px-3 py-2 font-mono font-semibold text-neutral-700 dark:text-neutral-200">{r.header}</td>
                                        <td className="px-3 py-2 font-mono text-neutral-500 dark:text-neutral-400">{r.value || <span className="italic text-neutral-300 dark:text-neutral-600">—</span>}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        );
                      }

                      if (variantId === 'trailing_empty_tokens') {
                        const realRows = analysis.dataRows.filter(r => r.header?.trim());
                        const emptyRows = analysis.dataRows.filter(r => !r.header?.trim() && !r.value?.trim());
                        const pairCount = emptyRows.length;
                        return (
                          <div className="space-y-3">
                            <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40">
                              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                              <div>
                                <p className="text-[12px] font-bold text-amber-700 dark:text-amber-400">Empty tokens at the end of the DATA string</p>
                                <p className="text-[11px] text-amber-600/80 dark:text-amber-500/80 mt-0.5">
                                  <strong>{pairCount}</strong> pair{pairCount !== 1 ? 's' : ''} of tokens with no header or value were detected at the end of the DATA field.
                                  The fix will remove the last <strong>{pairCount * 2}</strong> commas from all records in this variant.
                                </p>
                              </div>
                            </div>
                            {analysis.dataRows.length > 0 && (
                              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto">
                                <div className="px-3 py-2 bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800">
                                  <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">DATA string — {realRows.length} real col. + {pairCount} empty to remove</span>
                                </div>
                                <table className="w-full text-[11px]">
                                  <thead>
                                    <tr className="border-b border-neutral-100 dark:border-neutral-800">
                                      <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400 w-10">#</th>
                                      <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400">Header</th>
                                      <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400">Sample Value</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {analysis.dataRows.map(r => {
                                      const isEmpty = !r.header?.trim() && !r.value?.trim();
                                      return (
                                        <tr key={r.pos} className={`border-b border-neutral-100 dark:border-neutral-800/60 last:border-b-0 transition-colors ${isEmpty ? 'bg-rose-50 dark:bg-rose-950/20' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/30'}`}>
                                          <td className={`px-3 py-2 font-mono ${isEmpty ? 'text-rose-300 dark:text-rose-700' : 'text-neutral-400'}`}>{r.pos + 1}</td>
                                          <td className="px-3 py-2 font-mono font-semibold">
                                            {isEmpty
                                              ? <span className="italic text-rose-400 dark:text-rose-500 text-[10px] font-normal line-through">empty — will be removed</span>
                                              : <span className="text-neutral-700 dark:text-neutral-200">{r.header}</span>
                                            }
                                          </td>
                                          <td className="px-3 py-2 font-mono text-neutral-500 dark:text-neutral-400">
                                            {isEmpty
                                              ? <span className="italic text-rose-300 dark:text-rose-700">—</span>
                                              : (r.value || <span className="italic text-neutral-300 dark:text-neutral-600">—</span>)
                                            }
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        );
                      }

                      if (variantId === 'empty_headers') {
                        const emptyRows = analysis.dataRows.filter(r => r.issue === 'Empty header');
                        const realCount = analysis.dataRows.filter(r => r.header?.trim()).length;
                        return (
                          <div className="space-y-3">
                            <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40">
                              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                              <div>
                                <p className="text-[12px] font-bold text-amber-700 dark:text-amber-400">Unnamed headers in the DATA string</p>
                                <p className="text-[11px] text-amber-600/80 dark:text-amber-500/80 mt-0.5">
                                  <strong>{emptyRows.length}</strong> pair{emptyRows.length !== 1 ? 's' : ''} with an empty header but a present value were detected.
                                  Continue to Fix to search PLC history or review each pair manually.
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-neutral-100 dark:bg-neutral-800 text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                                <span className="font-bold text-neutral-400 dark:text-neutral-500">Analyzed ID</span>
                                {selectedError.sample_id ?? selectedError.Oldest_ID}
                              </span>
                            </div>
                            {analysis.dataRows.length > 0 && (
                              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto">
                                <div className="px-3 py-2 bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800">
                                  <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">DATA string — {realCount} named col. + {emptyRows.length} unnamed</span>
                                </div>
                                <table className="w-full text-[11px]">
                                  <thead>
                                    <tr className="border-b border-neutral-100 dark:border-neutral-800">
                                      <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400 w-10">#</th>
                                      <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400">Header</th>
                                      <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400">Sample Value</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {analysis.dataRows.map(r => {
                                      const isEmptyHdr = r.issue === 'Empty header';
                                      return (
                                        <tr key={r.pos} className={`border-b border-neutral-100 dark:border-neutral-800/60 last:border-b-0 transition-colors ${isEmptyHdr ? 'bg-amber-50 dark:bg-amber-950/20' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/30'}`}>
                                          <td className={`px-3 py-2 font-mono ${isEmptyHdr ? 'text-amber-400 dark:text-amber-600' : 'text-neutral-400'}`}>{r.pos + 1}</td>
                                          <td className="px-3 py-2 font-mono font-semibold">
                                            {isEmptyHdr
                                              ? <span className="italic text-amber-500 dark:text-amber-400 text-[10px] font-normal">unnamed — action required</span>
                                              : <span className="text-neutral-700 dark:text-neutral-200">{r.header}</span>
                                            }
                                          </td>
                                          <td className={`px-3 py-2 font-mono ${isEmptyHdr ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-neutral-500 dark:text-neutral-400'}`}>
                                            {r.value || <span className="italic text-neutral-300 dark:text-neutral-600">—</span>}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        );
                      }

                      if (variantId === 'no_headers') {
                        return (
                          <div className="space-y-3">
                            <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40">
                              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                              <div>
                                <p className="text-[12px] font-bold text-amber-700 dark:text-amber-400">{variant?.label ?? 'No Column Headers in DATA String'}</p>
                                <p className="text-[11px] text-amber-600/80 dark:text-amber-500/80 mt-0.5">{variant?.description}</p>
                                <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1.5 font-semibold">
                                  {analysis.dataRows.length} position{analysis.dataRows.length !== 1 ? 's' : ''} detected — no usable header name found in any of them.
                                </p>
                              </div>
                            </div>
                            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto">
                              <table className="w-full text-[11px]">
                                <thead>
                                  <tr className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800">
                                    <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400 w-10">Pos</th>
                                    <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400">Header (raw)</th>
                                    <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400">Sample Value</th>
                                    <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400">Issue</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {analysis.dataRows.map(r => (
                                    <tr key={r.pos} className="border-b border-neutral-100 dark:border-neutral-800/60 last:border-b-0">
                                      <td className="px-3 py-2 font-mono text-neutral-400">{r.pos}</td>
                                      <td className="px-3 py-2 font-mono text-neutral-500 dark:text-neutral-400">{r.header || <span className="italic text-neutral-300 dark:text-neutral-600">empty</span>}</td>
                                      <td className="px-3 py-2 font-mono text-neutral-700 dark:text-neutral-300">{r.value}</td>
                                      <td className="px-3 py-2">
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400">
                                          {r.issue ?? '—'}
                                        </span>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        );
                      }

                      return null;
                    })()}

                    {/* Coma faltante en DATA — el SP externo _TA_CreateMapping reporta estos headers
                        como "UNKNOWN COLUMN(s)" porque llegan pegados a su valor en la fila real de
                        TA_BUFFER_TABLE. Este UPDATE repara el DATA almacenado; debe ejecutarse ANTES
                        del Reset PROCESSING_ERROR para que el reproceso del SP vea el string ya arreglado. */}
                    {analysis && !analysis.loading && !analysis.error && analysis.glueFixSql && (
                      <div className="space-y-3">
                        <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30">
                          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                          <p className="text-[12px] text-amber-700 dark:text-amber-400">
                            These headers arrive glued to their value (no comma) in the real <span className="font-mono">DATA</span> of <span className="font-mono">TA_BUFFER_TABLE</span>. The external procedure <span className="font-mono">_TA_CreateMapping</span> reports them as <span className="font-mono">UNKNOWN COLUMN(s)</span> because of this, even though they are already mapped. Run this UPDATE before the Reset.
                          </p>
                        </div>
                        <SqlBox
                          sql={sqlOverrides['glue_fix'] ?? analysis.glueFixSql}
                          onExec={() => execSqlWizard('glue', sqlOverrides['glue_fix'] ?? analysis.glueFixSql, () =>
                            setAnalysis(prev => prev ? { ...prev, glueExecuted: true } : prev)
                          )}
                          onStop={() => abortMapRef.current.get('glue')?.abort()}
                          loading={!!execLoading['glue']}
                          done={analysis.glueExecuted}
                          label="Fix missing comma in DATA"
                          onSqlChange={s => setSqlOverrides(p => ({ ...p, 'glue_fix': s }))}
                        />
                      </div>
                    )}

                    {/* Coma extra dentro de un header mapeado — la estación partió un nombre de
                        columna real (p. ej. "SPARE 1") en dos tokens ("SPARE","1"), corriendo
                        todo lo que viene después. Se detecta cruzando contra TA_LINE_OPERATION_MAP,
                        no con heurística ciega, así que el merge es seguro. */}
                    {analysis && !analysis.loading && !analysis.error && analysis.splitHeaderFixSql && (
                      <div className="space-y-3">
                        <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30">
                          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                          <p className="text-[12px] text-amber-700 dark:text-amber-400">
                            An extra comma splits a real mapped header name into two tokens
                            {' '}({analysis.splitHeaderPairs.map(p => `"${p.first}"+"${p.second}" → "${p.merged}"`).join(', ')}),
                            shifting every pair that follows. Run this UPDATE before the Reset.
                          </p>
                        </div>
                        <SqlBox
                          sql={sqlOverrides['split_header_fix'] ?? analysis.splitHeaderFixSql}
                          onExec={() => execSqlWizard('split_header', sqlOverrides['split_header_fix'] ?? analysis.splitHeaderFixSql, () =>
                            setAnalysis(prev => prev ? { ...prev, splitHeaderExecuted: true } : prev)
                          )}
                          onStop={() => abortMapRef.current.get('split_header')?.abort()}
                          loading={!!execLoading['split_header']}
                          done={analysis.splitHeaderExecuted}
                          label="Fix split header name in DATA"
                          onSqlChange={s => setSqlOverrides(p => ({ ...p, 'split_header_fix': s }))}
                        />
                      </div>
                    )}

                    {/* Non-Error-12: show full AnalysisPanel */}
                    {analysis && !analysis.loading && !analysis.error && selectedError?.Error_Code !== 12 &&
                      (analysis.result || analysis.catalogEntry) && selectedError && (
                      <AnalysisPanel
                        code={selectedError.Error_Code}
                        analysis={analysis}
                        recordId={selectedError.sample_id ?? selectedError.Oldest_ID}
                        onUpdateEditRow={(_, idx, field, val) => updateEditRow(idx, field, val)}
                        onUpdateFixEdit={(_, pos, field, val) => updateFixEdit(pos, field, val)}
                        onExecInsert={() => execSqlWizard('insert', analysis.insertSql, () =>
                          setAnalysis(prev => prev ? { ...prev, sqlExecuted: true } : prev)
                        )}
                        onExecReset={() => execSqlWizard('reset', analysis.resetSql, () =>
                          setAnalysis(prev => prev ? { ...prev, resetExecuted: true } : prev)
                        )}
                        onExecFix={() => execSqlWizard('fix', analysis.fixSql, () =>
                          setAnalysis(prev => prev ? { ...prev, fixExecuted: true } : prev)
                        )}
                        onStopInsert={() => abortMapRef.current.get('insert')?.abort()}
                        onStopReset={() => abortMapRef.current.get('reset')?.abort()}
                        onStopFix={() => abortMapRef.current.get('fix')?.abort()}
                        insertLoading={!!execLoading['insert']}
                        resetLoading={!!execLoading['reset']}
                        fixLoading={!!execLoading['fix']}
                        onInsertSqlChange={sql => setAnalysis(prev => prev ? { ...prev, insertSql: sql } : prev)}
                        onResetSqlChange={sql => setAnalysis(prev => prev ? { ...prev, resetSql: sql } : prev)}
                        onEdit={() => {
                          setHdrEdits(analysis.dataRows.filter(r => r.header).map(r => ({ pos: r.pos, oldName: r.header, newName: r.header })));
                          setHdrEditOpen(true);
                        }}
                      />
                    )}

                    {/* Error 11 — Interactive DATA repair panel */}
                    {analysis && !analysis.loading && !analysis.error && selectedError?.Error_Code === 11 && (
                      <div className="space-y-4 mt-2">
                        <div className="flex items-center gap-2">
                          <div className="h-px flex-1 bg-slate-100 dark:bg-neutral-800" />
                          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 px-2">Repair DATA string</span>
                          <div className="h-px flex-1 bg-slate-100 dark:bg-neutral-800" />
                        </div>

                        {e11SamplesLoading && (
                          <div className="flex items-center justify-center gap-2 py-6">
                            <Loader2 className="w-4 h-4 animate-spin text-sky-500" />
                            <span className="text-[12px] text-slate-500 dark:text-neutral-400">Loading buffer sample…</span>
                          </div>
                        )}

                        {!e11SamplesLoading && e11Samples.length === 0 && (
                          <div className="rounded-xl border border-slate-200 dark:border-neutral-700 p-4 text-[12px] text-slate-400 dark:text-neutral-500">
                            No samples available for this error.
                          </div>
                        )}

                        {!e11SamplesLoading && e11Samples.length > 0 && (() => {
                          const sample = e11Samples[0];
                          const tokens = sample.data.split(',');
                          const N = tokens.length;
                          const isOdd = N % 2 !== 0;
                          const orphanIdx = e11OrphanTokenIdx ?? (isOdd ? N - 1 : null);
                          // Role alternates Header(even)/Value(odd) under the naive pairing.
                          // Dominant real-world case (confirmed against production: ~100% of a
                          // 2000-record sample): the orphan is the trailing Header with no value
                          // at all — the station omits the delimiter+value instead of sending an
                          // empty string like it does for the fields before it. The original
                          // "insert missing header" fix only covers the inverse (rarer) case: an
                          // orphan Value with no header before it.
                          const orphanIsHeaderRole = orphanIdx !== null && orphanIdx % 2 === 0;
                          const orphanIsTrailing = orphanIdx !== null && orphanIdx === N - 1;
                          const orphanHeaderText = (orphanIdx !== null && orphanIsHeaderRole) ? (tokens[orphanIdx]?.trim() ?? '') : '';
                          const insertSql = (orphanIdx !== null && !orphanIsHeaderRole && e11HeaderName.trim() && activeOp !== null)
                            ? buildInsertMissingHeaderSql(activeOp, 11, dbName, orphanIdx, e11HeaderName.trim())
                            : '';
                          const appendValueSql = (orphanIsHeaderRole && orphanIsTrailing && orphanHeaderText && activeOp !== null)
                            ? buildAppendMissingValueSql(activeOp, dbName, orphanHeaderText, e11AppendValue)
                            : '';
                          const resetSql11 = buildResetSql(activeOp ?? 0, 11, dbName, null, selectedError?.Records);
                          const thCls = "px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-neutral-500 dark:text-neutral-400 bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-700";
                          const tdCls = "px-3 py-2 border-b border-neutral-100 dark:border-neutral-800/60 last:border-b-0";
                          return (
                            <div className="space-y-4">
                              <div className="grid grid-cols-3 gap-3">
                                <div className="rounded-2xl border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-3 text-center">
                                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 mb-1">Total tokens</p>
                                  <p className="text-[22px] font-black text-slate-800 dark:text-neutral-100">{N}</p>
                                </div>
                                <div className={`rounded-2xl border p-3 text-center ${isOdd ? 'border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/20' : 'border-emerald-200 dark:border-emerald-800/50 bg-emerald-50 dark:bg-emerald-950/20'}`}>
                                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 mb-1">Parity</p>
                                  <p className={`text-[13px] font-bold ${isOdd ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                    {isOdd ? '⚠ Odd' : '✓ Even'}
                                  </p>
                                </div>
                                <div className={`rounded-2xl border p-3 text-center ${orphanIdx !== null ? 'border-rose-200 dark:border-rose-800/50 bg-rose-50 dark:bg-rose-950/20' : 'border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-900'}`}>
                                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 mb-1">Orphan token</p>
                                  <p className={`text-[22px] font-black ${orphanIdx !== null ? 'text-rose-600 dark:text-rose-400' : 'text-slate-300 dark:text-neutral-600'}`}>
                                    {orphanIdx !== null ? `#${orphanIdx}` : '—'}
                                  </p>
                                </div>
                              </div>

                              <div>
                                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 mb-2">
                                  Sample ID {sample.ID} — click a row to change the orphan token
                                </p>
                                <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 overflow-x-auto">
                                  <div className="overflow-y-auto max-h-64">
                                    <table className="w-full border-collapse text-[12px]">
                                      <thead className="sticky top-0 z-10">
                                        <tr>
                                          <th className={`${thCls} w-12`}>#</th>
                                          <th className={thCls}>Content</th>
                                          <th className={`${thCls} w-28`}>Expected role</th>
                                          <th className={`${thCls} w-28`}>Status</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {tokens.map((tok, idx) => {
                                          const isOrphan = idx === orphanIdx;
                                          const role = idx % 2 === 0 ? 'Header' : 'Value';
                                          return (
                                            <tr
                                              key={idx}
                                              onClick={() => { setE11OrphanTokenIdx(idx); setE11FixDone(false); setE11AppendDone(false); setE11ResetDone(false); }}
                                              className={`cursor-pointer transition-colors ${isOrphan ? 'bg-amber-50 dark:bg-amber-950/20 hover:bg-amber-100/70 dark:hover:bg-amber-950/30' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/30'}`}
                                            >
                                              <td className={`${tdCls} font-mono text-[11px] text-neutral-400 w-12`}>{idx}</td>
                                              <td className={`${tdCls} font-mono max-w-xs truncate ${isOrphan ? 'text-amber-700 dark:text-amber-400 font-semibold' : 'text-neutral-700 dark:text-neutral-200'}`}>
                                                {tok || <span className="italic text-neutral-300 dark:text-neutral-600">empty</span>}
                                              </td>
                                              <td className={`${tdCls} text-[11px] ${isOrphan ? 'text-amber-500 dark:text-amber-400' : 'text-neutral-400 dark:text-neutral-500'}`}>{role}</td>
                                              <td className={tdCls}>
                                                {isOrphan ? (
                                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                                                    <AlertTriangle className="w-2.5 h-2.5" />
                                                    Orphan
                                                  </span>
                                                ) : (
                                                  <span className="px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-[10px] font-medium text-neutral-400 dark:text-neutral-500">OK</span>
                                                )}
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              </div>

                              {orphanIdx !== null && orphanIsHeaderRole && orphanIsTrailing && (
                                <div className="space-y-1.5">
                                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500">
                                    Value to append after "{orphanHeaderText}" (token #{orphanIdx})
                                  </label>
                                  <p className="text-[11px] text-slate-400 dark:text-neutral-500">
                                    This header is the last token in DATA and has no value — the station never sent it.
                                    Leave empty to match the pattern seen on the fields right before it.
                                  </p>
                                  <input
                                    type="text"
                                    value={e11AppendValue}
                                    onChange={e => { setE11AppendValue(e.target.value); setE11AppendDone(false); }}
                                    placeholder="(leave empty)"
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-[12px] font-mono text-slate-800 dark:text-neutral-200 placeholder:text-slate-300 dark:placeholder:text-neutral-600 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-400 transition"
                                  />
                                </div>
                              )}

                              {orphanIdx !== null && orphanIsHeaderRole && !orphanIsTrailing && (
                                <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30">
                                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                                  <p className="text-[12px] text-amber-700 dark:text-amber-400">
                                    This header is missing its value but is not the last token in DATA — the auto-generated
                                    fix only handles the trailing case. Use the Lookup Tool to inspect and repair this record manually.
                                  </p>
                                </div>
                              )}

                              {orphanIdx !== null && !orphanIsHeaderRole && (
                                <div className="space-y-1.5">
                                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500">
                                    Header name to insert before token #{orphanIdx}
                                  </label>
                                  <input
                                    type="text"
                                    value={e11HeaderName}
                                    onChange={e => { setE11HeaderName(e.target.value); setE11FixDone(false); }}
                                    placeholder="e.g. SENSOR_VALUE"
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-[12px] font-mono text-slate-800 dark:text-neutral-200 placeholder:text-slate-300 dark:placeholder:text-neutral-600 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-400 transition"
                                  />
                                </div>
                              )}

                              {appendValueSql && (
                                <SqlBox
                                  sql={appendValueSql}
                                  label="1 · Append missing value to DATA"
                                  loading={!!execLoading['e11_append']}
                                  done={e11AppendDone}
                                  onExec={() => execSqlWizard('e11_append', appendValueSql, () => setE11AppendDone(true))}
                                  onStop={() => abortMapRef.current.get('e11_append')?.abort()}
                                />
                              )}

                              {insertSql && (
                                <SqlBox
                                  sql={insertSql}
                                  label="1 · Insert missing header in DATA"
                                  loading={!!execLoading['e11_fix']}
                                  done={e11FixDone}
                                  onExec={() => execSqlWizard('e11_fix', insertSql, () => setE11FixDone(true))}
                                  onStop={() => abortMapRef.current.get('e11_fix')?.abort()}
                                />
                              )}

                              <SqlBox
                                sql={resetSql11}
                                label="2 · Reset PROCESSING_ERROR → 0"
                                loading={!!execLoading['e11_reset']}
                                done={e11ResetDone}
                                onExec={() => execSqlWizard('e11_reset', resetSql11, () => setE11ResetDone(true))}
                                onStop={() => abortMapRef.current.get('e11_reset')?.abort()}
                              />
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </motion.div>
                )}

                {step === 3 && (
                  <motion.div
                    key="wiz_step3"
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    transition={{ duration: 0.18 }}
                    className="space-y-5"
                  >
                    {plcPanel}
                    <OtherFixes key={headerSearch ? JSON.stringify(plcRepairTarget) : classificationScope} className="space-y-5">
                    {headerSearch && (
                      <summary className="cursor-pointer text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Other repair tools
                      </summary>
                    )}
                    {activeOp !== null && (
                      <div key={`plc-marker-${classificationScope}`}>
                        <PlcHeaderEditPanel
                          stationOp={activeOp} dbName={dbName} detectedMarker={detectedPlcMarker}
                          applying={sqlExecuting || fixValidLoading}
                          onReview={sql => onConfirmSql(sql, () => execSqlWizard('edit-plc-header', sql, () => {
                            void fetchErrors(String(activeOp));
                          }))}
                        />
                      </div>
                    )}
                    {activeOp !== null && (!selectedError || (plcRepairTarget && !('sampleId' in plcRepairTarget))) && (
                      <section key={classificationScope} className="space-y-2 rounded-2xl border border-slate-200 bg-white pt-4 dark:border-neutral-700 dark:bg-neutral-900">
                        <h3 className="px-4 text-sm font-bold text-slate-800 dark:text-neutral-100">Buffer DATA cleanup · OP {activeOp}</h3>
                        <p className="px-4 text-xs text-slate-600 dark:text-slate-300">
                          Find DATA with two unnamed fields and only blank or zero values across all processing states, including 0.
                        </p>
                        <PlcHeaderRepair
                          target={{ dbName, stationOp: activeOp }}
                          applying={sqlExecuting || fixValidLoading}
                          onReview={sql => onConfirmSql(sql, () => execSqlWizard('zero-data-buffer', sql, () => {
                            void fetchErrors(String(activeOp));
                          }))}
                        />
                      </section>
                    )}
                    {/* ── Universal validation panel ─── */}
                    {analysis && !analysis.loading && (() => {
                      const v = fixValidation;
                      const pct = v && v.matching_pattern !== null
                        ? Math.round((v.matching_pattern / Math.max(v.total, 1)) * 100)
                        : null;
                      return (
                        <div className={`flex items-start gap-3 p-4 rounded-2xl border ${
                          fixValidLoading
                            ? 'bg-neutral-50 dark:bg-neutral-800/40 border-neutral-200 dark:border-neutral-700'
                            : (v?.all_match ?? false)
                              ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/40'
                              : 'bg-amber-50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/40'
                        }`}>
                          {fixValidLoading ? (
                            <svg className="w-5 h-5 text-neutral-400 animate-spin shrink-0 mt-0.5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>
                          ) : (v?.all_match ?? false) ? (
                            <svg className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                          ) : (
                            <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                          )}
                          <div>
                            <p className={`text-[12px] font-bold ${fixValidLoading ? 'text-neutral-500' : (v?.all_match ?? false) ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                              {headerSearch && 'Manual repair · '}
                              {fixValidLoading
                                ? 'Validating records…'
                                : v
                                  ? v.matching_pattern !== null
                                    ? `${v.matching_pattern.toLocaleString()} / ${v.total.toLocaleString()} records ${headerSearch ? 'match the structure' : 'confirmed'} (${pct}%)`
                                    : `${v.total.toLocaleString()} record${v.total !== 1 ? 's' : ''} will be processed`
                                  : fixValidationError || 'Validation not available'
                              }
                            </p>
                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                              {headerSearch && !fixValidLoading && v
                                ? 'This count covers the selected error across all values. The PLC repair above has its own verified count.'
                                : !fixValidLoading && v
                                ? v.matching_pattern !== null
                                  ? analysis.mappedRetry
                                    ? v.all_match ? 'Every record matches the current mapping.'
                                      : `${(v.total - v.matching_pattern).toLocaleString()} record(s) have incompatible values or missing mappings. These will keep their error status.`
                                    : v.all_match
                                    ? 'All records match the pattern. The fix is safe.'
                                    : `${(v.total - (v.matching_pattern ?? 0)).toLocaleString()} record(s) do not match the pattern — they will not be modified.`
                                  : 'Count of active records with this error.'
                                : ''
                              }
                            </p>
                          </div>
                          {!fixValidLoading && fixValidationError && (
                            <button type="button" onClick={() => pipelineRetryRef.current?.()} className="font-semibold text-xs text-sky-700 hover:underline dark:text-sky-400">Retry</button>
                          )}
                        </div>
                      );
                    })()}

                    {analysis?.emptyMeasurementSql && fixValidation?.all_match && !fixValidLoading && (
                      <SqlBox
                        sql={analysis.emptyMeasurementSql}
                        label="Clear empty measurement and queue for parsing"
                        loading={!!execLoading['empty_measurement']}
                        done={analysis.fixExecuted}
                        onStop={() => abortMapRef.current.get('empty_measurement')?.abort()}
                        onExec={() => {
                          const sql = analysis.emptyMeasurementSql;
                          if (!sql) return;
                          onConfirmSql(sql, () => execSqlWizard('empty_measurement', sql, () =>
                            setAnalysis(prev => prev ? { ...prev, fixExecuted: true } : prev),
                          ));
                        }}
                      />
                    )}
                    {/* Error 12 duplicate fix */}
                    {analysis?.error12Variant === 'duplicate_columns' && selectedError && activeOp !== null && (() => {
                      const mapping = analysis.mappingRows ?? [];
                      const plan = planDuplicateRepair(analysis.dataRows, analysis.fixEdits, mapping,
                        [analysis.rawData, ...dupDataSamples.map(sample => sample.data)]);
                      const groupId = analysis.result?.group_id;
                      const validGroup = groupId && (analysis.result?.station_op == null || Number(analysis.result.station_op) === activeOp);
                      const error = !validGroup ? 'Verify the station mapping group before repairing.'
                        : plan.error || (!fixValidLoading && fixValidation && fixValidation.total !== selectedError.Records
                          ? 'The matching record count changed. Reload the error variants before repairing.' : '');
                      const ready = !error && !!fixValidation?.all_match && !fixValidLoading && dupDataSamples.length > 0;
                      const insertSql = plan.missing.length && groupId && validGroup && !plan.nameError
                        ? buildInsertSql(groupId, plan.missing.map(name => ({ ...EMPTY_NEW_HEADER, NAME_IN_HEADER: name, DISPLAY_NAME: name })),
                          Math.max(0, ...mapping.map(m => m.POSITION ?? 0)) + 1, dbName.replace(/]/g, ']]'))
                        : '';
                      const repairSql = ready && analysis.duplicateFilter && plan.actions.length
                        ? buildScopedHeaderUpdate(dbName, activeOp, selectedError.Error_Code, analysis.duplicateFilter,
                          plan.actions, true, plan.numericPositions)
                        : '';
                      const bufferScope = validGroup
                        ? getDuplicateBufferScope(activeOp, analysis.emptyHeaderSample, analysis.rawData, analysis.dataRows, plan)
                        : null;
                      const canConfirmPreview = ready || (!!bufferScope && !fixValidLoading && dupDataSamples.length > 0);
                      const needsBufferMappings = !analysis.sqlExecuted && !!bufferScope?.renames.some(rename => plan.missing.includes(rename.new_name));
                      const pairs: [string, string][] = (() => {
                        const p = analysis.rawData.split(',');
                        const result: [string, string][] = [];
                        for (let i = 0; i < p.length - 1; i += 2) result.push([p[i]?.trim() ?? '', p[i+1]?.trim() ?? '']);
                        return result;
                      })();

                      return (
                        <div className="space-y-5">
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 mb-1">
                              DATA string — all columns
                            </p>
                            <p className="text-[12px] text-slate-500 dark:text-neutral-400">
                              Duplicate columns are preselected to be renamed with a numeric suffix (e.g. "HEAT SP 2"). Edit the name if needed, or check Delete to remove the column instead.
                            </p>
                          </div>
                          <fieldset disabled={sqlExecuting || analysis.sqlExecuted || analysis.fixExecuted}>
                            <DataParseTable
                              dataRows={analysis.dataRows}
                              fixEdits={analysis.fixEdits}
                              code={selectedError.Error_Code}
                              recordId={selectedError.sample_id ?? selectedError.Oldest_ID}
                              onUpdateFixEdit={(_, pos, field, val) => updateFixEdit(pos, field, val)}
                            />
                          </fieldset>
                          {plan.textAlternatives.length > 0 && (
                            <p className="text-xs text-amber-700 dark:text-amber-400">
                              {plan.textAlternatives.join(', ')} is numeric. The suggested text header preserves alphanumeric values.
                            </p>
                          )}
                          {error && (
                            <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
                          )}
                          {(bufferScope || (!error && !dupPreviewConfirmed)) && (
                            <AnimatePresence mode="wait">
                              <motion.div
                                key="dup_preview"
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -10 }}
                                transition={{ duration: 0.18 }}
                                className="rounded-2xl border border-amber-200 dark:border-amber-800/50 bg-amber-50/60 dark:bg-amber-950/20 p-4 space-y-3"
                              >
                                <div className="flex items-center gap-2">
                                  <div className="w-5 h-5 rounded-full bg-amber-400/20 flex items-center justify-center shrink-0">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="w-3 h-3 text-amber-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                                  </div>
                                  <p className="text-[11px] font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400">
                                    Preview — {dupDataSamples.length > 0 ? `${dupDataSamples.length} sample record${dupDataSamples.length > 1 ? 's' : ''}` : 'Simulation'}
                                  </p>
                                </div>
                                <p className="text-[11px] text-amber-700 dark:text-amber-400/80">
                                  Check that the change looks correct before running the UPDATE. Each record's DATA string will be modified independently.
                                </p>

                                {dupDataSamples.length > 0 ? (
                                  <div className="grid grid-cols-2 gap-3">
                                    {/* Original column */}
                                    <div className="space-y-2">
                                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 text-center">
                                        Original
                                      </p>
                                      {(dupPreviewExpanded ? dupDataSamples : dupDataSamples.slice(0, 1)).map(sample => {
                                        const samplePairs: [string, string][] = (() => {
                                          const p = sample.data.split(',');
                                          const r: [string, string][] = [];
                                          for (let i = 0; i < p.length - 1; i += 2) r.push([p[i]?.trim() ?? '', p[i+1]?.trim() ?? '']);
                                          return r;
                                        })();
                                        return (
                                          <div key={sample.ID} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
                                            <div className="px-2.5 py-1.5 bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
                                              <span className="text-[10px] font-mono text-neutral-400">ID {sample.ID}</span>
                                            </div>
                                            <div className="overflow-x-auto">
                                              <table className="w-full text-[10px]">
                                                <thead>
                                                  <tr>
                                                    <th className="px-2 py-1 text-left text-[9px] font-bold uppercase tracking-wider text-neutral-400 bg-neutral-50 dark:bg-neutral-800/40 border-b border-neutral-100 dark:border-neutral-800 w-8">Pos</th>
                                                    <th className="px-2 py-1 text-left text-[9px] font-bold uppercase tracking-wider text-neutral-400 bg-neutral-50 dark:bg-neutral-800/40 border-b border-neutral-100 dark:border-neutral-800">Header</th>
                                                    <th className="px-2 py-1 text-left text-[9px] font-bold uppercase tracking-wider text-neutral-400 bg-neutral-50 dark:bg-neutral-800/40 border-b border-neutral-100 dark:border-neutral-800">Value</th>
                                                  </tr>
                                                </thead>
                                                <tbody>
                                                  {samplePairs.map(([h, v], idx) => {
                                                    const isDup = analysis.fixEdits.find(fe => fe.pos === idx)?.delete ?? false;
                                                    const isRenamed = (() => {
                                                      const fe = analysis.fixEdits.find(fe2 => fe2.pos === idx);
                                                      return fe && !fe.delete && fe.newHeader && fe.newHeader !== analysis.dataRows[idx]?.header;
                                                    })();
                                                    return (
                                                      <tr key={idx} className={isDup ? 'bg-rose-50/70 dark:bg-rose-950/20' : isRenamed ? 'bg-sky-50/70 dark:bg-sky-950/20' : ''}>
                                                        <td className="px-2 py-1 font-mono text-neutral-400 border-b border-neutral-100 dark:border-neutral-800/50">{idx}</td>
                                                        <td className={`px-2 py-1 font-mono border-b border-neutral-100 dark:border-neutral-800/50 ${isDup ? 'text-rose-500 line-through' : isRenamed ? 'text-sky-500' : 'text-neutral-700 dark:text-neutral-300'}`}>{h}</td>
                                                        <td className="px-2 py-1 font-mono text-neutral-500 dark:text-neutral-400 border-b border-neutral-100 dark:border-neutral-800/50">{v}</td>
                                                      </tr>
                                                    );
                                                  })}
                                                </tbody>
                                              </table>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>

                                    {/* Modified column */}
                                    <div className="space-y-2">
                                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 text-center">
                                        Modified
                                      </p>
                                      {(dupPreviewExpanded ? dupDataSamples : dupDataSamples.slice(0, 1)).map(sample => {
                                        const simulated = simulateHeaderRepair(sample.data, plan.actions);
                                        const simPairs: [string, string][] = (() => {
                                          const p = simulated.split(',');
                                          const r: [string, string][] = [];
                                          for (let i = 0; i < p.length - 1; i += 2) r.push([p[i]?.trim() ?? '', p[i+1]?.trim() ?? '']);
                                          return r;
                                        })();
                                        // Build set of new headers from renames for highlight
                                        const renamedNew = new Set(plan.actions.filter(a => a.action === 'rename').map(a => a.newName));
                                        return (
                                          <div key={sample.ID} className="rounded-xl border border-emerald-200 dark:border-emerald-800/50 bg-white dark:bg-neutral-900 overflow-hidden">
                                            <div className="px-2.5 py-1.5 bg-emerald-50 dark:bg-emerald-950/30 border-b border-emerald-200 dark:border-emerald-800/50 flex items-center justify-between">
                                              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">ID {sample.ID}</span>
                                              {pairs.length !== simPairs.length && (
                                                <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold">
                                                  {pairs.length} → {simPairs.length} cols
                                                </span>
                                              )}
                                            </div>
                                            <div className="overflow-x-auto">
                                              <table className="w-full text-[10px]">
                                                <thead>
                                                  <tr>
                                                    <th className="px-2 py-1 text-left text-[9px] font-bold uppercase tracking-wider text-neutral-400 bg-neutral-50 dark:bg-neutral-800/40 border-b border-neutral-100 dark:border-neutral-800 w-8">Pos</th>
                                                    <th className="px-2 py-1 text-left text-[9px] font-bold uppercase tracking-wider text-neutral-400 bg-neutral-50 dark:bg-neutral-800/40 border-b border-neutral-100 dark:border-neutral-800">Header</th>
                                                    <th className="px-2 py-1 text-left text-[9px] font-bold uppercase tracking-wider text-neutral-400 bg-neutral-50 dark:bg-neutral-800/40 border-b border-neutral-100 dark:border-neutral-800">Value</th>
                                                  </tr>
                                                </thead>
                                                <tbody>
                                                  {simPairs.map(([h, v], idx) => {
                                                    const isNew = renamedNew.has(h);
                                                    return (
                                                      <tr key={idx} className={isNew ? 'bg-sky-50/70 dark:bg-sky-950/20' : ''}>
                                                        <td className="px-2 py-1 font-mono text-neutral-400 border-b border-neutral-100 dark:border-neutral-800/50">{idx}</td>
                                                        <td className={`px-2 py-1 font-mono border-b border-neutral-100 dark:border-neutral-800/50 ${isNew ? 'text-sky-600 dark:text-sky-400 font-bold' : 'text-emerald-600 dark:text-emerald-400'}`}>{h}</td>
                                                        <td className="px-2 py-1 font-mono text-neutral-500 dark:text-neutral-400 border-b border-neutral-100 dark:border-neutral-800/50">{v}</td>
                                                      </tr>
                                                    );
                                                  })}
                                                </tbody>
                                              </table>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-3">
                                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                      Could not load sample records. Check the connection and try again.
                                    </p>
                                  </div>
                                )}

                                <div className="flex items-center justify-between pt-1">
                                  {dupDataSamples.length > 1 ? (
                                    <button
                                      onClick={() => setDupPreviewExpanded(v => !v)}
                                      className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
                                    >
                                      <svg xmlns="http://www.w3.org/2000/svg" className={`w-3.5 h-3.5 transition-transform ${dupPreviewExpanded ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                                      {dupPreviewExpanded
                                        ? 'Hide additional records'
                                        : `View ${dupDataSamples.length - 1} more record${dupDataSamples.length - 1 > 1 ? 's' : ''}`}
                                    </button>
                                  ) : <span />}
                                  {dupPreviewConfirmed ? (
                                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Preview confirmed</span>
                                  ) : (
                                    <button
                                      onClick={() => setDupPreviewConfirmed(true)}
                                      disabled={!canConfirmPreview}
                                      className="bg-[#0B192C] hover:bg-slate-800 disabled:opacity-40 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-2"
                                    >
                                      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                                      Confirm and continue
                                    </button>
                                  )}
                                </div>
                                {dupPreviewConfirmed && bufferScope && (
                                  <div key={JSON.stringify([dbName, activeOp, bufferScope])}>
                                    <OtherBufferHeaderRepair stationOp={activeOp} dbName={dbName} scope={bufferScope}
                                      applying={!!execLoading.dup_buffer_update}
                                      applyDisabled={sqlExecuting || fixValidLoading || needsBufferMappings}
                                      onApply={(sql, done) => onConfirmSql(sql, () => execSqlWizard('dup_buffer_update', sql, done))}
                                    />
                                  </div>
                                )}
                              </motion.div>
                            </AnimatePresence>
                          )}

                          {dupPreviewConfirmed && insertSql && (
                            <SqlBox
                              sql={insertSql}
                              label="Add missing text mappings"
                              loading={!!execLoading.insert}
                              done={analysis.sqlExecuted}
                              onStop={() => abortMapRef.current.get('insert')?.abort()}
                              onExec={() => onConfirmSql(insertSql, () => execSqlWizard('insert', insertSql, () =>
                                setAnalysis(prev => prev ? { ...prev, sqlExecuted: true } : prev)
                              ))}
                            />
                          )}

                          {dupPreviewConfirmed && repairSql && !execLoading.dup_buffer_update && (!insertSql || analysis.sqlExecuted) && (
                            <SqlBox
                              sql={repairSql}
                              label="Repair matching DATA and queue for parsing"
                              loading={!!execLoading.dup_reset}
                              done={analysis.fixExecuted}
                              onStop={() => abortMapRef.current.get('dup_reset')?.abort()}
                              onExec={() => onConfirmSql(repairSql, () => execSqlWizard('dup_reset', repairSql, () =>
                                setAnalysis(prev => prev ? { ...prev, fixExecuted: true, resetExecuted: true } : prev)
                              ))}
                            />
                          )}
                        </div>
                      );
                    })()}

                    {/* Error 12 no_headers — manual column naming or clear DATA */}
                    {analysis?.error12Variant === 'no_headers' && analysis && selectedError && (() => {
                      const thCls = "px-3 py-2 text-left text-[11px] font-medium text-neutral-500 dark:text-neutral-400 bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800 border-r border-neutral-100 dark:border-neutral-800 last:border-r-0";
                      const tdCls = "px-3 py-2 border-b border-neutral-100 dark:border-neutral-800/70 border-r border-neutral-100 dark:border-neutral-800/50 last:border-r-0";
                      const groupId = analysis.result?.group_id ?? null;
                      const clearSql = activeOp !== null && selectedError
                        ? buildClearDataSql(
                            activeOp,
                            selectedError.Error_Code,
                            dbName,
                            analysis.dataRows.length === 0 ? NULL_DATA_FILTER : (selectedError.data_filter_sql ?? null)
                          )
                        : '';

                      return (
                        <div className="space-y-5">
                          {/* Mode toggle */}
                          <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-800/60 rounded-xl w-fit">
                            <button
                              onClick={() => setStep3NoHeadersMode('manual_columns')}
                              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                                step3NoHeadersMode === 'manual_columns'
                                  ? 'bg-white dark:bg-neutral-700 text-sky-600 dark:text-sky-400 shadow-sm'
                                  : 'text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300'
                              }`}
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
                              Add columns manually
                            </button>
                            <button
                              onClick={() => setStep3NoHeadersMode('clear_data')}
                              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                                step3NoHeadersMode === 'clear_data'
                                  ? 'bg-white dark:bg-neutral-700 text-rose-500 dark:text-rose-400 shadow-sm'
                                  : 'text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300'
                              }`}
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Clear DATA string
                            </button>
                          </div>

                          {/* Mode: manual_columns */}
                          {step3NoHeadersMode === 'manual_columns' && (
                            <>
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 mb-1">
                                  Assign Column Names
                                </p>
                                <p className="text-[12px] text-slate-500 dark:text-neutral-400">
                                  Enter the expected name for each position of the DATA string. The INSERT will be generated with the names you provide.
                                </p>
                              </div>
                              {!groupId && (
                                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/40">
                                  <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                                  <p className="text-[11px] text-rose-600 dark:text-rose-400">
                                    This station has no group_id assigned in TA_LINE_OPERATION. Configure the group mapping first before inserting columns.
                                  </p>
                                </div>
                              )}
                              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto">
                                <table className="w-full text-[11px]">
                                  <thead>
                                    <tr>
                                      <th className={thCls + ' w-10'}>Pos</th>
                                      <th className={thCls}>Sample Value</th>
                                      <th className={thCls}>Column Name *</th>
                                      <th className={thCls}>Display Name</th>
                                      <th className={thCls + ' w-14 text-center'}>Numeric</th>
                                      <th className={thCls + ' w-12 text-center'}>FTQ</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {analysis.dataRows.map((dataRow, idx) => {
                                      const editRow = analysis.editRows[idx] ?? {
                                        NAME_IN_HEADER: '', DISPLAY_NAME: '', TYPE: '',
                                        FTC: false, FTQ_Error: false, FTQ_ErrorGroup: '',
                                        FTQ_TestOrder: '', Report: false, AssemblyName: '',
                                        Numeric: true, Multiplier: '1.0', UOMCode: '',
                                        Y_Axis: true, X_Axis: true,
                                      };
                                      return (
                                        <tr key={dataRow.pos}>
                                          <td className={tdCls + ' font-mono text-neutral-400'}>{dataRow.pos}</td>
                                          <td className={tdCls + ' font-mono text-neutral-500 dark:text-neutral-400'}>{dataRow.value}</td>
                                          <td className={tdCls}>
                                            <input
                                              type="text"
                                              value={editRow.NAME_IN_HEADER}
                                              onChange={e => updateEditRow(idx, 'NAME_IN_HEADER', e.target.value)}
                                              placeholder="e.g. TORQUE_NM"
                                              className="w-full px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-[11px] font-mono text-neutral-800 dark:text-neutral-100 placeholder:text-neutral-300 dark:placeholder:text-neutral-600 focus:outline-none focus:ring-1 focus:ring-sky-400"
                                            />
                                          </td>
                                          <td className={tdCls}>
                                            <input
                                              type="text"
                                              value={editRow.DISPLAY_NAME}
                                              onChange={e => updateEditRow(idx, 'DISPLAY_NAME', e.target.value)}
                                              placeholder={editRow.NAME_IN_HEADER || '—'}
                                              className="w-full px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-[11px] text-neutral-800 dark:text-neutral-100 placeholder:text-neutral-300 dark:placeholder:text-neutral-600 focus:outline-none focus:ring-1 focus:ring-sky-400"
                                            />
                                          </td>
                                          <td className={tdCls + ' text-center'}>
                                            <input
                                              type="checkbox"
                                              checked={editRow.Numeric}
                                              onChange={e => updateEditRow(idx, 'Numeric', e.target.checked)}
                                              className="cursor-pointer accent-sky-600"
                                            />
                                          </td>
                                          <td className={tdCls + ' text-center'}>
                                            <input
                                              type="checkbox"
                                              checked={editRow.FTQ_Error}
                                              onChange={e => updateEditRow(idx, 'FTQ_Error', e.target.checked)}
                                              className="cursor-pointer accent-sky-600"
                                            />
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                              {groupId && analysis.insertSql && (
                                <SqlBox
                                  sql={sqlOverrides['nh_insert'] ?? analysis.insertSql}
                                  onExec={() => execSqlWizard('insert', sqlOverrides['nh_insert'] ?? analysis.insertSql, () =>
                                    setAnalysis(prev => prev ? { ...prev, sqlExecuted: true } : prev)
                                  )}
                                  onStop={() => abortMapRef.current.get('insert')?.abort()}
                                  loading={!!execLoading['insert']}
                                  done={analysis.sqlExecuted}
                                  label="Step 1 — INSERT INTO TA_LINE_OPERATION_MAP"
                                  onSqlChange={s => setSqlOverrides(p => ({ ...p, 'nh_insert': s }))}
                                />
                              )}
                              {analysis.resetSql && (
                                <SqlBox
                                  sql={sqlOverrides['nh_reset'] ?? analysis.resetSql}
                                  onExec={() => execSqlWizard('reset', sqlOverrides['nh_reset'] ?? analysis.resetSql, () =>
                                    setAnalysis(prev => prev ? { ...prev, resetExecuted: true } : prev)
                                  )}
                                  onStop={() => abortMapRef.current.get('reset')?.abort()}
                                  loading={!!execLoading['reset']}
                                  done={analysis.resetExecuted}
                                  label="Step 2 — Reset PROCESSING_ERROR"
                                  onSqlChange={s => setSqlOverrides(p => ({ ...p, 'nh_reset': s }))}
                                />
                              )}
                            </>
                          )}

                          {/* Mode: clear_data */}
                          {step3NoHeadersMode === 'clear_data' && (
                            <>
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 mb-1">
                                  Clear DATA string
                                </p>
                                <p className="text-[12px] text-slate-500 dark:text-neutral-400">
                                  The following SQL sets DATA = '' for all affected records. Current buffer values are discarded.
                                </p>
                              </div>
                              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40">
                                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                                  This action discards the buffer values. Use it only when the station is going to resend the cycle with correct headers.
                                </p>
                              </div>
                              {clearSql && (
                                <SqlBox
                                  sql={sqlOverrides['nh_clear'] ?? clearSql}
                                  onExec={() => execSqlWizard('fix', sqlOverrides['nh_clear'] ?? clearSql, () =>
                                    setAnalysis(prev => prev ? { ...prev, fixExecuted: true } : prev)
                                  )}
                                  onStop={() => abortMapRef.current.get('fix')?.abort()}
                                  loading={!!execLoading['fix']}
                                  done={analysis.fixExecuted}
                                  label="Step 1 — Clear DATA — SET DATA = ''"
                                  onSqlChange={s => setSqlOverrides(p => ({ ...p, 'nh_clear': s }))}
                                />
                              )}
                              {analysis.resetSql && (
                                <SqlBox
                                  sql={sqlOverrides['nh_clear_reset'] ?? analysis.resetSql}
                                  onExec={() => execSqlWizard('reset', sqlOverrides['nh_clear_reset'] ?? analysis.resetSql, () =>
                                    setAnalysis(prev => prev ? { ...prev, resetExecuted: true } : prev)
                                  )}
                                  onStop={() => abortMapRef.current.get('reset')?.abort()}
                                  loading={!!execLoading['reset']}
                                  done={analysis.resetExecuted}
                                  label="Step 2 — Reset PROCESSING_ERROR"
                                  onSqlChange={s => setSqlOverrides(p => ({ ...p, 'nh_clear_reset': s }))}
                                />
                              )}
                            </>
                          )}
                        </div>
                      );
                    })()}

                    {/* Non-mapping errors with reset SQL (e.g. error 60 — serial length) */}
                    {analysis && selectedError && !analysis.error12Variant && analysis.resetSql && analysis.catalogEntry?.category !== 'mapping' && (
                      <div className="space-y-5">
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 mb-1">
                            Reset Processing Error
                          </p>
                          <p className="text-[12px] text-slate-500 dark:text-neutral-400">
                            Once the root cause is resolved, reset PROCESSING_ERROR to 0 so NexTrace reprocesses the buffered records.
                          </p>
                        </div>
                        <SqlBox
                          sql={sqlOverrides['nm_reset'] ?? analysis.resetSql}
                          onExec={() => execSqlWizard('reset', sqlOverrides['nm_reset'] ?? analysis.resetSql, () =>
                            setAnalysis(prev => prev ? { ...prev, resetExecuted: true } : prev)
                          )}
                          onStop={() => abortMapRef.current.get('reset')?.abort()}
                          loading={!!execLoading['reset']}
                          done={analysis.resetExecuted}
                          label="Reset PROCESSING_ERROR"
                          onSqlChange={s => setSqlOverrides(p => ({ ...p, 'nm_reset': s }))}
                        />
                      </div>
                    )}

                    {analysis?.mappedRetry && !fixValidLoading && fixValidation && (
                      <div className="space-y-3">
                        <p className="text-xs text-slate-600 dark:text-neutral-300">
                          All headers are mapped. Only PROCESSING_ERROR will change. Records with nonnumeric text in numeric fields stay in the buffer for review.
                        </p>
                        {!!fixValidation.matching_pattern && (
                          <SqlBox
                            sql={analysis.resetSql}
                            label={`Queue ${fixValidation.matching_pattern.toLocaleString()} mapped records for parsing`}
                            onExec={() => onConfirmSql(analysis.resetSql, () => execSqlWizard('reset', analysis.resetSql, () =>
                              setAnalysis(prev => prev ? { ...prev, resetExecuted: true } : prev)
                            ))}
                            onStop={() => abortMapRef.current.get('reset')?.abort()}
                            loading={!!execLoading['reset']}
                            done={analysis.resetExecuted}
                          />
                        )}
                      </div>
                    )}
                    {/* Error 12 missing_columns / no_mapping — editable insert table */}
                    {analysis && !analysis.mappedRetry && selectedError && (analysis.error12Variant === 'missing_columns' || analysis.error12Variant === 'no_mapping') && (() => {
                      const thCls = "px-3 py-2 text-left text-[11px] font-medium text-neutral-500 dark:text-neutral-400 bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800 border-r border-neutral-100 dark:border-neutral-800 last:border-r-0";
                      const tdCls = "px-3 py-2 border-b border-neutral-100 dark:border-neutral-800/70 border-r border-neutral-100 dark:border-neutral-800/50 last:border-r-0";

                      // Same logic as Step 2 — always computed from current analysis state
                      const groupId = analysis.result?.group_id ?? null;
                      const currentMapping = analysis.mappingRows ?? [];
                      const mappedHeaderSet = new Set(currentMapping.map(r => r.NAME_IN_HEADER));
                      const sourceDataRows = (analysis.error12Variant === 'missing_columns')
                        ? analysis.dataRows.filter(r => r.header?.trim() && !mappedHeaderSet.has(r.header))
                        : analysis.dataRows.filter(r => r.header?.trim());

                      // Merge with editRows for any user-edited values
                      const editRowMap = new Map(analysis.editRows.map(r => [r.NAME_IN_HEADER, r]));
                      const dataValueMap = new Map(analysis.dataRows.map(r => [r.header, r.value]));
                      const displayRows = sourceDataRows.map(r => {
                        const sample = dataValueMap.get(r.header) ?? '';
                        const isNumericSample = sample !== '' && !isNaN(Number(sample));
                        return editRowMap.get(r.header) ?? {
                          NAME_IN_HEADER: r.header,
                          DISPLAY_NAME: r.header,
                          TYPE: '',
                          FTC: false,
                          FTQ_Error: false,
                          FTQ_ErrorGroup: '',
                          FTQ_TestOrder: '',
                          Report: false,
                          AssemblyName: '',
                          Numeric: isNumericSample,
                          Multiplier: '1.0',
                          UOMCode: '',
                          Y_Axis: isNumericSample,
                          X_Axis: isNumericSample,
                        };
                      });

                      const startPos = currentMapping.length > 0
                        ? Math.max(...currentMapping.map(r => r.POSITION ?? 0)) + 1
                        : Math.max(1, analysis.nextOffset);

                      const removeFixEdits: FixDataEdit[] = sourceDataRows
                        .filter(r => removeSelectedPositions.has(r.pos))
                        .map(r => ({ pos: r.pos, delete: true, newHeader: r.header }));
                      const removeSql = buildFixDataSql(analysis.rawData, removeFixEdits, activeOp!, selectedError?.Error_Code ?? 0, dbName);

                      const GLOSARIO = [
                        { field: 'Numeric',      desc: 'Parse as number → enables Multiplier, UOM, chart axes.' },
                        { field: 'Multiplier',   desc: 'stored = raw × multiplier — for unit conversion (e.g. mNm→Nm: 0.001).', mono: true },
                        { field: 'UOM',          desc: 'Unit label in reports — e.g. [Nm], [°C]. Include the brackets.' },
                        { field: 'Report',       desc: 'Include in customer/BMW reporting exports.' },
                        { field: 'FTC',          desc: 'First-Time-Cycle: flag duplicate values for the same part within a time window.' },
                        { field: 'FTQ Error',    desc: 'Quality result column (PASS/FAIL/OK/NG) — value becomes the FTQ failure description.' },
                        { field: 'FTQ Group',    desc: 'Error classification code used in FTQ reporting grouping.' },
                        { field: 'FTQ Order',    desc: 'Priority when multiple FTQ columns fail — lowest number wins.' },
                        { field: 'Assembly',     desc: 'Assembly defined as Main Serial.' },
                        { field: 'TYPE',         desc: 'Component defined as a secondary serial.' },
                        { field: 'Y Axis / X Axis', desc: 'Chart axis inclusion in reporting dashboards.' },
                      ];

                      return (
                        <div className="space-y-5">
                          {/* Mode toggle — only for partial mapping */}
                          {analysis.error12Variant === 'missing_columns' && (
                            <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-800/60 rounded-xl w-fit">
                              <button
                                onClick={() => setStep3MissingMode('add_mapping')}
                                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                                  step3MissingMode === 'add_mapping'
                                    ? 'bg-white dark:bg-neutral-700 text-sky-600 dark:text-sky-400 shadow-sm'
                                    : 'text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300'
                                }`}
                              >
                                <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
                                Add mapping
                              </button>
                              <button
                                onClick={() => setStep3MissingMode('remove_from_buffer')}
                                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                                  step3MissingMode === 'remove_from_buffer'
                                    ? 'bg-white dark:bg-neutral-700 text-rose-500 dark:text-rose-400 shadow-sm'
                                    : 'text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300'
                                }`}
                              >
                                <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
                                Remove from buffer
                              </button>
                            </div>
                          )}

                          {/* ── Mode: add mapping ── */}
                          {step3MissingMode === 'add_mapping' && (
                            <>
                              <div className="flex items-center justify-between px-0.5">
                                <p className="text-[11px] font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">
                                  {groupId === null ? 'Mapping group could not be verified for this station' : `New mapping rows · Group ${groupId}`}
                                </p>
                                <div className="flex items-center gap-3">
                                  <button
                                    onClick={() => setShowGlosario(v => !v)}
                                    className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-500 hover:text-sky-400 transition-colors"
                                  >
                                    <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>
                                    Glossary
                                  </button>
                                  <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                    {displayRows.length - excludedHeaders.size} col{(displayRows.length - excludedHeaders.size) !== 1 ? 's' : ''} · starting at pos {startPos}
                                    {excludedHeaders.size > 0 && <span className="ml-1 text-amber-500">· {excludedHeaders.size} excluded</span>}
                                  </span>
                                </div>
                              </div>

                              {showGlosario && (
                                <div className="rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50 dark:bg-sky-950/30 overflow-x-auto">
                                  <table className="w-full border-collapse text-[11px]">
                                    <thead>
                                      <tr className="bg-sky-100 dark:bg-sky-900/40">
                                        <th className="text-left px-3 py-2 font-bold text-sky-700 dark:text-sky-300 w-32 border-r border-sky-200 dark:border-sky-800">Field</th>
                                        <th className="text-left px-3 py-2 font-semibold text-sky-600 dark:text-sky-400">What it does</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {GLOSARIO.map((g, i) => (
                                        <tr key={g.field} className={i % 2 === 0 ? 'bg-white dark:bg-neutral-900/20' : 'bg-sky-50/60 dark:bg-sky-950/20'}>
                                          <td className="px-3 py-1.5 font-bold text-neutral-700 dark:text-neutral-200 border-r border-sky-100 dark:border-sky-900 w-32">{g.field}</td>
                                          <td className="px-3 py-1.5 text-neutral-500 dark:text-neutral-400">{g.desc}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}

                              {displayRows.length > 0 ? (
                                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                                  <div className="overflow-x-auto">
                                    <table className="border-collapse text-[11px]" style={{ minWidth: '1650px' }}>
                                      <thead>
                                        <tr>
                                          <th className={`${thCls} w-8 text-center`}></th>
                                          <th className={`${thCls} w-24`}>Sample Value</th>
                                          <th className={`${thCls} min-w-40`}>Header (DATA)</th>
                                          <th className={`${thCls} w-14`}>Table Col.</th>
                                          <th className={`${thCls} min-w-44`}>Display Name</th>
                                          <th className={`${thCls} w-10`}>Pos</th>
                                          <th className={`${thCls} w-10 text-center`}>FTC</th>
                                          <th className={`${thCls} w-24`}>TYPE</th>
                                          <th className={`${thCls} w-14 text-center`}>FTQ Error</th>
                                          <th className={`${thCls} min-w-28`}>FTQ Group</th>
                                          <th className={`${thCls} w-16`}>FTQ Order</th>
                                          <th className={`${thCls} w-14 text-center`}>Report</th>
                                          <th className={`${thCls} min-w-28`}>Assembly</th>
                                          <th className={`${thCls} w-14 text-center`}>Numeric</th>
                                          <th className={`${thCls} w-20`}>Multiplier</th>
                                          <th className={`${thCls} w-20`}>UOM</th>
                                          <th className={`${thCls} w-14 text-center`}>Y Axis</th>
                                          <th className={`${thCls} w-14 text-center`}>X Axis</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {(() => {
                                          let includedCount = 0;
                                          return displayRows.map(row => {
                                          const isExcluded = excludedHeaders.has(row.NAME_IN_HEADER);
                                          const includedIdx = isExcluded ? -1 : includedCount++;
                                          const sampleVal = dataValueMap.get(row.NAME_IN_HEADER) ?? '';
                                          const tableCol = isExcluded ? '—' : calcNameInTable(startPos, includedIdx);
                                          const chk = "w-3.5 h-3.5 accent-sky-600 cursor-pointer";
                                          const inp = "w-full rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-1.5 py-0.5 text-[11px] text-neutral-800 dark:text-neutral-100 focus:outline-none focus:border-sky-400 transition-all";
                                          return (
                                            <tr key={row.NAME_IN_HEADER} className={`transition-colors ${isExcluded ? 'opacity-40' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/30'}`}>
                                              <td className={`${tdCls} w-8 text-center`}>
                                                <button
                                                  type="button"
                                                  title={isExcluded ? 'Include in mapping' : 'Exclude from mapping'}
                                                  onClick={() => {
                                                    setExcludedHeaders(prev => {
                                                      const next = new Set(prev);
                                                      if (next.has(row.NAME_IN_HEADER)) next.delete(row.NAME_IN_HEADER);
                                                      else next.add(row.NAME_IN_HEADER);
                                                      return next;
                                                    });
                                                    setSqlOverrides(p => { const n = { ...p }; delete n['mc_insert']; return n; });
                                                  }}
                                                  className="flex items-center justify-center w-5 h-5 rounded transition-colors mx-auto text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                                                >
                                                  {isExcluded ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                                </button>
                                              </td>
                                              <td className={`${tdCls} font-mono text-neutral-400 w-24`}>{sampleVal || '—'}</td>
                                              <td className={`${tdCls} font-mono font-medium ${isExcluded ? 'line-through text-neutral-400' : 'text-neutral-700 dark:text-neutral-200'}`}>{row.NAME_IN_HEADER}</td>
                                              <td className={`${tdCls} font-mono text-neutral-400 w-14 text-center`}>{tableCol}</td>
                                              <td className={tdCls}>
                                                <input value={row.DISPLAY_NAME} onChange={e => updateEditRowByHeader(row.NAME_IN_HEADER, 'DISPLAY_NAME', e.target.value)} className={inp} disabled={isExcluded} />
                                              </td>
                                              <td className={`${tdCls} font-mono text-neutral-400 w-10 text-center`}>{isExcluded ? '—' : startPos + includedIdx}</td>
                                              <td className={`${tdCls} w-10 text-center`}>
                                                <input type="checkbox" checked={row.FTC} onChange={e => updateEditRowByHeader(row.NAME_IN_HEADER, 'FTC', e.target.checked)} className={chk} />
                                              </td>
                                              <td className={`${tdCls} w-24`}>
                                                <div className="flex items-center gap-1">
                                                  <select
                                                    value={row.TYPE}
                                                    onChange={e => updateEditRowByHeader(row.NAME_IN_HEADER, 'TYPE', e.target.value)}
                                                    className={inp}
                                                  >
                                                    <option value="">— type —</option>
                                                    {assemblyList.filter(a => a.MainSerial === 0).map(a => (
                                                      <option key={a.id} value={a.Name}>{a.Name}{a.Description ? ` — ${a.Description}` : ''}</option>
                                                    ))}
                                                  </select>
                                                  <button
                                                    type="button"
                                                    title="Reload components"
                                                    onClick={reloadAssemblyList}
                                                    disabled={loadingAssemblyList}
                                                    className="flex-none p-1 rounded text-neutral-400 hover:text-sky-600 dark:hover:text-sky-400 transition-colors disabled:opacity-50"
                                                  >
                                                    <RefreshCw className={`w-3 h-3 ${loadingAssemblyList ? 'animate-spin' : ''}`} />
                                                  </button>
                                                </div>
                                              </td>
                                              <td className={`${tdCls} w-14 text-center`}>
                                                <input type="checkbox" checked={row.FTQ_Error} onChange={e => updateEditRowByHeader(row.NAME_IN_HEADER, 'FTQ_Error', e.target.checked)} className={chk} />
                                              </td>
                                              <td className={tdCls}>
                                                <input value={row.FTQ_ErrorGroup} onChange={e => updateEditRowByHeader(row.NAME_IN_HEADER, 'FTQ_ErrorGroup', e.target.value)} className={inp} />
                                              </td>
                                              <td className={`${tdCls} w-16`}>
                                                <input value={row.FTQ_TestOrder} onChange={e => updateEditRowByHeader(row.NAME_IN_HEADER, 'FTQ_TestOrder', e.target.value)} type="number" className={inp} />
                                              </td>
                                              <td className={`${tdCls} w-14 text-center`}>
                                                <input type="checkbox" checked={row.Report} onChange={e => updateEditRowByHeader(row.NAME_IN_HEADER, 'Report', e.target.checked)} className={chk} />
                                              </td>
                                              <td className={tdCls}>
                                                <div className="flex items-center gap-1">
                                                  <select
                                                    value={row.AssemblyName}
                                                    onChange={e => updateEditRowByHeader(row.NAME_IN_HEADER, 'AssemblyName', e.target.value)}
                                                    className={inp}
                                                  >
                                                    <option value="">— none —</option>
                                                    {assemblyList.filter(a => a.MainSerial === 1).map(a => (
                                                      <option key={a.id} value={a.Name}>{a.Name}{a.Description ? ` — ${a.Description}` : ''}</option>
                                                    ))}
                                                  </select>
                                                  <button
                                                    type="button"
                                                    title="Reload components"
                                                    onClick={reloadAssemblyList}
                                                    disabled={loadingAssemblyList}
                                                    className="flex-none p-1 rounded text-neutral-400 hover:text-sky-600 dark:hover:text-sky-400 transition-colors disabled:opacity-50"
                                                  >
                                                    <RefreshCw className={`w-3 h-3 ${loadingAssemblyList ? 'animate-spin' : ''}`} />
                                                  </button>
                                                </div>
                                              </td>
                                              <td className={`${tdCls} w-14 text-center`}>
                                                <input type="checkbox" checked={row.Numeric} onChange={e => updateEditRowByHeader(row.NAME_IN_HEADER, 'Numeric', e.target.checked)} className={chk} />
                                              </td>
                                              <td className={`${tdCls} w-20`}>
                                                <input value={row.Multiplier} onChange={e => updateEditRowByHeader(row.NAME_IN_HEADER, 'Multiplier', e.target.value)} className={inp} />
                                              </td>
                                              <td className={`${tdCls} w-20`}>
                                                <input value={row.UOMCode} onChange={e => updateEditRowByHeader(row.NAME_IN_HEADER, 'UOMCode', e.target.value)} placeholder="[Nm]…" className={inp} />
                                              </td>
                                              <td className={`${tdCls} w-14 text-center`}>
                                                <input type="checkbox" checked={row.Y_Axis} onChange={e => updateEditRowByHeader(row.NAME_IN_HEADER, 'Y_Axis', e.target.checked)} className={chk} />
                                              </td>
                                              <td className={`${tdCls} w-14 text-center`}>
                                                <input type="checkbox" checked={row.X_Axis} onChange={e => updateEditRowByHeader(row.NAME_IN_HEADER, 'X_Axis', e.target.checked)} className={chk} />
                                              </td>
                                            </tr>
                                          );
                                        });
                                        })()}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              ) : (
                                <p className="text-[12px] text-neutral-400 dark:text-neutral-500 text-center py-4">No missing columns detected.</p>
                              )}

                              {(() => {
                                const filteredRows = displayRows.filter(r => !excludedHeaders.has(r.NAME_IN_HEADER));
                                const liveInsertSql = groupId !== null && filteredRows.length > 0
                                  ? buildInsertSql(groupId, filteredRows, startPos, dbName)
                                  : '';
                                const insertSqlToShow = sqlOverrides['mc_insert'] ?? liveInsertSql;
                                return liveInsertSql ? (
                                  <SqlBox
                                    sql={insertSqlToShow}
                                    onExec={() => onConfirmSql(insertSqlToShow, () => execSqlWizard('insert', insertSqlToShow, () =>
                                      setAnalysis(prev => prev ? { ...prev, sqlExecuted: true } : prev)
                                    ))}
                                    onStop={() => abortMapRef.current.get('insert')?.abort()}
                                    loading={!!execLoading['insert']}
                                    done={analysis.sqlExecuted}
                                    label="Step 1 — INSERT mapping"
                                    onSqlChange={s => setSqlOverrides(p => ({ ...p, 'mc_insert': s }))}
                                  />
                                ) : null;
                              })()}
                              {analysis.resetSql && groupId !== null && (sourceDataRows.length === 0 || analysis.sqlExecuted) && (
                                <SqlBox
                                  sql={sqlOverrides['mc_reset'] ?? analysis.resetSql}
                                  onExec={() => execSqlWizard('reset', sqlOverrides['mc_reset'] ?? analysis.resetSql, () =>
                                    setAnalysis(prev => prev ? { ...prev, resetExecuted: true } : prev)
                                  )}
                                  onStop={() => abortMapRef.current.get('reset')?.abort()}
                                  loading={!!execLoading['reset']}
                                  done={analysis.resetExecuted}
                                  label="Step 2 — Reset PROCESSING_ERROR"
                                  onSqlChange={s => setSqlOverrides(p => ({ ...p, 'mc_reset': s }))}
                                />
                              )}
                            </>
                          )}

                          {/* ── Mode: remove from buffer ── */}
                          {step3MissingMode === 'remove_from_buffer' && (
                            <>
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-widest text-rose-400 dark:text-rose-500 mb-1">
                                  Columns to remove from DATA string
                                </p>
                                <p className="text-[12px] text-neutral-500 dark:text-neutral-400">
                                  Select the columns you want to remove from the DATA field. Only checked ones will be processed.
                                </p>
                              </div>
                              {(() => {
                                const allSelected = sourceDataRows.length > 0 && sourceDataRows.every(r => removeSelectedPositions.has(r.pos));
                                const someSelected = sourceDataRows.some(r => removeSelectedPositions.has(r.pos));
                                return (
                                  <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 overflow-hidden">
                                    <div className="px-4 py-2.5 bg-rose-50 dark:bg-rose-950/20 border-b border-rose-200 dark:border-rose-900/50 flex items-center justify-between">
                                      <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-400 dark:text-rose-500">
                                        {removeSelectedPositions.size > 0
                                          ? `${removeSelectedPositions.size} of ${sourceDataRows.length} selected`
                                          : `${sourceDataRows.length} unmapped column${sourceDataRows.length !== 1 ? 's' : ''}`}
                                      </span>
                                      {sourceDataRows.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (allSelected) {
                                              setRemoveSelectedPositions(new Set());
                                            } else {
                                              setRemoveSelectedPositions(new Set(sourceDataRows.map(r => r.pos)));
                                            }
                                            setSqlOverrides(p => { const n = { ...p }; delete n['mc_remove']; return n; });
                                          }}
                                          className="text-[10px] font-semibold text-rose-400 hover:text-rose-600 dark:text-rose-500 dark:hover:text-rose-300 transition-colors"
                                        >
                                          {allSelected ? 'Deselect all' : 'Select all'}
                                        </button>
                                      )}
                                    </div>
                                    <div className="overflow-x-auto max-h-56 overflow-y-auto">
                                      <table className="w-full">
                                        <thead className="sticky top-0 bg-white dark:bg-neutral-900 z-10">
                                          <tr className="border-b border-neutral-100 dark:border-neutral-800">
                                            <th className="px-3 py-2.5 w-8 text-center">
                                              <input
                                                type="checkbox"
                                                checked={allSelected}
                                                ref={el => { if (el) el.indeterminate = someSelected && !allSelected; }}
                                                onChange={() => {
                                                  if (allSelected) {
                                                    setRemoveSelectedPositions(new Set());
                                                  } else {
                                                    setRemoveSelectedPositions(new Set(sourceDataRows.map(r => r.pos)));
                                                  }
                                                  setSqlOverrides(p => { const n = { ...p }; delete n['mc_remove']; return n; });
                                                }}
                                                className="w-3.5 h-3.5 accent-rose-500 cursor-pointer"
                                              />
                                            </th>
                                            <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400 w-12">Pos</th>
                                            <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Header (DATA)</th>
                                            <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Sample Value</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {sourceDataRows.map(r => {
                                            const isChecked = removeSelectedPositions.has(r.pos);
                                            return (
                                              <tr
                                                key={r.pos}
                                                onClick={() => {
                                                  setRemoveSelectedPositions(prev => {
                                                    const next = new Set(prev);
                                                    if (next.has(r.pos)) next.delete(r.pos);
                                                    else next.add(r.pos);
                                                    return next;
                                                  });
                                                  setSqlOverrides(p => { const n = { ...p }; delete n['mc_remove']; return n; });
                                                }}
                                                className={`border-t border-neutral-100 dark:border-neutral-800 cursor-pointer transition-colors ${isChecked ? 'bg-rose-50 dark:bg-rose-950/20' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/30'}`}
                                              >
                                                <td className="px-3 py-2 text-center" onClick={e => e.stopPropagation()}>
                                                  <input
                                                    type="checkbox"
                                                    checked={isChecked}
                                                    onChange={() => {
                                                      setRemoveSelectedPositions(prev => {
                                                        const next = new Set(prev);
                                                        if (next.has(r.pos)) next.delete(r.pos);
                                                        else next.add(r.pos);
                                                        return next;
                                                      });
                                                      setSqlOverrides(p => { const n = { ...p }; delete n['mc_remove']; return n; });
                                                    }}
                                                    className="w-3.5 h-3.5 accent-rose-500 cursor-pointer"
                                                  />
                                                </td>
                                                <td className="px-4 py-2 font-mono text-[12px] text-neutral-400">{r.pos}</td>
                                                <td className={`px-4 py-2 font-mono text-[12px] font-semibold ${isChecked ? 'text-rose-600 dark:text-rose-400' : 'text-neutral-500 dark:text-neutral-400'}`}>{r.header}</td>
                                                <td className="px-4 py-2 font-mono text-[12px] text-neutral-500 dark:text-neutral-400 truncate max-w-48">{r.value || '—'}</td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                );
                              })()}
                              {removeSql && removeSql !== '-- No changes selected' && (
                                <SqlBox
                                  sql={sqlOverrides['mc_remove'] ?? removeSql}
                                  onExec={() => execSqlWizard('fix', sqlOverrides['mc_remove'] ?? removeSql, () =>
                                    setAnalysis(prev => prev ? { ...prev, fixExecuted: true } : prev)
                                  )}
                                  onStop={() => abortMapRef.current.get('fix')?.abort()}
                                  loading={!!execLoading['fix']}
                                  done={analysis.fixExecuted}
                                  label="Step 1 — Remove missing columns from DATA"
                                  onSqlChange={s => setSqlOverrides(p => ({ ...p, 'mc_remove': s }))}
                                />
                              )}
                              {analysis.resetSql && (
                                <SqlBox
                                  sql={sqlOverrides['mc_remove_reset'] ?? analysis.resetSql}
                                  onExec={() => execSqlWizard('reset', sqlOverrides['mc_remove_reset'] ?? analysis.resetSql, () =>
                                    setAnalysis(prev => prev ? { ...prev, resetExecuted: true } : prev)
                                  )}
                                  onStop={() => abortMapRef.current.get('reset')?.abort()}
                                  loading={!!execLoading['reset']}
                                  done={analysis.resetExecuted}
                                  label="Step 2 — Reset PROCESSING_ERROR"
                                  onSqlChange={s => setSqlOverrides(p => ({ ...p, 'mc_remove_reset': s }))}
                                />
                              )}
                            </>
                          )}
                        </div>
                      );
                    })()}

                    {/* ── trailing_empty_tokens fix ─────────────────────────── */}
                    {analysis && selectedError && activeOp !== null && analysis.error12Variant === 'trailing_empty_tokens' && (() => {
                      const n = analysis.trailingCommaCount;
                      const trimSql = buildTrimDataSql(activeOp, selectedError.Error_Code, dbName, n, selectedError.data_filter_sql);
                      return (
                        <div className="space-y-4">
                          {/* SqlBox Step 1 — trim DATA */}
                          <SqlBox
                            sql={sqlOverrides['tet_trim'] ?? trimSql}
                            onExec={() => execSqlWizard('fix', sqlOverrides['tet_trim'] ?? trimSql, () =>
                              setAnalysis(prev => prev ? { ...prev, fixExecuted: true } : prev)
                            )}
                            onStop={() => abortMapRef.current.get('fix')?.abort()}
                            loading={!!execLoading['fix']}
                            done={analysis.fixExecuted}
                            label="Step 1 — Remove empty tokens from DATA string"
                            onSqlChange={s => setSqlOverrides(p => ({ ...p, 'tet_trim': s }))}
                          />

                          {/* SqlBox Step 2 — reset PROCESSING_ERROR */}
                          {analysis.resetSql && (
                            <SqlBox
                              sql={sqlOverrides['tet_reset'] ?? analysis.resetSql}
                              onExec={() => execSqlWizard('reset', sqlOverrides['tet_reset'] ?? analysis.resetSql, () =>
                                setAnalysis(prev => prev ? { ...prev, resetExecuted: true } : prev)
                              )}
                              onStop={() => abortMapRef.current.get('reset')?.abort()}
                              loading={!!execLoading['reset']}
                              done={analysis.resetExecuted}
                              label="Step 2 — Reset PROCESSING_ERROR"
                              onSqlChange={s => setSqlOverrides(p => ({ ...p, 'tet_reset': s }))}
                            />
                          )}
                          <Fragment key={classificationScope}>
                            <QueuedEmptyTokenRepair
                              stationOp={activeOp}
                              dbName={dbName}
                              onConfirmSql={onConfirmSql}
                            />
                          </Fragment>
                        </div>
                      );
                    })()}

                    {/* ── empty_headers fix ─────────────────────────────────── */}
                    {analysis && selectedError && analysis.error12Variant === 'empty_headers' && (() => {
                      const emptyRows = emptyHeaderActions;
                      const names = emptyRows.filter(a => a.action === 'rename').map(a => a.newName.trim());
                      const existingNames = new Set((analysis.mappingRows ?? []).map(row => row.NAME_IN_HEADER?.toLowerCase()));
                      const missingRenames = emptyRows.filter(a => a.action === 'rename' && a.newName.trim() && !existingNames.has(a.newName.trim().toLowerCase()));
                      const hasRenames = missingRenames.length > 0;
                      const repairScope = analysis.emptyHeaderRepair;
                      const sampleOp = analysis.result?.station_op;
                      let previewError = '';
                      if (sampleOp != null && sampleOp !== activeOp) {
                        previewError = `The analyzed record belongs to OP ${sampleOp}. Select that operation to repair it.`;
                      } else if (!analysis.result?.group_id) {
                        previewError = 'The analyzed record has no mapping group.';
                      } else if (!repairScope) {
                        previewError = 'The raw DATA does not match the analyzed header/value pairs. Review its structure before repairing.';
                      } else if (!ehSamples.length) {
                        previewError = 'No matching repair samples were loaded. Return to Select Operation and analyze the variant again.';
                      } else if (!names.length || names.some(name => !name || name.includes(','))) {
                        previewError = 'Enter a name without commas for each header you are renaming.';
                      } else if (new Set(names.map(name => name.toLowerCase())).size !== names.length) {
                        previewError = 'Use a different name for each missing header.';
                      }
                      const allUpdatesDone = ehExecution !== null;
                      const dbNameSafe = dbName;
                      const repairedHeaders = repairScope?.headers.flatMap((header, index) => {
                        const action = emptyRows.find(item => item.pairIndex === index);
                        return action?.action === 'delete' ? [] : [action?.action === 'rename' ? action.newName.trim() : header];
                      }) ?? [];
                      const affectedPositions = new Set(emptyRows.map(action => action.pairIndex));

                      return (
                        <div className="space-y-5">
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 mb-1">
                              Manual repair · Action per unnamed pair
                            </p>
                            <p className="text-[12px] text-slate-500 dark:text-neutral-400">
                              Name each header to preserve its value. Mark Numeric only for measurements; keep barcodes as text. The repair applies only to records matching this exact header structure.
                            </p>
                          </div>

                          {/* Per-row action table */}
                          <div className="rounded-xl border border-amber-200 dark:border-amber-800/50 overflow-hidden">
                            <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/20 border-b border-amber-200 dark:border-amber-800/50">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-500 dark:text-amber-400">
                                {emptyRows.length} unnamed pair{emptyRows.length !== 1 ? 's' : ''} detected
                              </span>
                            </div>
                            <table className="w-full text-[11px]">
                              <thead>
                                <tr className="border-b border-neutral-100 dark:border-neutral-800">
                                  <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400 w-16">Pair #</th>
                                  <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400">Current Value</th>
                                  <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400 w-36">Action</th>
                                  <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400">New Name</th>
                                  <th className="px-3 py-2 text-left font-semibold text-neutral-500 dark:text-neutral-400">Numeric</th>
                                </tr>
                              </thead>
                              <tbody>
                                {emptyRows.map((a, idx) => (
                                  <tr key={a.pairIndex} className="border-b border-neutral-100 dark:border-neutral-800/60 last:border-b-0">
                                    <td className="px-3 py-2 font-mono text-neutral-400">Pair {a.pairIndex + 1}</td>
                                    <td className="px-3 py-2 font-mono font-semibold text-amber-600 dark:text-amber-400">{a.value || '—'}</td>
                                    <td className="px-3 py-2">
                                      <select
                                        value={a.action}
                                        disabled={ehPreviewConfirmed}
                                        onChange={e => setEmptyHeaderActions(prev => prev.map((x, i) => i === idx ? { ...x, action: e.target.value as 'delete' | 'rename', newName: '' } : x))}
                                        className="w-full px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-[11px] font-mono text-neutral-800 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-sky-400"
                                      >
                                        <option value="delete">Remove pair</option>
                                        <option value="rename">Rename header</option>
                                      </select>
                                    </td>
                                    <td className="px-3 py-2">
                                      {a.action === 'rename' ? (
                                        <input
                                          type="text"
                                          value={a.newName}
                                          disabled={ehPreviewConfirmed}
                                          onChange={e => setEmptyHeaderActions(prev => prev.map((x, i) => i === idx ? { ...x, newName: e.target.value } : x))}
                                          placeholder="e.g. TORQUE_NM"
                                          style={{ textTransform: 'none' }}
                                          className="w-full px-2 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-[11px] font-mono normal-case text-neutral-800 dark:text-neutral-100 placeholder:text-neutral-300 dark:placeholder:text-neutral-600 focus:outline-none focus:ring-1 focus:ring-sky-400"
                                        />
                                      ) : (
                                        <span className="text-[10px] italic text-rose-400 dark:text-rose-500">Value '{a.value}' will be discarded</span>
                                      )}
                                    </td>
                                    <td className="px-3 py-2"><input type="checkbox" checked={a.numeric} disabled={ehPreviewConfirmed || a.action !== 'rename'} onChange={e => setEmptyHeaderActions(prev => prev.map((x, i) => i === idx ? { ...x, numeric: e.target.checked } : x))} aria-label={`Numeric for pair ${a.pairIndex + 1}`} /></td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          {/* Preview panel — must confirm before SQL execution */}
                          {!ehPreviewConfirmed && (
                            <AnimatePresence mode="wait">
                              <motion.div
                                key="eh_preview"
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -10 }}
                                transition={{ duration: 0.18 }}
                                className="rounded-2xl border border-amber-200 dark:border-amber-800/50 bg-amber-50/60 dark:bg-amber-950/20 p-4 space-y-3"
                              >
                                <div className="flex items-center gap-2">
                                  <div className="w-5 h-5 rounded-full bg-amber-400/20 flex items-center justify-center shrink-0">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="w-3 h-3 text-amber-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                                  </div>
                                  <p className="text-[11px] font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400">
                                    Preview — {ehSamples.length} sample record{ehSamples.length !== 1 ? 's' : ''}
                                  </p>
                                </div>
                                <p className="text-[11px] text-amber-700 dark:text-amber-400/80">
                                  Check that the change looks correct before running the UPDATE. Pairs highlighted in amber are the ones that will be modified.
                                </p>

                                {ehSamples.length > 0 ? (
                                  <div className="grid grid-cols-2 gap-3">
                                    {/* Original column */}
                                    <div className="space-y-2">
                                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 text-center">Original</p>
                                      {(ehPreviewExpanded ? ehSamples : ehSamples.slice(0, 1)).map(sample => {
                                        const samplePairs: [string, string][] = (() => {
                                          const p = sample.data.split(',');
                                          const r: [string, string][] = [];
                                          for (let i = 0; i < p.length - 1; i += 2) r.push([p[i]?.trim() ?? '', p[i+1]?.trim() ?? '']);
                                          return r;
                                        })();
                                        return (
                                          <div key={sample.ID} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
                                            <div className="px-2.5 py-1.5 bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-800">
                                              <span className="text-[10px] font-mono text-neutral-400">ID {sample.ID}</span>
                                            </div>
                                            <div className="overflow-x-auto">
                                              <table className="w-full text-[10px]">
                                                <thead>
                                                  <tr>
                                                    <th className="px-2 py-1 text-left text-[9px] font-bold uppercase tracking-wider text-neutral-400 bg-neutral-50 dark:bg-neutral-800/40 border-b border-neutral-100 dark:border-neutral-800 w-8">Pos</th>
                                                    <th className="px-2 py-1 text-left text-[9px] font-bold uppercase tracking-wider text-neutral-400 bg-neutral-50 dark:bg-neutral-800/40 border-b border-neutral-100 dark:border-neutral-800">Header</th>
                                                    <th className="px-2 py-1 text-left text-[9px] font-bold uppercase tracking-wider text-neutral-400 bg-neutral-50 dark:bg-neutral-800/40 border-b border-neutral-100 dark:border-neutral-800">Value</th>
                                                  </tr>
                                                </thead>
                                                <tbody>
                                                  {samplePairs.map(([h, v], pIdx) => {
                                                    const isEmpty = affectedPositions.has(pIdx);
                                                    return (
                                                      <tr key={pIdx} className={isEmpty ? 'bg-amber-50/70 dark:bg-amber-950/20' : ''}>
                                                        <td className="px-2 py-1 font-mono text-neutral-400 border-b border-neutral-100 dark:border-neutral-800/50">{pIdx}</td>
                                                        <td className={`px-2 py-1 font-mono border-b border-neutral-100 dark:border-neutral-800/50 ${isEmpty ? 'text-amber-500' : 'text-neutral-700 dark:text-neutral-300'}`}>
                                                          {isEmpty ? <span className="italic">unnamed</span> : h}
                                                        </td>
                                                        <td className="px-2 py-1 font-mono text-neutral-500 dark:text-neutral-400 border-b border-neutral-100 dark:border-neutral-800/50">{v}</td>
                                                      </tr>
                                                    );
                                                  })}
                                                </tbody>
                                              </table>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>

                                    {/* Modified column */}
                                    <div className="space-y-2">
                                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 text-center">Modified</p>
                                      {(ehPreviewExpanded ? ehSamples : ehSamples.slice(0, 1)).map(sample => {
                                        const simulated = simulateHeaderRepair(sample.data, emptyRows);
                                        const simPairs: [string, string][] = (() => {
                                          const p = simulated.split(',');
                                          const r: [string, string][] = [];
                                          for (let i = 0; i < p.length - 1; i += 2) r.push([p[i]?.trim() ?? '', p[i+1]?.trim() ?? '']);
                                          return r;
                                        })();
                                        const renamedHeaders = new Set(emptyRows.filter(a => a.action === 'rename' && a.newName.trim()).map(a => a.newName.trim()));
                                        const origPairs: [string, string][] = (() => {
                                          const p = sample.data.split(',');
                                          const r: [string, string][] = [];
                                          for (let i = 0; i < p.length - 1; i += 2) r.push([p[i]?.trim() ?? '', p[i+1]?.trim() ?? '']);
                                          return r;
                                        })();
                                        return (
                                          <div key={sample.ID} className="rounded-xl border border-emerald-200 dark:border-emerald-800/50 bg-white dark:bg-neutral-900 overflow-hidden">
                                            <div className="px-2.5 py-1.5 bg-emerald-50 dark:bg-emerald-950/30 border-b border-emerald-200 dark:border-emerald-800/50 flex items-center justify-between">
                                              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">ID {sample.ID}</span>
                                              {origPairs.length !== simPairs.length && (
                                                <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold">
                                                  {origPairs.length} → {simPairs.length} cols
                                                </span>
                                              )}
                                            </div>
                                            <div className="overflow-x-auto">
                                              <table className="w-full text-[10px]">
                                                <thead>
                                                  <tr>
                                                    <th className="px-2 py-1 text-left text-[9px] font-bold uppercase tracking-wider text-neutral-400 bg-neutral-50 dark:bg-neutral-800/40 border-b border-neutral-100 dark:border-neutral-800 w-8">Pos</th>
                                                    <th className="px-2 py-1 text-left text-[9px] font-bold uppercase tracking-wider text-neutral-400 bg-neutral-50 dark:bg-neutral-800/40 border-b border-neutral-100 dark:border-neutral-800">Header</th>
                                                    <th className="px-2 py-1 text-left text-[9px] font-bold uppercase tracking-wider text-neutral-400 bg-neutral-50 dark:bg-neutral-800/40 border-b border-neutral-100 dark:border-neutral-800">Value</th>
                                                  </tr>
                                                </thead>
                                                <tbody>
                                                  {simPairs.map(([h, v], pIdx) => {
                                                    const isRenamed = renamedHeaders.has(h);
                                                    return (
                                                      <tr key={pIdx} className={isRenamed ? 'bg-sky-50/70 dark:bg-sky-950/20' : ''}>
                                                        <td className="px-2 py-1 font-mono text-neutral-400 border-b border-neutral-100 dark:border-neutral-800/50">{pIdx}</td>
                                                        <td className={`px-2 py-1 font-mono border-b border-neutral-100 dark:border-neutral-800/50 ${isRenamed ? 'text-sky-600 dark:text-sky-400 font-bold' : 'text-emerald-600 dark:text-emerald-400'}`}>{h}</td>
                                                        <td className="px-2 py-1 font-mono text-neutral-500 dark:text-neutral-400 border-b border-neutral-100 dark:border-neutral-800/50">{v}</td>
                                                      </tr>
                                                    );
                                                  })}
                                                </tbody>
                                              </table>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ) : null}

                                {previewError && <p role="status" className="text-[11px] text-amber-700 dark:text-amber-400">{previewError}</p>}
                                <div className="flex items-center justify-between pt-1">
                                  {ehSamples.length > 1 ? (
                                    <button
                                      onClick={() => setEhPreviewExpanded(v => !v)}
                                      className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
                                    >
                                      <svg xmlns="http://www.w3.org/2000/svg" className={`w-3.5 h-3.5 transition-transform ${ehPreviewExpanded ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                                      {ehPreviewExpanded
                                        ? 'Hide additional records'
                                        : `View ${ehSamples.length - 1} more record${ehSamples.length - 1 > 1 ? 's' : ''}`}
                                    </button>
                                  ) : <span />}
                                  <button
                                    onClick={() => setEhPreviewConfirmed(true)}
                                    disabled={!!previewError}
                                    className="bg-[#0B192C] hover:bg-slate-800 disabled:opacity-40 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-2"
                                  >
                                    <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                                    Confirm and continue
                                  </button>
                                </div>
                              </motion.div>
                            </AnimatePresence>
                          )}

                          {/* UPDATE SQLs — shown after preview confirmed */}
                          {ehPreviewConfirmed && repairScope && (
                            <>
                              {(() => {
                                const key = 'eh_update';
                                const sql = buildEmptyHeaderRepairSql(dbNameSafe, activeOp!, selectedError.Error_Code,
                                  repairScope.filter, repairScope.headers, emptyRows);
                                const executedSql = sqlOverrides[key] ?? sql;
                                return <SqlBox sql={executedSql}
                                  onExec={() => execSqlWizard(key, executedSql, () => setEhExecution({
                                    bufferScope: executedSql.trim() === sql.trim() && activeOp !== null
                                      ? getOtherBufferHeaderScope(activeOp, analysis.emptyHeaderSample, repairScope.headers, emptyRows)
                                      : null,
                                  }))}
                                  onStop={() => abortMapRef.current.get(key)?.abort()}
                                  loading={!!execLoading[key]} done={allUpdatesDone}
                                  label="Step 1 — Repair matching DATA structure"
                                  onSqlChange={s => setSqlOverrides(p => ({ ...p, [key]: s }))} />;
                              })()}

                              {ehExecution?.bufferScope && activeOp !== null && (
                                <OtherBufferHeaderRepair stationOp={activeOp} dbName={dbNameSafe} scope={ehExecution.bufferScope}
                                  applying={!!execLoading.eh_other_update}
                                  onApply={(sql, done) => onConfirmSql(sql, () => execSqlWizard('eh_other_update', sql, done))}
                                />
                              )}

                              {/* INSERT for renamed columns */}
                              {allUpdatesDone && hasRenames && (() => {
                                const renames = missingRenames;
                                const groupId = analysis.result?.group_id ?? analysis.result?.operation_id ?? null;
                                const existingMax = Math.max(...(analysis.mappingRows ?? []).map(r => r.POSITION ?? 0), 0);
                                const insertRows: EditableMapRow[] = renames.map((a) => ({
                                  NAME_IN_HEADER: a.newName.trim(),
                                  DISPLAY_NAME: a.newName.trim(),
                                  TYPE: '', FTC: false, FTQ_Error: false, FTQ_ErrorGroup: '',
                                  FTQ_TestOrder: '', Report: false, AssemblyName: '',
                                  Numeric: a.numeric, Multiplier: '1.0', UOMCode: '', Y_Axis: a.numeric, X_Axis: a.numeric,
                                }));
                                const insertSql = buildInsertSql(groupId, insertRows, existingMax + 1, dbNameSafe);
                                return (
                                  <SqlBox
                                    sql={sqlOverrides['eh_insert'] ?? insertSql}
                                    onExec={() => {
                                      const sql = sqlOverrides['eh_insert'] ?? insertSql;
                                      onConfirmSql(sql, () => execSqlWizard('insert', sql, () =>
                                        setAnalysis(prev => prev ? { ...prev, sqlExecuted: true } : prev)
                                      ));
                                    }}
                                    onStop={() => abortMapRef.current.get('insert')?.abort()}
                                    loading={!!execLoading['insert']}
                                    done={analysis.sqlExecuted}
                                    label="INSERT — Add new headers to mapping"
                                    onSqlChange={s => setSqlOverrides(p => ({ ...p, 'eh_insert': s }))}
                                  />
                                );
                              })()}

                              {/* Reset PROCESSING_ERROR */}
                              {allUpdatesDone && (!hasRenames || analysis.sqlExecuted) && analysis.resetSql && (() => {
                                const sql = sqlOverrides['eh_reset'] ?? buildResetSql(activeOp!, selectedError.Error_Code, dbNameSafe,
                                  `(${repairScope.filter}) AND (${buildHeaderStructureGuard(repairedHeaders)})`);
                                return <SqlBox
                                  sql={sql}
                                  onExec={() => execSqlWizard('reset', sql, () =>
                                    setAnalysis(prev => prev ? { ...prev, resetExecuted: true } : prev)
                                  )}
                                  onStop={() => abortMapRef.current.get('reset')?.abort()}
                                  loading={!!execLoading['reset']}
                                  done={analysis.resetExecuted}
                                  label="Last step — Reset PROCESSING_ERROR"
                                  onSqlChange={s => setSqlOverrides(p => ({ ...p, 'eh_reset': s }))}
                                />;
                              })()}
                            </>
                          )}
                        </div>
                      );
                    })()}
                    </OtherFixes>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Lookup panel */}
            <AnimatePresence>
              {lookupOpen && (
                <motion.div
                  key="lookup_panel"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="shrink-0 overflow-hidden border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50/60 dark:bg-neutral-900/60"
                >
                  <div className="px-4 sm:px-8 lg:px-14 py-5 space-y-4">
                    {/* Header */}
                    <div className="flex items-center gap-2">
                      <Search className="w-3.5 h-3.5 text-neutral-400" />
                      <span className="text-[12px] font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-widest">Lookup</span>
                      {lookupSources.find(s => s.ID === lookupSourceId) && (
                        <span className="font-mono text-[11px] text-neutral-400 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded">
                          {lookupSources.find(s => s.ID === lookupSourceId)!.Table}
                        </span>
                      )}
                      {stationInfo[0]?.station_id && (
                        <span className="text-[10px] font-bold uppercase tracking-widest text-sky-600 bg-sky-50 dark:bg-sky-900/30 px-2 py-0.5 rounded-full">
                          Station: {stationInfo[0].station_id}
                        </span>
                      )}
                    </div>
                    {/* Form row */}
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">Source</label>
                        <select
                          value={lookupSourceId ?? ''}
                          onChange={e => setLookupSourceId(e.target.value ? Number(e.target.value) : null)}
                          className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs text-neutral-800 dark:text-neutral-100 focus:outline-none focus:border-sky-400 transition-all cursor-pointer min-w-[200px]"
                        >
                          <option value="">Select source…</option>
                          {lookupSources.map(s => (
                            <option key={s.ID} value={s.ID}>{s.Database} · {s.Table}</option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">Records</label>
                        <input
                          type="number"
                          min={1} max={10000}
                          value={lookupTop}
                          onChange={e => setLookupTop(Math.max(1, parseInt(e.target.value) || 1))}
                          className="w-20 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs text-neutral-800 dark:text-neutral-100 focus:outline-none focus:border-sky-400 transition-all"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">Date filter</label>
                        <select
                          value={lookupTsMode}
                          onChange={e => setLookupTsMode(e.target.value as typeof lookupTsMode)}
                          className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs text-neutral-800 dark:text-neutral-100 focus:outline-none focus:border-sky-400 transition-all cursor-pointer"
                        >
                          <option value="none">None</option>
                          <option value="after">Greater than (≥)</option>
                          <option value="before">Less than (≤)</option>
                          <option value="exact">Exact (=)</option>
                          <option value="between">Between</option>
                        </select>
                      </div>
                      {lookupTsMode !== 'none' && (
                        <div className="flex flex-col gap-1">
                          <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">
                            {lookupTsMode === 'between' ? 'From' : 'Date'}
                          </label>
                          <input
                            type="datetime-local"
                            value={lookupTsFrom}
                            onChange={e => setLookupTsFrom(e.target.value)}
                            className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs text-neutral-800 dark:text-neutral-100 focus:outline-none focus:border-sky-400 transition-all"
                          />
                        </div>
                      )}
                      {lookupTsMode === 'between' && (
                        <div className="flex flex-col gap-1">
                          <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">To</label>
                          <input
                            type="datetime-local"
                            value={lookupTsTo}
                            onChange={e => setLookupTsTo(e.target.value)}
                            className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs text-neutral-800 dark:text-neutral-100 focus:outline-none focus:border-sky-400 transition-all"
                          />
                        </div>
                      )}
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">Order</label>
                        <select
                          value={lookupOrderDir}
                          onChange={e => setLookupOrderDir(e.target.value as 'ASC'|'DESC')}
                          className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs text-neutral-800 dark:text-neutral-100 focus:outline-none focus:border-sky-400 transition-all cursor-pointer"
                        >
                          <option value="DESC">Descending</option>
                          <option value="ASC">Ascending</option>
                        </select>
                      </div>
                      <button
                        onClick={runLookup}
                        disabled={lookupLoading}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B192C] hover:bg-sky-600 text-white text-[12px] font-bold transition-all active:scale-95 disabled:opacity-50 cursor-pointer shadow-sm"
                      >
                        {lookupLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                        Run
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Lookup results overlay */}
            <AnimatePresence>
              {lookupResultOpen && lookupResult && (
                <LookupResultOverlay
                  result={lookupResult}
                  sql={lookupSql}
                  sourceTable={lookupSources.find(s => s.ID === lookupSourceId)?.Table ?? 'Lookup'}
                  onClose={() => setLookupResultOpen(false)}
                />
              )}
            </AnimatePresence>

            {/* Footer */}
            <div className="shrink-0 px-4 sm:px-8 lg:px-14 py-6 border-t border-slate-100 dark:border-neutral-800 flex items-center justify-between gap-3">
              <button
                disabled={step !== 1 && sqlExecuting}
                onClick={() => {
                  if (step === 1) onClose();
                  else if (step === 2 || !selectedError) backToErrors();
                  else setStep(2);
                }}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 dark:border-neutral-700 text-[12px] font-semibold text-slate-600 dark:text-neutral-300 hover:bg-slate-50 dark:hover:bg-neutral-800 transition-all cursor-pointer disabled:opacity-50"
              >
                {step === 1 ? 'Cancel' : '← Back'}
              </button>
              <div className="flex flex-wrap items-center justify-end gap-3">
                <button
                  onClick={() => setLookupOpen(v => !v)}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-neutral-400 dark:text-neutral-500 bg-white dark:bg-neutral-900 hover:border-neutral-300 dark:hover:border-neutral-600 text-[12px] font-semibold transition-all active:scale-95 cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5 text-neutral-300 dark:text-neutral-600" />
                  Lookup
                </button>
                <AnimatePresence>
                  {step === 1 && summaryLoaded && activeOp !== null && (
                    <motion.button
                      type="button"
                      initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }}
                      disabled={sqlExecuting || !!pipelineState}
                      onClick={() => setStep(3)}
                      className="rounded-xl bg-[#0B192C] px-5 py-2.5 text-[12px] font-bold text-white transition-all active:scale-95 disabled:opacity-50"
                    >
                      Fix buffer DATA
                    </motion.button>
                  )}
                </AnimatePresence>
                {step === 2 && !analysis?.loading && (
                  (detectedPlcMarker || selectedError?.Error_Code === 12 || (!analysis?.error12Variant && analysis?.resetSql && analysis?.catalogEntry?.category !== 'mapping'))
                    ? (
                      <button
                        onClick={() => setStep(3)}
                        className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#0B192C] hover:bg-sky-600 text-white text-[12px] font-bold transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-md"
                      >
                        Continue to Fix →
                      </button>
                    ) : (
                      <button
                        onClick={finishFix}
                        disabled={sqlExecuting}
                        className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold transition-all active:scale-95 cursor-pointer shadow-md disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Done
                      </button>
                    )
                )}
                {step === 3 && (
                  <>
                    {selectedError && (
                      <button
                        onClick={backToErrors}
                        disabled={sqlExecuting}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 dark:border-neutral-700 text-[12px] font-semibold text-slate-600 dark:text-neutral-300 hover:bg-slate-50 dark:hover:bg-neutral-800 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                      >
                        ← Back to errors
                      </button>
                    )}
                    <button
                      onClick={finishFix}
                      disabled={sqlExecuting}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold transition-all active:scale-95 cursor-pointer shadow-md disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Done
                    </button>
                  </>
                )}
                <AnimatePresence>
                  {drainToResume && (
                    <motion.button
                      type="button"
                      initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }}
                      disabled={sqlExecuting || loadingErrors || fixValidLoading}
                      onClick={() => {
                        if (onResumeDrain?.(drainToResume.runId)) setRequeuedScope(null);
                      }}
                      title={drainToResume.dateRange && `${drainToResume.dateRange.from} – ${drainToResume.dateRange.to}`}
                      className="flex items-center gap-2 rounded-xl bg-[#0B192C] px-5 py-2.5 text-[12px] font-bold text-white shadow-md transition-all hover:bg-[#15253F] active:scale-95 disabled:opacity-50"
                    >
                      <Play className="w-4 h-4" /> Resume drain
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* ── Current mapping header rename overlay ───────────────────── */}
            <AnimatePresence>
              {mappingEditOpen && analysis && analysis.result?.group_id != null && (
                <motion.div
                  key="mapping_edit_overlay"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 12 }}
                  transition={{ duration: 0.18 }}
                  className="absolute inset-0 bg-white dark:bg-neutral-900 z-30 rounded-3xl flex flex-col overflow-hidden"
                >
                  <div className="shrink-0 flex items-start justify-between px-4 sm:px-8 lg:px-14 pt-8 pb-5 border-b border-neutral-200 dark:border-neutral-800">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500 mb-0.5">
                        Current mapping · Group {analysis.result.group_id}
                      </p>
                      <h3 className="text-[18px] font-bold text-neutral-900 dark:text-neutral-100">Edit mapping headers</h3>
                      <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-1 max-w-lg">
                        Update NAME_IN_HEADER in TA_LINE_OPERATION_MAP. Each change generates an UPDATE for a single mapping row.
                      </p>
                    </div>
                    <button
                      onClick={() => setMappingEditOpen(false)}
                      className="w-9 h-9 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 flex items-center justify-center text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 transition-colors ml-6 shrink-0"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 lg:px-14 py-8 space-y-6">
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
                      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                        <div className="px-4 py-2.5 bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                            Current mapping · {mappingHeaderEdits.length} columns
                          </span>
                        </div>
                        <div className="overflow-x-auto max-h-[58vh] overflow-y-auto">
                          <table className="w-full text-[12px]">
                          <thead className="sticky top-0 bg-white dark:bg-neutral-900 z-10">
                            <tr className="border-b border-neutral-200 dark:border-neutral-800">
                              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400 w-16">ID</th>
                              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Current Header</th>
                              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">New Name</th>
                            </tr>
                          </thead>
                          <tbody>
                            {mappingHeaderEdits.map((edit, idx) => {
                              const changed = edit.newName.trim() !== edit.oldName;
                              return (
                                <tr key={edit.id} className={`border-b border-neutral-100 dark:border-neutral-800 last:border-0 ${changed ? 'bg-sky-50/60 dark:bg-sky-950/10' : ''}`}>
                                  <td className="px-4 py-2.5 font-mono text-[11px] text-neutral-400">{edit.id}</td>
                                  <td className="px-4 py-2.5 font-mono text-neutral-700 dark:text-neutral-200">{edit.oldName}</td>
                                  <td className="px-4 py-2.5">
                                    <input
                                      type="text"
                                      value={edit.newName}
                                      onChange={event => setMappingHeaderEdits(prev => prev.map((item, i) => i === idx ? { ...item, newName: event.target.value } : item))}
                                      className={`w-full px-2.5 py-1.5 rounded-lg border text-[12px] font-mono focus:outline-none focus:ring-1 focus:ring-sky-400 transition-colors ${changed ? 'border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/20 text-sky-800 dark:text-sky-300' : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-100'}`}
                                      placeholder={edit.oldName}
                                    />
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          </table>
                        </div>
                      </div>

                      <div className="rounded-xl border border-sky-100 dark:border-sky-900/50 overflow-hidden">
                        <div className="px-4 py-2.5 bg-sky-50/70 dark:bg-sky-950/20 border-b border-sky-100 dark:border-sky-900/50 flex items-center justify-between gap-3">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                            DATA string · {analysis.dataRows.length} pairs
                          </span>
                          <span className="font-mono text-[10px] text-sky-600/70 dark:text-sky-400/70">
                            ID {selectedError?.sample_id ?? selectedError?.Oldest_ID}
                          </span>
                        </div>
                        <div className="overflow-x-auto max-h-[58vh] overflow-y-auto">
                          <table className="w-full text-[12px]">
                            <thead className="sticky top-0 bg-white dark:bg-neutral-900 z-10">
                              <tr className="border-b border-neutral-200 dark:border-neutral-800">
                                <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400 w-12">#</th>
                                <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Header in DATA</th>
                                <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Value</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(() => {
                                const mappedHeaderSet = new Set((analysis.mappingRows ?? []).map(r => r.NAME_IN_HEADER));
                                return analysis.dataRows.map(row => {
                                const emptyHeader = row.issue === 'Empty header';
                                const isUnmapped = !emptyHeader && row.header && !mappedHeaderSet.has(row.header);
                                return (
                                  <tr key={row.pos} className={`border-b border-neutral-100 dark:border-neutral-800 last:border-0 ${emptyHeader ? 'bg-amber-50/70 dark:bg-amber-950/20' : ''}`}>
                                    <td className="px-4 py-2.5 font-mono text-[11px] text-neutral-400">{row.pos + 1}</td>
                                    <td className={`px-4 py-2.5 font-mono ${emptyHeader ? 'text-amber-600 dark:text-amber-400 italic' : 'text-neutral-700 dark:text-neutral-200'}`}>
                                      {row.header || 'unnamed'}
                                      {isUnmapped && (
                                        <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-semibold bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 tracking-wide">
                                          unmapped
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-4 py-2.5 font-mono text-[11px] text-neutral-500 dark:text-neutral-400 break-all">{row.value || '—'}</td>
                                  </tr>
                                );
                                });
                              })()}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>

                    {mappingHeaderEdits
                      .filter(edit => edit.newName.trim() && edit.newName.trim() !== edit.oldName)
                      .map(edit => {
                        const boxKey = `mapping_header_${edit.id}`;
                        const sql = buildMappingHeaderRenameSql(edit.id, analysis.result!.group_id!, dbName, edit.oldName, edit.newName.trim());
                        return (
                          <Fragment key={boxKey}>
                            <SqlBox
                              sql={mappingEditSqlOverrides[boxKey] ?? sql}
                              onExec={() => execSqlWizard(boxKey, mappingEditSqlOverrides[boxKey] ?? sql, () => {
                                setMappingEditExecuted(prev => ({ ...prev, [boxKey]: true }));
                                setAnalysis(prev => prev ? {
                                  ...prev,
                                  mappingRows: prev.mappingRows?.map(row => row.ID === edit.id ? { ...row, NAME_IN_HEADER: edit.newName.trim() } : row) ?? null,
                                } : prev);
                              })}
                              onStop={() => abortMapRef.current.get(boxKey)?.abort()}
                              loading={!!execLoading[boxKey]}
                              done={mappingEditExecuted[boxKey] ?? false}
                              label={`Update mapping #${edit.id}: '${edit.oldName}' → '${edit.newName.trim()}'`}
                              onSqlChange={value => setMappingEditSqlOverrides(prev => ({ ...prev, [boxKey]: value }))}
                            />
                          </Fragment>
                        );
                      })}
                  </div>

                  <div className="shrink-0 flex items-center justify-between px-4 sm:px-8 lg:px-14 py-5 border-t border-neutral-200 dark:border-neutral-800">
                    <p className="text-[11px] text-neutral-400 dark:text-neutral-500">
                      {mappingHeaderEdits.filter(edit => edit.newName.trim() && edit.newName.trim() !== edit.oldName).length} changes staged
                    </p>
                    <button
                      onClick={() => setMappingEditOpen(false)}
                      className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
                    >
                      Back to analysis
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* ── Header rename overlay ─────────────────────────────────── */}
            <AnimatePresence>
              {hdrEditOpen && analysis && selectedError && (
                <motion.div
                  key="hdr_edit_overlay"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 12 }}
                  transition={{ duration: 0.18 }}
                  className="absolute inset-0 bg-white dark:bg-neutral-900 z-30 rounded-3xl flex flex-col overflow-hidden"
                >
                  {/* Overlay header */}
                  <div className="shrink-0 flex items-start justify-between px-4 sm:px-8 lg:px-14 pt-8 pb-5 border-b border-neutral-200 dark:border-neutral-800">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500 mb-0.5">
                        DATA String · Error {selectedError.Error_Code} · OP {activeOp}
                      </p>
                      <h3 className="text-[18px] font-bold text-neutral-900 dark:text-neutral-100">Edit header names</h3>
                      <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-1 max-w-lg">
                        Modify the headers to generate an UPDATE in <span className="font-mono">TA_BUFFER_TABLE</span>. The original name is replaced in the DATA field of all affected records.
                      </p>
                    </div>
                    <button
                      onClick={() => setHdrEditOpen(false)}
                      className="w-9 h-9 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 flex items-center justify-center text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 transition-colors ml-6 shrink-0"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Overlay body */}
                  <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 lg:px-14 py-8 space-y-6">
                    {/* Editable table */}
                    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                      <div className="px-4 py-2.5 bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                          {hdrEdits.length} column{hdrEdits.length !== 1 ? 's' : ''} · edit the name in the right column
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-[12px]">
                          <thead>
                            <tr className="border-b border-neutral-200 dark:border-neutral-800">
                              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400 w-12">#</th>
                              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Current Header</th>
                              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">New Name</th>
                            </tr>
                          </thead>
                          <tbody>
                            {hdrEdits.map((e, idx) => {
                              const changed = e.newName.trim() !== e.oldName;
                              return (
                                <tr
                                  key={e.pos}
                                  className={`border-b border-neutral-100 dark:border-neutral-800 last:border-0 ${changed ? 'bg-sky-50/60 dark:bg-sky-950/10' : ''}`}
                                >
                                  <td className="px-4 py-2.5 font-mono text-[11px] text-neutral-400">{e.pos + 1}</td>
                                  <td className="px-4 py-2.5 font-mono text-neutral-700 dark:text-neutral-200">{e.oldName}</td>
                                  <td className="px-4 py-2.5">
                                    <input
                                      type="text"
                                      value={e.newName}
                                      onChange={ev =>
                                        setHdrEdits(prev =>
                                          prev.map((x, i) => i === idx ? { ...x, newName: ev.target.value } : x)
                                        )
                                      }
                                      className={`w-full px-2.5 py-1.5 rounded-lg border text-[12px] font-mono focus:outline-none focus:ring-1 focus:ring-sky-400 transition-colors ${
                                        changed
                                          ? 'border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/20 text-sky-800 dark:text-sky-300'
                                          : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-100'
                                      }`}
                                      placeholder={e.oldName}
                                    />
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* SQL placeholder when nothing changed */}
                    {hdrEdits.filter(e => e.newName.trim() && e.newName.trim() !== e.oldName).length === 0 && (
                      <div className="rounded-xl border border-dashed border-neutral-200 dark:border-neutral-700 p-6 text-center">
                        <p className="text-[12px] text-neutral-400 dark:text-neutral-500">
                          Change a header name to see the generated SQL.
                        </p>
                      </div>
                    )}

                    {/* SqlBox per changed header */}
                    {hdrEdits
                      .filter(e => e.newName.trim() && e.newName.trim() !== e.oldName)
                      .map(e => {
                        const boxKey = `hdr_rename_${e.pos}`;
                        const sql = buildHeaderRenameSql(
                          activeOp!, selectedError.Error_Code, dbName,
                          e.oldName, e.newName.trim()
                        );
                        return (
                          <Fragment key={boxKey}>
                            <SqlBox
                              sql={hdrEditSqlOverrides[boxKey] ?? sql}
                              onExec={() =>
                                execSqlWizard(boxKey, hdrEditSqlOverrides[boxKey] ?? sql, () =>
                                  setHdrEditExecuted(prev => ({ ...prev, [boxKey]: true }))
                                )
                              }
                              onStop={() => abortMapRef.current.get(boxKey)?.abort()}
                              loading={!!execLoading[boxKey]}
                              done={hdrEditExecuted[boxKey] ?? false}
                              label={`Rename '${e.oldName}' → '${e.newName.trim()}'`}
                              onSqlChange={s => setHdrEditSqlOverrides(prev => ({ ...prev, [boxKey]: s }))}
                            />
                          </Fragment>
                        );
                      })}
                  </div>

                  {/* Overlay footer */}
                  <div className="shrink-0 flex items-center justify-between px-4 sm:px-8 lg:px-14 py-5 border-t border-neutral-200 dark:border-neutral-800">
                    <p className="text-[11px] text-neutral-400 dark:text-neutral-500">
                      {(() => {
                        const n = hdrEdits.filter(e => e.newName.trim() && e.newName.trim() !== e.oldName).length;
                        return `${n} header${n !== 1 ? 's' : ''} modified`;
                      })()}
                    </p>
                    <button
                      onClick={() => setHdrEditOpen(false)}
                      className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
                    >
                      Back to analysis
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>

          <FixAdvisorAgent
            open={open}
            showRecommendation={step === 3}
            code={analysis?.catalogEntry?.code ?? selectedError?.Error_Code ?? null}
            variant={selectedError?.detected_variant ?? null}
            stationOp={activeOp ?? 0}
            onExecSuggestedSql={execSqlWizard}
            execLoading={execLoading}
            abortMapRef={abortMapRef}
          />

          <AnimatePresence>
            {selectedCode !== null && selectedCodeProgress && taskTray.expandedId === classificationTaskId && (
              <AnalysisPipelineOverlay
                title={`Analyzing Error ${selectedCode}`}
                cancelLabel="Hide progress"
                state={{
                  phase: 'classify',
                  pct: backgroundAnalysis.progress,
                  label: `${selectedCodeProgress.label}. ${selectedCodeProgress.detail}`,
                  error: backgroundAnalysis.connectionError ?? backgroundAnalysis.status?.error ?? null,
                }}
                paused={backgroundPaused}
                onCancel={() => taskTray.minimize(classificationTaskId)}
                onRetry={() => { if (activeOp !== null) backgroundAnalysis.start(activeOp, selectedCode); }}
                onMinimize={() => {
                  onMinimizeChange(true);
                  taskTray.minimize(classificationTaskId);
                }}
              />
            )}
          </AnimatePresence>
          <AnimatePresence>
            {pipelineState && taskTray.expandedId === taskId && (
              <AnalysisPipelineOverlay
                state={pipelineState}
                paused={pipelinePaused}
                onCancel={() => {
                  abortMapRef.current.get('pipeline')?.abort();
                  abortMapRef.current.delete('pipeline');
                  setPipelineState(null);
                  taskTray.remove(taskId);
                }}
                onRetry={() => pipelineRetryRef.current?.()}
                onMinimize={() => {
                  onMinimizeChange(true);
                  taskTray.minimize(taskId);
                }}
              />
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ─── LookupResultOverlay ────────────────────────────────────────────────────
// Isolated sub-component so scroll-triggered re-renders don't cascade up
// into the 3,400-line FixErrorWizardModal.

interface LookupResultOverlayProps {
  result: LookupQueryResult;
  sql: string;
  sourceTable: string;
  onClose: () => void;
}

function LookupResultOverlay({ result, sql, sourceTable, onClose }: LookupResultOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rowVirtualizer = useVirtualizer({
    count: result.rows.length,
    getScrollElement: () => containerRef.current,
    estimateSize: () => 36,
    overscan: 10,
  });

  return (
    <motion.div
      key="lookup_result_overlay"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ duration: 0.18 }}
      className="absolute inset-0 bg-white dark:bg-neutral-900 z-30 rounded-3xl flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-4 px-8 py-4 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-neutral-900 dark:bg-neutral-700 flex items-center justify-center shrink-0">
            <Search className="w-3.5 h-3.5 text-white" />
          </div>
          <div>
            <p className="text-[14px] font-semibold text-neutral-900 dark:text-neutral-100 leading-tight">
              Results · {sourceTable}
            </p>
            <p className="text-[11px] text-neutral-400 leading-tight">{result.total} records</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="w-8 h-8 rounded-xl flex items-center justify-center text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <XCircle className="w-4 h-4" />
        </button>
      </div>
      {/* SQL preview */}
      {sql && (
        <div className="px-8 py-3 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
          <pre className="font-mono text-[10px] text-neutral-400 dark:text-neutral-500 overflow-x-auto whitespace-pre-wrap break-all">
            {sql}
          </pre>
        </div>
      )}
      {/* Results */}
      {result.rows.length === 0 ? (
        <div className="flex items-center justify-center h-32 text-neutral-400 gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span className="text-xs">No results</span>
        </div>
      ) : (
        <div ref={containerRef} className="flex-1 min-h-0 overflow-auto px-8 py-4">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[12px]">
                <thead className="sticky top-0 z-10">
                  <tr>
                    {result.columns.map(col => (
                      <th key={col}
                          className="px-3 py-2 text-left text-[11px] font-medium text-neutral-500 dark:text-neutral-400 bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800 border-r border-neutral-100 dark:border-neutral-800 last:border-r-0 whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rowVirtualizer.getVirtualItems()[0]?.start > 0 && (
                    <tr><td style={{ height: rowVirtualizer.getVirtualItems()[0].start, padding: 0 }} colSpan={result.columns.length} /></tr>
                  )}
                  {rowVirtualizer.getVirtualItems().map(virtualRow => {
                    const row = result.rows[virtualRow.index];
                    return (
                      <tr key={virtualRow.index} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30 transition-colors">
                        {result.columns.map(col => (
                          <td key={col}
                              className="px-3 py-2 border-b border-neutral-100 dark:border-neutral-800/70 border-r border-neutral-100 dark:border-neutral-800/50 last:border-r-0 font-mono text-[11px] whitespace-nowrap">
                            {row[col] === null || row[col] === undefined
                              ? <span className="text-rose-400 dark:text-rose-500 italic">NULL</span>
                              : <span className="text-neutral-700 dark:text-neutral-300">{String(row[col])}</span>
                            }
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                  {(() => {
                    const last = rowVirtualizer.getVirtualItems().at(-1);
                    const pad = last ? rowVirtualizer.getTotalSize() - last.end : 0;
                    return pad > 0 ? <tr><td style={{ height: pad, padding: 0 }} colSpan={result.columns.length} /></tr> : null;
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
