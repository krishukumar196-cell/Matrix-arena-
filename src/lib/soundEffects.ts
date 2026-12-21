type TapVariant = 'tap' | 'primary';

const TAP_SAMPLE_RATE = 44100;
const INTRO_SAMPLE_RATE = 24000;
const INTRO_DURATION_SEC = 4.7;

let sharedCtx: AudioContext | null = null;
let tapPcmCache: Record<TapVariant, Float32Array> | null = null;
let tapBufferCache: Record<TapVariant, AudioBuffer> | null = null;
let tapWavUrlCache: Record<TapVariant, string> | null = null;
let tapAudioPool: Record<TapVariant, HTMLAudioElement[]> | null = null;
const tapPoolCursor: Record<TapVariant, number> = { tap: 0, primary: 0 };

let introBufferCache: AudioBuffer | null = null;
let introWavUrlCache: string | null = null;
let introAudioEl: HTMLAudioElement | null = null;
let activeIntroSource: AudioBufferSourceNode | null = null;
let introSoundStarted = false;
let lastPlayedTapMs = 0;

function clampSample(v: number): number {
  if (v > 0.96) return 0.96;
  if (v < -0.96) return -0.96;
  return v;
}

function encodeWavDataUrl(samples: Float32Array, sampleRate: number): string {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunkSize, bytes.length)));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function buildTapPcm(variant: TapVariant): Float32Array {
  // Smooth rising pitch sweep creates an authentic soft "water-drop / bubbly" touch feel
  const duration = variant === 'primary' ? 0.064 : 0.046;
  const len = Math.floor(TAP_SAMPLE_RATE * duration);
  const out = new Float32Array(len);

  let phase1 = 0;
  let phase2 = 0;

  for (let i = 0; i < len; i++) {
    const t = i / TAP_SAMPLE_RATE;
    // Soft raised-cosine onset (zero harsh click) + clean tail fade
    const attack = t < 0.0035 ? 0.5 - 0.5 * Math.cos((Math.PI * t) / 0.0035) : 1;
    const tailFade = i > len - 180 ? (len - i) / 180 : 1;

    if (variant === 'primary') {
      // Main soft bubble rising 410 Hz -> 860 Hz
      const f1 = 410 + 450 * (1 - Math.exp(-t * 88));
      phase1 += (2 * Math.PI * f1) / TAP_SAMPLE_RATE;
      const mainBubble =
        (Math.sin(phase1) * 0.21 + Math.sin(phase1 * 2) * 0.025) * Math.exp(-t * 68);

      // Gentle second mini-bubble sparkle at 20ms rising 640 Hz -> 1060 Hz
      let miniBubble = 0;
      if (t >= 0.02) {
        const dt = t - 0.02;
        const f2 = 640 + 420 * (1 - Math.exp(-dt * 110));
        phase2 += (2 * Math.PI * f2) / TAP_SAMPLE_RATE;
        const attack2 = dt < 0.003 ? 0.5 - 0.5 * Math.cos((Math.PI * dt) / 0.003) : 1;
        miniBubble = Math.sin(phase2) * Math.exp(-dt * 92) * attack2 * 0.11;
      }

      out[i] = clampSample((mainBubble + miniBubble) * attack * tailFade);
    } else {
      // Feather-soft single bubble pop rising 350 Hz -> 760 Hz
      const f1 = 350 + 410 * (1 - Math.exp(-t * 95));
      phase1 += (2 * Math.PI * f1) / TAP_SAMPLE_RATE;
      const bubble =
        (Math.sin(phase1) * 0.2 + Math.sin(phase1 * 2) * 0.022) * Math.exp(-t * 78);

      out[i] = clampSample(bubble * attack * tailFade);
    }
  }

  return out;
}

function ensureTapPcm(): Record<TapVariant, Float32Array> {
  if (!tapPcmCache) {
    tapPcmCache = {
      tap: buildTapPcm('tap'),
      primary: buildTapPcm('primary'),
    };
  }
  return tapPcmCache;
}

