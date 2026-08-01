import { useEffect, useRef } from 'react';
import { X, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { VoiceState } from '../viewmodels/useVoiceAssistantViewModel';

interface VoiceAssistantWidgetProps {
  voiceState: VoiceState;
  transcript: string;
  response: string | null;
  isSessionActive: boolean;
  onToggle: () => void;
}

// ── Deterministic star field (golden angle distribution) ──────────────────────
const STARS = Array.from({ length: 130 }, (_, i) => ({
  id: i,
  x: ((i * 137.508) % 100).toFixed(2),
  y: ((i * 97.3) % 100).toFixed(2),
  r: [0.9, 1.4, 1.8, 0.7, 1.2][i % 5],
  delay: ((i * 0.41) % 5).toFixed(1),
  dur: (2.5 + (i % 6) * 0.6).toFixed(1),
}));

const NEBULAS = [
  { x: '15%', y: '20%', w: 320, h: 220, color: '#0c1a4a', delay: '0s', dur: '18s' },
  { x: '55%', y: '10%', w: 280, h: 200, color: '#071230', delay: '3s', dur: '22s' },
  { x: '70%', y: '55%', w: 360, h: 240, color: '#0a1840', delay: '6s', dur: '20s' },
  { x: '10%', y: '65%', w: 300, h: 200, color: '#060f28', delay: '9s', dur: '16s' },
  { x: '40%', y: '75%', w: 250, h: 180, color: '#0d2050', delay: '2s', dur: '24s' },
];

// ── Arc Reactor SVG ───────────────────────────────────────────────────────────
function ArcReactorIcon({ size = 44, animated = false }: { size?: number; animated?: boolean }) {
  const c = size / 2;
  const r1 = size * 0.43;
  const r2 = size * 0.27;
  const r3 = size * 0.14;
  const r4 = size * 0.08;

  const spoke = (angleDeg: number, rInner: number, rOuter: number) => {
    const a = (angleDeg - 90) * (Math.PI / 180);
    return { x1: c + rInner * Math.cos(a), y1: c + rInner * Math.sin(a), x2: c + rOuter * Math.cos(a), y2: c + rOuter * Math.sin(a) };
  };
  const bar = (angleDeg: number, r: number, halfLen: number) => {
    const a = (angleDeg - 90) * (Math.PI / 180);
    const perp = a + Math.PI / 2;
    const mx = c + r * Math.cos(a);
    const my = c + r * Math.sin(a);
    return { x1: mx + halfLen * Math.cos(perp), y1: my + halfLen * Math.sin(perp), x2: mx - halfLen * Math.cos(perp), y2: my - halfLen * Math.sin(perp) };
  };

  const spokes = [0, 120, 240].map(a => spoke(a, r2 * 1.1, r1 * 0.9));
  const bars = [0, 120, 240].map(a => bar(a, (r2 * 1.1 + r1 * 0.9) / 2, size * 0.09));

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} fill="none"
      style={animated ? { animation: 'jarvis-reactor-pulse 2.4s ease-in-out infinite' } : undefined}>
      <circle cx={c} cy={c} r={r1 * 1.05} stroke="#38BDF8" strokeWidth={size * 0.015} opacity={0.2} />
      <circle cx={c} cy={c} r={r1} stroke="#38BDF8" strokeWidth={size * 0.04} opacity={0.9} />
      {spokes.map((s, i) => <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="#7DD3FC" strokeWidth={size * 0.04} strokeLinecap="round" />)}
      {bars.map((b, i) => <line key={i} x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} stroke="#38BDF8" strokeWidth={size * 0.03} strokeLinecap="round" />)}
      <circle cx={c} cy={c} r={r2} stroke="#BAE6FD" strokeWidth={size * 0.035} opacity={0.85} />
      <circle cx={c} cy={c} r={r3} fill="#38BDF8" opacity={0.9} />
      <circle cx={c} cy={c} r={r4} fill="white" opacity={0.95} />
    </svg>
  );
}

// ── Audio Visualizer ──────────────────────────────────────────────────────────
const BAR_COUNT = 28;

