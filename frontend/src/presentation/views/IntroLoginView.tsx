import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, Layers, MapPin, Wrench, Database, Sun, Moon } from 'lucide-react';
import { BrowserAuthError } from '@azure/msal-browser';
import LoginCard from '../components/LoginCard';
import { useAuth } from '../context/AuthContext';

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
  // ── theme support — intro/login screens always default to light mode, independent of the app's global theme ──
  const [introLight, setIntroLight] = useState(true);
  const themeRef = useRef(introLight);

  useEffect(() => {
    themeRef.current = introLight;
  }, [introLight]);

  // Apply dark class only while on this screen; remove it on unmount (main app is always light)
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', !introLight);
    return () => { root.classList.remove('dark'); };
  }, [introLight]);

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
        
        const isDark = !themeRef.current;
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

  // ── assembly animation (3D viewer remount key) ──
  const [animKey, setAnimKey] = useState(0);
  const [loginLight, setLoginLight] = useState(true);

  const replay = () => {
    setMsg('');
    setAnimKey(k => k + 1);
  };

  // ── auth ──
  const { login } = useAuth();
  const [isExiting, setIsExiting]     = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [msg, setMsg]                 = useState('');

  const handleMicrosoftSignIn = async () => {
    setIsSigningIn(true);
    setMsg('');
    try {
      await login();
      setIsExiting(true);
      setTimeout(onLogin, 560);
    } catch (err) {
      console.error('[MSAL login error]', err);
      setIsSigningIn(false);
      if (err instanceof BrowserAuthError && err.errorCode === 'user_cancelled') {
        setMsg('Inicio de sesión cancelado.');
      } else {
        setMsg('No se pudo iniciar sesión con Microsoft Entra ID. Intenta de nuevo.');
      }
    }
  };

  const loginClass = [
    'nhc-eps-login', 'anim',
    isExiting ? 'exiting' : '',
    loginLight ? 'light' : '',
  ].filter(Boolean).join(' ');

  // ── "Get Started" ──
  const handleStart = () => setPhase('login');

  return (
    <div
      className={`nhc-intro${isExiting ? ' exiting' : ''} ${!introLight && phase !== 'login' ? 'dark' : ''}`}
      style={{ backgroundColor: phase === 'login' ? (loginLight ? '#ffffff' : '#17191d') : (introLight ? '#ffffff' : '#000000') }}
    >

      {/* Theme Toggler Button in Top Right */}
      {phase === 'intro' && (
        <button
          onClick={() => setIntroLight(v => !v)}
          className="fixed top-8 right-8 z-50 p-3 rounded-full border transition-all active:scale-95 cursor-pointer shadow-xs"
          style={{
            background: introLight ? '#ffffff' : '#111827',
            borderColor: introLight ? '#e2e8f0' : '#334155',
            color: introLight ? '#64748b' : '#f59e0b'
          }}
          title={introLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
        >
          {introLight ? <Moon size={16} /> : <Sun size={16} />}
        </button>
      )}

      {/* Login background toggle (dark / white grid) */}
      {phase === 'login' && (
        <button
          onClick={() => setLoginLight(v => !v)}
          className="fixed top-8 right-8 z-50 p-3 rounded-full border transition-all active:scale-95 cursor-pointer shadow-xs"
          style={{
            background: loginLight ? '#ffffff' : '#111827',
            borderColor: loginLight ? '#e2e8f0' : '#334155',
            color: loginLight ? '#64748b' : '#f59e0b'
          }}
          title={loginLight ? 'Dark background' : 'Light background'}
        >
          {loginLight ? <Moon size={16} /> : <Sun size={16} />}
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
            background: !introLight && phase !== 'login' ? '#111827' : '#ffffff',
            borderColor: !introLight && phase !== 'login' ? '#334155' : '#e2e8f0',
            color: !introLight && phase !== 'login' ? '#e2e8f0' : '#374151'
          }}
        >
          Manufacturing Platform · v2.0
        </div>
        <h1 className="intro-title-main" style={{ color: !introLight && phase !== 'login' ? '#ffffff' : '#111827' }}>
          NexTrace
        </h1>
        <p className="intro-title-sub" style={{ color: '#B5B5B5' }}>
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
            <p className="intro-desc" style={{ color: introLight ? '#6b7280' : '#94a3b8', marginBottom: 40 }}>
              Genealogy and hierarchy management for NexTrace
            </p>
            <button
              className="intro-btn"
              onClick={handleStart}
              style={{
                background: introLight ? '#111827' : '#ffffff',
                color: introLight ? '#ffffff' : '#000000',
                boxShadow: introLight ? '0 4px 20px -2px rgba(17,24,39,0.28)' : '0 4px 20px -2px rgba(255,255,255,0.1)'
              }}
            >
              Get started <ArrowRight size={15} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Nexteer brand logo — bottom center, intro phase only ── */}
      <AnimatePresence>
        {phase === 'intro' && (
          <motion.img
            key="intro-logo"
            src="/logo.png"
            alt="Nexteer Automotive"
            className="intro-brand-logo"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
            transition={{ duration: 0.8, delay: 0.5 }}
          />
        )}
      </AnimatePresence>

      {/* ── LOGIN phase ── */}
      <AnimatePresence>
        {phase === 'login' && (
          <motion.div
            key="login-shell"
            className={loginClass}
            style={{ position: 'fixed', inset: 0, background: 'transparent', color: loginLight ? '#14181f' : '#e6e7e3', zIndex: 5 }}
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
                <div className="eps-ref">Ref NHC-2.0<br />Assembly view</div>
              </header>

              {/* body */}
              <div className="eps-body">

                {/* LEFT — form */}
                <div className="eps-left">
                  <div className="eps-glow" aria-hidden="true" />
                  <div className="relative z-[1] flex flex-col items-center w-full">
                  <motion.div
                    className="eps-dock"
                    initial={{ opacity: 0, y: 40 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.2, ease: [0.2, 0.85, 0.25, 1] }}
                  >
                    <WorkflowMiniAnim animKey={animKey} />

                    <LoginCard
                      onSignIn={handleMicrosoftSignIn}
                      isSigningIn={isSigningIn}
                      error={msg}
                    />
                  </motion.div>
                  </div>
                </div>

                {/* RIGHT — EPS assembly */}
                <motion.div
                  className="eps-right"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.6, delay: 0.45 }}
                >
                  <div className="eps-rigwrap eps-rig-frame-wrap">
                    <iframe
                      key={animKey}
                      src="/eps_sbw_despiece.html"
                      title="Steer-by-wire steering rack — 3D assembly and disassembly"
                      className="eps-rig-frame"
                    />
                  </div>
                </motion.div>

              </div>

              {/* footer */}
              <footer>
                <span>Assembly sequence</span>
                <button className="eps-replay" onClick={replay}>Replay</button>
              </footer>
            </div>
          </motion.div>
        )}
      </AnimatePresence>


    </div>
  );
}