function ensureTapWavPool(): Record<TapVariant, HTMLAudioElement[]> | null {
  if (typeof Audio === 'undefined') return null;
  if (tapAudioPool) return tapAudioPool;

  if (!tapWavUrlCache) {
    const pcm = ensureTapPcm();
    tapWavUrlCache = {
      tap: encodeWavDataUrl(pcm.tap, TAP_SAMPLE_RATE),
      primary: encodeWavDataUrl(pcm.primary, TAP_SAMPLE_RATE),
    };
  }

  const makeEl = (src: string) => {
    const el = new Audio(src);
    el.preload = 'auto';
    el.volume = 0.72;
    return el;
  };

  tapAudioPool = {
    tap: [makeEl(tapWavUrlCache.tap), makeEl(tapWavUrlCache.tap)],
    primary: [makeEl(tapWavUrlCache.primary), makeEl(tapWavUrlCache.primary)],
  };
  return tapAudioPool;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedCtx && sharedCtx.state !== 'closed') return sharedCtx;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  try {
    sharedCtx = new AudioCtx({ latencyHint: 'interactive' });
  } catch {
    try {
      sharedCtx = new AudioCtx();
    } catch {
      return null;
    }
  }

  tapBufferCache = null;
  introBufferCache = null;
  return sharedCtx;
}

function ensureTapBuffers(ctx: AudioContext): Record<TapVariant, AudioBuffer> {
  if (tapBufferCache && tapBufferCache.tap.sampleRate === TAP_SAMPLE_RATE) {
    return tapBufferCache;
  }
  const pcm = ensureTapPcm();
  const makeBuf = (samples: Float32Array) => {
    const buf = ctx.createBuffer(1, samples.length, TAP_SAMPLE_RATE);
    buf.getChannelData(0).set(samples);
    return buf;
  };
  tapBufferCache = {
    tap: makeBuf(pcm.tap),
    primary: makeBuf(pcm.primary),
  };
  return tapBufferCache;
}

function addMechanicalSnap(
  t: number,
  triggerTime: number,
  baseHz: number,
  gain: number,
  noiseSample: number,
): number {
  if (t < triggerTime || t > triggerTime + 0.14) return 0;
  const dt = t - triggerTime;
  const attack = Math.min(1, dt / 0.004);
  const decay = Math.exp(-dt * 34);
  const tone =
    Math.sin(2 * Math.PI * (baseHz + baseHz * 1.4 * Math.exp(-dt * 45)) * dt) *
    0.72 +
    Math.sin(2 * Math.PI * (baseHz * 3.1) * dt) * Math.exp(-dt * 55) * 0.28;
  const crunch = noiseSample * Math.exp(-dt * 75) * 0.42;
  return (tone + crunch) * attack * decay * gain;
}

