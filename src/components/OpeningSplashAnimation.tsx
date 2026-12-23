import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useOptionalPlayerConfig } from '../hooks/usePlayerConfig';
import {
  startIntroSound,
  stopIntroSound,
  syncIntroSoundOnGesture,
} from '../lib/soundEffects';

interface OpeningSplashAnimationProps {
  authReady: boolean;
  onComplete: () => void;
}

type IntroScene =
  | 'dark-opening'
  | 'assemble-wings'
  | 'assemble-skull'
  | 'assemble-core'
  | 'eyes-ignite'
  | 'emblem-flash'
  | 'matrix-reveal'
  | 'arena-slice'
  | 'final-hold'
  | 'exiting';

interface Mote {
  xRatio: number;
  yRatio: number;
  size: number;
  vx: number;
  vy: number;
  phase: number;
  tone: 0 | 1 | 2;
}

interface BurstSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  bornAt: number;
  lifeMs: number;
  color: string;
}

const EASE_MECH = [0.16, 1, 0.3, 1] as const;
const EASE_SHARP = [0.22, 1, 0.36, 1] as const;

const SCENE_ORDER: Record<IntroScene, number> = {
  'dark-opening': 0,
  'assemble-wings': 1,
  'assemble-skull': 2,
  'assemble-core': 3,
  'eyes-ignite': 4,
  'emblem-flash': 5,
  'matrix-reveal': 6,
  'arena-slice': 7,
  'final-hold': 8,
  exiting: 9,
};

const MATRIX_LETTER_CLIPS = [
  {
    key: 'M',
    delay: 0,
    clipClass:
      '[clip-path:polygon(20.5%_41.0%,25.0%_41.0%,25.0%_43.4%,34.2%_43.4%,34.2%_55.6%,20.5%_55.6%)]',
  },
  {
    key: 'A',
    delay: 0.075,
    clipClass:
      '[clip-path:polygon(34.2%_43.4%,43.4%_43.4%,48.0%_47.6%,48.0%_55.6%,34.2%_55.6%)]',
  },
  {
    key: 'T',
    delay: 0.15,
    clipClass:
      '[clip-path:polygon(43.4%_43.4%,55.4%_43.4%,54.0%_47.1%,54.0%_55.6%,48.0%_55.6%,48.0%_47.6%)]',
  },
  {
    key: 'R',
    delay: 0.225,
    clipClass:
      '[clip-path:polygon(55.4%_43.4%,65.0%_43.4%,65.0%_51.5%,65.8%_53.0%,65.8%_55.6%,63.2%_55.6%,62.0%_54.3%,60.5%_54.3%,59.5%_55.6%,54.0%_55.6%,54.0%_47.1%)]',
  },
  {
    key: 'I',
    delay: 0.3,
    clipClass:
      '[clip-path:polygon(65.0%_43.4%,68.4%_43.4%,68.4%_52.0%,67.7%_55.6%,65.8%_55.6%,65.8%_53.0%,65.0%_51.5%)]',
  },
  {
    key: 'X',
    delay: 0.375,
    clipClass:
      '[clip-path:polygon(68.4%_43.4%,75.0%_43.4%,75.0%_41.0%,80.5%_41.0%,80.5%_55.6%,67.7%_55.6%,68.4%_52.0%)]',
  },
] as const;

const AMBIENT_MOTES: Mote[] = Array.from({ length: 18 }, (_, i) => {
  const s1 = Math.sin(i * 17.31 + 1.4) * 43758.5453;
  const s2 = Math.sin(i * 67.83 + 3.2) * 24634.6345;
  const s3 = Math.sin(i * 39.47 + 5.1) * 19283.4712;
  const r1 = s1 - Math.floor(s1);
  const r2 = s2 - Math.floor(s2);
  const r3 = s3 - Math.floor(s3);
  return {
    xRatio: 0.08 + r1 * 0.84,
    yRatio: 0.14 + r2 * 0.72,
    size: i % 5 === 0 ? 3.5 : i % 2 === 0 ? 2.4 : 1.7,
    vx: (r3 - 0.5) * 14,
    vy: -(12 + r1 * 22),
    phase: r2 * Math.PI * 2,
    tone: (i % 4 === 0 ? 0 : i % 2 === 0 ? 1 : 2) as 0 | 1 | 2,
  };
});

