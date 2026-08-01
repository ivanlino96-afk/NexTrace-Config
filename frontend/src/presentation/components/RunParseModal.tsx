import { useState } from 'react';
import type { CSSProperties } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Play, Loader2, CheckCircle2, AlertTriangle, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import { RunParseResult } from '../../domain/entities';

interface RunParseModalProps {
  isOpen: boolean;
  stationOP: number;
  stationName: string;
  dbName: string;
  onClose: () => void;
  onRun: (top: number, statOp: number | null, debug: boolean) => Promise<RunParseResult>;
}

const GS: CSSProperties = {
  fontFamily: '"Google Sans Text", "Google Sans", Roboto, Arial, sans-serif',
};

// Palette — minimalista con buen contraste (principios Figma: jerarquía + contraste estratégico)
const G = {
  // Backgrounds
  backdrop:     'rgba(0,0,0,0.32)',
  card:         '#FFFFFF',
  surface:      '#F3F5FA',   // cool gray, no blue tint
  surfaceKpi:   '#F8F9FC',

  // Code block — EL único momento de alto contraste (regla: gasta la audacia en un solo lugar)
  code:         '#16181D',
  codeText:     '#9EB4CC',
  codeBorder:   'rgba(255,255,255,0.06)',

  // Borders
  border:       'rgba(0,0,0,0.08)',
  borderStrong: 'rgba(0,0,0,0.14)',

  // Text — cool near-black para mejor contraste en blanco
  textPrimary:   '#0D0F14',
  textSecondary: '#5C6474',
  textMuted:     '#8E96A8',

  // CTA & toggle on state
  blue:          '#0D0F14',
  blueHover:     '#2A2D36',

  // Reset button — ghost
  tonalBg:       'transparent',
  tonalBgHover:  '#EBEBED',
  tonalText:     '#5C6474',

  // States
  green:         '#1A6B36',
  greenMuted:    '#EDF7F1',
  greenBorder:   'rgba(26,107,54,0.15)',

  amber:         '#A0470A',
  amberMuted:    '#FEF9F0',
  amberBorder:   'rgba(160,71,10,0.14)',

  red:           '#B83232',
  redMuted:      '#FDF3F3',
  redBorder:     'rgba(184,50,50,0.14)',

  shadow:        '0 8px 40px rgba(0,0,0,0.12), 0 1px 6px rgba(0,0,0,0.07)',
};

function GeminiStar({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none">
      <defs>
        <linearGradient id="gsl" x1="0" y1="28" x2="28" y2="0" gradientUnits="userSpaceOnUse">
          <stop stopColor="#4285F4" />
          <stop offset="0.52" stopColor="#9B72CB" />
          <stop offset="1" stopColor="#EA4335" />
        </linearGradient>
      </defs>
      <path d="M14 2C14 8.627 8.627 14 2 14C8.627 14 14 19.373 14 26C14 19.373 19.373 14 26 14C19.373 14 14 8.627 14 2Z" fill="url(#gsl)" />
    </svg>
  );
}

function Toggle({ value, onChange, disabled, colorActive = G.blue }: {
  value: boolean;
  onChange: () => void;
  disabled: boolean;
  colorActive?: string;
}) {
  return (
    <button
      onClick={onChange}
      disabled={disabled}
      style={{
        width: 44,
        height: 24,
        borderRadius: 9999,
        background: value ? colorActive : 'rgba(0,0,0,0.14)',
        position: 'relative',
        transition: 'background 0.2s',
        flexShrink: 0,
        opacity: disabled ? 0.45 : 1,
        cursor: disabled ? 'not-allowed' : 'pointer',
        border: 'none',
        outline: 'none',
      }}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 500, damping: 32 }}
        style={{
          position: 'absolute',
          top: 3,
          left: value ? 23 : 3,
          width: 18,
          height: 18,
          borderRadius: '50%',
          background: '#fff',
          boxShadow: '0 1px 4px rgba(0,0,0,0.22)',
        }}
      />
    </button>
  );
}

