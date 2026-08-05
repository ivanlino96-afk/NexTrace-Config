import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, type KeyboardEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, User, Shield, Layers, MapPin, Wrench, Database, Sun, Moon } from 'lucide-react';
import { AUTH_USER, AUTH_PASS, SESSION_KEY } from '../../config/auth';
import { useDatabase } from '../context/DatabaseContext';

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

function WorkflowMiniAnim({ animKey }: { animKey: number }) {
  return (
    <div key={animKey} className="ewm-card" aria-hidden="true">
      <div className="ewm-hd"><span className="ewm-dot" />Workflow Builder</div>
      <div className="ewm-node ewm-n1">
        <Layers size={13} />
        <div className="ewm-node-label"><span className="ewm-node-type">Line</span><span>EPS Line 07</span></div>
      </div>
      <div className="ewm-conn ewm-cc1" />
      <div className="ewm-node ewm-n2">
        <MapPin size={13} />
        <div className="ewm-node-label"><span className="ewm-node-type">Station</span><span>SD012345678</span></div>
      </div>
      <div className="ewm-conn ewm-cc2" />
      <div className="ewm-node ewm-n3">
        <Wrench size={13} />
        <div className="ewm-node-label"><span className="ewm-node-type">Operation</span><span>OP-010</span></div>
      </div>
      <div className="ewm-db-row">
        <Database size={13} />
        <span className="ewm-db-label">Database</span>
        <span className="ewm-saved">✓ Saved</span>
      </div>
    </div>
  );
}

interface Props {
  onLogin: () => void;
}

