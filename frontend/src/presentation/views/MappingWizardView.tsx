import { Database, MapPin, Cpu, Hash, Layers, CheckCircle, AlertCircle, Table, GitMerge, Link2, BarChart2, GitCompare, User, Lock, AlertTriangle } from 'lucide-react';
import { LineOperation, LineGroup } from '../../domain/entities';
import { CustomDropdown } from '../components/CustomDropdown';
import { LastStationRecord, MappingRow } from '../viewmodels/useMappingWizardViewModel';

function renderHighlightedSql(text: string) {
  const lines = text.split('\n');
  return lines.map((line, lineIndex) => {
    let codePart = line;
    let commentPart = '';
    const commentIndex = line.indexOf('--');
    if (commentIndex !== -1) {
      codePart = line.substring(0, commentIndex);
      commentPart = line.substring(commentIndex);
    }
    const tokenRegex = /(\'\'|\'[^\']*\'|@[a-zA-Z0-9_]+|\b(?:SELECT|INSERT|INTO|VALUES|DECLARE|INT|SCOPE_IDENTITY|TOP|FROM|WHERE|NULL)\b)/gi;
    const parts = codePart.split(tokenRegex);
    return (
      <div key={lineIndex} className="min-h-[1.2rem]">
        {parts.map((part, partIndex) => {
          if (!part) return null;
          const lp = part.toLowerCase();
          if (part.startsWith("'") && part.endsWith("'")) return <span key={partIndex} className="text-rose-600 dark:text-rose-400">{part}</span>;
          if (part.startsWith("@")) return <span key={partIndex} className="text-violet-600 dark:text-violet-400">{part}</span>;
          if (['select', 'insert', 'into', 'values', 'declare', 'int', 'top', 'from', 'where', 'null'].includes(lp)) return <span key={partIndex} className="text-sky-600 dark:text-sky-400 font-bold">{part}</span>;
          if (lp === 'scope_identity') return <span key={partIndex} className="text-fuchsia-600 dark:text-fuchsia-400">{part}</span>;
          return <span key={partIndex} className="text-slate-600 dark:text-slate-400">{part}</span>;
        })}
        {commentPart && <span className="text-emerald-600 dark:text-emerald-400 italic">{commentPart}</span>}
      </div>
    );
  });
}

interface MappingWizardViewProps {
  step: number;
  op: LineOperation;
  groups: LineGroup[];
  mappingDb: string;
  availableDatabases: string[];
  loadingDatabases: boolean;
  onSelectDb: (db: string) => void;
  lastRecord: LastStationRecord | null;
  loadingRecord: boolean;
  recordError: string | null;
  mappingRows: MappingRow[];
  editableRows: MappingRow[];
  onEditRow: (index: number, field: keyof MappingRow, value: MappingRow[keyof MappingRow]) => void;
  insertSql?: string;
  isEditing?: boolean;
  currentHeaders?: string[];
  credentials?: { username: string; password: string };
  onCredentialChange?: (field: 'username' | 'password', value: string) => void;
}

const NUM_INPUT = "w-12 text-center font-mono text-[11px] bg-slate-100 dark:bg-slate-700/60 border border-transparent focus:border-sky-400 focus:bg-white dark:focus:bg-slate-700 rounded-lg px-1 py-1.5 outline-none transition-colors";
const TEXT_INPUT = "w-36 font-sans text-[11px] bg-slate-100 dark:bg-slate-700/60 border border-transparent focus:border-sky-400 focus:bg-white dark:focus:bg-slate-700 rounded-lg px-2 py-1.5 outline-none transition-colors";
const NULL_INPUT = "w-24 font-mono text-[11px] bg-slate-100 dark:bg-slate-700/60 border border-transparent focus:border-sky-400 focus:bg-white dark:focus:bg-slate-700 rounded-lg px-2 py-1.5 outline-none transition-colors placeholder:text-slate-400 placeholder:italic";
const TH = "text-[9px] font-black uppercase tracking-widest text-slate-400 whitespace-nowrap px-3 py-2.5 text-center";
const TH_LEFT = "text-[9px] font-black uppercase tracking-widest text-slate-400 whitespace-nowrap px-3 py-2.5 text-left";

export default function MappingWizardView({
  step,
  op,
  groups,
  mappingDb,
  availableDatabases,
  loadingDatabases,
  onSelectDb,
  lastRecord,
  loadingRecord,
  recordError,
  mappingRows,
  editableRows,
  onEditRow,
  insertSql,
  isEditing = false,
  currentHeaders = [],
  credentials = { username: '', password: '' },
  onCredentialChange,
}: MappingWizardViewProps) {
  const parentGroup = groups.find(g => g.id === op.id_GROUP);
  const assemblyName = parentGroup?.AssemblyName || '—';

  return (
    <div className={`w-full mx-auto pb-8 ${step === 3 ? 'max-w-full' : 'max-w-xl'}`}>

      {/* ---- STEP 1 ---- */}
      {step === 1 && (
        <div className="space-y-6 animate-fade-in">

          <div className="bg-linear-to-br from-sky-50 to-indigo-50 dark:from-sky-950/30 dark:to-indigo-950/20 border border-sky-100 dark:border-sky-900/30 rounded-3xl p-5 flex items-start gap-4">
            <div className="w-10 h-10 rounded-2xl bg-sky-600 flex items-center justify-center shrink-0 shadow-md shadow-sky-600/25">
              <MapPin className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[9px] font-black text-sky-600 dark:text-sky-400 uppercase tracking-widest font-mono">Step 1 of N</span>
                <span className="h-px flex-1 bg-sky-200 dark:bg-sky-900/50" />
              </div>
              <h2 className="text-base font-black text-slate-900 dark:text-slate-50 tracking-tight">Validación de Información</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Confirma los datos de la estación seleccionada y elige la base de datos desde donde se extraerán los headers para el mapeo.
              </p>
            </div>
          </div>

          <div className="space-y-5">

            <div>
              <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase block mb-3">
                Resumen de Estación
              </label>
              <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">

                <div className="flex items-center gap-3 px-4 py-3 bg-white dark:bg-slate-800/40">
                  <div className="w-7 h-7 rounded-xl bg-sky-100 dark:bg-sky-900/40 flex items-center justify-center shrink-0">
                    <Cpu className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400 block">Station Name</span>
                    <span className="text-xs font-black text-slate-800 dark:text-slate-100 truncate block">{op.StationName}</span>
                  </div>
                  <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                </div>

                <div className="flex items-center gap-3 px-4 py-3 bg-white dark:bg-slate-800/40">
                  <div className="w-7 h-7 rounded-xl bg-indigo-100 dark:bg-indigo-900/40 flex items-center justify-center shrink-0">
                    <Hash className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400 block">Station ID</span>
                    <span className="font-mono font-bold text-sky-600 dark:text-sky-400 text-xs">{op.StationID}</span>
                  </div>
                  <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                </div>

                <div className="flex items-center gap-3 px-4 py-3 bg-white dark:bg-slate-800/40">
                  <div className="w-7 h-7 rounded-xl bg-slate-100 dark:bg-slate-700/60 flex items-center justify-center shrink-0">
                    <Layers className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400 block">OP Code</span>
                    <span className="inline-flex items-center bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 font-mono font-black text-[11px] px-2.5 py-0.5 rounded-full border border-indigo-200 dark:border-indigo-800/50">
                      OP {parentGroup?.OP ?? op.StationOP}
                    </span>
                  </div>
                  <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                </div>

                <div className="flex items-center gap-3 px-4 py-3 bg-white dark:bg-slate-800/40">
                  <div className="w-7 h-7 rounded-xl bg-sky-100 dark:bg-sky-900/40 flex items-center justify-center shrink-0">
                    <Link2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400 block">id_GROUP <span className="normal-case text-slate-300 dark:text-slate-600">(TA_LINE_GROUP.id)</span></span>
                    <span className="inline-flex items-center bg-sky-50 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300 font-mono font-black text-[11px] px-2.5 py-0.5 rounded-full border border-sky-200 dark:border-sky-800/50">
                      {op.id_GROUP}
                    </span>
                  </div>
                  <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                </div>

                <div className="flex items-center gap-3 px-4 py-3 bg-white dark:bg-slate-800/40">
                  <div className="w-7 h-7 rounded-xl bg-emerald-100 dark:bg-emerald-900/40 flex items-center justify-center shrink-0">
                    <Database className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400 block">Associated Component</span>
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">{assemblyName}</span>
                  </div>
                  <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                </div>

              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase block">
                Base de datos de extracción de headers
              </label>

              {loadingDatabases ? (
                <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-50 dark:bg-slate-800/40 rounded-xl px-4 py-3 border border-slate-200 dark:border-slate-700">
                  <span className="w-3.5 h-3.5 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
                  Cargando bases de datos disponibles…
                </div>
              ) : (
                <CustomDropdown
                  options={availableDatabases.map(db => ({
                    value: db,
                    label: db,
                    sublabel: 'SQL Server Database'
                  }))}
                  selectedValue={mappingDb}
                  onSelect={onSelectDb}
                  placeholder="-- Selecciona una base de datos --"
                  searchPlaceholder="Buscar base de datos..."
                  icon={<Database className="w-4 h-4 text-indigo-500" />}
                />
              )}

              {!loadingDatabases && availableDatabases.length === 0 && (
                <p className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
                  No se encontraron bases de datos. Verifica la conexión al servidor.
                </p>
              )}
            </div>

          </div>
        </div>
      )}

      {/* ---- STEP 2 ---- */}
      {step === 2 && (
        <div className="space-y-6 animate-fade-in">

          <div className="bg-linear-to-br from-sky-50 to-indigo-50 dark:from-sky-950/30 dark:to-indigo-950/20 border border-sky-100 dark:border-sky-900/30 rounded-3xl p-5 flex items-start gap-4">
            <div className="w-10 h-10 rounded-2xl bg-sky-600 flex items-center justify-center shrink-0 shadow-md shadow-sky-600/25">
              <Table className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[9px] font-black text-sky-600 dark:text-sky-400 uppercase tracking-widest font-mono">Step 2 of N</span>
                <span className="h-px flex-1 bg-sky-200 dark:bg-sky-900/50" />
              </div>
              <h2 className="text-base font-black text-slate-900 dark:text-slate-50 tracking-tight">Extracción de Headers</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Resultado del último registro encontrado en <span className="font-mono font-bold text-sky-600 dark:text-sky-400">[{mappingDb}]</span> para <span className="font-mono font-bold text-slate-700 dark:text-slate-300">{op.StationID}</span>.
              </p>
            </div>
          </div>

          {loadingRecord && (
            <div className="flex flex-col items-center justify-center py-16 gap-5">
              <div className="relative w-12 h-12">
                <span className="absolute inset-0 rounded-full border-4 border-slate-200 dark:border-slate-700" />
                <span className="absolute inset-0 rounded-full border-4 border-t-slate-400 dark:border-t-slate-500 animate-spin" />
              </div>
              <div className="text-center space-y-1.5">
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300">Ejecutando query…</p>
                <p className="text-[10px] text-slate-400 font-mono leading-relaxed">
                  SELECT TOP 1 * FROM [{mappingDb}].[dbo]<br />
                  .[_status_backup] WHERE StationID = '{op.StationID}'<br />
                  AND Status = '9999' ORDER BY ID DESC
                </p>
              </div>
            </div>
          )}

          {!loadingRecord && recordError && (
            <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 rounded-2xl p-5 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-rose-700 dark:text-rose-400">Error al ejecutar el query</p>
                <p className="text-[11px] text-rose-600 dark:text-rose-500 mt-1 font-mono">{recordError}</p>
              </div>
            </div>
          )}

          {!loadingRecord && !recordError && lastRecord && lastRecord.row === null && (
            <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/30 rounded-2xl p-5 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-amber-700 dark:text-amber-400">Sin registros encontrados</p>
                <p className="text-[11px] text-amber-600 dark:text-amber-500 mt-1">{lastRecord.message}</p>
              </div>
            </div>
          )}

          {!loadingRecord && !recordError && lastRecord && lastRecord.row && (
            <div className="space-y-3">

              {lastRecord.total_count !== undefined && (
                <div className="flex items-center gap-3 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/30 rounded-2xl px-4 py-3">
                  <div className="w-7 h-7 rounded-xl bg-indigo-600 flex items-center justify-center shrink-0">
                    <BarChart2 className="w-3.5 h-3.5 text-white" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="text-[9px] font-black uppercase tracking-widest text-indigo-400 block">Registros globales</span>
                    <span className="text-xs font-black text-indigo-700 dark:text-indigo-300">
                      {lastRecord.total_count.toLocaleString()} registros con STATUS = '9999' para{' '}
                      <span className="font-mono">{op.StationID}</span> en <span className="font-mono">[{mappingDb}]</span>
                    </span>
                  </div>
                  <span className="text-sm font-black font-mono text-indigo-600 dark:text-indigo-400 shrink-0">
                    {lastRecord.total_count.toLocaleString()}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between">
                <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                  Columnas encontradas
                </label>
                <span className="text-[9px] font-mono font-bold text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-900/30 border border-sky-200 dark:border-sky-800/40 px-2.5 py-0.5 rounded-full">
                  {lastRecord.columns.length} cols · [{lastRecord.table_name}]
                </span>
              </div>

              <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-xs">
                <div className="grid grid-cols-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 px-4 py-2">
                  <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">Columna</span>
                  <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">Valor</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {lastRecord.columns.map((col, i) => {
                    const val = lastRecord.row![col];
                    const isNull = val === null;
                    return (
                      <div
                        key={col}
                        className={`grid grid-cols-2 px-4 py-2.5 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                          i % 2 === 0 ? 'bg-white dark:bg-slate-900/20' : 'bg-slate-50/50 dark:bg-slate-800/20'
                        }`}
                      >
                        <span className="text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300 self-center truncate pr-3">
                          {col}
                        </span>
                        <span className={`text-[11px] font-mono self-center break-all ${
                          isNull ? 'text-slate-400 dark:text-slate-600 italic' : 'text-slate-800 dark:text-slate-100 font-semibold'
                        }`}>
                          {isNull ? 'NULL' : val}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

        </div>
      )}

      {/* ---- STEP 3 — Editable mapping table ---- */}
      {step === 3 && (
        <div className="space-y-5 animate-fade-in">

          {/* Banner */}
          <div className="bg-linear-to-br from-sky-50 to-indigo-50 dark:from-sky-950/30 dark:to-indigo-950/20 border border-sky-100 dark:border-sky-900/30 rounded-3xl p-5 flex items-start gap-4">
            <div className="w-10 h-10 rounded-2xl bg-sky-600 flex items-center justify-center shrink-0 shadow-md shadow-sky-600/25">
              <GitMerge className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[9px] font-black text-sky-600 dark:text-sky-400 uppercase tracking-widest font-mono">Step 3 of N</span>
                <span className="h-px flex-1 bg-sky-200 dark:bg-sky-900/50" />
              </div>
              <h2 className="text-base font-black text-slate-900 dark:text-slate-50 tracking-tight">Mapeo de Headers</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Revisa y ajusta los valores de cada fila antes de ejecutar el INSERT en{' '}
                <span className="font-mono font-bold text-slate-700 dark:text-slate-300">[TA_LINE_OPERATION_MAP]</span>.
                Los campos en gris son de solo lectura.
              </p>
            </div>
          </div>

          {mappingRows.length === 0 ? (
            <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/30 rounded-2xl p-5 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-amber-700 dark:text-amber-400">Sin headers mapeables</p>
                <p className="text-[11px] text-amber-600 dark:text-amber-500 mt-1">
                  No se encontraron columnas Name/Data no nulas en el registro extraído.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">

              <div className="flex items-center justify-between">
                <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                  Registros a insertar
                </label>
                <span className="text-[9px] font-mono font-bold text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-900/30 border border-sky-200 dark:border-sky-800/40 px-2.5 py-0.5 rounded-full">
                  {editableRows.length} filas · id_GROUP {op.id_GROUP}
                </span>
              </div>

              {/* Horizontally scrollable editable table */}
              <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-xs">
                <div className="overflow-x-auto custom-scrollbar">
                  <table className="w-full border-collapse text-left" style={{ minWidth: '1400px' }}>
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700">
                        <th className={TH_LEFT} style={{ minWidth: '2rem' }}>#</th>
                        <th className={TH} style={{ minWidth: '60px' }}>id_GROUP</th>
                        <th className={TH_LEFT} style={{ minWidth: '180px' }}>NAME_IN_HEADER</th>
                        <th className={TH} style={{ minWidth: '70px' }}>IN_TABLE</th>
                        <th className={TH_LEFT} style={{ minWidth: '150px' }}>DISPLAY_NAME</th>
                        <th className={TH} style={{ minWidth: '55px' }}>POS</th>
                        <th className={TH} style={{ minWidth: '55px' }}>FTC</th>
                        <th className={TH} style={{ minWidth: '90px' }}>TYPE</th>
                        <th className={TH} style={{ minWidth: '65px' }}>FTQ_Error</th>
                        <th className={TH} style={{ minWidth: '100px' }}>FTQ_ErrGrp</th>
                        <th className={TH} style={{ minWidth: '65px' }}>FTQ_Ord</th>
                        <th className={TH} style={{ minWidth: '60px' }}>Report</th>
                        <th className={TH} style={{ minWidth: '110px' }}>AssemblyName</th>
                        <th className={TH} style={{ minWidth: '65px' }}>Numeric</th>
                        <th className={TH} style={{ minWidth: '65px' }}>Multiplier</th>
                        <th className={TH} style={{ minWidth: '90px' }}>UOMCode</th>
                        <th className={TH} style={{ minWidth: '60px' }}>Y_Axis</th>
                        <th className={TH} style={{ minWidth: '60px' }}>X_Axis</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {editableRows.map((row, i) => (
                        <tr
                          key={row.NAME_IN_TABLE}
                          className={`transition-colors hover:bg-sky-50/40 dark:hover:bg-sky-900/10 ${
                            i % 2 === 0 ? 'bg-white dark:bg-slate-900/20' : 'bg-slate-50/40 dark:bg-slate-800/20'
                          }`}
                        >
                          <td className="px-3 py-2">
                            <span className="text-[10px] font-mono text-slate-400">{i + 1}</span>
                          </td>

                          {/* id_GROUP — editable number */}
                          <td className="px-3 py-2 text-center">
                            <input type="number" min={1} value={row.id_GROUP}
                              onChange={e => onEditRow(i, 'id_GROUP', Number(e.target.value))}
                              className={NUM_INPUT} />
                          </td>

                          {/* NAME_IN_HEADER — read-only */}
                          <td className="px-3 py-2">
                            <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 block truncate max-w-45">{row.NAME_IN_HEADER}</span>
                          </td>

                          {/* NAME_IN_TABLE — read-only */}
                          <td className="px-3 py-2 text-center">
                            <span className="text-[11px] font-mono font-bold text-indigo-600 dark:text-indigo-400">{row.NAME_IN_TABLE}</span>
                          </td>

                          {/* DISPLAY_NAME — editable text */}
                          <td className="px-3 py-2">
                            <input type="text" value={row.DISPLAY_NAME}
                              onChange={e => onEditRow(i, 'DISPLAY_NAME', e.target.value)}
                              className={TEXT_INPUT} />
                          </td>

                          {/* POSITION — read-only */}
                          <td className="px-3 py-2 text-center">
                            <span className="text-[11px] font-mono text-slate-500">{row.POSITION}</span>
                          </td>

                          {/* FTC */}
                          <td className="px-3 py-2 text-center">
                            <input type="number" min={0} value={row.FTC}
                              onChange={e => onEditRow(i, 'FTC', Number(e.target.value))}
                              className={NUM_INPUT} />
                          </td>

                          {/* TYPE — nullable text */}
                          <td className="px-3 py-2 text-center">
                            <input type="text" value={row.TYPE ?? ''}
                              placeholder="NULL"
                              onChange={e => onEditRow(i, 'TYPE', e.target.value === '' ? null : e.target.value)}
                              className={NULL_INPUT} />
                          </td>

                          {/* FTQ_Error */}
                          <td className="px-3 py-2 text-center">
                            <input type="number" min={0} value={row.FTQ_Error}
                              onChange={e => onEditRow(i, 'FTQ_Error', Number(e.target.value))}
                              className={NUM_INPUT} />
                          </td>

                          {/* FTQ_ErrorGroup — nullable text */}
                          <td className="px-3 py-2 text-center">
                            <input type="text" value={row.FTQ_ErrorGroup ?? ''}
                              placeholder="NULL"
                              onChange={e => onEditRow(i, 'FTQ_ErrorGroup', e.target.value === '' ? null : e.target.value)}
                              className={NULL_INPUT} />
                          </td>

                          {/* FTQ_TestOrder */}
                          <td className="px-3 py-2 text-center">
                            <input type="number" min={0} value={row.FTQ_TestOrder}
                              onChange={e => onEditRow(i, 'FTQ_TestOrder', Number(e.target.value))}
                              className={NUM_INPUT} />
                          </td>

                          {/* Report */}
                          <td className="px-3 py-2 text-center">
                            <input type="number" min={0} value={row.Report}
                              onChange={e => onEditRow(i, 'Report', Number(e.target.value))}
                              className={NUM_INPUT} />
                          </td>

                          {/* AssemblyName — nullable text */}
                          <td className="px-3 py-2 text-center">
                            <input type="text" value={row.AssemblyName ?? ''}
                              placeholder="NULL"
                              onChange={e => onEditRow(i, 'AssemblyName', e.target.value === '' ? null : e.target.value)}
                              className={NULL_INPUT} />
                          </td>

                          {/* Numeric */}
                          <td className="px-3 py-2 text-center">
                            <input type="number" min={0} value={row.Numeric}
                              onChange={e => onEditRow(i, 'Numeric', Number(e.target.value))}
                              className={NUM_INPUT} />
                          </td>

                          {/* Multiplier */}
                          <td className="px-3 py-2 text-center">
                            <input type="number" min={0} value={row.Multiplier}
                              onChange={e => onEditRow(i, 'Multiplier', Number(e.target.value))}
                              className={NUM_INPUT} />
                          </td>

                          {/* UOMCode — nullable text */}
                          <td className="px-3 py-2 text-center">
                            <input type="text" value={row.UOMCode ?? ''}
                              placeholder="NULL"
                              onChange={e => onEditRow(i, 'UOMCode', e.target.value === '' ? null : e.target.value)}
                              className={NULL_INPUT} />
                          </td>

                          {/* Y_Axis */}
                          <td className="px-3 py-2 text-center">
                            <input type="number" min={0} value={row.Y_Axis}
                              onChange={e => onEditRow(i, 'Y_Axis', Number(e.target.value))}
                              className={NUM_INPUT} />
                          </td>

                          {/* X_Axis */}
                          <td className="px-3 py-2 text-center">
                            <input type="number" min={0} value={row.X_Axis}
                              onChange={e => onEditRow(i, 'X_Axis', Number(e.target.value))}
                              className={NUM_INPUT} />
                          </td>

                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* SQL Preview below the table */}
              {insertSql && (
                <div className="space-y-2">
                  <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                    Query a ejecutar
                  </label>
                  <div className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-xs">
                    <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80">
                      <div className="flex gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-slate-200 dark:bg-slate-600" />
                        <span className="w-2.5 h-2.5 rounded-full bg-slate-200 dark:bg-slate-600" />
                        <span className="w-2.5 h-2.5 rounded-full bg-slate-200 dark:bg-slate-600" />
                      </div>
                      <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">INSERT · TA_LINE_OPERATION_MAP</span>
                    </div>
                    <div className="overflow-x-auto whitespace-pre-wrap break-all custom-scrollbar max-h-72 px-4 py-3 font-mono text-[11px] leading-relaxed">
                      {renderHighlightedSql(insertSql)}
                    </div>
                  </div>
                </div>
              )}

            </div>
          )}

        </div>
      )}

      {/* ---- STEP 4 — Comparison + Credentials (edit mode only) ---- */}
      {step === 4 && isEditing && (
        <div className="space-y-6 animate-fade-in">

          {/* Banner */}
          <div className="bg-linear-to-br from-rose-50 to-amber-50 dark:from-rose-950/30 dark:to-amber-950/20 border border-rose-100 dark:border-rose-900/30 rounded-3xl p-5 flex items-start gap-4">
            <div className="w-10 h-10 rounded-2xl bg-rose-600 flex items-center justify-center shrink-0 shadow-md shadow-rose-600/25">
              <GitCompare className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[9px] font-black text-rose-600 dark:text-rose-400 uppercase tracking-widest font-mono">Step 4 of 4</span>
                <span className="h-px flex-1 bg-rose-200 dark:bg-rose-900/50" />
              </div>
              <h2 className="text-base font-black text-slate-900 dark:text-slate-50 tracking-tight">Comparación y Confirmación</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Revisa qué registros existen actualmente vs. los que se insertarán. El mapeo viejo será eliminado y reemplazado.
              </p>
            </div>
          </div>

          {/* Side-by-side comparison */}
          <div className="grid grid-cols-2 gap-4">

            {/* Current mapping */}
            <div className="rounded-2xl overflow-hidden border border-rose-200 dark:border-rose-900/40 shadow-xs">
              <div className="flex items-center justify-between bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 border-b border-rose-200 dark:border-rose-900/40">
                <span className="text-[9px] font-black uppercase tracking-widest text-rose-600 dark:text-rose-400">Mapeo Actual</span>
                <span className="text-[9px] font-mono font-bold text-rose-500 bg-rose-100 dark:bg-rose-900/40 px-2 py-0.5 rounded-full border border-rose-200 dark:border-rose-800/50">
                  {currentHeaders.length} registros
                </span>
              </div>
              <div className="divide-y divide-rose-100 dark:divide-rose-900/20 max-h-64 overflow-y-auto custom-scrollbar">
                {currentHeaders.length === 0 ? (
                  <div className="px-4 py-3 text-[10px] text-slate-400 italic">Sin registros previos.</div>
                ) : currentHeaders.map((h, i) => (
                  <div key={i} className="flex items-center gap-2.5 px-4 py-2 bg-white dark:bg-slate-900/20">
                    <span className="text-[8px] font-black text-rose-400 font-mono w-4 text-right shrink-0">{i + 1}</span>
                    <span className="text-[10px] font-bold text-rose-700 dark:text-rose-300 font-mono truncate">{h}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* New mapping */}
            <div className="rounded-2xl overflow-hidden border border-emerald-200 dark:border-emerald-900/40 shadow-xs">
              <div className="flex items-center justify-between bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 border-b border-emerald-200 dark:border-emerald-900/40">
                <span className="text-[9px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">Nuevo Mapeo</span>
                <span className="text-[9px] font-mono font-bold text-emerald-500 bg-emerald-100 dark:bg-emerald-900/40 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800/50">
                  {editableRows.length} registros
                </span>
              </div>
              <div className="divide-y divide-emerald-100 dark:divide-emerald-900/20 max-h-64 overflow-y-auto custom-scrollbar">
                {editableRows.length === 0 ? (
                  <div className="px-4 py-3 text-[10px] text-slate-400 italic">Sin filas a insertar.</div>
                ) : editableRows.map((row, i) => (
                  <div key={i} className="flex items-center gap-2.5 px-4 py-2 bg-white dark:bg-slate-900/20">
                    <span className="text-[8px] font-black text-emerald-500 font-mono w-4 text-right shrink-0">{i + 1}</span>
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 font-mono truncate">{row.NAME_IN_HEADER}</span>
                  </div>
                ))}
              </div>
            </div>

          </div>

          {/* Warning */}
          <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/30 rounded-2xl p-4 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-amber-700 dark:text-amber-400">Operación destructiva</p>
              <p className="text-[11px] text-amber-600 dark:text-amber-500 mt-1 leading-relaxed">
                Al confirmar se eliminarán <strong>todos los registros</strong> de{' '}
                <span className="font-mono">[TA_LINE_OPERATION_MAP]</span> donde{' '}
                <span className="font-mono">id_GROUP = {op.id_GROUP}</span> y se insertará el nuevo mapeo con {editableRows.length} fila(s).
                Esta acción no se puede deshacer.
              </p>
            </div>
          </div>

          {/* Credentials */}
          <div className="space-y-3">
            <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase block">
              Autorización requerida
            </label>
            <div className="space-y-2">
              <div className="relative">
                <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Usuario"
                  value={credentials.username}
                  onChange={e => onCredentialChange?.('username', e.target.value)}
                  autoComplete="off"
                  className="w-full pl-9 pr-4 py-2.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 focus:border-sky-400 focus:bg-white dark:focus:bg-slate-800 rounded-xl outline-none transition-colors"
                />
              </div>
              <div className="relative">
                <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  placeholder="Contraseña"
                  value={credentials.password}
                  onChange={e => onCredentialChange?.('password', e.target.value)}
                  autoComplete="new-password"
                  className="w-full pl-9 pr-4 py-2.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 focus:border-sky-400 focus:bg-white dark:focus:bg-slate-800 rounded-xl outline-none transition-colors"
                />
              </div>
            </div>
          </div>

        </div>
      )}

    </div>
  );
}
