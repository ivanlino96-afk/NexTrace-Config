import { useState, useCallback } from 'react';
import { DbConfig, LineOperation, SchemaVariant, AssemblyDef } from '../../domain/entities';
import { ApiService } from '../../data/datasources/api';

export interface LastStationRecord {
  table_name: string;
  columns: string[];
  row: Record<string, string | null> | null;
  message?: string;
  total_count?: number;
}

export interface MappingRow {
  id_GROUP: number;
  NAME_IN_HEADER: string;
  NAME_IN_TABLE: string;
  DISPLAY_NAME: string;
  POSITION: number;
  FTC: number;
  TYPE: string | null;
  FTQ_Error: number;
  FTQ_ErrorGroup: string | null;
  FTQ_TestOrder: number;
  Report: number;
  AssemblyName: string | null;
  Numeric: number;
  Multiplier: number;
  UOMCode: string | null;
  Y_Axis: number;
  X_Axis: number;
}

const DEFAULT_ROW_FIELDS = {
  FTC: 0, TYPE: null, FTQ_Error: 0, FTQ_ErrorGroup: null,
  FTQ_TestOrder: 0, Report: 0, AssemblyName: null,
  Numeric: 1, Multiplier: 1, UOMCode: null, Y_Axis: 1, X_Axis: 1,
} as const;

export function computeMappingRows(record: LastStationRecord, op: LineOperation): MappingRow[] {
  if (!record.row) return [];

  const nameRegex = /^Name(\d{3})$/i;
  const suffixes = record.columns
    .map(col => { const m = nameRegex.exec(col); return m ? m[1] : null; })
    .filter((s): s is string => s !== null)
    .sort();

  const rows: MappingRow[] = [];
  let position = 0;

  for (const suffix of suffixes) {
    const nameCol = `Name${suffix}`;
    const dataCol = `Data${suffix}`;
    const nameValue = record.row[nameCol];
    const dataValue = record.row[dataCol];

    if (nameValue !== null && nameValue !== '' && dataValue !== null && dataValue !== '') {
      rows.push({
        NAME_IN_HEADER: nameValue,
        NAME_IN_TABLE: suffix,
        DISPLAY_NAME: nameValue,
        id_GROUP: op.id_GROUP,
        POSITION: position,
        ...DEFAULT_ROW_FIELDS,
      });
      position++;
    }
  }

  return rows;
}

export function computeMappingRowsFromVariants(
  variants: SchemaVariant[],
  selectedId: number | 'union',
  op: LineOperation,
): MappingRow[] {
  if (variants.length === 0) return [];

  if (selectedId === 'union' || variants.length === 1) {
    const seen = new Set<string>();
    const pairs: { colKey: string; header: string }[] = [];
    for (const v of variants) {
      for (let i = 0; i < v.headers.length; i++) {
        const h = v.headers[i];
        if (!seen.has(h)) {
          seen.add(h);
          pairs.push({ colKey: v.col_keys[i], header: h });
        }
      }
    }
    return pairs.map(({ colKey, header }, position) => ({
      NAME_IN_HEADER: header,
      NAME_IN_TABLE: colKey.replace(/^Name/i, ''),
      DISPLAY_NAME: header,
      id_GROUP: op.id_GROUP,
      POSITION: position,
      ...DEFAULT_ROW_FIELDS,
    }));
  }

  const variant = variants.find(v => v.variant_id === selectedId) ?? variants[0];
  return variant.headers.map((header, position) => ({
    NAME_IN_HEADER: header,
    NAME_IN_TABLE: variant.col_keys[position].replace(/^Name/i, ''),
    DISPLAY_NAME: header,
    id_GROUP: op.id_GROUP,
    POSITION: position,
    ...DEFAULT_ROW_FIELDS,
  }));
}