function createGlowSprite(rgb: string): HTMLCanvasElement {
  const sprite = document.createElement('canvas');
  sprite.width = 28;
  sprite.height = 28;
  const sctx = sprite.getContext('2d');
  if (sctx) {
    const grad = sctx.createRadialGradient(14, 14, 1, 14, 14, 14);
    grad.addColorStop(0, `rgba(${rgb}, 1)`);
    grad.addColorStop(0.28, `rgba(${rgb}, 0.78)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 28, 28);
  }
  return sprite;
}

function makeRadialBurst(
  cx: number,
  cy: number,
  count: number,
  bornAt: number,
  speedRange: [number, number],
  lifeMs: number,
  seed: number,
): BurstSpark[] {
  const list: BurstSpark[] = [];
  for (let i = 0; i < count; i++) {
    const rA = Math.sin((i + seed) * 29.73) * 43758.5453;
    const rB = Math.sin((i + seed) * 71.19) * 24634.6345;
    const fA = rA - Math.floor(rA);
    const fB = rB - Math.floor(rB);
    const angle = (i / count) * Math.PI * 2 + (fA - 0.5) * 0.45;
    const speed = speedRange[0] + fB * (speedRange[1] - speedRange[0]);
    list.push({
      x: cx,
      y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 1.6 + fA * 2.4,
      bornAt,
      lifeMs: lifeMs * (0.75 + fB * 0.5),
      color: i % 5 === 0 ? '255, 255, 255' : i % 2 === 0 ? '60, 255, 0' : '198, 255, 46',
    });
  }
  return list;
}

export function OpeningSplashAnimation({
  authReady,
  onComplete,
}: OpeningSplashAnimationProps) {
  const prefersReducedMotion = useReducedMotion();
  const config = useOptionalPlayerConfig();
  const rawLogo = config?.customization.logoUrl;
  const logoSrc =
    rawLogo && rawLogo !== '/matrix-logo.png' ? rawLogo : '/matrix-logo-hero.png';
  const appName = config?.customization.appName || 'MATRIX ARENA';

  const [scene, setScene] = useState<IntroScene>(
    prefersReducedMotion ? 'final-hold' : 'dark-opening',
  );
  const [sequenceFinished, setSequenceFinished] = useState(Boolean(prefersReducedMotion));

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<IntroScene>(scene);
  sceneRef.current = scene;
  const startedAtRef = useRef<number>(0);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Crisp 3.5s esports reveal timeline (3.2s sequence + 0.3s exit)
  useEffect(() => {
    if (prefersReducedMotion) {
      setSequenceFinished(true);
      return;
    }

    const startTime = performance.now();
    startedAtRef.current = startTime;
    startIntroSound(startTime);

    const timers = [
      window.setTimeout(() => setScene('assemble-wings'), 280),
      window.setTimeout(() => setScene('assemble-skull'), 520),
      window.setTimeout(() => setScene('assemble-core'), 780),
      window.setTimeout(() => setScene('eyes-ignite'), 1020),
      window.setTimeout(() => setScene('emblem-flash'), 1280),
      window.setTimeout(() => setScene('matrix-reveal'), 1520),
      window.setTimeout(() => setScene('arena-slice'), 2020),
      window.setTimeout(() => setScene('final-hold'), 2380),
      window.setTimeout(() => setSequenceFinished(true), 3200),
    ];

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      stopIntroSound();
    };
  }, [prefersReducedMotion]);

  // Preload official hero bitmap so every polygon slice renders synchronously on frame 1
  useEffect(() => {
    const img = new Image();
    img.src = logoSrc;
  }, [logoSrc]);

  // Lightweight Canvas energy particles, mechanical impact sparks, and radial shockwaves
  useEffect(() => {
    if (prefersReducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const resize = () => {
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
    };
    resize();
    window.addEventListener('resize', resize);

    const sprites = [
      createGlowSprite('60, 255, 0'),
      createGlowSprite('198, 255, 46'),
      createGlowSprite('255, 255, 255'),
    ];

    const burstsFired = new Set<number>();
    const activeSparks: BurstSpark[] = [];

    let rafId = 0;
    const render = () => {
      const now = performance.now();
      const elapsed = now - (startedAtRef.current || now);

      const w = window.innerWidth;
      const h = window.innerHeight;
      const cx = w * 0.5;
      const cy = h * 0.5;

      // Trigger crisp spark bursts on key mechanical assembly & burst moments
      if (elapsed >= 520 && !burstsFired.has(1)) {
        burstsFired.add(1);
        activeSparks.push(...makeRadialBurst(cx, cy - 36, 12, elapsed, [70, 180], 420, 11));
      }
      if (elapsed >= 1020 && !burstsFired.has(2)) {
        burstsFired.add(2);
        activeSparks.push(...makeRadialBurst(cx - 42, cy - 48, 8, elapsed, [55, 145], 380, 23));
        activeSparks.push(...makeRadialBurst(cx + 42, cy - 48, 8, elapsed, [55, 145], 380, 37));
      }
      if (elapsed >= 1280 && !burstsFired.has(3)) {
        burstsFired.add(3);
        activeSparks.push(...makeRadialBurst(cx, cy - 22, 18, elapsed, [120, 290], 520, 53));
      }
      if (elapsed >= 2050 && !burstsFired.has(4)) {
        burstsFired.add(4);
        activeSparks.push(...makeRadialBurst(cx, cy + 28, 16, elapsed, [110, 280], 520, 79));
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const exitFade =
        sceneRef.current === 'exiting'
          ? Math.max(0, 1 - Math.max(0, elapsed - 3200) / 300)
          : 1;

      const holdFadeOut = elapsed > 2600 ? Math.max(0.3, 1 - (elapsed - 2600) / 700) : 1;
      for (let i = 0; i < AMBIENT_MOTES.length; i++) {
        const m = AMBIENT_MOTES[i];
        const delay = i * 24;
        const t = elapsed - delay;
        if (t <= 0) continue;
        const sec = t / 1000;
        const fadeIn = Math.min(1, sec / 0.45);
        const flicker = 0.65 + 0.35 * Math.sin(sec * 3.8 + m.phase);
        const alpha = 0.68 * fadeIn * flicker * holdFadeOut * exitFade;
        if (alpha <= 0.015) continue;

        const px = ((m.xRatio * w + m.vx * sec + w) % w);
        const py = ((m.yRatio * h + m.vy * sec + h * 1.1) % (h * 1.1));
        const size = m.size * 4.2;

        ctx.globalAlpha = alpha;
        ctx.drawImage(sprites[m.tone], px - size * 0.5, py - size * 0.5, size, size);
      }

      // Draw expanding shockwave rings
      const ringTriggers = [
        { at: 1280, dur: 520, maxR: Math.min(w, h) * 0.36, yOff: -18, alpha: 0.6 },
        { at: 2050, dur: 480, maxR: Math.min(w, h) * 0.32, yOff: 26, alpha: 0.5 },
        { at: 2380, dur: 760, maxR: Math.min(w, h) * 0.42, yOff: 0, alpha: 0.32 },
      ];
      for (const ring of ringTriggers) {
        const dt = elapsed - ring.at;
        if (dt >= 0 && dt <= ring.dur) {
          const p = dt / ring.dur;
          const easeOut = 1 - Math.pow(1 - p, 3);
          const radius = 24 + ring.maxR * easeOut;
          ctx.globalAlpha = ring.alpha * (1 - p) * exitFade;
          ctx.strokeStyle = '#3CFF00';
          ctx.lineWidth = Math.max(1, 2.8 * (1 - p));
          ctx.beginPath();
          ctx.arc(cx, cy + ring.yOff, radius, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Draw radial mechanical / energy sparks
      for (let i = activeSparks.length - 1; i >= 0; i--) {
        const sp = activeSparks[i];
        const age = elapsed - sp.bornAt;
        if (age < 0) continue;
        if (age >= sp.lifeMs) {
          activeSparks.splice(i, 1);
          continue;
        }
        const progress = age / sp.lifeMs;
        const sec = age / 1000;
        const drag = 1 - progress * 0.45;
        const px = sp.x + sp.vx * sec * drag;
        const py = sp.y + sp.vy * sec * drag;
        const alpha = (1 - progress) * 0.92 * exitFade;
        const sz = sp.size * (1 - progress * 0.4);

        ctx.globalAlpha = alpha;
        ctx.fillStyle = `rgb(${sp.color})`;
        ctx.beginPath();
        ctx.arc(px, py, sz, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = 1;

      if (sceneRef.current !== 'exiting' || elapsed < 3650) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [prefersReducedMotion]);

  // Smooth exit once 3.5s animation sequence & auth state are ready
  useEffect(() => {
    if (!sequenceFinished || !authReady || completedRef.current) return;
    completedRef.current = true;
    setScene('exiting');

    const exitDelay = prefersReducedMotion ? 120 : 300;
    const timer = window.setTimeout(() => {
      stopIntroSound();
      onCompleteRef.current();
    }, exitDelay);

    return () => window.clearTimeout(timer);
  }, [sequenceFinished, authReady, prefersReducedMotion]);

  const handleWakeSound = () => {
    if (startedAtRef.current > 0) {
      syncIntroSoundOnGesture(startedAtRef.current);
    }
  };

  const handleSkipIntro = (e: React.MouseEvent | React.PointerEvent) => {
    e.stopPropagation();
    if (completedRef.current) return;
    completedRef.current = true;
    setScene('exiting');
    stopIntroSound();
    onCompleteRef.current();
  };

  if (prefersReducedMotion) {
    return (
      <motion.div
        role="status"
        aria-label={`${appName} loading`}
        initial={{ opacity: 1 }}
        animate={{ opacity: scene === 'exiting' ? 0 : 1 }}
        transition={{ duration: 0.16 }}
        className="fixed inset-0 z-[100] bg-black flex items-center justify-center px-6"
      >
        <img
          src={logoSrc}
          alt={appName}
          referrerPolicy="no-referrer"
          className="w-64 h-64 sm:w-80 sm:h-80 object-contain drop-shadow-[0_0_24px_rgba(60,255,0,0.45)]"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-[max(1.75rem,env(safe-area-inset-bottom))] flex flex-col items-center justify-center px-4 gap-1 select-none uppercase">
          <span className="inline-flex items-center gap-2 text-[10px] sm:text-[11px] font-semibold tracking-[0.34em] text-slate-400">
            <span className="w-5 h-px bg-gradient-to-r from-transparent to-[#00C8FF]/70" aria-hidden="true" />
            MADE BY
            <span className="w-5 h-px bg-gradient-to-l from-transparent to-[#00C8FF]/70" aria-hidden="true" />
          </span>
          <span className="relative inline-flex flex-col items-center">
            <span className="font-display text-lg sm:text-xl font-extrabold tracking-[0.22em] bg-gradient-to-b from-[#E8FCFF] via-[#00D8FF] to-[#1D74FF] bg-clip-text text-transparent drop-shadow-[0_0_14px_rgba(0,200,255,0.85)]">
              ZX CREATION
            </span>
            <span
              aria-hidden="true"
              className="block h-[2px] w-full mt-1 rounded-full bg-gradient-to-r from-transparent via-[#00E5FF] to-transparent shadow-[0_0_12px_#00C8FF]"
            />
          </span>
        </div>
      </motion.div>
    );
  }

  const step = SCENE_ORDER[scene];
  const wingsReady = step >= SCENE_ORDER['assemble-wings'];
  const skullReady = step >= SCENE_ORDER['assemble-skull'];
  const coreReady = step >= SCENE_ORDER['assemble-core'];
  const eyesLit = step >= SCENE_ORDER['eyes-ignite'];
  const emblemFlashed = step >= SCENE_ORDER['emblem-flash'];
  const matrixReady = step >= SCENE_ORDER['matrix-reveal'];
  const arenaReady = step >= SCENE_ORDER['arena-slice'];
  const finalHold = step >= SCENE_ORDER['final-hold'];
  const isExiting = scene === 'exiting';

  return (
    <motion.div
      role="status"
      aria-label={`${appName} opening animation`}
      onPointerDown={handleWakeSound}
      onClick={handleWakeSound}
      initial={{ opacity: 1, scale: 1 }}
      animate={
        isExiting
          ? { opacity: 0, scale: 1.03 }
          : { opacity: 1, scale: 1 }
      }
      transition={{ duration: 0.3, ease: EASE_MECH }}
      className="fixed inset-0 z-[100] bg-black flex items-center justify-center overflow-hidden select-none px-4"
    >
      {authReady && (
        <button
          type="button"
          onClick={handleSkipIntro}
          className="absolute top-4 right-4 z-20 min-h-[36px] px-3.5 rounded-lg bg-[#141821]/85 border border-[#2C3446] text-xs font-semibold text-slate-300 hover:text-white transition-colors"
        >
          Skip
        </button>
      )}
      {/* 60fps Canvas: Particles, Sparks & Shockwaves on pure #000000 */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full"
      />

      {/* Scene 1 -> Scene 5 Atmospheric Neon-Green Radial Core Pulse */}
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0.08, scale: 0.52 }}
        animate={{
          scale: isExiting
            ? 1.45
            : finalHold
              ? [1.14, 1.24, 1.16]
              : emblemFlashed
                ? 1.22
                : wingsReady
                  ? 0.92
                  : [0.52, 0.68, 0.56],
          opacity: isExiting
            ? 0
            : emblemFlashed && !matrixReady
              ? 0.65
              : finalHold
                ? [0.34, 0.48, 0.36]
                : eyesLit
                  ? 0.42
                  : wingsReady
                    ? 0.24
                    : [0.1, 0.22, 0.12],
        }}
        transition={
          finalHold || !wingsReady
            ? { duration: 1.6, repeat: Infinity, repeatType: 'mirror', ease: 'easeInOut' }
            : { duration: 0.42, ease: EASE_MECH }
        }
        className="pointer-events-none absolute w-[320px] h-[320px] sm:w-[440px] sm:h-[440px] rounded-full bg-[radial-gradient(circle,rgba(60,255,0,0.34)_0%,rgba(198,255,46,0.11)_44%,transparent_72%)]"
      />

      {/* Scene 5 Expanding Subtle Energy Wave Rings around Center Logo */}
      {finalHold && !isExiting && (
        <>
          <motion.div
            aria-hidden="true"
            initial={{ scale: 0.72, opacity: 0.52 }}
            animate={{ scale: 1.55, opacity: 0 }}
            transition={{ duration: 1.35, ease: EASE_SHARP }}
            className="pointer-events-none absolute w-[260px] h-[260px] sm:w-[340px] sm:h-[340px] rounded-full border border-[#3CFF00]/70"
          />
          <motion.div
            aria-hidden="true"
            initial={{ scale: 0.65, opacity: 0.4 }}
            animate={{ scale: 1.75, opacity: 0 }}
            transition={{ duration: 1.5, delay: 0.22, ease: EASE_SHARP }}
            className="pointer-events-none absolute w-[260px] h-[260px] sm:w-[340px] sm:h-[340px] rounded-full border border-[#C6FF2E]/45"
          />
        </>
      )}

      {/* Centered Responsive Logo Construction Stage (Exact 512x512 Aspect Ratios) */}
      <div className="relative w-[276px] h-[276px] sm:w-[336px] sm:h-[336px] md:w-[376px] md:h-[376px] flex items-center justify-center">
        {/* Scene 2 Geometric Neon-Green Wireframe Fragments converging from darkness */}
        <motion.svg
          aria-hidden="true"
          viewBox="0 0 512 512"
          initial={{ opacity: 0, scale: 1.18 }}
          animate={
            emblemFlashed
              ? { opacity: 0, scale: 1 }
              : wingsReady
                ? { opacity: 0.75, scale: 1 }
                : { opacity: 0.22, scale: 1.08 }
          }
          transition={{ duration: 0.36, ease: EASE_MECH }}
          className="pointer-events-none absolute inset-0 w-full h-full overflow-visible"
        >
          <polygon
            points="146,94 218,108 190,118 124,116"
            fill="none"
            stroke="#3CFF00"
            strokeWidth="2"
          />
          <polygon
            points="366,94 294,108 322,118 388,116"
            fill="none"
            stroke="#3CFF00"
            strokeWidth="2"
          />
          <polyline
            points="96,154 148,186 196,198 256,216 316,198 364,186 416,154"
            fill="none"
            stroke="#C6FF2E"
            strokeWidth="1.6"
            strokeDasharray="10 6"
          />
          <polyline
            points="178,354 208,402 256,422 304,402 334,354"
            fill="none"
            stroke="#3CFF00"
            strokeWidth="1.8"
          />
        </motion.svg>

        {/* LAYERED PIECE-BY-PIECE ASSEMBLY (Active until finalHold crossfade) */}
        <motion.div
          aria-hidden="true"
          initial={{ opacity: 1 }}
          animate={{ opacity: finalHold ? 0 : 1 }}
          transition={{ duration: 0.18, delay: finalHold ? 0.12 : 0 }}
          className="absolute inset-0 z-10 pointer-events-none"
        >
          {/* 1. Left Cheek Wing Blade */}
          <motion.div
            initial={{ opacity: 0, x: -56, y: 12, scale: 0.82 }}
            animate={
              wingsReady
                ? { opacity: 1, x: 0, y: 0, scale: 1 }
                : { opacity: 0, x: -56, y: 12, scale: 0.82 }
            }
            transition={{ duration: 0.28, ease: EASE_MECH }}
            className="absolute inset-0 [clip-path:polygon(0%_33.2%,30.8%_33.2%,30.8%_43.4%,25.0%_43.4%,25.0%_41.0%,0%_41.0%)]"
          >
            <img src={logoSrc} alt="" className="w-full h-full object-contain" />
          </motion.div>

          {/* 2. Right Cheek Wing Blade */}
          <motion.div
            initial={{ opacity: 0, x: 56, y: 12, scale: 0.82 }}
            animate={
              wingsReady
                ? { opacity: 1, x: 0, y: 0, scale: 1 }
                : { opacity: 0, x: 56, y: 12, scale: 0.82 }
            }
            transition={{ duration: 0.28, ease: EASE_MECH }}
            className="absolute inset-0 [clip-path:polygon(69.2%_33.2%,100%_33.2%,100%_41.0%,75.0%_41.0%,75.0%_43.4%,69.2%_43.4%)]"
          >
            <img src={logoSrc} alt="" className="w-full h-full object-contain" />
          </motion.div>

          {/* 3. Left Side Jaw Spike */}
          <motion.div
            initial={{ opacity: 0, x: -42, y: 10 }}
            animate={wingsReady ? { opacity: 1, x: 0, y: 0 } : { opacity: 0, x: -42, y: 10 }}
            transition={{ duration: 0.28, delay: 0.06, ease: EASE_MECH }}
            className="absolute inset-0 [clip-path:polygon(24.0%_55.6%,33.2%_55.6%,33.2%_64.5%,24.0%_64.5%)]"
          >
            <img src={logoSrc} alt="" className="w-full h-full object-contain" />
          </motion.div>

          {/* 4. Right Side Jaw Spike */}
          <motion.div
            initial={{ opacity: 0, x: 42, y: 10 }}
            animate={wingsReady ? { opacity: 1, x: 0, y: 0 } : { opacity: 0, x: 42, y: 10 }}
            transition={{ duration: 0.28, delay: 0.06, ease: EASE_MECH }}
            className="absolute inset-0 [clip-path:polygon(69.2%_55.6%,76.5%_55.6%,76.5%_64.5%,69.2%_64.5%)]"
          >
            <img src={logoSrc} alt="" className="w-full h-full object-contain" />
          </motion.div>

          {/* 5. Left Upper Skull / Brow Section */}
          <motion.div
            initial={{ opacity: 0, x: -44, y: -24, rotate: -5, scale: 0.9 }}
            animate={
              skullReady
                ? { opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }
                : { opacity: 0, x: -44, y: -24, rotate: -5, scale: 0.9 }
            }
            transition={{ duration: 0.3, ease: EASE_MECH }}
            className="absolute inset-0 [clip-path:polygon(0%_0%,42.5%_0%,42.5%_43.4%,30.8%_43.4%,30.8%_33.2%,0%_33.2%)]"
          >
            <img src={logoSrc} alt="" className="w-full h-full object-contain" />
          </motion.div>

          {/* 6. Right Upper Skull / Brow Section */}
          <motion.div
            initial={{ opacity: 0, x: 44, y: -24, rotate: 5, scale: 0.9 }}
            animate={
              skullReady
                ? { opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }
                : { opacity: 0, x: 44, y: -24, rotate: 5, scale: 0.9 }
            }
            transition={{ duration: 0.3, ease: EASE_MECH }}
            className="absolute inset-0 [clip-path:polygon(57.5%_0%,100%_0%,100%_33.2%,69.2%_33.2%,69.2%_43.4%,57.5%_43.4%)]"
          >
            <img src={logoSrc} alt="" className="w-full h-full object-contain" />
          </motion.div>

          {/* 7. Central Forehead Crown Core */}
          <motion.div
            initial={{ opacity: 0, y: -38, scale: 0.85 }}
            animate={
              coreReady
                ? { opacity: 1, y: 0, scale: 1 }
                : { opacity: 0, y: -38, scale: 0.85 }
            }
            transition={{ duration: 0.28, ease: EASE_MECH }}
            className="absolute inset-0 [clip-path:polygon(42.5%_0%,57.5%_0%,57.5%_32.0%,42.5%_32.0%)]"
          >
            <img src={logoSrc} alt="" className="w-full h-full object-contain" />
          </motion.div>

          {/* 8. Central Wolf/Predator Snout & Nostrils */}
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.72 }}
            animate={
              coreReady
                ? { opacity: 1, y: 0, scale: 1 }
                : { opacity: 0, y: 18, scale: 0.72 }
            }
            transition={{ duration: 0.26, delay: 0.04, ease: EASE_MECH }}
            className="absolute inset-0 [clip-path:polygon(42.5%_32.0%,57.5%_32.0%,57.5%_43.4%,42.5%_43.4%)]"
          >
            <img src={logoSrc} alt="" className="w-full h-full object-contain" />
          </motion.div>

          {/* 9. Lower Chin & Upward Fangs Shield */}
          <motion.div
            initial={{ opacity: 0, y: 52, scale: 0.88 }}
            animate={
              coreReady
                ? { opacity: 1, y: 0, scale: 1 }
                : { opacity: 0, y: 52, scale: 0.88 }
            }
            transition={{ duration: 0.3, delay: 0.03, ease: EASE_MECH }}
            className="absolute inset-0 [clip-path:polygon(30.0%_64.5%,37.5%_64.5%,37.5%_69.0%,64.2%_69.0%,64.2%_64.5%,70.0%_64.5%,70.0%_86.0%,30.0%_86.0%)]"
          >
            <img src={logoSrc} alt="" className="w-full h-full object-contain" />
          </motion.div>

          {/* Scene 3: Individual WHITE "M A T R I X" letters with fast mechanical impacts */}
          {MATRIX_LETTER_CLIPS.map((letter) => (
            <motion.div
              key={letter.key}
              initial={{ opacity: 0, y: -14, scale: 1.18 }}
              animate={
                matrixReady
                  ? { opacity: 1, y: 0, scale: 1 }
                  : { opacity: 0, y: -14, scale: 1.18 }
              }
              transition={{
                duration: 0.18,
                delay: matrixReady ? letter.delay * 0.75 : 0,
                ease: EASE_MECH,
              }}
              className={`absolute inset-0 ${letter.clipClass}`}
            >
              <img src={logoSrc} alt="" className="w-full h-full object-contain" />
            </motion.div>
          ))}

          {/* Scene 3: Sleek neon-green diagonal light sweep across MATRIX */}
          {matrixReady && (
            <div className="absolute inset-0 overflow-hidden [clip-path:polygon(20.5%_41.0%,80.5%_41.0%,80.5%_55.6%,20.5%_55.6%)]">
              <motion.div
                initial={{ x: '-45%', opacity: 0 }}
                animate={{ x: '130%', opacity: [0, 0.95, 0.95, 0] }}
                transition={{ duration: 0.52, delay: 0.32, ease: EASE_SHARP }}
                className="w-1/3 h-full skew-x-[-24deg] bg-gradient-to-r from-transparent via-[#C6FF2E]/85 to-transparent mix-blend-screen"
              />
            </div>
          )}

          {/* Scene 4: Neon Lime "ARENA" sharp downward slicing reveal */}
          <motion.div
            initial={{ clipPath: 'inset(54.2% 0% 45.8% 0%)', y: -12, opacity: 0 }}
            animate={
              arenaReady
                ? { clipPath: 'inset(0% 0% 0% 0%)', y: 0, opacity: 1 }
                : { clipPath: 'inset(54.2% 0% 45.8% 0%)', y: -12, opacity: 0 }
            }
            transition={{ duration: 0.38, ease: EASE_SHARP }}
            className="absolute inset-0"
          >
            <div className="w-full h-full [clip-path:polygon(33.2%_55.6%,59.5%_55.6%,60.5%_54.3%,62.0%_54.3%,63.2%_55.6%,69.2%_55.6%,69.2%_64.5%,64.2%_64.5%,64.2%_69.0%,37.5%_69.0%,37.5%_64.5%,33.2%_64.5%)] drop-shadow-[0_0_14px_rgba(60,255,0,0.5)]">
              <img src={logoSrc} alt="" className="w-full h-full object-contain" />
            </div>
          </motion.div>

          {/* Scene 4: Razor Downward Slice Beam + Brief Green Energy Burst */}
          {arenaReady && (
            <>
              <motion.div
                initial={{ top: '53.5%', opacity: 0, scaleX: 0.4 }}
                animate={{
                  top: ['53.5%', '68.8%'],
                  opacity: [0, 1, 0],
                  scaleX: [0.65, 1.15, 0.9],
                }}
                transition={{ duration: 0.38, ease: EASE_SHARP }}
                className="pointer-events-none absolute left-[28%] right-[28%] h-[2.5px] rounded-full bg-gradient-to-r from-transparent via-[#C6FF2E] to-transparent shadow-[0_0_16px_#3CFF00]"
              />
              <motion.div
                initial={{ scaleX: 0.25, opacity: 0 }}
                animate={{ scaleX: [0.25, 1.35, 1.1], opacity: [0, 0.95, 0] }}
                transition={{ duration: 0.46, delay: 0.24, ease: EASE_SHARP }}
                className="pointer-events-none absolute left-[16%] right-[16%] top-[61%] h-3 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(198,255,46,0.92)_0%,rgba(60,255,0,0.35)_45%,transparent_75%)]"
              />
            </>
          )}
        </motion.div>

        {/* Scene 2 Eyes Ignition & Electrical Energy Arcs (Exact 512x512 eye & seam coordinates) */}
        <motion.svg
          aria-hidden="true"
          viewBox="0 0 512 512"
          initial={{ opacity: 0 }}
          animate={{ opacity: eyesLit && !isExiting ? 1 : 0 }}
          transition={{ duration: 0.2 }}
          className="pointer-events-none absolute inset-0 w-full h-full overflow-visible"
        >
          <defs>
            <filter id="matrix-eye-glow" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="5.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Left & Right Glowing Slanted Neon-Green Eyes inside exact cutout vertices */}
          <motion.g
            filter="url(#matrix-eye-glow)"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{
              opacity: finalHold ? 0 : eyesLit ? 1 : 0,
              scale: emblemFlashed ? 1.04 : 1,
            }}
            transition={{ duration: finalHold ? 0.32 : 0.24, ease: EASE_MECH }}
          >
            <polygon points="145,118 206,144 147,149" fill="#3CFF00" />
            <polygon points="151,123 196,143 152,145" fill="#EAFFC2" />
            <polygon points="367,118 306,144 365,149" fill="#3CFF00" />
            <polygon points="361,123 316,143 360,145" fill="#EAFFC2" />
          </motion.g>

          {/* Electrical Lightning Arcs crackling across armor seams during eyes-ignite / flash */}
          {eyesLit && !matrixReady && (
            <motion.g
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 1, 0.35, 0.95, 0] }}
              transition={{ duration: 0.56, ease: 'easeOut' }}
              fill="none"
              strokeLinecap="round"
            >
              <path
                d="M 102 152 L 136 168 L 128 182 L 166 206"
                stroke="#C6FF2E"
                strokeWidth="2.4"
              />
              <path
                d="M 410 152 L 376 168 L 384 182 L 346 206"
                stroke="#C6FF2E"
                strokeWidth="2.4"
              />
              <path
                d="M 206 102 L 236 112 L 256 98 L 278 112 L 306 102"
                stroke="#3CFF00"
                strokeWidth="2"
              />
              <path
                d="M 184 368 L 214 396 L 236 382 L 256 416 L 278 384 L 298 398 L 328 368"
                stroke="#C6FF2E"
                strokeWidth="2.2"
              />
            </motion.g>
          )}
        </motion.svg>

        {/* Scene 2 Full Emblem Flash Overlay (1.46s) */}
        {emblemFlashed && !matrixReady && (
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.55 }}
            animate={{ opacity: [0, 0.95, 0], scale: [0.55, 1.25, 1.45] }}
            transition={{ duration: 0.34, ease: EASE_SHARP }}
            className="pointer-events-none absolute w-56 h-56 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.8)_0%,rgba(60,255,0,0.6)_34%,transparent_72%)]"
          />
        )}

        {/* Scene 5 Final Clean Unified Official MATRIX (White) ARENA (Lime) Logo Hold */}
        <motion.div
          initial={{ opacity: 0, scale: 0.99 }}
          animate={
            finalHold
              ? { opacity: 1, scale: isExiting ? 1.03 : 1 }
              : { opacity: 0, scale: 0.99 }
          }
          transition={{ duration: 0.14, ease: EASE_MECH }}
          className="relative z-0 w-full h-full flex items-center justify-center"
        >
          <img
            src={logoSrc}
            alt={appName}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain drop-shadow-[0_0_24px_rgba(60,255,0,0.48)]"
          />
        </motion.div>

        {/* Scene 5 Brief Clean Finishing Impact Sweep across complete logo */}
        {finalHold && !isExiting && (
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: [0, 0.55, 0], scale: [0.85, 1.18, 1.32] }}
            transition={{ duration: 0.55, ease: EASE_SHARP }}
            className="pointer-events-none absolute inset-4 rounded-full bg-[radial-gradient(circle,rgba(198,255,46,0.38)_0%,transparent_70%)]"
          />
        )}
      </div>

      {/* Creator Credit pinned cleanly at bottom with letter-by-letter assembly */}
      <motion.div
        aria-label="Made by ZX Creation"
        initial={{ opacity: 0 }}
        animate={isExiting ? { opacity: 0, y: 6 } : { opacity: 1, y: 0 }}
        transition={{ duration: isExiting ? 0.22 : 0.35, ease: EASE_MECH }}
        className="pointer-events-none absolute inset-x-0 bottom-[max(1.75rem,env(safe-area-inset-bottom))] z-10 flex flex-col items-center justify-center px-4 gap-1 select-none uppercase"
      >
        {/* Subtle tracked MADE BY eyebrow with expanding electric-blue hairlines */}
        <motion.span
          initial={{ opacity: 0, letterSpacing: '0.52em', y: 4 }}
          animate={{ opacity: 1, letterSpacing: '0.34em', y: 0 }}
          transition={{ duration: 0.45, delay: 0.22, ease: EASE_MECH }}
          className="inline-flex items-center gap-2 text-[10px] sm:text-[11px] font-semibold text-slate-400"
        >
          <motion.span
            aria-hidden="true"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.4, delay: 0.32, ease: EASE_SHARP }}
            className="w-6 h-px origin-right bg-gradient-to-r from-transparent to-[#00C8FF]/80"
          />
          <span>MADE BY</span>
          <motion.span
            aria-hidden="true"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.4, delay: 0.32, ease: EASE_SHARP }}
            className="w-6 h-px origin-left bg-gradient-to-l from-transparent to-[#00C8FF]/80"
          />
        </motion.span>

        {/* Assembled ZX CREATION Wordmark */}
        <span className="relative inline-flex flex-col items-center">
          <motion.span
            animate={{
              filter: [
                'drop-shadow(0 0 8px rgba(0,200,255,0.68)) drop-shadow(0 0 20px rgba(30,120,255,0.38))',
                'drop-shadow(0 0 14px rgba(0,234,255,0.98)) drop-shadow(0 0 28px rgba(0,160,255,0.65))',
                'drop-shadow(0 0 8px rgba(0,200,255,0.68)) drop-shadow(0 0 20px rgba(30,120,255,0.38))',
              ],
            }}
            transition={{ duration: 1.8, delay: 1.35, repeat: Infinity, ease: 'easeInOut' }}
            className="relative inline-flex items-center overflow-hidden px-1.5 py-0.5 font-display text-lg sm:text-xl font-extrabold leading-none"
          >
            {[
              { char: 'Z', x: -20, y: -14, rotate: -12, delay: 0.48, accent: true },
              { char: 'X', x: 16, y: -16, rotate: 12, delay: 0.56, accent: true },
              { char: ' ', x: 0, y: 0, rotate: 0, delay: 0, accent: false },
              { char: 'C', x: -14, y: 12, rotate: -7, delay: 0.68, accent: false },
              { char: 'R', x: -4, y: -14, rotate: 5, delay: 0.76, accent: false },
              { char: 'E', x: 0, y: 14, rotate: -4, delay: 0.84, accent: false },
              { char: 'A', x: 0, y: -14, rotate: 5, delay: 0.92, accent: false },
              { char: 'T', x: 4, y: 12, rotate: -5, delay: 1.0, accent: false },
              { char: 'I', x: 6, y: -14, rotate: 0, delay: 1.08, accent: false },
              { char: 'O', x: 12, y: 12, rotate: 6, delay: 1.16, accent: false },
              { char: 'N', x: 18, y: -12, rotate: 9, delay: 1.24, accent: false },
            ].map((item, idx) =>
              item.char === ' ' ? (
                <span key={`sp-${idx}`} className="inline-block w-2.5 sm:w-3" aria-hidden="true" />
              ) : (
                <motion.span
                  key={`${item.char}-${idx}`}
                  initial={{
                    opacity: 0,
                    x: item.x,
                    y: item.y,
                    rotate: item.rotate,
                    scale: 1.4,
                    filter: 'blur(3px)',
                  }}
                  animate={{
                    opacity: 1,
                    x: 0,
                    y: 0,
                    rotate: 0,
                    scale: 1,
                    filter: 'blur(0px)',
                  }}
                  transition={{
                    duration: 0.28,
                    delay: item.delay,
                    ease: EASE_MECH,
                  }}
                  className={`inline-block mx-[0.06em] sm:mx-[0.08em] bg-clip-text text-transparent ${
                    item.accent
                      ? 'bg-gradient-to-b from-[#FFFFFF] via-[#00EAFF] to-[#1A7CFF]'
                      : 'bg-gradient-to-b from-[#D6F8FF] via-[#26C2FF] to-[#1565FF]'
                  }`}
                >
                  {item.char}
                </motion.span>
              ),
            )}

            {/* Diagonal electric-cyan light sweep across assembled letters */}
            <motion.span
              aria-hidden="true"
              initial={{ x: '-140%', opacity: 0 }}
              animate={{ x: '260%', opacity: [0, 0.9, 0.9, 0] }}
              transition={{ duration: 0.62, delay: 1.42, ease: EASE_SHARP }}
              className="pointer-events-none absolute inset-y-0 left-0 w-1/3 skew-x-[-24deg] bg-gradient-to-r from-transparent via-[#C8FAFF]/90 to-transparent mix-blend-screen"
            />
          </motion.span>

          {/* Expanding energy underline */}
          <motion.span
            aria-hidden="true"
            initial={{ scaleX: 0, opacity: 0 }}
            animate={{ scaleX: 1, opacity: 0.95 }}
            transition={{ duration: 0.52, delay: 1.28, ease: EASE_SHARP }}
            className="block h-[2px] w-full mt-1 origin-center rounded-full bg-gradient-to-r from-transparent via-[#00E5FF] to-transparent shadow-[0_0_12px_#00C8FF]"
          />
        </span>
      </motion.div>
    </motion.div>
  );
}