function buildIntroPcm(): Float32Array {
  const len = Math.floor(INTRO_SAMPLE_RATE * INTRO_DURATION_SEC);
  const out = new Float32Array(len);

  let prng = 13579;
  let lpNoise = 0;
  let hpPrev = 0;
  let subPhase = 0;
  let flashSubPhase = 0;
  let zapPhase = 0;
  let sweepPhase = 0;
  let slicePhase = 0;
  let chordP1 = 0;
  let chordP2 = 0;
  let chordP3 = 0;

  const letterHits = [1.75, 1.825, 1.9, 1.975, 2.05, 2.125];

  for (let i = 0; i < len; i++) {
    const t = i / INTRO_SAMPLE_RATE;
    let sample = 0;

    prng = (prng * 1664525 + 1013904223) >>> 0;
    const white = (prng / 0xffffffff) * 2 - 1;
    lpNoise = lpNoise * 0.78 + white * 0.22;
    const crispNoise = white - hpPrev;
    hpPrev = hpPrev * 0.7 + white * 0.3;

    // Scene 1 (0.00s - 1.45s): Deep dark atmospheric drone & energy pulse
    if (t < 1.55) {
      const pulseHz = 44 + 18 * Math.min(1, t / 1.2);
      subPhase += (2 * Math.PI * pulseHz) / INTRO_SAMPLE_RATE;
      const swell = Math.min(1, t / 0.24) * (t > 1.2 ? Math.max(0, 1 - (t - 1.2) / 0.35) : 1);
      sample += Math.sin(subPhase) * swell * 0.14;
      sample += lpNoise * swell * 0.025;
    }

    // Scene 2 (0.45s - 1.15s): Mechanical lock snaps (cheek wings, skull halves, jaw fangs)
    sample += addMechanicalSnap(t, 0.45, 165, 0.22, crispNoise);
    sample += addMechanicalSnap(t, 0.68, 128, 0.26, crispNoise);
    sample += addMechanicalSnap(t, 0.92, 92, 0.32, crispNoise);

    // Scene 2 (1.16s - 1.52s): Intense neon-green eye ignition + electrical arc crackle
    if (t >= 1.16 && t < 1.58) {
      const dt = t - 1.16;
      const zapEnv = Math.min(1, dt / 0.015) * Math.exp(-dt * 8.5);
      const zapFreq = 520 + 1350 * (1 - Math.exp(-dt * 9)) + Math.sin(dt * 190) * 140;
      zapPhase += (2 * Math.PI * zapFreq) / INTRO_SAMPLE_RATE;
      const crackle = Math.abs(crispNoise) > 0.55 ? crispNoise * 0.25 : crispNoise * 0.06;
      sample += (Math.sin(zapPhase) * 0.14 + crackle) * zapEnv;
    }

    // Scene 2 (1.46s - 2.05s): Complete wolf/predator emblem energy flash impact
    if (t >= 1.46 && t < 2.25) {
      const dt = t - 1.46;
      const subF = 112 * Math.exp(-dt * 9.5) + 40;
      flashSubPhase += (2 * Math.PI * subF) / INTRO_SAMPLE_RATE;
      const boomEnv = Math.min(1, dt / 0.01) * Math.exp(-dt * 4.6);
      sample += Math.sin(flashSubPhase) * boomEnv * 0.34;
      sample += lpNoise * Math.min(1, dt / 0.025) * Math.exp(-dt * 7.2) * 0.12;
    }

    // Scene 3 (1.75s - 2.24s): 6 sequential mechanical metallic letter hits (M-A-T-R-I-X)
    for (let li = 0; li < letterHits.length; li++) {
      sample += addMechanicalSnap(t, letterHits[li], 260 + li * 38, 0.16, crispNoise);
    }

    // Scene 3 (2.18s - 2.58s): Sleek neon-green metallic light sweep across MATRIX
    if (t >= 2.18 && t < 2.62) {
      const dt = t - 2.18;
      const sweepEnv = Math.sin(Math.PI * Math.min(1, dt / 0.42));
      const sf = 340 + 980 * (dt / 0.42);
      sweepPhase += (2 * Math.PI * sf) / INTRO_SAMPLE_RATE;
      sample += (Math.sin(sweepPhase) * 0.06 + crispNoise * 0.045) * sweepEnv;
    }

    // Scene 4 (2.55s - 3.12s): ARENA razor downward slice + neon energy burst
    if (t >= 2.55 && t < 3.2) {
      const dt = t - 2.55;
      const sliceF = 1650 * Math.exp(-dt * 12) + 210;
      slicePhase += (2 * Math.PI * sliceF) / INTRO_SAMPLE_RATE;
      const sliceEnv = Math.min(1, dt / 0.012) * Math.exp(-dt * 9.5);
      sample += (Math.sin(slicePhase) * 0.11 + crispNoise * 0.14) * sliceEnv;

      if (dt >= 0.24) {
        const bdt = dt - 0.24;
        const dropEnv = Math.min(1, bdt / 0.012) * Math.exp(-bdt * 4.8);
        sample += Math.sin(2 * Math.PI * (52 + 65 * Math.exp(-bdt * 12)) * bdt) * dropEnv * 0.3;
        sample += lpNoise * dropEnv * 0.09;
      }
    }

    // Scene 4 -> Scene 5 (2.80s - 4.65s): Heroic dark esports power chord & clean tail
    if (t >= 2.8) {
      const dt = t - 2.8;
      const chordEnv = Math.min(1, dt / 0.045) * Math.exp(-dt * 1.45);
      chordP1 += (2 * Math.PI * 146.83) / INTRO_SAMPLE_RATE; // D3
      chordP2 += (2 * Math.PI * 220.0) / INTRO_SAMPLE_RATE; // A3
      chordP3 += (2 * Math.PI * 440.0) / INTRO_SAMPLE_RATE; // A4
      sample +=
        (Math.sin(chordP1) * 0.13 +
          Math.sin(chordP2) * 0.095 +
          Math.sin(chordP3) * 0.055) *
        chordEnv;
      sample += lpNoise * chordEnv * 0.025;
    }

    const masterFadeOut =
      t > INTRO_DURATION_SEC - 0.24 ? (INTRO_DURATION_SEC - t) / 0.24 : 1;
    out[i] = clampSample(sample * Math.max(0, masterFadeOut));
  }

  return out;
}

function ensureIntroWavUrl(): string {
  if (!introWavUrlCache) {
    introWavUrlCache = encodeWavDataUrl(buildIntroPcm(), INTRO_SAMPLE_RATE);
  }
  return introWavUrlCache;
}