export function generateInsertSQL(rows: MappingRow[], targetDb: string): string {
  if (rows.length === 0) return '';

  const cols = `([id_GROUP],[NAME_IN_HEADER],[NAME_IN_TABLE],[DISPLAY_NAME],[POSITION],[FTC],[TYPE],[FTQ_Error],[FTQ_ErrorGroup],[FTQ_TestOrder],[Report],[AssemblyName],[Numeric],[Multiplier],[UOMCode],[Y_Axis],[X_Axis])`;

  const esc = (s: string) => s.replace(/'/g, "''");
  const str = (v: string | null) => v === null || v === '' ? 'NULL' : `'${esc(v)}'`;

  const valueLines = rows.map(r =>
    `       (${r.id_GROUP},'${esc(r.NAME_IN_HEADER)}','${r.NAME_IN_TABLE}','${esc(r.DISPLAY_NAME)}',${r.POSITION},${r.FTC},${str(r.TYPE)},${r.FTQ_Error},${str(r.FTQ_ErrorGroup)},${r.FTQ_TestOrder},${r.Report},${str(r.AssemblyName)},${r.Numeric},${r.Multiplier},${str(r.UOMCode)},${r.Y_Axis},${r.X_Axis})`
  );

  return `INSERT INTO [${targetDb}].[dbo].[TA_LINE_OPERATION_MAP]\n${cols}\nVALUES\n${valueLines.join(',\n')};`;
}

export function useMappingWizardViewModel() {
  const [mappingDb, setMappingDb] = useState<string>('');
  const [availableDatabases, setAvailableDatabases] = useState<string[]>([]);
  const [loadingDatabases, setLoadingDatabases] = useState(false);

  const [lastRecord, setLastRecord] = useState<LastStationRecord | null>(null);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [recordError, setRecordError] = useState<string | null>(null);

  const [schemaVariants, setSchemaVariants] = useState<SchemaVariant[]>([]);
  const [selectedVariantId, setSelectedVariantId] = useState<number | 'union'>('union');

  const [assemblyList, setAssemblyList] = useState<AssemblyDef[]>([]);

  const [savingMap, setSavingMap] = useState(false);
  const [editableRows, setEditableRows] = useState<MappingRow[]>([]);

  const [currentHeaders, setCurrentHeaders] = useState<string[]>([]);
  const [credentials, setCredentials] = useState<{ username: string; password: string }>({ username: '', password: '' });

  const fetchAssemblies = useCallback(async () => {
    try {
      setAssemblyList(await ApiService.getAssemblies());
    } catch {}
  }, []);

  const fetchDatabases = useCallback(async (dbConfig: DbConfig) => {
    setLoadingDatabases(true);
    try {
      const result = await ApiService.discoverDatabases(dbConfig);
      if (result.success) setAvailableDatabases(result.databases);
    } catch {
      setAvailableDatabases([]);
    } finally {
      setLoadingDatabases(false);
    }
  }, []);

  const fetchLastRecord = useCallback(async (db: string, stationId: string) => {
    setLoadingRecord(true);
    setRecordError(null);
    setLastRecord(null);
    setSchemaVariants([]);
    setSelectedVariantId('union');
    try {
      const [result, variants] = await Promise.all([
        ApiService.fetchLastStationRecord(db, stationId),
        ApiService.fetchSchemaVariants(db, stationId).catch(() => [] as SchemaVariant[]),
      ]);
      if (!result.success) {
        setRecordError(result.error || 'Unknown error querying the database.');
      } else {
        setLastRecord({
          table_name: result.table_name!,
          columns: result.columns!,
          row: result.row ?? null,
          message: result.message,
          total_count: result.total_count,
        });
        setSchemaVariants(variants);
        setSelectedVariantId('union');
      }
    } catch (e: unknown) {
      setRecordError(e instanceof Error ? e.message : 'Connection error while executing the query.');
    } finally {
      setLoadingRecord(false);
    }
  }, []);

  const selectVariant = useCallback((id: number | 'union') => {
    setSelectedVariantId(id);
  }, []);

  const initEditableRows = useCallback((rows: MappingRow[]) => {
    setEditableRows(rows.map(r => ({ ...r })));
  }, []);

  const updateEditableRow = useCallback((index: number, field: keyof MappingRow, value: MappingRow[keyof MappingRow]) => {
    setEditableRows(prev => prev.map((r, i) => i === index ? { ...r, [field]: value } : r));
  }, []);

  const saveMapping = useCallback(async (rows: MappingRow[], targetDb: string) => {
    setSavingMap(true);
    try {
      await ApiService.saveMappingRows(rows, targetDb);
    } finally {
      setSavingMap(false);
    }
  }, []);

  const deleteMappingGroup = useCallback(async (groupId: number, targetDb: string) => {
    await ApiService.deleteMappingGroup(groupId, targetDb);
  }, []);

  const setCredentialField = useCallback((field: 'username' | 'password', value: string) => {
    setCredentials(prev => ({ ...prev, [field]: value }));
  }, []);

  const resetMappingWizard = useCallback(() => {
    setMappingDb('');
    setAvailableDatabases([]);
    setLoadingDatabases(false);
    setLastRecord(null);
    setLoadingRecord(false);
    setRecordError(null);
    setSchemaVariants([]);
    setSelectedVariantId('union');
    setSavingMap(false);
    setEditableRows([]);
    setCurrentHeaders([]);
    setCredentials({ username: '', password: '' });
  }, []);

  return {
    mappingDb, setMappingDb,
    availableDatabases, loadingDatabases, fetchDatabases,
    lastRecord, loadingRecord, recordError, fetchLastRecord,
    schemaVariants, selectedVariantId, selectVariant,
    assemblyList, fetchAssemblies,
    savingMap, saveMapping,
    editableRows, initEditableRows, updateEditableRow,
    currentHeaders, setCurrentHeaders,
    credentials, setCredentialField,
    deleteMappingGroup,
    resetMappingWizard,
  };
}
