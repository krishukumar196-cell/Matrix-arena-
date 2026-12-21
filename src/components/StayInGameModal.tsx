import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Megaphone } from 'lucide-react';
import { usePlayerConfig } from '../hooks/usePlayerConfig';
import {
  buildInstagramUrl,
  buildTelegramChannelUrl,
  buildWhatsappChannelUrl,
  buildYoutubeUrl,
} from '../lib/supportLinks';

interface StayInGameModalProps {
  open: boolean;
  onClose: () => void;
}

interface ChannelRow {
  id: 'youtube' | 'instagram' | 'telegram' | 'whatsapp';
  title: string;
  subtitle: string;
  ctaLabel: string;
  href: string | null;
}

export function StayInGameModal({ open, onClose }: StayInGameModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const { support } = usePlayerConfig();
  const [missingNotice, setMissingNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setMissingNotice(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const channels: ChannelRow[] = [
    {
      id: 'youtube',
      title: 'Subscribe on YouTube',
      subtitle: 'Match highlights, tips and updates',
      ctaLabel: 'Subscribe',
      href: buildYoutubeUrl(support.youtubeUrl),
    },
    {
      id: 'instagram',
      title: 'Follow on Instagram',
      subtitle: 'Winners, giveaways and daily posts',
      ctaLabel: 'Follow',
      href: buildInstagramUrl(support.instagramUrl),
    },
    {
      id: 'telegram',
      title: 'Join our Telegram',
      subtitle: 'Instant room updates and support',
      ctaLabel: 'Join',
      href: buildTelegramChannelUrl(support.telegramChannelUrl),
    },
    {
      id: 'whatsapp',
      title: 'Join our WhatsApp channel',
      subtitle: 'Never miss a tournament',
      ctaLabel: 'Join',
      href: buildWhatsappChannelUrl(support.whatsappChannelUrl),
    },
  ];

  const handleUnconfiguredTap = (id: ChannelRow['id']) => {
    const labelMap: Record<ChannelRow['id'], string> = {
      youtube: 'YouTube',
      instagram: 'Instagram',
      telegram: 'Telegram',
      whatsapp: 'WhatsApp',
    };
    setMissingNotice(`${labelMap[id]} link has not been added by Admin yet.`);
  };

  const renderPlatformIcon = (id: ChannelRow['id']) => {
    if (id === 'youtube') {
      return (
        <span className="w-10 h-10 rounded-full bg-[#FF0000] text-white flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(255,0,0,0.28)]">
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M21.58 7.19a2.75 2.75 0 0 0-1.94-1.95C17.93 4.78 12 4.78 12 4.78s-5.93 0-7.64.46A2.75 2.75 0 0 0 2.42 7.2 28.9 28.9 0 0 0 1.96 12a28.9 28.9 0 0 0 .46 4.81 2.75 2.75 0 0 0 1.94 1.95c1.71.46 7.64.46 7.64.46s5.93 0 7.64-.46a2.75 2.75 0 0 0 1.94-1.95c.31-1.59.46-3.2.46-4.81s-.15-3.22-.46-4.81ZM10 15.1V8.9l5.3 3.1-5.3 3.1Z" />
          </svg>
        </span>
      );
    }

    if (id === 'instagram') {
      return (
        <span className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(221,42,123,0.28)]">
          <svg
            className="w-5 h-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="3" width="18" height="18" rx="5" />
            <circle cx="12" cy="12" r="4" />
            <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
          </svg>
        </span>
      );
    }

    if (id === 'telegram') {
      return (
        <span className="w-10 h-10 rounded-full bg-[#229ED9] text-white flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(34,158,217,0.28)]">
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M21.93 3.44a1.1 1.1 0 0 0-1.13-.17L2.64 10.48a1.1 1.1 0 0 0 .06 2.07l4.66 1.56 1.8 5.66a1.1 1.1 0 0 0 1.84.42l2.63-2.67 4.74 3.5a1.1 1.1 0 0 0 1.72-.66l2.44-15.69a1.1 1.1 0 0 0-.6-1.23ZM9.66 14.37l-.72 3.16-1.08-3.41 9.57-6.12-7.77 6.37Z" />
          </svg>
        </span>
      );
    }

    return (
      <span className="w-10 h-10 rounded-full bg-[#25D366] text-white flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(37,211,102,0.28)]">
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12.04 2C6.51 2 2.02 6.49 2.02 12.02c0 1.77.46 3.5 1.34 5.02L2 22l5.1-1.34a9.97 9.97 0 0 0 4.94 1.31h.01c5.53 0 10.02-4.49 10.02-10.02A10.02 10.02 0 0 0 12.04 2Zm5.83 14.23c-.24.68-1.42 1.3-1.97 1.38-.52.08-1.18.11-1.91-.12-.44-.14-1-.33-1.72-.64-3.03-1.31-5-4.38-5.15-4.58-.15-.2-1.23-1.64-1.23-3.13 0-1.49.78-2.22 1.06-2.52.28-.3.6-.38.8-.38h.58c.19 0 .44-.07.69.52.26.62.87 2.13.95 2.28.08.15.13.33.03.53-.1.2-.15.33-.3.5-.15.18-.32.4-.45.54-.15.15-.3.31-.13.61.18.3.78 1.29 1.68 2.09 1.15 1.03 2.13 1.35 2.43 1.5.3.15.48.13.66-.08.18-.2.75-.88.95-1.18.2-.3.4-.25.68-.15.28.1 1.77.83 2.08.98.3.15.5.23.58.35.08.13.08.73-.17 1.41Z" />
        </svg>
      </span>
    );
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stay-in-game-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.08 : 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            aria-hidden="true"
          />

          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 40 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 40 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full sm:max-w-md bg-[#0E111A] border-t sm:border border-[#232B3D] rounded-t-3xl sm:rounded-3xl px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:p-6 shadow-[0_-16px_48px_rgba(0,0,0,0.75)] max-h-[90dvh] overflow-y-auto"
          >
            {/* Top Grab Handle */}
            <div
              aria-hidden="true"
              className="w-10 h-1 rounded-full bg-[#30394D] mx-auto mb-4 sm:hidden"
            />

            {/* Header with Glowing Megaphone Circle */}
            <div className="text-center space-y-2.5 px-2 pb-5">
              <div className="w-14 h-14 mx-auto rounded-full bg-accent text-on-accent flex items-center justify-center shadow-[0_0_28px_rgba(var(--matrix-accent-rgb),0.45)]">
                <Megaphone className="w-6 h-6" aria-hidden="true" />
              </div>
              <h2
                id="stay-in-game-title"
                className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white leading-tight"
              >
                {support.communityTitle}
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-xs mx-auto">
                {support.communitySubtitle}
              </p>
            </div>

            {/* 4 Channel Action Cards */}
            <div className="space-y-2.5">
              {channels.map((channel) => (
                <div
                  key={channel.id}
                  className="rounded-2xl bg-[#151925] border border-[#242C3E] px-3.5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {renderPlatformIcon(channel.id)}
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white leading-tight truncate">
                        {channel.title}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                        {channel.subtitle}
                      </div>
                    </div>
                  </div>

                  {channel.href ? (
                    <a
                      href={channel.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-tap-sound="true"
                      className="inline-flex items-center justify-center min-h-[38px] px-4 rounded-full bg-accent hover:brightness-110 text-on-accent text-xs font-bold whitespace-nowrap shrink-0 transition-all active:scale-95"
                    >
                      {channel.ctaLabel}
                    </a>
                  ) : (
                    <button
                      type="button"
                      data-tap-sound="true"
                      onClick={() => handleUnconfiguredTap(channel.id)}
                      className="inline-flex items-center justify-center min-h-[38px] px-4 rounded-full bg-accent hover:brightness-110 text-on-accent text-xs font-bold whitespace-nowrap shrink-0 transition-all active:scale-95"
                    >
                      {channel.ctaLabel}
                    </button>
                  )}
                </div>
              ))}
            </div>

            {missingNotice && (
              <p
                role="status"
                className="mt-3 text-center text-xs text-amber-300 bg-amber-950/40 border border-amber-800/60 rounded-xl px-3 py-2"
              >
                {missingNotice}
              </p>
            )}

            {/* Bottom Dismiss Control */}
            <button
              type="button"
              data-tap-sound="true"
              onClick={onClose}
              className="mt-4 w-full min-h-[44px] rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-[#151925] transition-colors"
            >
              Maybe later
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