export default function IntroLoginView({ onLogin }: Props) {
  // ── theme support ──
  const { theme, toggleTheme } = useDatabase();
  const themeRef = useRef(theme);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  // Apply dark class only while on this screen; remove it on unmount (main app is always light)
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    return () => { root.classList.remove('dark'); };
  }, [theme]);

  // ── phase ──
  const [phase, setPhase] = useState<'intro' | 'login'>('intro');

  // ── brand title measurement (transform-only animation) ──
  const brandRef = useRef<HTMLDivElement>(null);
  const [brandCenter, setBrandCenter] = useState({ x: 0, y: 0 });

  useLayoutEffect(() => {
    if (!brandRef.current) return;
    const { width, height } = brandRef.current.getBoundingClientRect();
    setBrandCenter({
      x: Math.round((window.innerWidth  - width)  / 2),
      y: Math.round((window.innerHeight - height) / 2),
    });
  }, []);

  // ── cursor glow ──
  const glowRef  = useRef<HTMLDivElement>(null);
  const mousePos = useRef({ x: -400, y: -400 });
  const glowPos  = useRef({ x: -400, y: -400 });
  const rafRef   = useRef<number>(0);

  // ── canvas interactive animation (Google Antigravity-style) ──
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouse = useRef<{ x: number | null; y: number | null }>({ x: null, y: null });
  const lastMouseActive = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let width = window.innerWidth;
    let height = window.innerHeight;
    canvas.width = width;
    canvas.height = height;

    let centerX = width / 2;
    let centerY = height / 2;

    const handleResize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width;
      canvas.height = height;
      centerX = width / 2;
      centerY = height / 2;
    };
    window.addEventListener('resize', handleResize);

    const handleMouseMove = (e: MouseEvent) => {
      mouse.current = { x: e.clientX, y: e.clientY };
      lastMouseActive.current = Date.now();
    };
    window.addEventListener('mousemove', handleMouseMove);

    // Initialize particles (arranged uniformly on a 3D sphere surface as tiny points)
    const numParticles = 2500;
    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      px: number; // 3D coordinates on unit sphere
      py: number;
      pz: number;
      rand: number;
      baseRadius: number; // width/thickness of point
      length: number; // base size
    }> = [];

    for (let i = 0; i < numParticles; i++) {
      // Uniform random distribution on a 3D sphere surface (no discrete concentric latitude rings!)
      const phi = Math.acos(Math.random() * 2 - 1); 
      const theta = Math.random() * Math.PI * 2;

      // Calculate unit spherical coordinates
      const px = Math.sin(phi) * Math.cos(theta);
      const py = Math.cos(phi);
      const pz = Math.sin(phi) * Math.sin(theta);
      
      const rand = Math.random();
      const baseRadius = 0.5 + Math.random() * 0.7; // Slightly larger points (0.5px to 1.2px base radius)
      const length = 5 + Math.random() * 6;

      particles.push({
        x: centerX + px * 200,
        y: centerY + py * 200,
        vx: 0,
        vy: 0,
        px,
        py,
        pz,
        rand,
        baseRadius,
        length,
      });
    }

    let lastMx: number | null = null;
    let lastMy: number | null = null;
    let t = 0;
    
    // Periodical gathering nebula transition state machine variables
    // Initialize at 440 to trigger a beautiful gathering transition immediately on load!
    let cycleTimer = 440;
    let gatherPoint = { x: centerX, y: centerY };
    let gatherProgress = 0;
    let explodeForce = 0;

    const loop = () => {
      t += 0.004;
      cycleTimer = (cycleTimer + 1) % 650; // 10.8s cycle at 60fps
      ctx.clearRect(0, 0, width, height);

      let mx = mouse.current.x;
      let my = mouse.current.y;

      // Handle idle rotation drift to look alive on idle/mobile
      const idleTime = Date.now() - lastMouseActive.current;
      if (idleTime > 2500) {
        const orbitRadius = Math.min(width, height) * 0.2;
        mx = centerX + Math.cos(t * 1.6) * orbitRadius;
        my = centerY + Math.sin(t * 1.3) * orbitRadius;
      }

      // Calculate mouse velocity for fluid dragging
      let velX = 0;
      let velY = 0;
      if (mx !== null && my !== null && lastMx !== null && lastMy !== null) {
        velX = mx - lastMx;
        velY = my - lastMy;
        // Cap speed to avoid huge jumps
        const speed = Math.sqrt(velX * velX + velY * velY);
        if (speed > 15) {
          velX = (velX / speed) * 15;
          velY = (velY / speed) * 15;
        }
      }
      lastMx = mx;
      lastMy = my;

      // Position sphere on right half of screen on desktop, center on mobile
      const sphereCenterX = width > 768 ? width * 0.68 : width * 0.5;
      const sphereCenterY = height * 0.5;
      const sphereRadius = Math.min(width, height) * 0.36;

      // Update transition state machine variables
      if (cycleTimer >= 450 && cycleTimer < 520) {
        // Gathering phase
        if (cycleTimer === 450) {
          // Select random attractor point on screen for nebula cluster
          gatherPoint = {
            x: centerX + (Math.random() - 0.5) * width * 0.45,
            y: centerY + (Math.random() - 0.5) * height * 0.45
          };
        }
        gatherProgress = Math.min(1, (cycleTimer - 450) / 70);
      } else if (cycleTimer === 520) {
        // Explosion trigger
        explodeForce = 15;
        gatherProgress = 0;
      } else {
        // Dispersing & cooling phase
        explodeForce = Math.max(0, explodeForce * 0.85);
        gatherProgress = 0;
      }

      // Rotate sphere in 3D (Y-rotation spin + slight forward X-tilt)
      const angleY = t * 0.48; // Constant horizontal rotation speed
      const angleX = 0.22; // Slight vertical tilt (about 12 degrees)

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        // Multiscale Noise Wave Displacement aligned with the fragment shader:
        // 1. Mid-scale noise (represents slower fluid wave currents)
        const timeVal = t * 0.45;
        const noise1 = Math.sin(p.px * 3.8 + timeVal * 0.7) * Math.cos(p.py * 3.8 - timeVal * 0.6) * 0.045;
        const noise2 = Math.cos(p.py * 3.8 - timeVal * 0.8) * Math.sin(p.pz * 3.8 + timeVal * 0.5) * 0.045;
        const noise3 = Math.sin(p.pz * 3.8 + timeVal * 0.6) * Math.cos(p.px * 3.8 - timeVal * 0.7) * 0.045;

        // 2. Close-scale noise (represents fast micro-vibrations/shivering)
        const noise4 = Math.sin(p.px * 18.0 + timeVal * 2.2) * 0.008;
        const noise5 = Math.cos(p.py * 18.0 + timeVal * 2.5) * 0.008;
        const noise6 = Math.sin(p.pz * 18.0 + timeVal * 2.1) * 0.008;

        // 3. Sinusoidal waves
        const waveX = Math.sin(p.px * 10.0 + timeVal * 4.0) * 0.012;
        const waveY = Math.cos(p.py * 10.0 + timeVal * 3.0) * 0.012;
        const waveZ = Math.sin(p.pz * 10.0 + timeVal * 3.5) * 0.012;

        // Apply shader-aligned wave morphing to the 3D unit coordinates
        const dpx = p.px + noise1 + noise4 + waveX;
        const dpy = p.py + noise2 + noise5 + waveY;
        const dpz = p.pz + noise3 + noise6 + waveZ;

        // 3D rotation equations
        // 1. Rotate Y (Y-spin)
        const x1 = dpx * Math.cos(angleY) - dpz * Math.sin(angleY);
        const z1 = dpx * Math.sin(angleY) + dpz * Math.cos(angleY);
        // 2. Rotate X (tilt)
        const xRot = x1;
        const yRot = dpy * Math.cos(angleX) - z1 * Math.sin(angleX);
        const zRot = dpy * Math.sin(angleX) + z1 * Math.cos(angleX);

        // Perspective projection scale (closer = larger, further = smaller)
        const distance = 2.0;
        const zScale = 1.6 / (distance + zRot); // range: 0.53 to 1.6

        // Projected home position on the rotating sphere surface
        const homeX = sphereCenterX + xRot * sphereRadius * zScale;
        const homeY = sphereCenterY + yRot * sphereRadius * zScale;

        // 1. Organic autonomous swimming/breathing force (micro-float drift)
        const swimAngle = t * 6.5 + p.rand * 62;
        const swimSpeed = 0.16 + Math.sin(t * 3.5 + p.rand * 15) * 0.09;
        p.vx += Math.cos(swimAngle) * swimSpeed;
        p.vy += Math.sin(swimAngle) * swimSpeed;

        // 2. Spring force to home position (temporarily weaken during gather to allow cluster merge)
        const currentStiffness = 0.008 * (1 - gatherProgress * 0.88);
        const damping = 0.07;
        const ax = (homeX - p.x) * currentStiffness;
        const ay = (homeY - p.y) * currentStiffness;
        
        p.vx += ax;
        p.vy += ay;

        // 2.5. Gathering Gravity pull force
        if (gatherProgress > 0) {
          const dx = gatherPoint.x - p.x;
          const dy = gatherPoint.y - p.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const pullStrength = gatherProgress * 2.8 * (0.8 + p.rand * 0.4);
          p.vx += (dx / (dist + 5)) * pullStrength;
          p.vy += (dy / (dist + 5)) * pullStrength;
        }

        // 2.7. Explosion dispersal force
        if (explodeForce > 0.1) {
          const dx = p.x - gatherPoint.x;
          const dy = p.y - gatherPoint.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const blastStrength = explodeForce * (0.6 + p.rand * 0.7);
          p.vx += (dx / (dist + 5)) * blastStrength;
          p.vy += (dy / (dist + 5)) * blastStrength;
        }

        // 3. Mouse interaction (fluid swirl + velocity drag + soft nudge)
        let excitation = 0;
        if (mx !== null && my !== null) {
          const dx = p.x - mx;
          const dy = p.y - my;
          const dist = Math.sqrt(dx * dx + dy * dy);
          
          // Exponential decay force (NO cutoff radius = NO visible circle boundaries!)
          const force = Math.exp(-dist / 80);
          excitation = force;
          
          // Perpendicular swirl vector (rotates particles smoothly, maintaining density)
          const swirlX = -dy / (dist + 8);
          const swirlY = dx / (dist + 8);
          
          p.vx += swirlX * force * 1.4;
          p.vy += swirlY * force * 1.4;

          // Velocity drag (sweeps particles along with mouse motion)
          p.vx += velX * force * 0.22;
          p.vy += velY * force * 0.22;

          // Extremely soft repulsion nudge (prevents hollow circle)
          p.vx += (dx / (dist + 8)) * force * 0.5;
          p.vy += (dy / (dist + 8)) * force * 0.5;
        }

        p.vx *= 0.91; // Smooth gliding drag
        p.vy *= 0.91;
        p.x += p.vx;
        p.y += p.vy;

        // 4. Pulsing and scaling of particle radius (scaled by noise and z-depth)
        const localScale = (1.0 + (noise1 + noise4 + waveX) * 3.5) * zScale;
        // Make points/circles dynamically grow/shrink with localScale (radius from 0.35px to 2.2px)
        const currentRadius = Math.max(0.35, p.baseRadius * localScale * 0.75);

        // 5. Shake offset (vibration/excitation near mouse)
        const shakeX = Math.sin(t * 50 + p.rand * 100) * excitation * 2.2;
        const shakeY = Math.cos(t * 50 + p.rand * 100) * excitation * 2.2;

        // Draw point/circle
        ctx.save();
        ctx.translate(p.x + shakeX, p.y + shakeY);
        
        const isDark = themeRef.current === 'dark';
        const particleColor = isDark
          ? (p.rand < 0.90 ? '#C084FC' : '#38BDF8') // Exactly 90% purple, 10% sky blue
          : (p.rand < 0.72 ? '#0F172A' : p.rand < 0.92 ? '#0EA5E9' : '#F97316');

        // Depth opacity: particles at the back are translucent (fog effect), front are bright
        const zOpacity = 0.2 + 0.8 * (1 - (zRot + 1) / 2);

        ctx.fillStyle = particleColor;
        ctx.globalAlpha = zOpacity;

        ctx.beginPath();
        ctx.arc(0, 0, currentRadius, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.restore();
      }

      animationFrameId = requestAnimationFrame(loop);
    };

    loop();

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('mousemove', handleMouseMove);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  useEffect(() => {
    const onMove = (e: MouseEvent) => { mousePos.current = { x: e.clientX, y: e.clientY }; };
    window.addEventListener('mousemove', onMove);
    const tick = () => {
      const gp = glowPos.current, mp = mousePos.current;
      gp.x += (mp.x - gp.x) * 0.1;
      gp.y += (mp.y - gp.y) * 0.1;
      if (glowRef.current) glowRef.current.style.transform = `translate(${gp.x - 120}px, ${gp.y - 120}px)`;
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => { window.removeEventListener('mousemove', onMove); cancelAnimationFrame(rafRef.current); };
  }, []);

  // ── assembly animation ──
  const [animKey, setAnimKey]     = useState(0);
  const [igniting, setIgniting]   = useState(false);
  const [tags, setTags]           = useState<Set<string>>(new Set());
  const [count, setCount]         = useState(0);
  const [ready, setReady]         = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const reveal = useCallback(() => {
    setReady(true); setIgniting(true);
    setTimeout(() => setIgniting(false), 1200);
  }, []);

  useEffect(() => {
    if (phase !== 'login') return;
    const timeline = [
      { t: 1080, n: 1, tag: 't-rack' },
      { t: 1560, n: 2, tag: 't-housing' },
      { t: 1950, n: 3, tag: 't-belt' },
      { t: 2300, n: 4, tag: 't-pinion' },
      { t: 2650, n: 5, tag: 't-motor' },
      { t: 3050, n: 6, tag: 't-ecu' },
      { t: 3400, n: 7, tag: 't-boot' },
      { t: 3800, n: 8, tag: 't-brackets' },
      { t: 4150, n: 9, tag: 't-rods' },
      { t: 4400, n: 10 },
    ];
    timeline.forEach(s => {
      timers.current.push(setTimeout(() => {
        setCount(s.n);
        if (s.tag) setTags(prev => new Set([...prev, s.tag!]));
      }, s.t));
    });
    timers.current.push(setTimeout(reveal, 4600));
    return () => { timers.current.forEach(clearTimeout); timers.current = []; };
  }, [animKey, phase, reveal]);

  const replay = () => {
    timers.current.forEach(clearTimeout); timers.current = [];
    setIgniting(false);
    setTags(new Set()); setCount(0); setReady(false);
    setMsg(''); setUserErr(false); setPassErr(false);
    setSsoEmail(''); setActiveTab('password');
    setAnimKey(k => k + 1);
  };

  // ── auth form ──
  const [isExiting, setIsExiting]     = useState(false);
  const [activeTab, setActiveTab]     = useState<'password' | 'sso'>('password');
  const [user, setUser]               = useState('');
  const [pass, setPass]               = useState('');
  const [ssoEmail, setSsoEmail]       = useState('');
  const [msg, setMsg]                 = useState('');
  const [userErr, setUserErr]         = useState(false);
  const [passErr, setPassErr]         = useState(false);

  const handleSubmit = () => {
    const ue = !user.trim(), pe = !pass.trim();
    setUserErr(ue); setPassErr(pe);
    if (ue || pe) { setMsg('Ingresa usuario y contraseña para continuar.'); return; }
    if (user.trim() === AUTH_USER && pass === AUTH_PASS) {
      setMsg('');
      localStorage.setItem(SESSION_KEY, '1');
      setIsExiting(true);
      setTimeout(onLogin, 560);
    } else {
      setMsg('Credenciales incorrectas. Intenta de nuevo.');
      setUserErr(true); setPassErr(true);
    }
  };

  const clearField = (f: 'u' | 'p') => {
    setMsg('');
    if (f === 'u') setUserErr(false); else setPassErr(false);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') handleSubmit(); };

  const loginClass = [
    'nhc-eps-login', 'anim',
    igniting  ? 'igniting'  : '',
    isExiting ? 'exiting'   : '',
  ].filter(Boolean).join(' ');

  // ── "Get Started" ──
  const handleStart = () => setPhase('login');

  return (
    <div
      className={`nhc-intro${isExiting ? ' exiting' : ''} ${theme === 'dark' ? 'dark' : ''}`}
      style={{ backgroundColor: theme === 'dark' ? '#000000' : '#ffffff' }}
    >
      {/* Branded Nexteer Automotive logo in top-left corner */}
      <div className="fixed top-8 left-8 z-50 select-none opacity-80 pointer-events-none">
        <svg viewBox="0 0 140 42" className="w-22 h-auto" fill="currentColor">
          <g transform="skewX(-16)" fill="#E11A24">
            <text
              x="10"
              y="24"
              fontSize="22"
              fontWeight="900"
              fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
              letterSpacing="-1.2px"
            >
              nexteer
            </text>
            <path
              d="M 51 23 C 58 11, 74 10, 85 20"
              fill="none"
              stroke="#E11A24"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
          <text
            x="68"
            y="36"
            textAnchor="middle"
            fill="#E11A24"
            fontSize="5.2"
            fontWeight="800"
            fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
            letterSpacing="4.2px"
          >
            AUTOMOTIVE
          </text>
        </svg>
      </div>

      {/* Theme Toggler Button in Top Right */}
      {phase === 'intro' && (
        <button
          onClick={toggleTheme}
          className="fixed top-8 right-8 z-50 p-3 rounded-full border transition-all active:scale-95 cursor-pointer shadow-xs"
          style={{
            background: theme === 'dark' ? '#111827' : '#ffffff',
            borderColor: theme === 'dark' ? '#334155' : '#e2e8f0',
            color: theme === 'dark' ? '#f59e0b' : '#64748b'
          }}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      )}

      {/* Interactive Google Antigravity-style Particle Field */}
      <motion.div
        className="absolute inset-0 pointer-events-none overflow-hidden z-0"
        aria-hidden="true"
        animate={{ opacity: phase === 'login' ? 0 : 1 }}
        transition={{ duration: 0.7, delay: phase === 'login' ? 0.15 : 0 }}
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full"
        />
      </motion.div>



      {/* ── TITLE — GPU-only animation: only x / y / scale ── */}
      <motion.div
        ref={brandRef}
        style={{ position: 'fixed', top: 0, left: 0, zIndex: 10, transformOrigin: 'top left' }}
        animate={{
          x: phase === 'intro' ? brandCenter.x : 36,
          y: phase === 'intro' ? brandCenter.y : 76,
          scale: phase === 'intro' ? 1 : 0.38,
          opacity: 1,
        }}
        initial={{ x: 0, y: 0, scale: 1, opacity: 0 }}
        transition={phase === 'login'
          ? { type: 'spring', stiffness: 220, damping: 30, mass: 0.8 }
          : {
              x: { duration: 0 },
              y: { duration: 0 },
              scale: { duration: 0 },
              opacity: { duration: 0.8, ease: [0.2, 0.85, 0.25, 1], delay: 0.2 },
            }
        }
      >
        <div 
          className="intro-badge" 
          style={{ 
            marginBottom: 16,
            background: theme === 'dark' ? '#111827' : '#ffffff',
            borderColor: theme === 'dark' ? '#334155' : '#e2e8f0',
            color: theme === 'dark' ? '#e2e8f0' : '#374151'
          }}
        >
          Manufacturing Platform · v2.0
        </div>
        <h1 className="intro-title-main" style={{ color: theme === 'dark' ? '#ffffff' : '#111827' }}>
          NexTrace
        </h1>
        <p className="intro-title-sub" style={{ color: theme === 'dark' ? 'rgba(225, 26, 36, 0.7)' : '#6b7280' }}>
          Hierarchy Configurator
        </p>
      </motion.div>

      {/* ── INTRO: description + button ── */}
      <AnimatePresence>
        {phase === 'intro' && (
          <motion.div
            key="intro-cta"
            style={{ position: 'fixed', zIndex: 10, textAlign: 'center', top: '50%', left: '50%', x: '-50%' }}
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 100 }}
            exit={{ opacity: 0, y: 80, transition: { duration: 0.25 } }}
            transition={{ duration: 0.8, ease: [0.2, 0.85, 0.25, 1], delay: 0.2 }}
          >
            <p className="intro-desc" style={{ color: theme === 'dark' ? '#94a3b8' : '#6b7280', marginBottom: 40 }}>
              This app helps you to configure a new machine
            </p>
            <button 
              className="intro-btn" 
              onClick={handleStart}
              style={{
                background: theme === 'dark' ? '#ffffff' : '#111827',
                color: theme === 'dark' ? '#000000' : '#ffffff',
                boxShadow: theme === 'dark' ? '0 4px 20px -2px rgba(255,255,255,0.1)' : '0 4px 20px -2px rgba(17,24,39,0.28)'
              }}
            >
              Get started <ArrowRight size={15} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── LOGIN phase ── */}
      <AnimatePresence>
        {phase === 'login' && (
          <motion.div
            key="login-shell"
            className={loginClass}
            style={{ position: 'fixed', inset: 0, background: 'transparent', color: '#14181f', zIndex: 5 }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3 }}
          >
            {/* grid blueprint background */}
            <div className="eps-grid" />

            {/* corner decorations */}
            <span className="eps-corner tl" /><span className="eps-corner tr" />
            <span className="eps-corner bl" /><span className="eps-corner br" />

            <div className="eps-stage">
              {/* header row — hidden; title is handled by the floating motion.div above */}
              <header style={{ visibility: 'hidden', padding: '30px 40px 0' }}>
                <div className="eps-title">NexTrace Hierarchy Configurator</div>
                <div className="eps-ref">Ref NHC-2.0<br />Vista de montaje</div>
              </header>

              {/* body */}
              <div className="eps-body">

                {/* LEFT — form */}
                <div className="eps-left">
                  <motion.div
                    className="eps-dock"
                    initial={{ opacity: 0, y: 40 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.2, ease: [0.2, 0.85, 0.25, 1] }}
                  >
                    <WorkflowMiniAnim animKey={animKey} />

                    <h1 className="login-welcome" style={{ color: theme === 'dark' ? '#475569' : undefined }}>Welcome</h1>
                    <p className="login-subtitle" style={{ color: theme === 'dark' ? '#94a3b8' : undefined }}>NexTrace Hierarchy Configurator</p>
                    <div className="login-divider" />

                    <div className="login-tabs">
                      <button
                        className={`login-tab${activeTab === 'password' ? ' active' : ''}`}
                        onClick={() => { setActiveTab('password'); setMsg(''); }}
                      >
                        <User size={12} />Usuario
                      </button>
                      <button
                        className={`login-tab${activeTab === 'sso' ? ' active' : ''}`}
                        onClick={() => { setActiveTab('sso'); setMsg(''); }}
                      >
                        <Shield size={12} />SSO
                      </button>
                    </div>

                    {activeTab === 'password' && (
                      <>
                        <div className={`eps-field${userErr ? ' err' : ''}`}>
                          <label htmlFor="nhc-user">Usuario</label>
                          <input id="nhc-user" type="text" autoComplete="username"
                            placeholder="tu.usuario" value={user}
                            onChange={e => { setUser(e.target.value); clearField('u'); }}
                            onKeyDown={onKey} />
                        </div>
                        <div className={`eps-field${passErr ? ' err' : ''}`}>
                          <label htmlFor="nhc-pass">Contraseña</label>
                          <input id="nhc-pass" type="password" autoComplete="current-password"
                            placeholder="••••••••" value={pass}
                            onChange={e => { setPass(e.target.value); clearField('p'); }}
                            onKeyDown={onKey} />
                        </div>
                      </>
                    )}

                    {activeTab === 'sso' && (
                      <div className="eps-field">
                        <label htmlFor="nhc-sso">Correo corporativo</label>
                        <input id="nhc-sso" type="email" autoComplete="email"
                          placeholder="nombre@nexteer.com" value={ssoEmail}
                          onChange={e => setSsoEmail(e.target.value)} />
                      </div>
                    )}

                    <p className="eps-msg">{msg}</p>
                    <button className="eps-btn" onClick={handleSubmit}>
                      {activeTab === 'password' ? 'Iniciar sesión' : 'Continuar con SSO'}
                      <ArrowRight size={16} />
                    </button>

                    <div className="eps-foot"><span>NHC v2.0 · Nexteer Automotive</span></div>
                  </motion.div>
                </div>

                {/* RIGHT — EPS assembly */}
                <motion.div
                  className="eps-right"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.6, delay: 0.45 }}
                >
                  <div className="eps-rigwrap">
                    <div className="eps-readout">
                      {ready
                        ? <span className="eps-count">SISTEMA CALIBRADO · LISTO</span>
                        : <>ENSAMBLANDO <span className="eps-count">{count}/10</span></>
                      }
                    </div>

                    <div className={`eps-tag r${tags.has('t-rack')     ? ' on' : ''}`} style={{ left: '15%', top: '60%' }}>
                      <span className="eps-code">01</span><span className="eps-dot" />Barra cremallera <span className="eps-en">/ rack</span>
                    </div>
                    <div className={`eps-tag l${tags.has('t-housing')  ? ' on' : ''}`} style={{ left: '38%', top: '54%' }}>
                      <span className="eps-code">02</span><span className="eps-dot" />Carcasa fundida <span className="eps-en">/ housing</span>
                    </div>
                    <div className={`eps-tag r${tags.has('t-belt')     ? ' on' : ''} hide-sm`} style={{ left: '54%', top: '62%' }}>
                      <span className="eps-code">03</span><span className="eps-dot" />Husillo de bolas + correa
                    </div>
                    <div className={`eps-tag l${tags.has('t-pinion')   ? ' on' : ''}`} style={{ left: '50%', top: '40%' }}>
                      <span className="eps-code">04</span><span className="eps-dot" />Piñón + sensor de par
                    </div>
                    <div className={`eps-tag l${tags.has('t-motor')    ? ' on' : ''}`} style={{ left: '66%', top: '20%' }}>
                      <span className="eps-code">05</span><span className="eps-dot" />Motor eléctrico <span className="eps-en">/ assist</span>
                    </div>
                    <div className={`eps-tag r${tags.has('t-ecu')      ? ' on' : ''} hide-sm`} style={{ left: '30%', top: '70%' }}>
                      <span className="eps-code">06</span><span className="eps-dot" />Unidad de control <span className="eps-en">/ ECU</span>
                    </div>
                    <div className={`eps-tag r${tags.has('t-boot')     ? ' on' : ''} hide-sm`} style={{ left: '20%', top: '72%' }}>
                      <span className="eps-code">07</span><span className="eps-dot" />Fuelles <span className="eps-en">/ bellows</span>
                    </div>
                    <div className={`eps-tag r${tags.has('t-brackets') ? ' on' : ''} hide-sm`} style={{ left: '42%', top: '78%' }}>
                      <span className="eps-code">08</span><span className="eps-dot" />Soportes de anclaje
                    </div>
                    <div className={`eps-tag l${tags.has('t-rods')     ? ' on' : ''}`} style={{ right: '5%', top: '14%' }}>
                      <span className="eps-code">09</span><span className="eps-dot" />Bieletas + rótulas
                    </div>

                    <svg key={animKey} id="rig" viewBox="0 0 1120 480" role="img" aria-label="Cremallera de dirección electroasistida">
                      <defs>
                        <linearGradient id="alu" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0" stopColor="#fdfdfe"/><stop offset=".12" stopColor="#e6eaed"/>
                          <stop offset=".32" stopColor="#c4cacf"/><stop offset=".54" stopColor="#a7aeb5"/>
                          <stop offset=".74" stopColor="#828a92"/><stop offset=".9" stopColor="#5b626a"/><stop offset="1" stopColor="#3e444b"/>
                        </linearGradient>
                        <linearGradient id="aluEdge" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0" stopColor="#eef1f3"/><stop offset=".4" stopColor="#b3bac1"/>
                          <stop offset=".72" stopColor="#787f87"/><stop offset="1" stopColor="#414750"/>
                        </linearGradient>
                        <linearGradient id="chrome" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0" stopColor="#ffffff"/><stop offset=".14" stopColor="#eef1f3"/>
                          <stop offset=".33" stopColor="#cbd1d6"/><stop offset=".47" stopColor="#aab1b8"/>
                          <stop offset=".57" stopColor="#c9cfd4"/><stop offset=".72" stopColor="#8b929a"/>
                          <stop offset=".88" stopColor="#5f666e"/><stop offset="1" stopColor="#3c424a"/>
                        </linearGradient>
                        <linearGradient id="blk" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0" stopColor="#5a5f66"/><stop offset=".3" stopColor="#33373c"/>
                          <stop offset=".62" stopColor="#191c20"/><stop offset="1" stopColor="#0a0b0d"/>
                        </linearGradient>
                        <linearGradient id="boot" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0" stopColor="#565b61"/><stop offset=".22" stopColor="#2e3237"/>
                          <stop offset=".6" stopColor="#16181c"/><stop offset="1" stopColor="#0a0b0d"/>
                        </linearGradient>
                        <radialGradient id="ball" cx=".35" cy=".3" r=".85">
                          <stop offset="0" stopColor="#f4f6f8"/><stop offset=".5" stopColor="#a7aeb5"/><stop offset="1" stopColor="#333840"/>
                        </radialGradient>
                        <linearGradient id="igniteG" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0" stopColor="#0284C700"/><stop offset=".5" stopColor="#0284C7"/><stop offset="1" stopColor="#0284C700"/>
                        </linearGradient>
                        <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="8"/></filter>
                      </defs>

                      <ellipse cx="560" cy="430" rx="380" ry="16" fill="#14181f" opacity=".08" filter="url(#soft)"/>

                      <g transform="rotate(-13 560 240)">
                        <g id="g-rack">
                          <rect x="150" y="230" width="810" height="13" rx="6.5" fill="url(#alu)"/>
                          <rect x="150" y="231" width="810" height="2.5" rx="1.2" fill="#ffffff" opacity=".55"/>
                          <path d="M418 224 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 L642 234 L418 234 Z" fill="url(#aluEdge)" stroke="#6d747c" strokeWidth="1" strokeLinejoin="round"/>
                          <path d="M418 224 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 L642 234 L418 234 Z" fill="none" stroke="#ffffff" strokeWidth=".6" opacity=".4"/>
                        </g>
                        <g id="g-housing">
                          <path d="M406 214 h248 a16 16 0 0 1 16 16 v8 a16 16 0 0 1 -16 16 h-92 l-14 14 h-46 l-14 -14 h-72 a16 16 0 0 1 -16 -16 v-8 a16 16 0 0 1 16 -16 Z" fill="url(#aluEdge)"/>
                          <ellipse cx="406" cy="234" rx="11" ry="24" fill="#ccd2d8"/>
                          <ellipse cx="670" cy="234" rx="11" ry="22" fill="#6b727a"/>
                          <rect x="410" y="218" width="256" height="4" rx="2" fill="#fff" opacity=".5"/>
                          <text x="512" y="252" fontFamily="monospace" fontSize="8" fill="#aeb6bf" letterSpacing="1" opacity=".8">38380309</text>
                          <circle cx="640" cy="236" r="3" fill="#5b626a"/>
                        </g>
                        <g id="g-belt">
                          <circle cx="676" cy="236" r="34" fill="url(#aluEdge)"/>
                          <circle cx="676" cy="236" r="34" fill="none" stroke="#5b626a" strokeWidth="1.5"/>
                          <circle cx="676" cy="236" r="21" fill="#3a3f46"/>
                          <circle cx="676" cy="236" r="21" fill="none" stroke="#0e1013" strokeWidth="1.5" strokeDasharray="3 3"/>
                          <circle cx="676" cy="236" r="8" fill="#c3cad1"/>
                          <circle cx="676" cy="209" r="3.5" fill="#eef1f3"/><circle cx="703" cy="236" r="3.5" fill="#eef1f3"/>
                          <circle cx="676" cy="263" r="3.5" fill="#eef1f3"/><circle cx="649" cy="236" r="3.5" fill="#eef1f3"/>
                        </g>
                        <g id="g-pinion">
                          <rect x="618" y="200" width="34" height="26" rx="7" fill="url(#aluEdge)"/>
                          <rect x="627" y="172" width="16" height="32" rx="5" fill="url(#alu)"/>
                          <circle cx="635" cy="170" r="9" fill="url(#aluEdge)"/><circle cx="635" cy="170" r="3.5" fill="#12151a"/>
                          <rect x="618" y="212" width="34" height="6" fill="#0284C7" opacity=".75"/>
                        </g>
                        <g id="g-motor">
                          <rect x="642" y="150" width="196" height="62" rx="31" fill="url(#chrome)"/>
                          <ellipse cx="838" cy="181" rx="12" ry="31" fill="#c9cfd4"/>
                          <rect x="646" y="156" width="188" height="5" rx="2.5" fill="#ffffff" opacity=".6"/>
                          <rect x="646" y="192" width="188" height="4" rx="2" fill="#ffffff" opacity=".14"/>
                          <rect x="690" y="150" width="4" height="62" fill="#00000018"/><rect x="800" y="150" width="4" height="62" fill="#00000018"/>
                          <path d="M660 150 h-6 a26 26 0 0 0 -26 26 v10 a26 26 0 0 0 26 26 h6 Z" fill="url(#blk)"/>
                          <ellipse cx="642" cy="181" rx="11" ry="31" fill="#1b1e22"/>
                          <rect x="612" y="176" width="22" height="20" rx="4" fill="#2a2d31"/>
                          <rect x="606" y="181" width="10" height="10" rx="2" fill="#3a3f46"/>
                          <path d="M614 192 C 596 214, 588 232, 574 250" fill="none" stroke="#0c0d0f" strokeWidth="4" strokeLinecap="round"/>
                          <path d="M700 210 l-14 22 h40 l-10 -22 Z" fill="url(#aluEdge)"/>
                        </g>
                        <g id="g-ecu">
                          <path d="M486 250 h96 a6 6 0 0 1 6 6 v20 a6 6 0 0 1 -6 6 h-96 a6 6 0 0 1 -6 -6 v-20 a6 6 0 0 1 6 -6 Z" fill="url(#blk)"/>
                          <rect x="482" y="252" width="104" height="5" rx="2.5" fill="#4a4f57"/>
                          <rect x="492" y="264" width="70" height="3" rx="1.5" fill="#0284C7" opacity=".85"/>
                          <rect x="492" y="271" width="46" height="3" rx="1.5" fill="#8b939c"/>
                          <circle cx="576" cy="272" r="4" fill="#2a2d31"/>
                        </g>
                        <g id="g-bootL">
                          <g fill="url(#boot)">
                            <ellipse cx="322" cy="236" rx="10" ry="19"/><ellipse cx="338" cy="236" rx="10" ry="22"/>
                            <ellipse cx="354" cy="236" rx="10" ry="25"/><ellipse cx="370" cy="236" rx="10" ry="27"/>
                            <ellipse cx="386" cy="236" rx="10" ry="28"/><ellipse cx="402" cy="236" rx="10" ry="27"/>
                          </g>
                          <g fill="none" stroke="#5a5f66" strokeWidth=".8" opacity=".5"><path d="M338 216 v40"/><path d="M370 213 v46"/><path d="M402 213 v46"/></g>
                        </g>
                        <g id="g-bootR">
                          <g fill="url(#boot)">
                            <ellipse cx="704" cy="236" rx="10" ry="27"/><ellipse cx="720" cy="236" rx="10" ry="28"/>
                            <ellipse cx="736" cy="236" rx="10" ry="27"/><ellipse cx="752" cy="236" rx="10" ry="25"/>
                            <ellipse cx="768" cy="236" rx="10" ry="22"/><ellipse cx="784" cy="236" rx="10" ry="19"/>
                          </g>
                          <g fill="none" stroke="#5a5f66" strokeWidth=".8" opacity=".5"><path d="M720 213 v46"/><path d="M752 214 v44"/><path d="M784 218 v36"/></g>
                        </g>
                        <g id="g-brackets">
                          <g><circle cx="455" cy="266" r="20" fill="url(#aluEdge)"/><circle cx="455" cy="266" r="9" fill="#e9edf0"/><circle cx="455" cy="266" r="9" fill="none" stroke="#5b626a" strokeWidth="2"/></g>
                          <g><circle cx="618" cy="214" r="17" fill="url(#aluEdge)"/><circle cx="618" cy="214" r="7.5" fill="#e9edf0"/><circle cx="618" cy="214" r="7.5" fill="none" stroke="#5b626a" strokeWidth="2"/></g>
                        </g>
                        <g id="g-rodL">
                          <rect x="252" y="231" width="78" height="10" rx="5" fill="url(#alu)"/>
                          <g stroke="#3a3f46" strokeWidth="1" opacity=".55"><path d="M300 231 v10"/><path d="M306 231 v10"/><path d="M312 231 v10"/><path d="M318 231 v10"/></g>
                          <rect x="232" y="228" width="22" height="16" rx="2" fill="url(#aluEdge)"/>
                          <rect x="232" y="233" width="22" height="2" fill="#2a2d31" opacity=".4"/>
                          <rect x="150" y="232" width="86" height="9" rx="4.5" fill="url(#alu)"/>
                          <g transform="translate(150,236)">
                            <path d="M0 -5 l-24 16 l-10 -14 l22 -12 Z" fill="url(#aluEdge)"/>
                            <ellipse cx="-40" cy="26" rx="22" ry="20" fill="url(#aluEdge)"/>
                            <ellipse cx="-40" cy="26" rx="22" ry="20" fill="none" stroke="#5b626a" strokeWidth="1.5"/>
                            <ellipse cx="-40" cy="26" rx="12" ry="11" fill="#2c3037"/>
                            <ellipse cx="-40" cy="26" rx="6" ry="5.5" fill="url(#ball)"/>
                          </g>
                        </g>
                        <g id="g-rodR">
                          <rect x="790" y="231" width="78" height="10" rx="5" fill="url(#alu)"/>
                          <g stroke="#3a3f46" strokeWidth="1" opacity=".55"><path d="M802 231 v10"/><path d="M808 231 v10"/><path d="M814 231 v10"/><path d="M820 231 v10"/></g>
                          <rect x="866" y="228" width="22" height="16" rx="2" fill="url(#aluEdge)"/>
                          <rect x="866" y="233" width="22" height="2" fill="#2a2d31" opacity=".4"/>
                          <rect x="884" y="232" width="86" height="9" rx="4.5" fill="url(#alu)"/>
                          <g transform="translate(970,236)">
                            <path d="M0 -5 l24 16 l10 -14 l-22 -12 Z" fill="url(#aluEdge)"/>
                            <ellipse cx="40" cy="26" rx="22" ry="20" fill="url(#aluEdge)"/>
                            <ellipse cx="40" cy="26" rx="22" ry="20" fill="none" stroke="#5b626a" strokeWidth="1.5"/>
                            <ellipse cx="40" cy="26" rx="12" ry="11" fill="#2c3037"/>
                            <ellipse cx="40" cy="26" rx="6" ry="5.5" fill="url(#ball)"/>
                          </g>
                        </g>
                        <rect id="ignite" x="380" y="140" width="130" height="170" fill="url(#igniteG)" opacity="0"/>
                      </g>
                    </svg>
                  </div>
                </motion.div>
              </div>

              {/* footer */}
              <footer>
                <span>Secuencia de montaje</span>
                <button className="eps-replay" onClick={replay}>Repetir</button>
              </footer>
            </div>
          </motion.div>
        )}
      </AnimatePresence>


    </div>
  );
}
