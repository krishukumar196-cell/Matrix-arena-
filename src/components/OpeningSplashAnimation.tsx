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

type SplashStage =
  | 'square-enter'
  | 'square-glow'
  | 'wordmark'
  | 'sparkle-fade'
  | 'exiting';

interface CanvasMote {
  xRatio: number;
  yRatio: number;
  size: number;
  tone: 0 | 1 | 2;
  peakOpacity: number;
  vx: number;
  vy: number;
  delayMs: number;
}

const EASE_SNAPPY = [0.16, 1, 0.3, 1] as const;

const MOTES: CanvasMote[] = Array.from({ length: 34 }, (_, i) => {
  const s1 = Math.sin(i * 19.37 + 1.1) * 43758.5453;
  const s2 = Math.sin(i * 73.19 + 4.7) * 24634.6345;
  const s3 = Math.sin(i * 41.83 + 2.3) * 19283.4712;
  const r1 = s1 - Math.floor(s1);
  const r2 = s2 - Math.floor(s2);
  const r3 = s3 - Math.floor(s3);

  return {
    xRatio: 0.06 + r1 * 0.88,
    yRatio: 0.12 + r2 * 0.76,
    size: i % 6 === 0 ? 4 : i % 3 === 0 ? 3 : 2,
    tone: (i % 3 === 0 ? 0 : i % 2 === 0 ? 1 : 2) as 0 | 1 | 2,
    peakOpacity: i % 3 === 0 ? 0.88 : 0.74,
    vx: (r2 - 0.5) * 8,
    vy: -(10 + r3 * 14),
    delayMs: r1 * 320,
  };
});

