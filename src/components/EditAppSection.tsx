import React, { useEffect, useId, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  ChevronDown,
  Palette,
  Pipette,
  RotateCcw,
  RotateCw,
  Sparkles,
} from 'lucide-react';
import {
  APP_THEME_PRESETS,
  DEFAULT_APP_THEME_COLOR,
  applyAppThemeToDocument,
  applyPreviewThemeToDocument,
  findPresetForColor,
  getActiveBootThemeColor,
  loadSavedAppThemeColor,
  normalizeHexColor,
  saveAppThemeColor,
} from '../lib/appTheme';
import { usePlayerConfig } from '../hooks/usePlayerConfig';

const PRESET_SWATCH_BG: Record<string, string> = {
  'neon-lime': 'bg-[#C6FF2E]',
  'cyber-cyan': 'bg-[#00E5FF]',
  'crimson-fury': 'bg-[#FF3B5C]',
  'electric-violet': 'bg-[#A855F7]',
  'hyper-blue': 'bg-[#3B82F6]',
  'solar-gold': 'bg-[#FFB800]',
  'emerald-pulse': 'bg-[#10B981]',
  'blaze-orange': 'bg-[#FF6B00]',
};

export function EditAppSection() {
  const prefersReducedMotion = useReducedMotion();
  const { customization } = usePlayerConfig();
  const colorInputId = useId();

  const activeBootColor = getActiveBootThemeColor();
  const [expanded, setExpanded] = useState(false);
  const [selectedColor, setSelectedColor] = useState<string>(() => loadSavedAppThemeColor());
  const [restarting, setRestarting] = useState(false);

  const activePreset = findPresetForColor(activeBootColor);
  const selectedPreset = findPresetForColor(selectedColor);
  const hasPendingChange = selectedColor !== activeBootColor;

  const activeLabel = activePreset ? activePreset.name : activeBootColor;
  const selectedLabel = selectedPreset ? selectedPreset.name : selectedColor;

  useEffect(() => {
    applyPreviewThemeToDocument(selectedColor);
  }, [selectedColor]);

  const handleSelectColor = (rawColor: string) => {
    const normalized = normalizeHexColor(rawColor);
    if (!normalized) return;
    setSelectedColor(normalized);
  };

  const handleRestartApp = () => {
    if (restarting) return;
    setRestarting(true);
    const committed = saveAppThemeColor(selectedColor);
    applyAppThemeToDocument(committed);

    const delayMs = prefersReducedMotion ? 120 : 420;
    window.setTimeout(() => {
      window.location.reload();
    }, delayMs);
  };

  const customLogo = customization.logoUrl;
  const logoSrc =
    customLogo && customLogo !== '/matrix-logo.png' ? customLogo : '/matrix-logo-hero.png';

  return (
    <>
      <section
        aria-label="Edit App Theme"
        className="bg-[#10131A] border border-[#222938] rounded-2xl overflow-hidden transition-colors"
      >
        <button
          type="button"
          data-tap-sound="true"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2.5 text-left hover:bg-[#141822] transition-colors group"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-accent/12 border border-accent/35 flex items-center justify-center text-accent shrink-0">
              <Palette className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <span className="block text-sm font-bold text-white group-hover:text-accent transition-colors truncate">
                Edit App
              </span>
              <span className="block text-[11px] text-slate-400 truncate">
                App Color Theme &bull; {activeLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasPendingChange ? (
              <span className="px-2 py-0.5 rounded-md bg-[var(--matrix-preview-accent)] text-[var(--matrix-preview-on-accent)] text-[10px] font-bold uppercase tracking-wider">
                Restart Ready
              </span>
            ) : (
              <span
                aria-hidden="true"
                className="w-4 h-4 rounded-full bg-accent border border-white/25 shadow-[0_0_10px_rgba(var(--matrix-accent-rgb),0.45)]"
              />
            )}
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                expanded ? 'rotate-180 text-accent' : ''
              }`}
              aria-hidden="true"
            />
          </div>
        </button>

        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              key="edit-app-panel"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
              animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden border-t border-[#1D2330]"
            >
              <div className="p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Choose App Color
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Pick your favorite accent color, then restart app to apply everywhere.
                    </p>
                  </div>
                  {selectedColor !== DEFAULT_APP_THEME_COLOR && (
                    <button
                      type="button"
                      data-tap-sound="true"
                      onClick={() => handleSelectColor(DEFAULT_APP_THEME_COLOR)}
                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg bg-[#0C0E13] hover:bg-[#171C26] border border-[#2C3446] text-[11px] font-semibold text-slate-300 hover:text-white shrink-0 transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      Default
                    </button>
                  )}
                </div>

                {/* Preset Swatches Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {APP_THEME_PRESETS.map((preset) => {
                    const isSelected = selectedColor === preset.hex;
                    const swatchBg = PRESET_SWATCH_BG[preset.id] || 'bg-[#C6FF2E]';
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-tap-sound="true"
                        onClick={() => handleSelectColor(preset.hex)}
                        aria-pressed={isSelected}
                        className={`min-h-[46px] px-3 py-2 rounded-xl border flex items-center gap-2.5 text-left transition-all active:scale-[0.98] ${
                          isSelected
                            ? 'bg-[#171C26] border-[var(--matrix-preview-accent)] shadow-[0_0_14px_rgba(var(--matrix-preview-rgb),0.2)] text-white'
                            : 'bg-[#0C0E13] border-[#222938] hover:border-[#374157] text-slate-300'
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded-full ${swatchBg} border border-white/20 flex items-center justify-center shrink-0`}
                        >
                          {isSelected && (
                            <Check
                              className="w-3 h-3 text-[var(--matrix-preview-on-accent)] stroke-[3]"
                              aria-hidden="true"
                            />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-bold leading-tight truncate">
                            {preset.name}
                          </span>
                          <span className="block text-[10px] font-mono text-slate-400">
                            {preset.hex}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Color Picker + Live Theme Preview */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
                  <label
                    htmlFor={colorInputId}
                    className="min-h-[56px] px-3.5 py-2.5 rounded-xl bg-[#0C0E13] border border-[#222938] hover:border-[var(--matrix-preview-accent)]/60 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-9 h-9 rounded-lg bg-[var(--matrix-preview-accent)] text-[var(--matrix-preview-on-accent)] border border-white/20 flex items-center justify-center shrink-0 shadow-[0_0_12px_rgba(var(--matrix-preview-rgb),0.3)]">
                        <Pipette className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <span className="block text-xs font-bold text-white truncate">
                          Custom Color
                        </span>
                        <span className="block text-[11px] font-mono text-slate-400">
                          {selectedColor}
                        </span>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-[#171C26] border border-[#2C3446] text-[11px] font-semibold text-slate-200 shrink-0">
                      Pick
                    </span>
                    <input
                      id={colorInputId}
                      type="color"
                      value={selectedColor}
                      onChange={(e) => handleSelectColor(e.target.value)}
                      className="sr-only"
                    />
                  </label>

                  {/* Live Theme Preview Card */}
                  <div className="rounded-xl bg-[#0C0E13] border border-[var(--matrix-preview-accent)]/40 px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--matrix-preview-accent)]">
                        <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>Live Preview</span>
                      </div>
                      <div className="text-xs font-bold text-white truncate mt-0.5">
                        {selectedLabel}
                      </div>
                    </div>
                    <span className="inline-flex items-center justify-center min-h-[34px] px-3 rounded-lg bg-gradient-to-r from-[var(--matrix-preview-accent)] to-[var(--matrix-preview-deep)] text-[var(--matrix-preview-on-accent)] text-xs font-bold whitespace-nowrap shrink-0 shadow-[0_4px_14px_rgba(var(--matrix-preview-rgb),0.28)]">
                      Join Match
                    </span>
                  </div>
                </div>

                {/* Smooth App Restart Prompt (Appears Immediately on Color Change) */}
                <AnimatePresence initial={false}>
                  {hasPendingChange && (
                    <motion.div
                      key="restart-prompt"
                      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
                      animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      className="rounded-xl bg-[#0C0E13] border border-[var(--matrix-preview-accent)]/70 shadow-[0_8px_24px_rgba(var(--matrix-preview-rgb),0.16)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-[var(--matrix-preview-accent)] shrink-0 animate-pulse" />
                          <span>Theme ready: {selectedLabel}</span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Tap App Restart to reload Matrix Arena in your chosen color.
                        </p>
                      </div>

                      <button
                        type="button"
                        data-tap-sound="true"
                        disabled={restarting}
                        onClick={handleRestartApp}
                        className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-[var(--matrix-preview-accent)] to-[var(--matrix-preview-deep)] hover:brightness-110 text-[var(--matrix-preview-on-accent)] text-xs font-bold whitespace-nowrap shrink-0 shadow-[0_4px_16px_rgba(var(--matrix-preview-rgb),0.34)] transition-all active:scale-95 disabled:opacity-70"
                      >
                        <RotateCw
                          className={`w-4 h-4 ${restarting ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        {restarting ? 'Restarting...' : 'App Restart'}
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* Smooth Restart Transition Overlay */}
      <AnimatePresence>
        {restarting && (
          <motion.div
            key="app-restart-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.08 : 0.28, ease: 'easeOut' }}
            role="status"
            aria-live="assertive"
            className="fixed inset-0 z-[9999] bg-[#07080A] flex flex-col items-center justify-center gap-4 px-6 text-center"
          >
            <div className="relative w-20 h-20 flex items-center justify-center">
              <span className="absolute -inset-2 rounded-full border-2 border-transparent border-t-accent border-r-accent-deep animate-spin" />
              <div className="w-full h-full rounded-full bg-black border-2 border-accent/85 shadow-[0_0_28px_rgba(var(--matrix-accent-rgb),0.38)] overflow-hidden p-0.5">
                <img
                  src={logoSrc}
                  alt={customization.appName}
                  className="w-full h-full object-contain rounded-full"
                />
              </div>
            </div>
            <div>
              <p className="font-display text-2xl font-bold tracking-wide text-white uppercase">
                Restarting App
              </p>
              <p className="text-xs text-accent mt-1 font-medium">
                Applying {selectedLabel} theme...
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
