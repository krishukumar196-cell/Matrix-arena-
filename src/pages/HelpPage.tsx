import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Bot,
  ExternalLink,
  Headphones,
} from 'lucide-react';
import { usePlayerConfig } from '../hooks/usePlayerConfig';
import {
  buildTelegramUrl,
  buildWhatsappUrl,
} from '../lib/supportLinks';

export function HelpPage() {
  const { support } = usePlayerConfig();

  const telegramUrl = buildTelegramUrl(support.telegramId);
  const whatsappUrl = buildWhatsappUrl(support.whatsappNumber);

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/profile"
          className="inline-flex items-center gap-2 min-h-[42px] px-3.5 rounded-xl bg-[#10131A] hover:bg-[#171C26] border border-[#222938] text-xs font-semibold text-slate-200 transition-colors"
        >
          <ArrowLeft className="w-4 h-4 text-[#C6FF2E]" aria-hidden="true" />
          Back to Profile
        </Link>
      </div>

      <section className="bg-[#10131A] border border-[#222938] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-start gap-3.5 border-b border-[#1D2330] pb-4">
          <div className="w-11 h-11 rounded-xl bg-[#C6FF2E]/12 border border-[#C6FF2E]/35 flex items-center justify-center text-[#C6FF2E] shrink-0">
            <Headphones className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold text-white tracking-wide">
              Help &amp; Support
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1 leading-relaxed">
              {support.supportNote}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {/* Telegram Support Folder Button */}
          <div className="rounded-2xl bg-[#0C0E13] border border-[#222938] p-4 flex flex-col justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-11 h-11 rounded-xl bg-[#229ED9]/15 border border-[#229ED9]/40 flex items-center justify-center shrink-0">
                <svg
                  className="w-5 h-5 text-[#29B6F6]"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M21.93 3.44a1.1 1.1 0 0 0-1.13-.17L2.64 10.48a1.1 1.1 0 0 0 .06 2.07l4.66 1.56 1.8 5.66a1.1 1.1 0 0 0 1.84.42l2.63-2.67 4.74 3.5a1.1 1.1 0 0 0 1.72-.66l2.44-15.69a1.1 1.1 0 0 0-.6-1.23ZM9.66 14.37l-.72 3.16-1.08-3.41 9.57-6.12-7.77 6.37Z" />
                </svg>
              </span>
              <h2 className="text-base font-bold text-white">Telegram</h2>
            </div>

            {telegramUrl ? (
              <a
                href={telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[46px] px-4 rounded-xl bg-[#229ED9] hover:brightness-110 text-white text-sm font-bold flex items-center justify-center gap-2 transition-all"
              >
                <span>Message on Telegram</span>
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
            ) : (
              <div className="w-full min-h-[46px] px-4 rounded-xl bg-[#141821] border border-[#242C3B] text-slate-400 text-xs font-medium flex items-center justify-center text-center">
                Admin has not added Telegram support yet
              </div>
            )}
          </div>

          {/* WhatsApp Support Folder Button */}
          <div className="rounded-2xl bg-[#0C0E13] border border-[#222938] p-4 flex flex-col justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-11 h-11 rounded-xl bg-[#25D366]/15 border border-[#25D366]/40 flex items-center justify-center shrink-0">
                <svg
                  className="w-5 h-5 text-[#25D366]"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M12.04 2C6.51 2 2.02 6.49 2.02 12.02c0 1.77.46 3.5 1.34 5.02L2 22l5.1-1.34a9.97 9.97 0 0 0 4.94 1.31h.01c5.53 0 10.02-4.49 10.02-10.02A10.02 10.02 0 0 0 12.04 2Zm5.83 14.23c-.24.68-1.42 1.3-1.97 1.38-.52.08-1.18.11-1.91-.12-.44-.14-1-.33-1.72-.64-3.03-1.31-5-4.38-5.15-4.58-.15-.2-1.23-1.64-1.23-3.13 0-1.49.78-2.22 1.06-2.52.28-.3.6-.38.8-.38h.58c.19 0 .44-.07.69.52.26.62.87 2.13.95 2.28.08.15.13.33.03.53-.1.2-.15.33-.3.5-.15.18-.32.4-.45.54-.15.15-.3.31-.13.61.18.3.78 1.29 1.68 2.09 1.15 1.03 2.13 1.35 2.43 1.5.3.15.48.13.66-.08.18-.2.75-.88.95-1.18.2-.3.4-.25.68-.15.28.1 1.77.83 2.08.98.3.15.5.23.58.35.08.13.08.73-.17 1.41Z" />
                </svg>
              </span>
              <h2 className="text-base font-bold text-white">WhatsApp</h2>
            </div>

            {whatsappUrl ? (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[46px] px-4 rounded-xl bg-[#25D366] hover:brightness-110 text-[#051B0D] text-sm font-bold flex items-center justify-center gap-2 transition-all"
              >
                <span>Chat on WhatsApp</span>
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
            ) : (
              <div className="w-full min-h-[46px] px-4 rounded-xl bg-[#141821] border border-[#242C3B] text-slate-400 text-xs font-medium flex items-center justify-center text-center">
                Admin has not added WhatsApp support yet
              </div>
            )}
          </div>
        </div>

        {/* Helpful quick fallback to Matrix Assistant */}
        <div className="pt-2 border-t border-[#1D2330] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-400">
            Want instant match, wallet, or room guidance right now?
          </p>
          <Link
            to="/assistant"
            state={{ from: '/help' }}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-xl bg-[#171C26] hover:bg-[#212836] border border-[#2E3646] text-[#C6FF2E] text-xs font-bold whitespace-nowrap transition-colors"
          >
            <Bot className="w-4 h-4" aria-hidden="true" />
            Ask Matrix Assistant
          </Link>
        </div>
      </section>
    </div>
  );
}