function ensureIntroBuffer(ctx: AudioContext): AudioBuffer {
  if (introBufferCache) return introBufferCache;
  const pcm = buildIntroPcm();
  const buf = ctx.createBuffer(1, pcm.length, INTRO_SAMPLE_RATE);
  buf.getChannelData(0).set(pcm);
  introBufferCache = buf;
  return buf;
}

function playFallbackWavTap(variant: TapVariant): void {
  const pool = ensureTapWavPool();
  if (!pool) return;
  const items = pool[variant];
  const idx = tapPoolCursor[variant] % items.length;
  tapPoolCursor[variant] = idx + 1;

  const el = items[idx];
  try {
    el.currentTime = 0;
    const p = el.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {
    // ignore autoplay restriction errors
  }
}

export function warmAudioEngine(): void {
  const ctx = getAudioContext();
  if (ctx) {
    ensureTapBuffers(ctx);
  }
  ensureTapWavPool();
}

export async function unlockAudioEngine(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  ensureTapBuffers(ctx);
  if (ctx.state !== 'running') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === 'running';
}

function playBufferTap(ctx: AudioContext, variant: TapVariant): void {
  const buffers = ensureTapBuffers(ctx);
  const src = ctx.createBufferSource();
  src.buffer = buffers[variant];
  src.connect(ctx.destination);
  src.start(0);
}

/**
 * Plays a near-zero-latency smartphone tap sound.
 * Never schedules stale delayed callbacks when AudioContext is suspended.
 */
export function playTapSound(
  variant: TapVariant = 'tap',
  opts: { allowWavFallback?: boolean } = {},
): boolean {
  const nowMs = performance.now();
  if (nowMs - lastPlayedTapMs < 42) return true;

  const ctx = getAudioContext();
  if (ctx && ctx.state === 'running') {
    lastPlayedTapMs = nowMs;
    playBufferTap(ctx, variant);
    return true;
  }

  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  if (opts.allowWavFallback) {
    lastPlayedTapMs = nowMs;
    playFallbackWavTap(variant);
    return true;
  }

  return false;
}

function startIntroFromOffset(offsetSec: number): void {
  if (introSoundStarted || offsetSec >= INTRO_DURATION_SEC - 0.35) return;

  const safeOffset = Math.max(0, offsetSec);
  const ctx = getAudioContext();

  if (ctx && ctx.state === 'running') {
    try {
      if (introAudioEl && !introAudioEl.paused) {
        introAudioEl.pause();
      }
      const buf = ensureIntroBuffer(ctx);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.onended = () => {
        if (activeIntroSource === src) activeIntroSource = null;
      };
      activeIntroSource = src;
      introSoundStarted = true;
      src.start(0, safeOffset);
      return;
    } catch {
      // fall through to HTMLAudio fallback
    }
  }

  if (typeof Audio !== 'undefined') {
    try {
      if (!introAudioEl) {
        introAudioEl = new Audio(ensureIntroWavUrl());
        introAudioEl.preload = 'auto';
        introAudioEl.volume = 0.92;
      }
      const el = introAudioEl;
      if (safeOffset > 0.02) {
        if (el.readyState >= 1) {
          el.currentTime = safeOffset;
        } else {
          el.addEventListener(
            'loadedmetadata',
            () => {
              if (!introSoundStarted && el === introAudioEl) {
                el.currentTime = safeOffset;
              }
            },
            { once: true },
          );
        }
      }
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (introSoundStarted || activeIntroSource) {
            el.pause();
            return;
          }
          introSoundStarted = true;
        }).catch(() => {});
      }
    } catch {
      // browser blocked autoplay until gesture
    }
  }
}

function isIntroAudioElementPlaying(): boolean {
  return Boolean(introAudioEl && !introAudioEl.paused && !introAudioEl.ended);
}

export function startIntroSound(splashStartedAtMs: number): void {
  introSoundStarted = false;
  const ctx = getAudioContext();
  if (ctx) {
    ensureIntroBuffer(ctx);
    if (ctx.state === 'running') {
      startIntroFromOffset((performance.now() - splashStartedAtMs) / 1000);
      return;
    }
    ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running' && !introSoundStarted && !isIntroAudioElementPlaying()) {
          const elapsed = (performance.now() - splashStartedAtMs) / 1000;
          if (elapsed < 0.25) {
            startIntroFromOffset(elapsed);
          }
        }
      })
      .catch(() => {});
  }

  // Also try HTMLAudio immediately for Android WebView (setMediaPlaybackRequiresUserGesture(false))
  startIntroFromOffset(0);
}

