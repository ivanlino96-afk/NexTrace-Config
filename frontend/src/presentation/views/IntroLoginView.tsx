import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { ArrowRight, RotateCcw, Sun, Moon } from 'lucide-react';
import { BrowserAuthError } from '@azure/msal-browser';
import LoginCard from '../components/LoginCard';
import { useAuth } from '../context/AuthContext';

const HANDOFF_EASE = [0.22, 1, 0.36, 1] as const;
const HANDOFF_DURATION = 0.46;
const ASSEMBLY_DURATION_MS = 1800;

const POSITIONS = ['Assembled', 'Motor', 'Exploded'] as const;

interface AssemblyStatus {
  step: number;
  total: number;
  name: string;
  position: typeof POSITIONS[number] | null;
}

interface Props {
  onLogin: () => void;
}

export default function IntroLoginView({ onLogin }: Props) {
  // ── theme support — intro/login screens always default to light mode, independent of the app's global theme ──
  const [isLight, setIsLight] = useState(true);
  const [phase, setPhase] = useState<'intro' | 'login'>('intro');
  const [loginEntered, setLoginEntered] = useState(false);
  const reducesMotion = Boolean(useReducedMotion());
  const isIntro = phase === 'intro';
  const handoff = { duration: reducesMotion ? 0 : HANDOFF_DURATION, ease: HANDOFF_EASE };
  const introExit = { duration: reducesMotion ? 0 : 0.24, ease: HANDOFF_EASE };
  const loginReady = loginEntered || reducesMotion;
  const assembling = !isIntro && !loginReady;
  const reveal = assembling
    ? { delay: ASSEMBLY_DURATION_MS * 0.68 / 1000, duration: ASSEMBLY_DURATION_MS * 0.32 / 1000, ease: HANDOFF_EASE }
    : handoff;
  const panelReveal = { initial: false, animate: { opacity: isIntro ? 0 : 1 }, transition: reveal } as const;
  const loginDockRef = useRef<HTMLDivElement>(null);
  const steeringFrameRef = useRef<HTMLIFrameElement>(null);
  const steeringStartRef = useRef<number | null>(null);

  // Apply dark class only while on this screen; remove it on unmount (main app is always light)
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', !isLight);
    return () => { root.classList.remove('dark'); };
  }, [isLight]);

  useEffect(() => {
    if (!isIntro && loginReady && document.activeElement === document.body) {
      loginDockRef.current?.focus({ preventScroll: true });
    }
  }, [isIntro, loginReady]);

  // ── brand title measurement (transform-only animation) ──
  const brandRef = useRef<HTMLDivElement>(null);
  const [brandCenter, setBrandCenter] = useState({ x: 0, y: 0 });

  useLayoutEffect(() => {
    const brand = brandRef.current;
    if (!isIntro || !brand) return;

    const centerBrand = () => setBrandCenter({
      x: Math.round((window.innerWidth - brand.offsetWidth) / 2),
      y: Math.round((window.innerHeight - brand.offsetHeight) / 2),
    });
    const observer = new ResizeObserver(centerBrand);
    observer.observe(brand);
    window.addEventListener('resize', centerBrand);
    centerBrand();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', centerBrand);
    };
  }, [isIntro]);

  // ── canvas interactive animation (Google Antigravity-style) ──
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouse = useRef<{ x: number | null; y: number | null }>({ x: null, y: null });
  const lastMouseActive = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!isIntro || reducesMotion || !canvas) return;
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
        
        const particleColor = p.rand < 0.90 ? '#C084FC' : '#38BDF8';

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
  }, [isIntro, reducesMotion]);

  // ── assembly animation (3D viewer remount key) ──
  const [animKey, setAnimKey] = useState(0);
  const [assembly, setAssembly] = useState<AssemblyStatus>({
    step: 0, total: 50, name: 'Complete assembly', position: 'Assembled',
  });

  useEffect(() => {
    const onStatus = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== steeringFrameRef.current?.contentWindow) return;
      if (event.data?.type === 'nextrace:steering-status') setAssembly(event.data.status);
    };
    window.addEventListener('message', onStatus);
    return () => window.removeEventListener('message', onStatus);
  }, []);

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
    'nhc-eps-login',
    isExiting ? 'exiting' : '',
    isLight ? 'light' : '',
  ].filter(Boolean).join(' ');

  const startSteering = () => {
    const startedAt = steeringStartRef.current;
    if (startedAt === null) return;
    const message = animKey === 0 && !reducesMotion
      ? { type: 'nextrace:assemble-steering', startedAt, duration: ASSEMBLY_DURATION_MS }
      : 'nextrace:play-steering';
    steeringFrameRef.current?.contentWindow?.postMessage(message, window.location.origin);
  };

  const handleStart = () => {
    if (steeringStartRef.current !== null) return;
    steeringStartRef.current = performance.timeOrigin + performance.now();
    setPhase('login');
    startSteering();
  };

  useLayoutEffect(() => {
    const frame = steeringFrameRef.current;
    if (!assembling || !frame) return;

    // Measure the existing dock so the transition ends at its responsive layout position.
    const bounds = frame.getBoundingClientRect();
    const x = (window.innerWidth - bounds.width) / 2 - bounds.left;
    const y = (window.innerHeight - bounds.height) / 2 - bounds.top;
    const scale = Math.max(1, Math.min(1.49, 0.85 * window.innerWidth / bounds.width, 1.21 * window.innerHeight / bounds.height));
    const center = `translate(${x}px, ${y}px) scale(${scale})`;
    const animation = frame.animate([
      { transform: center, offset: 0 },
      { transform: center, offset: 0.55, easing: 'ease-in-out' },
      { transform: 'translate(0, 0) scale(1)', opacity: 1, offset: 0.89 },
      { transform: 'none', opacity: 1, offset: 1 },
    ], { duration: ASSEMBLY_DURATION_MS });
    // A busy WebGL frame may defer the compositor's default start time.
    animation.startTime = steeringStartRef.current! - performance.timeOrigin;
    animation.onfinish = () => setLoginEntered(true);
    return () => animation.cancel();
  }, [assembling]);

  return (
    <motion.div
      className={`nhc-intro${isExiting ? ' exiting' : ''}${isLight ? '' : ' dark'}`}
      initial={false}
      animate={{ backgroundColor: isLight ? '#ffffff' : isIntro ? '#000000' : '#17191d' }}
      transition={handoff}
    >
      <button
        type="button"
        onClick={() => setIsLight(v => !v)}
        className={`fixed z-50 rounded-full border transition-colors active:scale-95 cursor-pointer shadow-xs ${isIntro ? 'top-8 right-8 p-3' : 'top-5 right-[6%] p-2 md:top-8 md:right-[3.66%] md:p-3'}`}
        style={{
          background: isLight ? '#ffffff' : '#111827',
          borderColor: isLight ? '#e2e8f0' : '#334155',
          color: isLight ? '#64748b' : '#f59e0b'
        }}
        aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
      >
        {isLight ? <Moon size={16} /> : <Sun size={16} />}
      </button>

      <AnimatePresence>
        {isIntro && !reducesMotion && (
          <motion.div
            key="intro-particles"
            className="absolute inset-0 pointer-events-none overflow-hidden z-0"
            aria-hidden="true"
            exit={{ opacity: 0 }}
            transition={handoff}
          >
            <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
          </motion.div>
        )}
      </AnimatePresence>
      {/* ── TITLE — GPU-only animation: only x / y / scale ── */}
      <motion.div
        ref={brandRef}
        aria-hidden={!isIntro}
        className="pointer-events-none"
        style={{ position: 'fixed', top: 0, left: 0, zIndex: 10, transformOrigin: 'top left' }}
        animate={{
          x: isIntro ? brandCenter.x : 36,
          y: isIntro ? brandCenter.y : 76,
          scale: isIntro ? 1 : 0.38,
          opacity: isIntro ? 1 : 0,
        }}
        initial={reducesMotion ? false : { opacity: 0 }}
        transition={!isIntro
          ? handoff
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
            background: isLight ? '#ffffff' : '#111827',
            borderColor: isLight ? '#e2e8f0' : '#334155',
            color: isLight ? '#374151' : '#e2e8f0'
          }}
        >
          Manufacturing Platform · v2.0
        </div>
        <h1 className="intro-title-main" style={{ color: isLight ? '#111827' : '#ffffff' }}>
          NexTrace
        </h1>
        <p className="intro-title-sub" style={{ color: '#B5B5B5' }}>
          Hierarchy Configurator
        </p>
      </motion.div>

      {/* ── INTRO: description + button ── */}
      <AnimatePresence>
        {isIntro && (
          <motion.div
            key="intro-cta"
            style={{ position: 'fixed', zIndex: 10, textAlign: 'center', top: '50%', left: '50%', x: '-50%' }}
            initial={reducesMotion ? false : { opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 100 }}
            exit={{ opacity: 0, y: 92, transition: introExit }}
            transition={{ duration: 0.8, ease: [0.2, 0.85, 0.25, 1], delay: 0.2 }}
          >
            <p className="intro-desc" style={{ color: isLight ? '#6b7280' : '#94a3b8', marginBottom: 40 }}>
              Genealogy and hierarchy management for NexTrace
            </p>
            <button
              className="intro-btn"
              onClick={handleStart}
              style={{
                background: isLight ? '#111827' : '#ffffff',
                color: isLight ? '#ffffff' : '#000000',
                boxShadow: isLight ? '0 4px 20px -2px rgba(17,24,39,0.28)' : '0 4px 20px -2px rgba(255,255,255,0.1)'
              }}
            >
              Get started <ArrowRight size={15} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Nexteer brand logo — bottom center, intro phase only ── */}
      <AnimatePresence>
        {isIntro && (
          <motion.img
            key="intro-logo"
            src="/logo.png"
            alt="Nexteer Automotive"
            className="intro-brand-logo"
            initial={reducesMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: introExit }}
            transition={{ duration: 0.8, delay: 0.5 }}
          />
        )}
      </AnimatePresence>

      <motion.div
        className={loginClass}
        inert={isIntro || assembling}
        aria-hidden={isIntro || assembling}
        style={{ position: 'fixed', inset: 0, background: 'transparent', color: isLight ? '#14181f' : '#e6e7e3', zIndex: 5 }}
        initial={false}
        animate={{ opacity: isIntro ? 0 : 1 }}
        transition={assembling ? { ...handoff, duration: 0.16 } : handoff}
      >
        <div className="grid h-full overflow-x-hidden overflow-y-auto md:grid-cols-[39%_61%] md:grid-rows-[minmax(480px,1fr)]">
          <motion.section
            className="relative isolate flex flex-col justify-between gap-6 bg-[linear-gradient(145deg,#0c2038_0%,#0b192c_65%,#0f2b46)] px-[9%] py-6 text-white md:px-[10%] md:pt-8"
            {...panelReveal}
          >
            <img
              src="/engineering-blueprint.svg"
              alt=""
              className="pointer-events-none absolute right-0 bottom-0 -z-10 h-[27%] w-full select-none object-contain object-right-bottom md:h-[39%]"
              style={{ maskImage: 'linear-gradient(transparent 16%, black 58%)' }}
            />
            <div className="flex items-center justify-between gap-2 max-md:pr-9">
              <div>
                <h1 className="text-[25px] leading-tight font-bold tracking-[-0.055em]">NexTrace</h1>
                <p className="text-xs text-[#b2c6dc]">Hierarchy Configurator</p>
              </div>
              <img src="/logo.png" alt="Nexteer Automotive" className="w-[clamp(76px,24vw,108px)] rounded-md bg-white p-1 md:hidden" />
            </div>
            <motion.div
              ref={loginDockRef}
              tabIndex={-1}
              className="w-full max-w-[440px] outline-none max-md:mx-auto max-md:py-5"
              initial={false}
              animate={{ y: isIntro && !reducesMotion ? 16 : 0 }}
              transition={reveal}
            >
              <LoginCard onSignIn={handleMicrosoftSignIn} isSigningIn={isSigningIn} error={msg} />
            </motion.div>
            <p className="text-[11px] text-[#afc0d5] max-md:hidden">Manufacturing Platform · v2.0</p>
          </motion.section>

          <section
            className="relative grid min-h-[410px] min-w-0 grid-rows-[auto_minmax(0,1fr)_auto_auto] px-[6%] pb-6 text-[#101b2d] max-md:pt-6 md:grid-rows-[auto_auto_minmax(0,1fr)_auto_auto] dark:text-slate-100"
            aria-label="Assembly view"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-15"
              style={{
                backgroundImage: 'linear-gradient(#617d9c 1px, transparent 1px), linear-gradient(90deg, #617d9c 1px, transparent 1px)',
                backgroundSize: '34px 34px',
                maskImage: 'radial-gradient(ellipse 70% 64% at center, black, transparent)',
              }}
            />
            <motion.div
              className="hidden h-[100px] items-center justify-end pr-16 md:flex"
              {...panelReveal}
            >
              <img src="/logo.png" alt="Nexteer Automotive" className="w-[108px] dark:rounded-md dark:bg-white dark:p-1" />
            </motion.div>
            <motion.div className="flex items-center justify-between gap-3 md:mt-[3vh]" {...panelReveal}>
              <div>
                <div className="font-mono text-[11px] tracking-wider text-slate-600 uppercase dark:text-slate-400">Assembly view</div>
                <h2 className="text-[clamp(15px,1.7vw,20px)] leading-tight font-semibold tracking-tight">Steer-by-wire steering rack</h2>
              </div>
              <span className="text-right font-mono text-[11px] tracking-wider text-slate-600 dark:text-slate-400">REF 38356255</span>
            </motion.div>

            {/* Keep the viewer mounted so its first frame is ready when Get started is pressed. */}
            <iframe
              key={animKey}
              ref={steeringFrameRef}
              src={animKey === 0 ? '/eps_sbw_despiece.html?autoplay=0&entry=reverse' : '/eps_sbw_despiece.html?autoplay=0'}
              title="Steer-by-wire steering rack — 3D assembly and disassembly"
              className="eps-rig-frame relative min-h-0 min-w-0"
              onLoad={startSteering}
            />

            <motion.div
              className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 max-lg:justify-center dark:border-slate-700"
              {...panelReveal}
            >
              <div className="min-w-0 basis-48 grow max-lg:basis-full max-lg:text-center">
                <div className="font-mono text-[11px] tracking-wider text-sky-700 dark:text-sky-300">
                  STEP {String(assembly.step).padStart(2, '0')} / {assembly.total}
                </div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{assembly.name}</p>
              </div>
              <div role="group" aria-label="Assembly positions" className="flex rounded-full border border-slate-200 bg-slate-100 p-[3px] dark:border-slate-700 dark:bg-slate-800">
                {POSITIONS.map(position => (
                  <button
                    key={position}
                    type="button"
                    aria-pressed={assembly.position === position}
                    onClick={() => steeringFrameRef.current?.contentWindow?.postMessage(
                      { type: 'nextrace:steering-position', position }, window.location.origin
                    )}
                    className="cursor-pointer rounded-full px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200 focus-visible:outline-sky-500 aria-pressed:bg-[#0b192c] aria-pressed:text-white dark:text-slate-300 dark:hover:bg-slate-700 dark:aria-pressed:bg-sky-700"
                  >
                    {position}
                  </button>
                ))}
              </div>
              <button type="button" onClick={replay} title="Replay" aria-label="Replay" className="cursor-pointer rounded-full p-2 text-slate-500 hover:bg-slate-100 focus-visible:outline-sky-500 dark:text-slate-300 dark:hover:bg-slate-800">
                <RotateCcw size={16} />
              </button>
            </motion.div>
            <motion.p className="mt-6 text-right text-[11px] text-slate-600 max-md:text-center md:mt-[6vh] dark:text-slate-400" {...panelReveal}>
              For Nexteer employees only. Some modules may require additional approval.
            </motion.p>
          </section>
        </div>
      </motion.div>
    </motion.div>
  );
}
