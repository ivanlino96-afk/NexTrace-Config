import React, { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import { motion, AnimatePresence } from 'motion/react';
import {
  X, FolderPlus, UploadCloud, Check, Loader2, FileSpreadsheet, BarChart3,
} from 'lucide-react';
import { LineOperation, NHCPlant } from '../../domain/entities';

export interface PhaseProgress {
  phase0: number;
  phase1: number;
  phase2: number;
  phase3: number;
  phase4: number;
  phase5: number;
}

export type FindingCategory = 'trace_input' | 'database' | 'configuration' | 'other';
export type FindingSeverity = 'low' | 'medium' | 'high' | 'critical';
export type FindingStatus   = 'open' | 'in_review' | 'resolved';

export interface Finding {
  id: string;
  title: string;
  description: string;
  category: FindingCategory;
  severity: FindingSeverity;
  status: FindingStatus;
  createdAt: string;
}

export interface NHCProject {
  id: string;
  name: string;
  area: string;
  plant?: string;
  createdAt: string;
  // Stamped on every edit (handleUpdateProject) — drives the "Last updated" shown on Report.
  updatedAt?: string;
  targetDb: string;
  totalMachines: number;
  registeredMachines: number;
  coveragePercent: number;
  missingMachines: number;
  phases: PhaseProgress;
  implementationPercent: number;
  findings?: Finding[];
  // Real schedule for the Time Plan Gantt — a planned start date + duration in
  // weeks is all we capture; per-phase positions inside that span are derived,
  // never separately dated.
  planStartDate?: string;
  planWeeks?: number;
  // Manual override for the Report indicators when this line has no live db to query
  // yet (e.g. a new plant before its NexTrace db exists) — set from Report Settings.
  manualMachines?: { enabled: boolean; total: number; mapped: number };
  // Time Plan activities for this line — editable per project (add/remove/reposition).
  // Undefined means "use the built-in defaults" (seeded from Configure Time Plan).
  timePlanActivities?: TimePlanActivity[];
}

export interface TimePlanActivity {
  id: string;
  name: string;
  startDay: number;
  durationDays: number;
  // Only the seeded "Error-free transactions" activity ties its fill to the real
  // Mapping Audit % — a custom activity has no real metric to show, so it's a plain bar.
  isErrorFree?: boolean;
  // Renders as navy for its own startDay/durationDays span, then keeps going (grey,
  // or an ∞ mark on the last line) — editable and reorderable like any activity,
  // but never removable, since every line always has something continuously active.
  isContinuous?: boolean;
}

interface ProjectStats {
  total: number;
  registered: number;
  missing: number;
  coverage: number;
}

interface Props {
  operations: LineOperation[];
  targetDb: string;
  availableDatabases: string[];
  plants: NHCPlant[];
  labels: string[];
  onSave: (project: NHCProject) => void;
  onClose: () => void;
}

async function extractStationIds(file: File): Promise<string[]> {
  const name = file.name.toLowerCase();

  if (name.endsWith('.csv')) {
    const text = await file.text();
    const lines = text.split('\n').filter(l => l.trim());
    if (lines.length < 2) return [];
    const sep = lines[0].includes(';') ? ';' : ',';
    const headers = lines[0].split(sep).map(h => h.trim().toLowerCase());
    const idx = headers.findIndex(h =>
      h.includes('stationid') || h.includes('station id') || h.includes('station_id') || h === 'id'
    );
    if (idx === -1) return [];
    return lines.slice(1)
      .map(l => l.split(sep)[idx]?.trim().toUpperCase())
      .filter((id): id is string => !!id && id.startsWith('SD'));
  }

  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const ids: string[] = [];

  for (const sheetName of wb.SheetNames) {
    if (!/^OP/i.test(sheetName)) continue;
    const ws = wb.Sheets[sheetName];
    for (let row = 15; row <= 22; row++) {
      const cell = ws[`G${row}`];
      if (!cell) continue;
      const val = String(cell.w ?? cell.v ?? '').trim().toUpperCase();
      if (val.startsWith('SD')) ids.push(val);
    }
  }

  return [...new Set(ids)];
}

const CIRC = 2 * Math.PI * 20;

export default function CreateProjectModal({ operations, targetDb, availableDatabases, plants, labels, onSave, onClose }: Props) {
  const [projectName, setProjectName] = useState('');
  const [area, setArea] = useState('');
  const [plantName, setPlantName] = useState('');
  // Defaults to whatever db is globally active, but is independently editable —
  // a project's real db (e.g. "Ford" → NexTrace_CD6) can differ from whatever
  // happens to be active in the app at creation time.
  const [localTargetDb, setLocalTargetDb] = useState(targetDb);
  const [planStartDate, setPlanStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [planWeeks, setPlanWeeks] = useState(3);
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState('');
  const [stats, setStats] = useState<ProjectStats | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(e.type === 'dragenter' || e.type === 'dragover');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped) { setFile(dropped); setStats(null); setError(''); }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) { setFile(f); setStats(null); setError(''); }
  };

  const handleAnalyze = async () => {
    if (!file) return;
    setParsing(true);
    setError('');
    try {
      const ids = await extractStationIds(file);
      if (ids.length === 0) {
        setError('No valid stations found (StationID starting with SD, 11 chars) in the file.');
        return;
      }
      const registeredSet = new Set(operations.map(o => o.StationID.trim().toUpperCase()));
      const registered = ids.filter(id => registeredSet.has(id)).length;
      const total = ids.length;
      setStats({
        total,
        registered,
        missing: total - registered,
        coverage: Math.round((registered / total) * 100),
      });
    } catch {
      setError('Error reading the file. Verify it is a valid Excel (.xlsx/.xls) or CSV.');
    } finally {
      setParsing(false);
    }
  };

  const handleSave = () => {
    if (!projectName.trim() || !stats) return;
    const phases: PhaseProgress = { phase0: 100, phase1: 0, phase2: 0, phase3: stats.coverage, phase4: 0, phase5: 0 };
    // Phase 3 is auto-calculated; if >= 10% the previous steps are considered complete
    if (stats.coverage >= 10) {
      phases.phase1 = 100;
      phases.phase2 = 100;
    }
    const implementationPercent = Math.round((phases.phase0 + phases.phase1 + phases.phase2 + phases.phase3 + phases.phase4 + phases.phase5) / 6);
    onSave({
      id: crypto.randomUUID(),
      name: projectName.trim(),
      area: area.trim(),
      plant: plantName.trim(),
      createdAt: new Date().toISOString(),
      targetDb: localTargetDb,
      planStartDate,
      planWeeks,
      totalMachines: stats.total,
      registeredMachines: stats.registered,
      coveragePercent: stats.coverage,
      missingMachines: stats.missing,
      phases,
      implementationPercent,
    });
    onClose();
  };

  const dash = stats ? CIRC * (1 - stats.coverage / 100) : CIRC;
  const coverageColor = !stats ? '#94a3b8'
    : stats.coverage >= 80 ? '#34d399'
    : stats.coverage >= 50 ? '#0284c7'
    : '#f87171';

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 12 }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-lg overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-sky-50 dark:bg-sky-950/30 flex items-center justify-center">
              <FolderPlus className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-800 dark:text-slate-100 tracking-tight">Create new project</h3>
              <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-widest mt-0.5">
                Roadmap coverage analysis
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Project name + Area — 2 columnas */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
                Project name
              </label>
              <input
                type="text"
                value={projectName}
                onChange={e => setProjectName(e.target.value)}
                placeholder="E.g. Project P708"
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 dark:focus:border-sky-600 transition-all placeholder:text-slate-300 dark:placeholder:text-slate-700"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
                Plant
              </label>
              {plants.length > 0 ? (
                <select
                  value={plantName}
                  onChange={e => setPlantName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 dark:focus:border-sky-600 transition-all appearance-none cursor-pointer"
                >
                  <option value="">No plant</option>
                  {plants.map(p => (
                    <option key={p.id} value={p.name}>
                      {p.name}{p.description ? ` — ${p.description}` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs text-slate-400 dark:text-slate-600 font-semibold">
                  No plants — create them in the main panel
                </div>
              )}
            </div>
          </div>

          {/* Etiqueta / Área */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
              Label / Area
            </label>
            {labels.length > 0 ? (
              <select
                value={area}
                onChange={e => setArea(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 dark:focus:border-sky-600 transition-all appearance-none cursor-pointer"
              >
                <option value="">No label</option>
                {labels.map(label => (
                  <option key={label} value={label}>{label}</option>
                ))}
              </select>
            ) : (
              <div className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs text-slate-400 dark:text-slate-600 font-semibold">
                No labels — create them in the main panel
              </div>
            )}
          </div>

          {/* Target database — independent of whichever db is currently active in the app */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
              Target Database
            </label>
            {availableDatabases.length > 0 ? (
              <select
                value={localTargetDb}
                onChange={e => setLocalTargetDb(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 dark:focus:border-sky-600 transition-all appearance-none cursor-pointer font-mono"
              >
                {!availableDatabases.includes(localTargetDb) && (
                  <option value={localTargetDb}>{localTargetDb}</option>
                )}
                {availableDatabases.map(db => (
                  <option key={db} value={db}>{db}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={localTargetDb}
                onChange={e => setLocalTargetDb(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs font-mono font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 dark:focus:border-sky-600 transition-all"
              />
            )}
            <p className="text-[10px] text-slate-400 dark:text-slate-600">
              Database this project's Mapping Audit / Information Mapping is sourced from. Defaults to the currently active database — change it if this project tracks a different line's db.
            </p>
          </div>

          {/* Plan start + duration — drives the Time Plan Gantt, 2 columns */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
                Plan start date
              </label>
              <input
                type="date"
                value={planStartDate}
                onChange={e => setPlanStartDate(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 dark:focus:border-sky-600 transition-all"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
                Duration (weeks)
              </label>
              <input
                type="number"
                min={1}
                max={52}
                value={planWeeks}
                onChange={e => setPlanWeeks(Math.min(52, Math.max(1, parseInt(e.target.value, 10) || 1)))}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 dark:focus:border-sky-600 transition-all"
              />
            </div>
          </div>

          {/* File drop zone */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
              Roadmap document
            </label>
            <div
              className={`border-2 border-dashed rounded-2xl p-6 transition-all flex flex-col items-center justify-center text-center cursor-pointer ${
                dragActive
                  ? 'border-sky-500 bg-sky-50/20 dark:bg-sky-950/20'
                  : file
                    ? 'border-emerald-200 dark:border-emerald-900/30 bg-white dark:bg-slate-950'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 bg-slate-50 dark:bg-slate-950'
              }`}
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
              onClick={() => inputRef.current?.click()}
            >
              <input
                ref={inputRef}
                type="file"
                className="hidden"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileInput}
              />
              {file ? (
                <div className="space-y-1 animate-fade-in">
                  <div className="flex items-center justify-center gap-2">
                    <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">{file.name}</p>
                  </div>
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 font-mono font-bold uppercase">
                    {(file.size / 1024).toFixed(1)} KB
                  </p>
                  <span className="inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 font-mono text-[9px] font-bold px-2 py-0.5 rounded-md border border-emerald-100 dark:border-emerald-900/30">
                    <Check className="w-3 h-3" /> Ready to analyze
                  </span>
                </div>
              ) : (
                <div className="space-y-1">
                  <UploadCloud className="w-7 h-7 text-slate-400 dark:text-slate-600 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-400">Drag your Excel or CSV here</p>
                  <p className="text-[10px] text-slate-400 dark:text-slate-600">or click to select</p>
                </div>
              )}
            </div>
          </div>

          {/* Analyze button */}
          {file && !stats && (
            <button
              onClick={handleAnalyze}
              disabled={parsing}
              className="w-full bg-[#0B192C] hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-white rounded-xl py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center justify-center gap-2"
            >
              {parsing
                ? <><Loader2 className="w-4 h-4 animate-spin" /> Analyzing document...</>
                : <><BarChart3 className="w-4 h-4" /> Analyze document</>
              }
            </button>
          )}

          {/* Error */}
          {error && (
            <p className="text-[10px] text-rose-500 font-bold bg-rose-50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/30 rounded-xl px-4 py-2.5 animate-fade-in">
              {error}
            </p>
          )}

          {/* Stats preview */}
          <AnimatePresence>
            {stats && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
              >
                <div className="flex items-center gap-5">
                  {/* Donut */}
                  <div className="relative shrink-0">
                    <svg width="60" height="60" viewBox="0 0 60 60">
                      <circle cx="30" cy="30" r="20" fill="none" stroke="#e2e8f0" strokeWidth="6" className="dark:hidden" />
                      <circle cx="30" cy="30" r="20" fill="none" stroke="#1e293b" strokeWidth="6" className="hidden dark:block" />
                      <circle
                        cx="30" cy="30" r="20"
                        fill="none"
                        stroke={coverageColor}
                        strokeWidth="6"
                        strokeLinecap="round"
                        strokeDasharray={CIRC}
                        strokeDashoffset={dash}
                        transform="rotate(-90 30 30)"
                        style={{ transition: 'stroke-dashoffset 0.8s cubic-bezier(0.25, 1, 0.5, 1)' }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="text-[12px] font-black text-slate-800 dark:text-slate-100">{stats.coverage}%</span>
                    </div>
                  </div>

                  {/* Numbers */}
                  <div className="flex-1 grid grid-cols-3 gap-2 text-center">
                    <div>
                      <p className="text-xl font-black text-slate-800 dark:text-slate-100">{stats.total}</p>
                      <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 mt-0.5">Total</p>
                    </div>
                    <div>
                      <p className="text-xl font-black text-emerald-600 dark:text-emerald-400">{stats.registered}</p>
                      <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 mt-0.5">Registered</p>
                    </div>
                    <div>
                      <p className="text-xl font-black text-rose-500 dark:text-rose-400">{stats.missing}</p>
                      <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 mt-0.5">Missing</p>
                    </div>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="w-full bg-slate-200 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{ width: `${stats.coverage}%`, backgroundColor: coverageColor }}
                  />
                </div>

                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Found <strong className="text-slate-700 dark:text-slate-300">{stats.total}</strong> stations in the roadmap.{' '}
                  <strong className="text-emerald-600 dark:text-emerald-400">{stats.registered}</strong> are already configured in{' '}
                  <span className="font-mono text-sky-600 dark:text-sky-400">{localTargetDb}</span>.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-800 dark:hover:border-slate-500 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 px-4 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!projectName.trim() || !stats}
            className="bg-sky-600 hover:bg-sky-700 disabled:opacity-40 disabled:cursor-not-allowed text-white px-5 py-2.5 text-xs font-bold rounded-full transition-all active:scale-95 shadow-md flex items-center gap-1.5"
          >
            <FolderPlus className="w-3.5 h-3.5" /> Save project
          </button>
        </div>
      </motion.div>
    </div>
  );
}