export default function RunParseModal({
  isOpen,
  stationOP,
  stationName,
  dbName,
  onClose,
  onRun,
}: RunParseModalProps) {
  const [top, setTop] = useState(10);
  const [useStatOp, setUseStatOp] = useState(true);
  const [debug, setDebug] = useState(true);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RunParseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showRecords, setShowRecords] = useState(false);

  const handleRun = async () => {
    setLoading(true);
    setResult(null);
    setError(null);
    setShowRecords(false);
    try {
      const res = await onRun(top, useStatOp ? stationOP : null, debug);
      setResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error desconocido');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    if (loading) return;
    setResult(null);
    setError(null);
    setShowRecords(false);
    onClose();
  };

  const sqlPreview = `EXEC [${dbName}].[dbo].[_TA_PARSE_RESULTS_NHC]\n    @TOP    = ${top},\n    @StatOP = ${useStatOp ? stationOP : 'NULL'},\n    @Debug  = ${debug ? 1 : 0};`;

  const label: CSSProperties = {
    ...GS,
    fontSize: 10,
    fontWeight: 500,
    color: G.textMuted,
    letterSpacing: '0.07em',
    textTransform: 'uppercase',
    display: 'block',
    margin: 0,
  };

  const pill: CSSProperties = {
    background: G.surface,
    border: `1px solid ${G.border}`,
    borderRadius: 10,
    padding: '12px 16px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            background: G.backdrop,
            backdropFilter: 'blur(6px)',
          }}
          onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 14 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            style={{
              ...GS,
              width: '100%',
              maxWidth: 540,
              background: G.card,
              border: `1px solid rgba(0,0,0,0.09)`,
              borderRadius: 20,
              boxShadow: G.shadow,
              overflow: 'hidden',
            }}
          >
            {/* ── Header ── */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '18px 24px 16px',
              borderBottom: `1px solid ${G.border}`,
              background: G.surface,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                <div style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  background: '#fff',
                  border: `1px solid ${G.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                }}>
                  <GeminiStar size={18} />
                </div>
                <div>
                  <p style={{ ...label, fontSize: 10, letterSpacing: '0.07em', marginBottom: 2 }}>
                    Parse Results SP
                  </p>
                  <h3 style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: G.textPrimary,
                    maxWidth: 240,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    margin: 0,
                  }}>
                    {stationName}
                  </h3>
                </div>
              </div>

              <button
                onClick={handleClose}
                disabled={loading}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 9999,
                  background: '#fff',
                  border: `1px solid ${G.border}`,
                  color: G.textMuted,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: loading ? 'not-allowed' : 'pointer',
                  opacity: loading ? 0.4 : 1,
                  transition: 'all 0.15s',
                  flexShrink: 0,
                  boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                }}
                onMouseEnter={e => { if (!loading) { const b = e.currentTarget as HTMLButtonElement; b.style.background = G.surfaceDeep; b.style.color = G.textPrimary; }}}
                onMouseLeave={e => { const b = e.currentTarget as HTMLButtonElement; b.style.background = '#fff'; b.style.color = G.textMuted; }}
              >
                <X size={14} />
              </button>
            </div>

            {/* ── Body ── */}
            <div style={{ padding: '20px 24px 0', display: 'flex', flexDirection: 'column', gap: 14 }}>

              {/* Parameters */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

                {/* TOP */}
                <div>
                  <p style={{ ...label, marginBottom: 6 }}>@TOP — Registros a procesar</p>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={top}
                    onChange={(e) => setTop(Math.max(1, Math.min(500, parseInt(e.target.value) || 1)))}
                    disabled={loading}
                    style={{
                      ...GS,
                      width: '100%',
                      background: G.surface,
                      border: `1px solid ${G.border}`,
                      borderRadius: 9,
                      padding: '10px 14px',
                      fontSize: 14,
                      fontWeight: 600,
                      color: G.textPrimary,
                      outline: 'none',
                      boxSizing: 'border-box',
                      opacity: loading ? 0.5 : 1,
                      fontFamily: '"Roboto Mono", "JetBrains Mono", monospace',
                      transition: 'border-color 0.15s, box-shadow 0.15s',
                    }}
                    onFocus={e => { e.currentTarget.style.borderColor = 'rgba(0,0,0,0.3)'; e.currentTarget.style.boxShadow = '0 0 0 3px rgba(13,15,20,0.08)'; }}
                    onBlur={e => { e.currentTarget.style.borderColor = G.border; e.currentTarget.style.boxShadow = 'none'; }}
                  />
                </div>

                {/* StatOP */}
                <div style={pill}>
                  <div>
                    <p style={{ ...label, marginBottom: 4 }}>@StatOP</p>
                    <p style={{
                      fontFamily: '"Roboto Mono", "JetBrains Mono", monospace',
                      fontSize: 13,
                      fontWeight: 600,
                      color: useStatOp ? G.blue : G.textSecondary,
                      margin: 0,
                    }}>
                      {useStatOp ? stationOP : 'NULL — todas las estaciones'}
                    </p>
                  </div>
                  <Toggle value={useStatOp} onChange={() => setUseStatOp(v => !v)} disabled={loading} colorActive={G.blue} />
                </div>

                {/* Debug */}
                <div style={{
                  ...pill,
                  background: debug ? G.amberMuted : G.surface,
                  border: `1px solid ${debug ? G.amberBorder : G.border}`,
                  transition: 'all 0.2s',
                }}>
                  <div>
                    <p style={{ ...label, color: debug ? G.amber : G.textMuted, marginBottom: 4 }}>
                      @Debug — Modo diagnóstico
                    </p>
                    <p style={{ fontSize: 12, color: debug ? '#92400E' : G.textMuted, margin: 0 }}>
                      {debug
                        ? 'ROLLBACK al final — no escribe datos'
                        : 'Modo producción — escribe en _TRACEABILITY'}
                    </p>
                  </div>
                  <Toggle value={debug} onChange={() => setDebug(v => !v)} disabled={loading} colorActive={G.amber} />
                </div>
              </div>

              {/* SQL Preview — fondo oscuro: el único momento de alto contraste en el modal */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                <p style={{ ...label, marginBottom: 7 }}>SQL a ejecutar</p>
                <div style={{
                  background: G.code,
                  border: `1px solid ${G.codeBorder}`,
                  borderRadius: 10,
                  padding: '14px 18px',
                  overflow: 'hidden',
                }}>
                  <pre style={{
                    fontFamily: '"Roboto Mono", "JetBrains Mono", "Cascadia Code", monospace',
                    fontSize: 12,
                    color: G.codeText,
                    margin: 0,
                    whiteSpace: 'pre-wrap',
                    lineHeight: 1.75,
                    letterSpacing: '0.01em',
                  }}>
                    {sqlPreview}
                  </pre>
                </div>
              </div>

              {/* Result */}
              <AnimatePresence>
                {result && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    style={{
                      background: result.debug_mode ? G.amberMuted : G.greenMuted,
                      border: `1px solid ${result.debug_mode ? G.amberBorder : G.greenBorder}`,
                      borderRadius: 14,
                      padding: '14px 16px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <CheckCircle2 size={15} style={{ color: result.debug_mode ? G.amber : G.green, flexShrink: 0 }} />
                      <span style={{ fontSize: 13, fontWeight: 600, color: result.debug_mode ? G.amber : G.green }}>
                        {result.debug_mode
                          ? 'Debug OK — ROLLBACK aplicado, sin escritura'
                          : `${result.processed} registros procesados correctamente`}
                      </span>
                    </div>

                    {/* KPIs */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                      {[
                        { label: 'Procesados', value: result.processed },
                        { label: 'Avg ms', value: result.avg_ms.toFixed(0) },
                        { label: 'Total ms', value: result.total_ms },
                      ].map(({ label: lbl, value }) => (
                        <div key={lbl} style={{
                          background: G.surfaceKpi,
                          border: `1px solid ${G.border}`,
                          borderRadius: 8,
                          padding: '7px 6px',
                          textAlign: 'center',
                        }}>
                          <p style={{ fontSize: 9, fontWeight: 500, color: G.textMuted, marginBottom: 3, letterSpacing: '0.04em', textTransform: 'uppercase' }}>{lbl}</p>
                          <p style={{
                            fontFamily: '"Roboto Mono", monospace',
                            fontSize: 16,
                            fontWeight: 600,
                            color: G.textPrimary,
                            margin: 0,
                          }}>{value}</p>
                        </div>
                      ))}
                    </div>

                    {result.records.length > 0 && (
                      <button
                        onClick={() => setShowRecords(v => !v)}
                        style={{
                          ...GS,
                          background: 'none',
                          border: 'none',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 4,
                          fontSize: 12,
                          color: G.textMuted,
                          cursor: 'pointer',
                          padding: '2px 0',
                          transition: 'color 0.15s',
                        }}
                        onMouseEnter={e => (e.currentTarget.style.color = G.textSecondary)}
                        onMouseLeave={e => (e.currentTarget.style.color = G.textMuted)}
                      >
                        {showRecords ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        {showRecords ? 'Ocultar' : 'Ver'} detalle por registro
                      </button>
                    )}

                    <AnimatePresence>
                      {showRecords && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.18 }}
                          style={{ overflow: 'hidden' }}
                        >
                          <div style={{ maxHeight: 160, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
                            {result.records.map((r) => (
                              <div key={r.idx} style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 10,
                                background: G.surfaceKpi,
                                border: `1px solid ${G.border}`,
                                borderRadius: 8,
                                padding: '6px 12px',
                              }}>
                                <span style={{ fontFamily: 'monospace', fontSize: 11, color: G.textMuted, width: 18 }}>{r.idx}</span>
                                <span style={{ fontFamily: 'monospace', fontSize: 12, color: G.textSecondary, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {r.serial ?? '—'}
                                </span>
                                <span style={{ fontFamily: 'monospace', fontSize: 11, color: G.blue, flexShrink: 0, fontWeight: 600 }}>{r.duration_ms} ms</span>
                              </div>
                            ))}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                )}

                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    style={{
                      background: G.redMuted,
                      border: `1px solid ${G.redBorder}`,
                      borderRadius: 12,
                      padding: '12px 16px',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                    }}
                  >
                    <AlertTriangle size={15} style={{ color: G.red, flexShrink: 0, marginTop: 1 }} />
                    <div>
                      <p style={{ fontSize: 13, fontWeight: 600, color: G.red, marginBottom: 4 }}>Error al ejecutar</p>
                      <p style={{ fontFamily: 'monospace', fontSize: 12, color: '#922B21', wordBreak: 'break-all', margin: 0 }}>{error}</p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Actions — Apple/Xcode style: separator + right-aligned compact buttons */}
              <div style={{
                borderTop: `1px solid ${G.border}`,
                marginTop: 4,
                padding: '14px 0 18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: 8,
              }}>
                {result && (
                  <button
                    onClick={() => { setResult(null); setError(null); setShowRecords(false); }}
                    style={{
                      ...GS,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      background: 'none',
                      border: `1px solid ${G.border}`,
                      borderRadius: 7,
                      padding: '7px 16px',
                      fontSize: 13,
                      fontWeight: 400,
                      color: G.textMuted,
                      cursor: 'pointer',
                      transition: 'background 0.12s, color 0.12s',
                    }}
                    onMouseEnter={e => { const b = e.currentTarget as HTMLButtonElement; b.style.background = G.surface; b.style.color = G.textSecondary; }}
                    onMouseLeave={e => { const b = e.currentTarget as HTMLButtonElement; b.style.background = 'none'; b.style.color = G.textMuted; }}
                  >
                    <RotateCcw size={11} /> Limpiar
                  </button>
                )}

                <button
                  onClick={handleRun}
                  disabled={loading}
                  style={{
                    ...GS,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    background: loading ? '#555' : G.blue,
                    border: 'none',
                    borderRadius: 7,
                    padding: '8px 20px',
                    fontSize: 13,
                    fontWeight: 500,
                    color: '#fff',
                    cursor: loading ? 'not-allowed' : 'pointer',
                    transition: 'background 0.12s, transform 0.1s',
                    letterSpacing: '0.01em',
                  }}
                  onMouseEnter={e => { if (!loading) (e.currentTarget as HTMLButtonElement).style.background = G.blueHover; }}
                  onMouseLeave={e => { if (!loading) (e.currentTarget as HTMLButtonElement).style.background = G.blue; }}
                  onMouseDown={e => { if (!loading) (e.currentTarget as HTMLButtonElement).style.transform = 'scale(0.97)'; }}
                  onMouseUp={e => { (e.currentTarget as HTMLButtonElement).style.transform = 'scale(1)'; }}
                >
                  {loading
                    ? <><Loader2 size={13} className="animate-spin" /> Ejecutando...</>
                    : <><Play size={13} /> Ejecutar SP</>
                  }
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
