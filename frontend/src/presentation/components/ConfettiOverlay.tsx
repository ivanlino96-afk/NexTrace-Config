import { useEffect, useRef, useCallback } from 'react';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  opacity: number;
  shape: 'rect' | 'circle' | 'ribbon';
  w: number;
  h: number;
}

const COLORS = [
  '#0284C7', '#0091FF', '#38BDF8', '#7DD3FC',
  '#818CF8', '#A78BFA', '#C4B5FD',
  '#34D399', '#6EE7B7',
  '#FBBF24', '#FCD34D',
  '#FB923C', '#FCA5A5',
  '#EC4899', '#F9A8D4',
  '#FFFFFF', '#E2E8F0',
];

interface Props {
  onComplete: () => void;
}

export default function ConfettiOverlay({ onComplete }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animRef = useRef<number>(0);
  const startRef = useRef<number>(0);
  const DURATION = 4500;

  const spawnBurst = (canvas: HTMLCanvasElement, fromX?: number): Particle[] => {
    return Array.from({ length: 80 }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * 9;
      const x = fromX ?? (canvas.width * 0.2 + Math.random() * canvas.width * 0.6);
      const y = fromX !== undefined
        ? canvas.height * 0.3 + Math.random() * canvas.height * 0.1
        : -20 - Math.random() * 100;
      const shape: Particle['shape'] = Math.random() < 0.5 ? 'rect' : Math.random() < 0.7 ? 'circle' : 'ribbon';
      return {
        x,
        y,
        vx: Math.cos(angle) * speed * (fromX !== undefined ? 1 : 0.4),
        vy: fromX !== undefined ? Math.sin(angle) * speed : 2 + Math.random() * 6,
        r: 4 + Math.random() * 8,
        w: 6 + Math.random() * 10,
        h: 3 + Math.random() * 5,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.2,
        opacity: 1,
        shape,
      };
    });
  };

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const run = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    // Two bursts: one from random center points, one falling from top
    let particles: Particle[] = [
      ...spawnBurst(canvas, canvas.width * 0.25),
      ...spawnBurst(canvas, canvas.width * 0.5),
      ...spawnBurst(canvas, canvas.width * 0.75),
      ...spawnBurst(canvas),
    ];

    let secondWaveDone = false;
    startRef.current = performance.now();

    const draw = (now: number) => {
      const elapsed = now - startRef.current;
      const progress = Math.min(elapsed / DURATION, 1);

      // Second wave from top at 1.2s
      if (!secondWaveDone && elapsed > 1200) {
        secondWaveDone = true;
        particles = [...particles, ...spawnBurst(canvas), ...spawnBurst(canvas)];
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.09;
        p.vx *= 0.992;
        p.rotation += p.rotationSpeed;

        if (progress > 0.65) {
          p.opacity = Math.max(0, 1 - (progress - 0.65) / 0.35);
        }

        ctx.save();
        ctx.globalAlpha = p.opacity;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;

        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.r * 0.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'ribbon') {
          ctx.fillRect(-p.r * 0.3, -p.r, p.r * 0.6, p.r * 2);
        } else {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }

        ctx.restore();
      });

      if (progress < 1) {
        animRef.current = requestAnimationFrame(draw);
      } else {
        onCompleteRef.current();
      }
    };

    animRef.current = requestAnimationFrame(draw);
  }, []);

  useEffect(() => {
    run();
    const onResize = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
      }
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(animRef.current);
      window.removeEventListener('resize', onResize);
    };
  }, [run]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none"
      style={{ zIndex: 9990 }}
    />
  );
}