function AudioVisualizer({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animRef = useRef<number>(0);
  const phaseRef = useRef(0); // fallback sine phase

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    const W = 280;
    const H = 56;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    if (!active) {
      ctx.clearRect(0, 0, W, H);
      cancelAnimationFrame(animRef.current);
      analyserRef.current?.disconnect();
      streamRef.current?.getTracks().forEach(t => t.stop());
      analyserRef.current = null;
      streamRef.current = null;
      return;
    }

    let destroyed = false;

    const drawBars = (freqData: Uint8Array | null) => {
      ctx.clearRect(0, 0, W, H);
      const barW = (W - BAR_COUNT * 2) / BAR_COUNT;
      for (let i = 0; i < BAR_COUNT; i++) {
        let val: number;
        if (freqData) {
          val = freqData[Math.floor(i * freqData.length / BAR_COUNT)] / 255;
        } else {
          // Sine wave fallback — gives organic feel without real audio
          val = 0.15 + 0.55 * Math.abs(Math.sin(phaseRef.current + i * 0.45));
        }
        const h = Math.max(3, val * (H - 6));
        const x = i * (barW + 2) + 1;
        const y = (H - h) / 2;
        const alpha = 0.35 + val * 0.65;
        ctx.fillStyle = `rgba(56, 189, 248, ${alpha})`;
        ctx.beginPath();
        try {
          (ctx as CanvasRenderingContext2D & { roundRect: (x: number, y: number, w: number, h: number, r: number) => void })
            .roundRect(x, y, barW, h, 2);
        } catch {
          ctx.rect(x, y, barW, h);
        }
        ctx.fill();
      }
    };

    // Try real audio first
    navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      .then(stream => {
        if (destroyed) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        const audioCtx = new AudioContext();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        analyserRef.current = analyser;
        const freqData = new Uint8Array(analyser.frequencyBinCount);

        const loop = () => {
          if (destroyed) return;
          analyser.getByteFrequencyData(freqData);
          drawBars(freqData);
          animRef.current = requestAnimationFrame(loop);
        };
        loop();
      })
      .catch(() => {
        // Fallback: animated sine wave
        const loop = () => {
          if (destroyed) return;
          phaseRef.current += 0.06;
          drawBars(null);
          animRef.current = requestAnimationFrame(loop);
        };
        loop();
      });

    return () => {
      destroyed = true;
      cancelAnimationFrame(animRef.current);
      analyserRef.current?.disconnect();
      streamRef.current?.getTracks().forEach(t => t.stop());
    };
  }, [active]);

  return (
    <canvas
      ref={canvasRef}
      className="rounded-xl"
      style={{ display: 'block', opacity: active ? 1 : 0, transition: 'opacity 0.3s' }}
    />
  );
}

