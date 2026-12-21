import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_THEME_PRESETS,
  APP_THEME_STORAGE_KEY,
  DEFAULT_APP_THEME_COLOR,
  buildThemeTokens,
  findPresetForColor,
  getContrastOnAccent,
  hexToRgb,
  loadSavedAppThemeColor,
  normalizeHexColor,
  resetAppThemeColor,
  saveAppThemeColor,
} from './appTheme';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
}

test('normalizeHexColor validates and expands shorthand hex codes', () => {
  assert.equal(normalizeHexColor('#c6ff2e'), '#C6FF2E');
  assert.equal(normalizeHexColor('00e5ff'), '#00E5FF');
  assert.equal(normalizeHexColor('#f0a'), '#FF00AA');
  assert.equal(normalizeHexColor('not-a-hex'), null);
  assert.equal(normalizeHexColor('#12345'), null);
});

test('buildThemeTokens preserves exact default Matrix Arena lime tokens', () => {
  const tokens = buildThemeTokens(DEFAULT_APP_THEME_COLOR);
  assert.deepEqual(tokens, {
    accent: '#C6FF2E',
    accentBright: '#D9FF6E',
    accentDeep: '#9BE814',
    accentRgb: '198, 255, 46',
    onAccent: '#07080A',
  });
});

test('getContrastOnAccent switches foreground between dark carbon and white for readability', () => {
  assert.equal(getContrastOnAccent('#C6FF2E'), '#07080A');
  assert.equal(getContrastOnAccent('#00E5FF'), '#07080A');
  assert.equal(getContrastOnAccent('#FFB800'), '#07080A');
  assert.equal(getContrastOnAccent('#3B82F6'), '#FFFFFF');
  assert.equal(getContrastOnAccent('#A855F7'), '#FFFFFF');
  assert.equal(getContrastOnAccent('#FF3B5C'), '#FFFFFF');
});

test('buildThemeTokens generates cohesive bright, deep, and RGB variants for custom colors', () => {
  const tokens = buildThemeTokens('#3b82f6');
  assert.equal(tokens.accent, '#3B82F6');
  assert.equal(tokens.accentRgb, '59, 130, 246');
  assert.equal(tokens.onAccent, '#FFFFFF');
  assert.deepEqual(hexToRgb(tokens.accent), { r: 59, g: 130, b: 246 });
  assert.notEqual(tokens.accentBright, tokens.accent);
  assert.notEqual(tokens.accentDeep, tokens.accent);
});

test('save, load, and reset persist chosen color reliably in Storage', () => {
  const storage = new MemoryStorage();
  assert.equal(loadSavedAppThemeColor(storage), DEFAULT_APP_THEME_COLOR);

  const saved = saveAppThemeColor('#00e5ff', storage);
  assert.equal(saved, '#00E5FF');
  assert.equal(storage.getItem(APP_THEME_STORAGE_KEY), '#00E5FF');
  assert.equal(loadSavedAppThemeColor(storage), '#00E5FF');

  storage.setItem(APP_THEME_STORAGE_KEY, 'corrupted');
  assert.equal(loadSavedAppThemeColor(storage), DEFAULT_APP_THEME_COLOR);

  saveAppThemeColor('#FF3B5C', storage);
  assert.equal(resetAppThemeColor(storage), DEFAULT_APP_THEME_COLOR);
  assert.equal(storage.getItem(APP_THEME_STORAGE_KEY), null);
  assert.equal(loadSavedAppThemeColor(storage), DEFAULT_APP_THEME_COLOR);
});

test('all preset palettes have valid normalized hexes and findPresetForColor matches case-insensitively', () => {
  for (const preset of APP_THEME_PRESETS) {
    assert.equal(normalizeHexColor(preset.hex), preset.hex);
  }
  assert.equal(findPresetForColor('#00e5ff')?.id, 'cyber-cyan');
  assert.equal(findPresetForColor('#123456'), undefined);
});
