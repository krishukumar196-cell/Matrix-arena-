export const DEFAULT_APP_THEME_COLOR = '#C6FF2E';
export const APP_THEME_STORAGE_KEY = 'matrix_arena_app_theme_v1';

export interface AppThemePreset {
  id: string;
  name: string;
  hex: string;
}

export const APP_THEME_PRESETS: AppThemePreset[] = [
  { id: 'neon-lime', name: 'Neon Lime', hex: '#C6FF2E' },
  { id: 'cyber-cyan', name: 'Cyber Cyan', hex: '#00E5FF' },
  { id: 'crimson-fury', name: 'Crimson Red', hex: '#FF3B5C' },
  { id: 'electric-violet', name: 'Royal Violet', hex: '#A855F7' },
  { id: 'hyper-blue', name: 'Hyper Blue', hex: '#3B82F6' },
  { id: 'solar-gold', name: 'Solar Gold', hex: '#FFB800' },
  { id: 'emerald-pulse', name: 'Emerald Green', hex: '#10B981' },
  { id: 'blaze-orange', name: 'Blaze Orange', hex: '#FF6B00' },
];

export interface AppThemeTokens {
  accent: string;
  accentBright: string;
  accentDeep: string;
  accentRgb: string;
  onAccent: '#07080A' | '#FFFFFF';
}

let sessionBootColor: string | null = null;

export function normalizeHexColor(input: string): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(trimmed)) {
    const expanded = trimmed
      .split('')
      .map((ch) => ch + ch)
      .join('')
      .toUpperCase();
    return `#${expanded}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `#${trimmed.toUpperCase()}`;
  }
  return null;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = normalizeHexColor(hex) ?? DEFAULT_APP_THEME_COLOR;
  const raw = normalized.slice(1);
  return {
    r: parseInt(raw.slice(0, 2), 16),
    g: parseInt(raw.slice(2, 4), 16),
    b: parseInt(raw.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const toByte = (n: number) => clamp(n).toString(16).padStart(2, '0').toUpperCase();
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const w = Math.max(0, Math.min(1, weightB));
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex(
    a.r * (1 - w) + b.r * w,
    a.g * (1 - w) + b.g * w,
    a.b * (1 - w) + b.b * w,
  );
}

function srgbChannelToLinear(channel255: number): number {
  const c = channel255 / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  );
}

export function getContrastOnAccent(hex: string): '#07080A' | '#FFFFFF' {
  // High luminance colors (lime, cyan, gold, bright mint/amber) pair crisply with dark #07080A;
  // richer saturated mid-tones (blue, crimson, violet, emerald) pair cleanly with #FFFFFF.
  return getRelativeLuminance(hex) >= 0.36 ? '#07080A' : '#FFFFFF';
}

export function buildThemeTokens(colorHex: string): AppThemeTokens {
  const accent = normalizeHexColor(colorHex) ?? DEFAULT_APP_THEME_COLOR;
  if (accent === DEFAULT_APP_THEME_COLOR) {
    return {
      accent: '#C6FF2E',
      accentBright: '#D9FF6E',
      accentDeep: '#9BE814',
      accentRgb: '198, 255, 46',
      onAccent: '#07080A',
    };
  }
  const { r, g, b } = hexToRgb(accent);
  return {
    accent,
    accentBright: mixHex(accent, '#FFFFFF', 0.28),
    accentDeep: mixHex(accent, '#000000', 0.2),
    accentRgb: `${r}, ${g}, ${b}`,
    onAccent: getContrastOnAccent(accent),
  };
}

function getSafeStorage(explicit?: Storage | null): Storage | null {
  if (explicit !== undefined) return explicit;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadSavedAppThemeColor(storage?: Storage | null): string {
  const target = getSafeStorage(storage);
  if (!target) return DEFAULT_APP_THEME_COLOR;
  try {
    const raw = target.getItem(APP_THEME_STORAGE_KEY);
    return (raw && normalizeHexColor(raw)) || DEFAULT_APP_THEME_COLOR;
  } catch {
    return DEFAULT_APP_THEME_COLOR;
  }
}

export function saveAppThemeColor(hex: string, storage?: Storage | null): string {
  const normalized = normalizeHexColor(hex) ?? DEFAULT_APP_THEME_COLOR;
  const target = getSafeStorage(storage);
  if (target) {
    try {
      if (normalized === DEFAULT_APP_THEME_COLOR) {
        target.removeItem(APP_THEME_STORAGE_KEY);
      } else {
        target.setItem(APP_THEME_STORAGE_KEY, normalized);
      }
    } catch {
      // ignore storage quota errors
    }
  }
  return normalized;
}

export function resetAppThemeColor(storage?: Storage | null): string {
  return saveAppThemeColor(DEFAULT_APP_THEME_COLOR, storage);
}

export function applyAppThemeToDocument(colorHex: string): AppThemeTokens {
  const tokens = buildThemeTokens(colorHex);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.style.setProperty('--matrix-accent', tokens.accent);
    root.style.setProperty('--matrix-accent-bright', tokens.accentBright);
    root.style.setProperty('--matrix-accent-deep', tokens.accentDeep);
    root.style.setProperty('--matrix-accent-rgb', tokens.accentRgb);
    root.style.setProperty('--matrix-on-accent', tokens.onAccent);
    root.style.setProperty('--matrix-preview-accent', tokens.accent);
    root.style.setProperty('--matrix-preview-deep', tokens.accentDeep);
    root.style.setProperty('--matrix-preview-rgb', tokens.accentRgb);
    root.style.setProperty('--matrix-preview-on-accent', tokens.onAccent);
  }
  return tokens;
}

export function applyPreviewThemeToDocument(colorHex: string): AppThemeTokens {
  const tokens = buildThemeTokens(colorHex);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.style.setProperty('--matrix-preview-accent', tokens.accent);
    root.style.setProperty('--matrix-preview-deep', tokens.accentDeep);
    root.style.setProperty('--matrix-preview-rgb', tokens.accentRgb);
    root.style.setProperty('--matrix-preview-on-accent', tokens.onAccent);
  }
  return tokens;
}

export function initAppTheme(): string {
  const saved = loadSavedAppThemeColor();
  if (sessionBootColor === null) {
    sessionBootColor = saved;
  }
  applyAppThemeToDocument(saved);
  return saved;
}

export function getActiveBootThemeColor(): string {
  if (sessionBootColor !== null) return sessionBootColor;
  return loadSavedAppThemeColor();
}

export function findPresetForColor(hex: string): AppThemePreset | undefined {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return undefined;
  return APP_THEME_PRESETS.find((preset) => preset.hex === normalized);
}