// ── Main Widget ───────────────────────────────────────────────────────────────
export default function VoiceAssistantWidget({
  voiceState,
  transcript,
  response,
  isSessionActive,
  onToggle,
}: VoiceAssistantWidgetProps) {
  const isListening = voiceState === 'listening';

  const stateLabel =
    voiceState === 'listening'  ? 'ESCUCHANDO' :
    voiceState === 'processing' ? 'PROCESANDO' :
    voiceState === 'speaking'   ? 'RESPONDIENDO' :
    'EN LÍNEA';

  const ringColor =
    voiceState === 'listening'  ? '#38BDF8' :
    voiceState === 'processing' ? '#FBBF24' :
    voiceState === 'speaking'   ? '#34D399' :
    '#38BDF8';

  return (
    <>
      <style>{`
        @keyframes jarvis-twinkle {
          0%, 100% { opacity: 0.15; } 50% { opacity: 0.9; }
        }
        @keyframes jarvis-rotate-cw {
          from { transform: rotate(0deg); } to { transform: rotate(360deg); }
        }
        @keyframes jarvis-rotate-ccw {
          from { transform: rotate(0deg); } to { transform: rotate(-360deg); }
        }
        @keyframes jarvis-blob {
          0%, 100% { transform: translate(0,0) scale(1); opacity:.6; }
          33% { transform: translate(25px,-18px) scale(1.08); opacity:.8; }
          66% { transform: translate(-18px,12px) scale(.94); opacity:.5; }
        }
        @keyframes jarvis-reactor-pulse {
          0%,100% { filter: drop-shadow(0 0 6px #38BDF8) drop-shadow(0 0 12px #38BDF880); }
          50%      { filter: drop-shadow(0 0 14px #38BDF8) drop-shadow(0 0 32px #38BDF8cc); }
        }
        @keyframes jarvis-scan {
          0%   { transform: translateY(-100vh); opacity:0; }
          10%  { opacity:.5; }
          90%  { opacity:.5; }
          100% { transform: translateY(100vh); opacity:0; }
        }
        @keyframes jarvis-listen-ring {
          0%,100% { transform: scale(1); opacity:.4; }
          50%     { transform: scale(1.12); opacity:.9; }
        }
      `}</style>

      {/* ── Idle arc-reactor button ───────────────────────────────────────── */}
      <AnimatePresence>
        {!isSessionActive && (
          <motion.button
            key="idle-btn"
            onClick={onToggle}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            whileTap={{ scale: 0.9 }}
            title="JARVIS — Asistente de voz"
            className="fixed bottom-24 right-6 z-40 w-14 h-14 rounded-full bg-[#020c1e] border border-sky-900/60 flex items-center justify-center shadow-lg cursor-pointer hover:border-sky-500/60 transition-all"
            style={{ filter: 'drop-shadow(0 0 8px #38BDF840)' }}
          >
            <ArcReactorIcon size={36} />
          </motion.button>
        )}
      </AnimatePresence>

      {/* ── Full-screen JARVIS overlay ────────────────────────────────────── */}
      <AnimatePresence>
        {isSessionActive && (
          <motion.div
            key="jarvis-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: 'easeInOut' }}
            className="fixed inset-0 z-50 overflow-hidden"
            style={{ background: '#020818' }}
          >
            {/* Stars */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none">
              <defs>
                <radialGradient id="jv-bg" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#0a1840" stopOpacity="0.9" />
                  <stop offset="100%" stopColor="#020818" stopOpacity="1" />
                </radialGradient>
              </defs>
              <rect width="100%" height="100%" fill="url(#jv-bg)" />
              {STARS.map(s => (
                <circle key={s.id} cx={`${s.x}%`} cy={`${s.y}%`} r={s.r} fill="white"
                  style={{ animation: `jarvis-twinkle ${s.dur}s ${s.delay}s ease-in-out infinite`, opacity: 0.4 }} />
              ))}
            </svg>

            {/* Nebula blobs */}
            {NEBULAS.map((n, i) => (
              <div key={i} className="absolute rounded-full pointer-events-none"
                style={{ left: n.x, top: n.y, width: n.w, height: n.h,
                  background: `radial-gradient(ellipse, ${n.color}cc 0%, transparent 70%)`,
                  animation: `jarvis-blob ${n.dur} ${n.delay} ease-in-out infinite`,
                  filter: 'blur(40px)' }} />
            ))}

            {/* Scan line */}
            <div className="absolute left-0 right-0 h-px pointer-events-none"
              style={{ background: `linear-gradient(90deg, transparent, ${ringColor}50, transparent)`,
                top: 0, animation: 'jarvis-scan 10s linear infinite' }} />

            {/* HUD rings */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <svg width="640" height="640" viewBox="0 0 640 640" fill="none" className="opacity-15">
                {[290, 245, 195, 145].map((r, i) => (
                  <circle key={i} cx="320" cy="320" r={r} stroke={ringColor}
                    strokeWidth={[0.8, 0.5, 1, 0.7][i]}
                    strokeDasharray={['8 6','4 12','2 8','6 10'][i]}
                    style={{ animation: `${i % 2 === 0 ? 'jarvis-rotate-cw' : 'jarvis-rotate-ccw'} ${[42,30,22,16][i]}s linear infinite`,
                      transformOrigin: '320px 320px' }} />
                ))}
                {[0, 90, 180, 270].map(a => {
                  const rad = (a - 90) * (Math.PI / 180);
                  const r = 290;
                  return <line key={a}
                    x1={320 + r * Math.cos(rad)} y1={320 + r * Math.sin(rad)}
                    x2={320 + (r - 18) * Math.cos(rad)} y2={320 + (r - 18) * Math.sin(rad)}
                    stroke={ringColor} strokeWidth="2" opacity="0.6" />;
                })}
              </svg>
            </div>

            {/* Close button */}
            <button onClick={onToggle}
              className="absolute top-6 right-6 w-10 h-10 rounded-full border border-sky-900/60 bg-slate-900/60 flex items-center justify-center text-sky-400 hover:text-white hover:border-sky-500 transition-all cursor-pointer z-10">
              <X className="w-4 h-4" />
            </button>

            {/* Top-left label */}
            <div className="absolute top-6 left-6 z-10">
              <p className="text-[9px] font-black uppercase tracking-[0.25em] text-sky-600">NexTrace AI</p>
              <p className="text-[11px] font-black uppercase tracking-[0.3em] text-sky-400 mt-0.5">J.A.R.V.I.S</p>
            </div>

            {/* ── Central panel ─────────────────────────────────────────── */}
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 px-6 z-10">

              {/* Arc reactor with listen ring */}
              <div className="relative flex items-center justify-center">
                {/* Pulsing listen ring — only when listening */}
                <AnimatePresence>
                  {isListening && (
                    <>
                      <motion.div
                        key="ring1"
                        initial={{ scale: 0.8, opacity: 0 }}
                        animate={{ scale: [1, 1.35, 1], opacity: [0.6, 0, 0.6] }}
                        transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                        className="absolute rounded-full border-2 border-sky-400"
                        style={{ width: 128, height: 128 }}
                      />
                      <motion.div
                        key="ring2"
                        initial={{ scale: 0.8, opacity: 0 }}
                        animate={{ scale: [1, 1.6, 1], opacity: [0.4, 0, 0.4] }}
                        transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
                        className="absolute rounded-full border border-sky-500/60"
                        style={{ width: 128, height: 128 }}
                      />
                    </>
                  )}
                </AnimatePresence>

                <motion.div
                  animate={isListening ? { scale: [1, 1.04, 1] } : { scale: 1 }}
                  transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
                >
                  <div style={{ filter: `drop-shadow(0 0 18px ${ringColor}bb) drop-shadow(0 0 48px ${ringColor}44)` }}>
                    <ArcReactorIcon size={96} animated />
                  </div>
                </motion.div>
              </div>

              {/* Status */}
              <div className="flex flex-col items-center gap-1">
                <p className="text-[9px] font-black uppercase tracking-[0.3em] text-sky-700">Sistema de Asistencia</p>
                <div className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full"
                    style={{ background: ringColor, boxShadow: `0 0 8px ${ringColor}`,
                      animation: isListening ? 'jarvis-listen-ring 1s ease-in-out infinite' : undefined }} />
                  <span className="text-xs font-black tracking-[0.3em] uppercase" style={{ color: ringColor }}>
                    {stateLabel}
                  </span>
                  {voiceState === 'processing' && <Loader2 className="w-3 h-3 animate-spin" style={{ color: ringColor }} />}
                </div>
              </div>

              {/* ── Audio visualizer ── */}
              <div
                className="rounded-2xl px-4 py-3 flex flex-col items-center gap-2"
                style={{
                  background: 'rgba(2, 12, 30, 0.7)',
                  border: `1px solid ${ringColor}30`,
                  backdropFilter: 'blur(12px)',
                  width: 312,
                  minHeight: 80,
                  boxShadow: isListening ? `0 0 20px ${ringColor}18` : 'none',
                  transition: 'box-shadow 0.4s',
                }}
              >
                <div className="flex items-center gap-2 w-full">
                  <span className="text-[8px] font-black uppercase tracking-[0.25em]" style={{ color: `${ringColor}99` }}>
                    {isListening ? 'ENTRADA DE VOZ' : voiceState === 'processing' ? 'ANALIZANDO' : 'EN ESPERA'}
                  </span>
                  {isListening && (
                    <span className="ml-auto text-[8px] font-bold text-sky-700 uppercase tracking-widest animate-pulse">
                      ● REC
                    </span>
                  )}
                </div>
                <AudioVisualizer active={isListening} />
              </div>

              {/* Transcript pill */}
              <AnimatePresence>
                {isListening && transcript && (
                  <motion.div
                    key="transcript"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    className="max-w-sm w-full rounded-full px-5 py-2 border"
                    style={{ background: 'rgba(56, 189, 248, 0.08)', borderColor: '#38BDF840' }}
                  >
                    <p className="text-center text-xs font-semibold text-sky-300 truncate">{transcript}</p>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Response card */}
              <AnimatePresence mode="wait">
                {response && (
                  <motion.div
                    key={response}
                    initial={{ opacity: 0, y: 10, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.97 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 24 }}
                    className="max-w-md w-full rounded-2xl border overflow-hidden"
                    style={{ background: 'rgba(2, 12, 30, 0.85)', borderColor: `${ringColor}40`,
                      backdropFilter: 'blur(16px)', boxShadow: `0 0 30px ${ringColor}20` }}
                  >
                    <div className="px-4 py-2 border-b flex items-center gap-2" style={{ borderColor: `${ringColor}30` }}>
                      <ArcReactorIcon size={14} />
                      <span className="text-[9px] font-black uppercase tracking-[0.25em]" style={{ color: ringColor }}>JARVIS</span>
                    </div>
                    <p className="px-4 py-3 text-sm font-semibold text-sky-100 leading-relaxed">{response}</p>
                  </motion.div>
                )}
              </AnimatePresence>

              <p className="text-[9px] font-bold uppercase tracking-widest text-slate-700 mt-1">
                Presiona × para desactivar JARVIS
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
