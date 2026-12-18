type TapVariant = 'tap' | 'primary';

const TAP_SAMPLE_RATE = 44100;
const INTRO_SAMPLE_RATE = 24000;
const INTRO_DURATION_SEC = 3.25;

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
  const duration = variant === 'primary' ? 0.026 : 0.019;
  const len = Math.floor(TAP_SAMPLE_RATE * duration);
  const out = new Float32Array(len);

  let phase1 = 0;
  let phase2 = 0;
  let phase3 = 0;
  let prng = variant === 'primary' ? 9137 : 4821;
  let lpNoise = 0;

  for (let i = 0; i < len; i++) {
    const t = i / TAP_SAMPLE_RATE;
    const attack = Math.min(1, t / 0.0007);
    const tailFade = i > len - 110 ? (len - i) / 110 : 1;

    // Deterministic short glass click impulse
    prng = (prng * 1664525 + 1013904223) >>> 0;
    const white = (prng / 0xffffffff) * 2 - 1;
    lpNoise = lpNoise * 0.45 + white * 0.55;
    const clickEnv = Math.exp(-t * 480);

    if (variant === 'primary') {
      const f1 = 68 + 130 * Math.exp(-t * 145);
      const f2 = 270 + 380 * Math.exp(-t * 210);
      phase1 += (2 * Math.PI * f1) / TAP_SAMPLE_RATE;
      phase2 += (2 * Math.PI * f2) / TAP_SAMPLE_RATE;

      const body = Math.sin(phase1) * Math.exp(-t * 125) * 0.36;
      const wood = Math.sin(phase2) * Math.exp(-t * 220) * 0.14;
      const tick = lpNoise * clickEnv * 0.18;

      let confirmPing = 0;
      if (t >= 0.0045) {
        const dt = t - 0.0045;
        const f3 = 960 + 340 * Math.min(1, dt / 0.02);
        phase3 += (2 * Math.PI * f3) / TAP_SAMPLE_RATE;
        confirmPing = Math.sin(phase3) * Math.exp(-dt * 115) * 0.11;
      }

      out[i] = clampSample((body + wood + tick + confirmPing) * attack * tailFade);
    } else {
      const f1 = 58 + 112 * Math.exp(-t * 185);
      const f2 = 240 + 320 * Math.exp(-t * 260);
      phase1 += (2 * Math.PI * f1) / TAP_SAMPLE_RATE;
      phase2 += (2 * Math.PI * f2) / TAP_SAMPLE_RATE;

      const body = Math.sin(phase1) * Math.exp(-t * 165) * 0.34;
      const wood = Math.sin(phase2) * Math.exp(-t * 260) * 0.11;
      const tick = lpNoise * clickEnv * 0.16;

      out[i] = clampSample((body + wood + tick) * attack * tailFade);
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
    el.volume = 0.85;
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

function buildIntroPcm(): Float32Array {
  const len = Math.floor(INTRO_SAMPLE_RATE * INTRO_DURATION_SEC);
  const out = new Float32Array(len);

  let prng = 13579;
  let airyBp = 0;
  let subPhase = 0;
  let beamPhase = 0;
  let chordP1 = 0;
  let chordP2 = 0;
  let chordP3 = 0;
  let endChimePhase = 0;

  for (let i = 0; i < len; i++) {
    const t = i / INTRO_SAMPLE_RATE;
    let sample = 0;

    prng = (prng * 1664525 + 1013904223) >>> 0;
    const white = (prng / 0xffffffff) * 2 - 1;
    airyBp = airyBp * 0.72 + white * 0.28;

    // 0.00s–0.65s: Clean rounded-square logo entrance (warm low thump + subtle tone)
    if (t < 0.65) {
      const f = 54 + 62 * Math.exp(-t * 9);
      subPhase += (2 * Math.PI * f) / INTRO_SAMPLE_RATE;
      const env = Math.min(1, t / 0.018) * Math.exp(-t * 6.5);
      sample += Math.sin(subPhase) * env * 0.26;
      sample += Math.sin(2 * Math.PI * 392 * t) * Math.min(1, t / 0.03) * Math.exp(-t * 7.5) * 0.07;
    }

    // 0.62s–1.52s: Neon lime halo + bokeh bloom
    if (t >= 0.62 && t < 1.56) {
      const dt = t - 0.62;
      const bloomEnv = Math.min(1, dt / 0.16) * Math.exp(-dt * 2.2);
      sample += airyBp * bloomEnv * 0.065;
      sample += Math.sin(2 * Math.PI * 293.66 * dt) * bloomEnv * 0.075;
      sample += Math.sin(2 * Math.PI * 440 * dt) * bloomEnv * 0.065;
    }

    // 1.50s–2.68s: Sleek horizontal light streak + MATRIX ARENA reveal chord
    if (t >= 1.48 && t < 2.75) {
      const dt = t - 1.48;
      const whooshEnv = Math.min(1, dt / 0.06) * Math.exp(-dt * 7.5);
      const beamSubFreq = 64 + 84 * Math.exp(-dt * 9.5);
      beamPhase += (2 * Math.PI * beamSubFreq) / INTRO_SAMPLE_RATE;
      sample += Math.sin(beamPhase) * Math.min(1, dt / 0.012) * Math.exp(-dt * 5.2) * 0.28;
      sample += airyBp * whooshEnv * 0.11;

      const chordEnv = Math.min(1, dt / 0.035) * Math.exp(-dt * 2.35);
      chordP1 += (2 * Math.PI * 293.66) / INTRO_SAMPLE_RATE;
      chordP2 += (2 * Math.PI * 440) / INTRO_SAMPLE_RATE;
      chordP3 += (2 * Math.PI * 659.25) / INTRO_SAMPLE_RATE;
      sample += (Math.sin(chordP1) * 0.11 + Math.sin(chordP2) * 0.085 + Math.sin(chordP3) * 0.075) * chordEnv;
    }

    // 2.62s–3.22s: Floating sparkle dissolve tail
    if (t >= 2.62) {
      const dt = t - 2.62;
      const f = 659.25 - 210 * Math.min(1, dt / 0.45);
      endChimePhase += (2 * Math.PI * f) / INTRO_SAMPLE_RATE;
      const env = Math.min(1, dt / 0.02) * Math.exp(-dt * 6.0);
      sample += Math.sin(endChimePhase) * env * 0.085;
      sample += airyBp * env * 0.04;
    }

    const masterFadeOut = t > INTRO_DURATION_SEC - 0.12 ? (INTRO_DURATION_SEC - t) / 0.12 : 1;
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
  return cls.includes('bg-[#C6FF2E]') || cls.includes('from-[#C6FF2E]');
}

function findInteractiveElement(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  const interactive = target.closest(
    'button, a, [role="button"], [role="tab"], input[type="submit"], input[type="button"], summary',
  );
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
 * Installs pre-warmed, zero-lag global tap sound listeners across the entire app.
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
