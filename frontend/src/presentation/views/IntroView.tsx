import { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';

const INTRO_DOTS = Array.from({ length: 1320 }, (_, i) => ({
  id: i,
  x: Math.random() * 100,
  size: 1.5 + Math.random() * 2,
  duration: 22 + Math.random() * 38,
  delay: -(Math.random() * 48),
  isAccent: Math.random() < 0.28,
  colorDuration: 3.5 + Math.random() * 4.5,
  colorDelay: -(Math.random() * 7),
}));

export default function IntroView({ onStart }: { onStart: () => void }) {
  const [exiting, setExiting] = useState(false);

  const glowRef  = useRef<HTMLDivElement>(null);
  const mousePos = useRef({ x: -400, y: -400 });
  const glowPos  = useRef({ x: -400, y: -400 });
  const rafRef   = useRef<number>(0);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      mousePos.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener('mousemove', onMove);

    const tick = () => {
      const gp = glowPos.current;
      const mp = mousePos.current;
      gp.x += (mp.x - gp.x) * 0.1;
      gp.y += (mp.y - gp.y) * 0.1;
      if (glowRef.current) {
        glowRef.current.style.transform = `translate(${gp.x - 120}px, ${gp.y - 120}px)`;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('mousemove', onMove);
      cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleStart = () => {
    setExiting(true);
    setTimeout(onStart, 560);
  };

  return (
    <div className={`nhc-intro${exiting ? ' exiting' : ''}`}>

      {/* Background floating dots */}
      <div className="intro-dots" aria-hidden="true">
        {INTRO_DOTS.map(d => (
          <span
            key={d.id}
            className={`intro-dot${d.isAccent ? ' intro-dot-accent' : ''}`}
            style={{
              left: `${d.x}%`,
              width: `${d.size}px`,
              height: `${d.size}px`,
              animationDuration: d.isAccent
                ? `${d.duration}s, ${d.colorDuration}s`
                : `${d.duration}s`,
              animationDelay: d.isAccent
                ? `${d.delay}s, ${d.colorDelay}s`
                : `${d.delay}s`,
            }}
          />
        ))}
      </div>

      {/* Cursor glow — screen blend turns the dots underneath blue */}
      <div ref={glowRef} className="intro-cursor-glow" aria-hidden="true" />

      <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', zIndex: 3 }}>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.2 }}
        >
          <div className="intro-badge">Manufacturing Platform · v2.0</div>
        </motion.div>
      </div>

      <motion.div
        className="intro-body"
        style={{ position: 'absolute', top: '50%', left: '50%', x: '-50%', marginTop: '40px' }}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.2, 0.85, 0.25, 1], delay: 0.35 }}
      >
        <h1 className="intro-title-main">NexTrace</h1>
        <p className="intro-title-sub">Hierarchy Configurator</p>
        <p className="intro-desc">This app helps you to configure a new machine</p>
        <button className="intro-btn" onClick={handleStart}>
          Get started <ArrowRight size={15} />
        </button>
      </motion.div>

      <motion.img
        src="/logo.png"
        alt="Nexteer Automotive"
        className="intro-brand-logo"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8, delay: 0.5 }}
      />

    </div>
  );
}