export function syncIntroSoundOnGesture(splashStartedAtMs: number): void {
  if (introSoundStarted || isIntroAudioElementPlaying()) return;
  const elapsedSec = (performance.now() - splashStartedAtMs) / 1000;
  if (elapsedSec >= INTRO_DURATION_SEC - 0.35) return;

  const ctx = getAudioContext();
  if (ctx) {
    ensureIntroBuffer(ctx);
    if (ctx.state === 'running') {
      startIntroFromOffset(elapsedSec);
      return;
    }
    ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running' && !introSoundStarted && !isIntroAudioElementPlaying()) {
          startIntroFromOffset((performance.now() - splashStartedAtMs) / 1000);
        }
      })
      .catch(() => {});
  }

  startIntroFromOffset(elapsedSec);
}

export function stopIntroSound(): void {
  introSoundStarted = false;
  if (activeIntroSource) {
    try {
      activeIntroSource.stop();
      activeIntroSource.disconnect();
    } catch {
      // already stopped
    }
    activeIntroSource = null;
  }
  if (introAudioEl) {
    try {
      introAudioEl.pause();
      introAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
  }
}

export function isPrimaryInteractiveElement(el: Element): boolean {
  if (el instanceof HTMLButtonElement && el.type === 'submit') return true;
  const cls = typeof el.className === 'string' ? el.className : '';
  return (
    /(?:^|\s)bg-accent(?:\s|$)/.test(cls) ||
    /(?:^|\s)from-accent(?:\s|$)/.test(cls) ||
    cls.includes('bg-[#C6FF2E]') ||
    cls.includes('from-[#C6FF2E]')
  );
}

function findInteractiveElement(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  const interactive = target.closest('[data-tap-sound="true"]');
  if (!interactive) return null;
  if (
    (interactive as HTMLButtonElement).disabled ||
    interactive.getAttribute('aria-disabled') === 'true'
  ) {
    return null;
  }
  return interactive;
}

/**
 * Installs pre-warmed, zero-lag tap sound listeners for bottom navigation bar buttons.
 */
export function installGlobalTapSound(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  warmAudioEngine();
  let lastPointerElement: Element | null = null;
  let lastPointerTime = 0;

  const handleWake = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  };

  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      handleWake();
    }
  };

  const handlePointerDown = (e: PointerEvent) => {
    const interactive = findInteractiveElement(e.target);
    if (!interactive) {
      handleWake();
      return;
    }

    const variant = isPrimaryInteractiveElement(interactive) ? 'primary' : 'tap';
    const playedNow = playTapSound(variant, { allowWavFallback: false });
    if (playedNow) {
      lastPointerElement = interactive;
      lastPointerTime = performance.now();
    }
  };

  const handleClick = (e: MouseEvent) => {
    const interactive = findInteractiveElement(e.target);
    if (!interactive) {
      handleWake();
      return;
    }

    if (
      lastPointerElement === interactive &&
      performance.now() - lastPointerTime < 450
    ) {
      lastPointerElement = null;
      return;
    }
    lastPointerElement = null;

    const variant = isPrimaryInteractiveElement(interactive) ? 'primary' : 'tap';
    playTapSound(variant, { allowWavFallback: true });
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const interactive = findInteractiveElement(e.target);
    if (!interactive) return;
    const variant = isPrimaryInteractiveElement(interactive) ? 'primary' : 'tap';
    playTapSound(variant, { allowWavFallback: true });
  };

  document.addEventListener('touchend', handleWake, { capture: true, passive: true });
  document.addEventListener('pointerup', handleWake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', handleVisibility);
  document.addEventListener('pointerdown', handlePointerDown, { capture: true, passive: true });
  document.addEventListener('click', handleClick, { capture: true, passive: true });
  document.addEventListener('keydown', handleKeyDown, { capture: true, passive: true });

  return () => {
    document.removeEventListener('touchend', handleWake, { capture: true });
    document.removeEventListener('pointerup', handleWake, { capture: true });
    document.removeEventListener('visibilitychange', handleVisibility);
    document.removeEventListener('pointerdown', handlePointerDown, { capture: true });
    document.removeEventListener('click', handleClick, { capture: true });
    document.removeEventListener('keydown', handleKeyDown, { capture: true });
  };
}