function createGlowSprite(rgb: string): HTMLCanvasElement {
  const sprite = document.createElement('canvas');
  sprite.width = 24;
  sprite.height = 24;
  const sctx = sprite.getContext('2d');
  if (sctx) {
    const grad = sctx.createRadialGradient(12, 12, 1, 12, 12, 12);
    grad.addColorStop(0, `rgba(${rgb}, 1)`);
    grad.addColorStop(0.32, `rgba(${rgb}, 0.75)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 24, 24);
  }
  return sprite;
}

export function OpeningSplashAnimation({
  authReady,
  onComplete,
}: OpeningSplashAnimationProps) {
  const prefersReducedMotion = useReducedMotion();
  const config = useOptionalPlayerConfig();
  const logoSrc = config?.customization.logoUrl || '/matrix-logo.png';
  const appName = config?.customization.appName || 'Matrix Arena';

  const [stage, setStage] = useState<SplashStage>(
    prefersReducedMotion ? 'wordmark' : 'square-enter',
  );
  const [sequenceFinished, setSequenceFinished] = useState(Boolean(prefersReducedMotion));

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<SplashStage>(stage);
  stageRef.current = stage;
  const startedAtRef = useRef<number>(0);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Snappy, fluid ~3.6s rhythm matching the reference video (00:01 -> 00:05)
  useEffect(() => {
    if (prefersReducedMotion) {
      setSequenceFinished(true);
      return;
    }

    const startTime = performance.now();
    startedAtRef.current = startTime;
    startIntroSound(startTime);

    const timers = [
      window.setTimeout(() => setStage('square-glow'), 650),
      window.setTimeout(() => setStage('wordmark'), 1500),
      window.setTimeout(() => setStage('sparkle-fade'), 2650),
      window.setTimeout(() => setSequenceFinished(true), 3200),
    ];

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      stopIntroSound();
    };
  }, [prefersReducedMotion]);

  // Single 60fps Canvas bokeh renderer — zero DOM layer bloat, zero mobile lag
  useEffect(() => {
    if (prefersReducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
    };
    resize();
    window.addEventListener('resize', resize);

    const sprites = [
      createGlowSprite('255, 255, 255'),
      createGlowSprite('198, 255, 46'),
      createGlowSprite('132, 204, 22'),
    ];

    let rafId = 0;
    const draw = () => {
      const now = performance.now();
      const elapsed = now - (startedAtRef.current || now);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      if (elapsed >= 620) {
        const activeMs = elapsed - 620;
        const exitFade =
          stageRef.current === 'exiting'
            ? Math.max(0, 1 - Math.max(0, elapsed - 3200) / 360)
            : 1;

        for (let i = 0; i < MOTES.length; i++) {
          const m = MOTES[i];
          const t = activeMs - m.delayMs;
          if (t <= 0) continue;

          const sec = t / 1000;
          const fadeIn = Math.min(1, sec / 0.45);
          const twinkle = 0.7 + 0.3 * Math.sin(sec * 2.8 + i);
          const alpha = m.peakOpacity * fadeIn * twinkle * exitFade;
          if (alpha <= 0.01) continue;

          const x = m.xRatio * w + m.vx * sec;
          const y = m.yRatio * h + m.vy * sec;
          const drawSize = m.size * 4.5;

          ctx.globalAlpha = alpha;
          ctx.drawImage(
            sprites[m.tone],
            x - drawSize * 0.5,
            y - drawSize * 0.5,
            drawSize,
            drawSize,
          );
        }
        ctx.globalAlpha = 1;
      }

      if (stageRef.current !== 'exiting' || elapsed < 3650) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [prefersReducedMotion]);

  useEffect(() => {
    if (!sequenceFinished || !authReady || completedRef.current) return;
    completedRef.current = true;
    setStage('exiting');

    const exitDelay = prefersReducedMotion ? 120 : 420;
    const timer = window.setTimeout(() => {
      stopIntroSound();
      onCompleteRef.current();
    }, exitDelay);

    return () => window.clearTimeout(timer);
  }, [sequenceFinished, authReady, prefersReducedMotion]);

  // Any tap during splash unlocks & syncs intro audio at exact elapsed frame without lag
  const handleWakeSound = () => {
    if (startedAtRef.current > 0) {
      syncIntroSoundOnGesture(startedAtRef.current);
    }
  };

  if (prefersReducedMotion) {
    return (
      <motion.div
        role="status"
        aria-label={`${appName} opening`}
        initial={{ opacity: 1 }}
        animate={{ opacity: stage === 'exiting' ? 0 : 1 }}
        transition={{ duration: 0.14 }}
        className="fixed inset-0 z-[100] bg-[#030503] flex items-center justify-center px-4"
      >
        <div className="flex items-center gap-3 whitespace-nowrap">
          <span className="font-sans text-2xl font-extrabold uppercase tracking-[0.22em] text-[#040507] [-webkit-text-stroke:1.4px_rgba(226,232,240,0.9)] [paint-order:stroke_fill]">
            MATRIX
          </span>
          <span className="font-sans text-2xl font-extrabold uppercase tracking-[0.22em] text-[#C6FF2E]">
            ARENA
          </span>
        </div>
      </motion.div>
    );
  }

  const isSquareEnter = stage === 'square-enter';
  const isSquareGlow = stage === 'square-glow';
  const showLogoCard = isSquareEnter || isSquareGlow;
  const showWordmark = stage === 'wordmark';
  const isExiting = stage === 'exiting';

  return (
    <motion.div
      role="status"
      aria-label={`${appName} opening animation`}
      onPointerDown={handleWakeSound}
      onClick={handleWakeSound}
      initial={{ opacity: 1 }}
      animate={{ opacity: isExiting ? 0 : 1 }}
      transition={{ duration: 0.42, ease: EASE_SNAPPY }}
      className="fixed inset-0 z-[100] bg-[radial-gradient(ellipse_at_center,#0C1706_0%,#050904_54%,#020302_100%)] flex items-center justify-center overflow-hidden select-none px-4"
    >
      {/* Hardware-light 60fps Bokeh Canvas */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full"
      />

      {/* Atmospheric Center Radial Glow */}
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0.12, scale: 0.78 }}
        animate={{
          scale: isSquareEnter ? 0.84 : isSquareGlow ? 1.18 : showWordmark ? 1.3 : 0.95,
          opacity: isExiting
            ? 0
            : isSquareEnter
              ? 0.16
              : isSquareGlow
                ? 0.52
                : showWordmark
                  ? 0.42
                  : 0.2,
        }}
        transition={{ duration: 0.5, ease: EASE_SNAPPY }}
        className="pointer-events-none absolute w-[280px] h-[280px] sm:w-[380px] sm:h-[380px] rounded-full bg-[radial-gradient(circle,rgba(198,255,46,0.42)_0%,rgba(132,204,22,0.12)_45%,transparent_72%)]"
      />

      {/* Central Stage */}
      <div className="relative flex items-center justify-center w-full max-w-2xl h-56">
        {/* Beats 1 & 2 (00:01 -> 00:02): Rounded-Square App Icon Badge */}
        <motion.div
          initial={{ opacity: 0, scale: 0.84 }}
          animate={
            showLogoCard
              ? { opacity: 1, scale: isSquareEnter ? 0.95 : 1.03 }
              : { opacity: 0, scale: 0.86 }
          }
          transition={{ duration: 0.42, ease: EASE_SNAPPY }}
          className="relative flex items-center justify-center pointer-events-none"
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-4 rounded-[34px] bg-[radial-gradient(circle,rgba(198,255,46,0.46)_0%,transparent_72%)] transition-opacity duration-400 ${
              isSquareGlow ? 'opacity-85' : 'opacity-20'
            }`}
          />

          <div
            className={`relative w-28 h-28 sm:w-32 sm:h-32 rounded-[24px] bg-[#040704] p-2.5 flex items-center justify-center overflow-hidden transition-[border-color,box-shadow] duration-400 ${
              isSquareGlow
                ? 'border-2 border-[#C6FF2E] shadow-[0_0_36px_rgba(198,255,46,0.5)]'
                : 'border border-[#C6FF2E]/55 shadow-[0_0_16px_rgba(198,255,46,0.18)]'
            }`}
          >
            <img
              src={logoSrc}
              alt={`${appName} Logo`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain rounded-xl"
            />
          </div>
        </motion.div>

        {/* Beat 3 (00:03): Sleek Horizontal Optical Streak + Wide Capital MATRIX ARENA */}
        <motion.div
          aria-hidden="true"
          initial={{ scaleX: 0, opacity: 0 }}
          animate={
            showWordmark
              ? { scaleX: 1, opacity: 0.85 }
              : { scaleX: 0.25, opacity: 0 }
          }
          transition={{ duration: 0.42, ease: EASE_SNAPPY }}
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[86vw] max-w-[460px] h-[2px] bg-gradient-to-r from-transparent via-[#C6FF2E] to-transparent shadow-[0_0_18px_rgba(198,255,46,0.7)]"
        />

        <motion.div
          aria-hidden="true"
          initial={{ opacity: 0, scale: 0.78 }}
          animate={
            showWordmark
              ? { opacity: 0.65, scale: 1 }
              : { opacity: 0, scale: 0.78 }
          }
          transition={{ duration: 0.42, ease: EASE_SNAPPY }}
          className="pointer-events-none absolute -translate-x-16 sm:-translate-x-24 w-56 sm:w-72 h-20 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(198,255,46,0.34)_0%,rgba(198,255,46,0.09)_48%,transparent_72%)]"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={
            showWordmark
              ? { opacity: 1, scale: 1 }
              : { opacity: 0, scale: 1.04 }
          }
          transition={{
            duration: showWordmark ? 0.42 : 0.36,
            delay: showWordmark ? 0.08 : 0,
            ease: EASE_SNAPPY,
          }}
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
        >
          <div className="flex items-center justify-center gap-3.5 sm:gap-5 whitespace-nowrap tracking-[0.24em] sm:tracking-[0.3em]">
            <span className="font-sans text-[1.5rem] sm:text-[2.25rem] font-extrabold uppercase leading-none text-[#030405] [-webkit-text-stroke:1.4px_rgba(226,245,204,0.92)] [paint-order:stroke_fill] drop-shadow-[0_0_14px_rgba(198,255,46,0.3)]">
              MATRIX
            </span>
            <span className="font-sans text-[1.5rem] sm:text-[2.25rem] font-extrabold uppercase leading-none text-[#C6FF2E] drop-shadow-[0_0_18px_rgba(198,255,46,0.62)]">
              ARENA
            </span>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}
