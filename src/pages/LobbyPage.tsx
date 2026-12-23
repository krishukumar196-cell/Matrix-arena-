import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Crown,
  ExternalLink,
  Flame,
  Megaphone,
  Play,
  Trophy,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  fetchVerifiedRankingsCached,
  subscribeActiveTournaments,
} from '../lib/firestoreCache';
import {
  aggregatePlayerRankings,
  formatInr,
  type BrowseModeKey,
} from '../lib/scoring';
import { useAuth } from '../hooks/useAuth';
import {
  DEFAULT_BANNER_TEMPLATES,
  DEFAULT_MODE_TEMPLATES,
  matchesCustomOrStandardMode,
  resolveBannerLink,
  resolveModeRouteParam,
  usePlayerConfig,
} from '../hooks/usePlayerConfig';
import { formatPoints } from '../lib/wallet';
import type { MatchResult, Tournament } from '../types/models';

export function LobbyPage() {
  const { user } = useAuth();
  const {
    customization,
    banners,
    hasCustomBanners,
    modes,
    hasCustomModes,
    loading: configLoading,
  } = usePlayerConfig();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [verifiedResults, setVerifiedResults] = useState<MatchResult[]>([]);
  const [bannerIndex, setBannerIndex] = useState(0);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    if (!db) return;

    return subscribeActiveTournaments(
      (items) => {
        setTournaments(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'tournaments');
      },
    );
  }, []);

  useEffect(() => {
    if (!db) return;
    let cancelled = false;
    void fetchVerifiedRankingsCached(false)
      .then((list) => {
        if (!cancelled) {
          setVerifiedResults(list);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const playerRankings = useMemo(
    () => aggregatePlayerRankings(verifiedResults),
    [verifiedResults],
  );

  const joinableTournaments = useMemo(
    () => tournaments.filter((t) => t.status === 'upcoming'),
    [tournaments],
  );

  const counts = useMemo(() => {
    return {
      upcoming: joinableTournaments.length,
      paid: joinableTournaments.filter((t) => t.entryFee > 0).length,
      free: joinableTournaments.filter((t) => t.entryFee === 0).length,
      openCount: joinableTournaments.length,
      totalPrizePool: joinableTournaments.reduce((sum, t) => sum + t.prizePool, 0),
    };
  }, [joinableTournaments]);

  const slides = useMemo(() => {
    const activeConfigured = hasCustomBanners ? banners.filter((b) => b.active) : [];
    const source = activeConfigured.length > 0 ? activeConfigured : DEFAULT_BANNER_TEMPLATES;

    return source.map((item) => {
      const link = resolveBannerLink(item.link);
      let meta = item.subtitle?.trim() || '';
      if (item.id === 'default_paid_arena' && counts.openCount > 0 && !hasCustomBanners) {
        meta = `${counts.openCount} Open Lobbies · ${formatInr(counts.totalPrizePool)} Prize Pool`;
      } else if (
        item.id === 'default_rankings' &&
        playerRankings.length > 0 &&
        !hasCustomBanners
      ) {
        meta = `${playerRankings.length} Ranked Players · Verified Points`;
      }
      return {
        id: item.id,
        image: item.imageUrl || DEFAULT_BANNER_TEMPLATES[0].imageUrl,
        kicker: item.kicker?.trim() || 'FEATURED ARENA',
        title: item.title,
        meta,
        cta: item.ctaLabel?.trim() || (link.kind === 'external' ? 'Open Link' : 'Explore'),
        link,
      };
    });
  }, [hasCustomBanners, banners, counts.openCount, counts.totalPrizePool, playerRankings.length]);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setBannerIndex((prev) => (prev + 1) % slides.length);
    }, 2800);
    return () => window.clearInterval(timer);
  }, [slides.length, bannerIndex]);

  const safeBannerIdx = slides.length > 0 ? bannerIndex % slides.length : 0;

  const popularModes = useMemo(() => {
    const activeConfigured = hasCustomModes
      ? modes.filter((m) => m.active && m.showInLobby)
      : [];
    const source =
      activeConfigured.length > 0
        ? activeConfigured
        : DEFAULT_MODE_TEMPLATES.filter((m) => m.showInLobby);

    return source.map((m) => ({
      id: m.id,
      routeParam: resolveModeRouteParam(m) as BrowseModeKey | string,
      title: m.label,
      count: joinableTournaments.filter((t) => matchesCustomOrStandardMode(t, m)).length,
      image: m.imageUrl || DEFAULT_BANNER_TEMPLATES[0].imageUrl,
    }));
  }, [hasCustomModes, modes, joinableTournaments]);

  const announcementSafeLink =
    customization.announcementLink && customization.announcementLink.startsWith('/')
      ? customization.announcementLink
      : '/browse/all';

  return (
    <div className="space-y-7">
      {/* Live Admin Announcement Banner */}
      {customization.announcementEnabled && customization.announcementText && (
        <Link
          to={announcementSafeLink}
          className="flex items-center justify-between gap-3 rounded-xl bg-accent/12 border border-accent/45 hover:border-accent px-4 py-2.5 transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Megaphone className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
            <span className="text-xs sm:text-sm font-medium text-white truncate">
              {customization.announcementText}
            </span>
          </div>
          <ChevronRight className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
        </Link>
      )}

      {/* Hero Tournament Showcase */}
      {configLoading ? (
        <div className="h-60 sm:h-72 rounded-2xl border border-[#222938] bg-[#10131A] animate-pulse" />
      ) : (
      <section className="relative overflow-hidden rounded-2xl border border-[#222938] bg-[#10131A]">
        <div
          className="relative h-60 sm:h-72 overflow-hidden touch-pan-y"
          onTouchStart={(e) => {
            touchStartXRef.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (slides.length <= 1 || touchStartXRef.current === null) return;
            const endX = e.changedTouches[0]?.clientX;
            const startX = touchStartXRef.current;
            touchStartXRef.current = null;
            if (typeof endX !== 'number') return;
            const deltaX = endX - startX;
            if (Math.abs(deltaX) < 36) return;
            if (deltaX < 0) {
              setBannerIndex((prev) => (prev + 1) % slides.length);
            } else {
              setBannerIndex((prev) => (prev - 1 + slides.length) % slides.length);
            }
          }}
        >
          <motion.div
            animate={{ x: `-${safeBannerIdx * 100}%` }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="flex h-full w-full"
          >
            {slides.map((slide, idx) => {
              const isExternal = slide.link.kind === 'external';
              const isInteractive = slide.link.kind !== 'none';
              const slideInner = (
                <>
                  <img
                    src={slide.image}
                    alt={slide.title}
                    referrerPolicy="no-referrer"
                    className={`absolute inset-0 w-full h-full object-cover object-top transition-transform duration-300 ${
                      isInteractive ? 'group-hover:scale-[1.02]' : ''
                    }`}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#07080A] via-[#07080A]/50 to-[#07080A]/15" />

                  {isExternal && (
                    <span
                      title="Opens external link"
                      aria-label="External link"
                      className="absolute top-3 right-3 z-20 inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#07080A]/80 border border-accent/45 text-accent backdrop-blur-sm shadow-sm"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  )}

                  <div className="relative z-10 h-full p-4 sm:p-7 flex flex-col justify-end">
                    <div className="flex items-end justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-[10px] sm:text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-accent">
                          {slide.kicker}
                        </div>
                        {idx === 0 ? (
                          <h1 className="font-display text-2xl sm:text-5xl font-bold tracking-wide text-white leading-none mt-1 drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)]">
                            {slide.title}
                          </h1>
                        ) : (
                          <h2 className="font-display text-2xl sm:text-5xl font-bold tracking-wide text-white leading-none mt-1 drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)]">
                            {slide.title}
                          </h2>
                        )}
                        <p className="text-[11px] sm:text-sm font-mono tabular-nums text-slate-200 mt-1.5 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                          {slide.meta}
                        </p>
                      </div>

                      {isInteractive && (
                        <span className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-accent text-on-accent text-xs font-bold tracking-wide shrink-0 group-hover:brightness-110 transition-all">
                          <span>{slide.cta}</span>
                          {isExternal ? (
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="w-4 h-4" aria-hidden="true" />
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                </>
              );

              if (slide.link.kind === 'external') {
                return (
                  <a
                    key={`${slide.id}-${idx}`}
                    href={slide.link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="relative block w-full h-full shrink-0 group"
                  >
                    {slideInner}
                  </a>
                );
              }

              if (slide.link.kind === 'internal') {
                return (
                  <Link
                    key={`${slide.id}-${idx}`}
                    to={slide.link.to}
                    className="relative block w-full h-full shrink-0 group"
                  >
                    {slideInner}
                  </Link>
                );
              }

              return (
                <div
                  key={`${slide.id}-${idx}`}
                  className="relative block w-full h-full shrink-0 select-none"
                >
                  {slideInner}
                </div>
              );
            })}
          </motion.div>

          {/* Subtle Carousel Prev/Next Controls */}
          <button
            type="button"
            aria-label="Previous slide"
            onClick={() => setBannerIndex((prev) => (prev - 1 + slides.length) % slides.length)}
            className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-lg bg-[#07080A]/70 hover:bg-[#07080A] border border-[#2A3242] text-slate-200 items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Next slide"
            onClick={() => setBannerIndex((prev) => (prev + 1) % slides.length)}
            className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-lg bg-[#07080A]/70 hover:bg-[#07080A] border border-[#2A3242] text-slate-200 items-center justify-center transition-colors"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Crisp Segmented Slide Indicator Bar */}
        {slides.length > 1 && (
          <div className="bg-[#0B0D12] border-t border-[#1D222F] px-4 py-2 flex items-center justify-center gap-2">
            {slides.map((slide, idx) => (
              <button
                key={`${slide.id}-${idx}`}
                type="button"
                aria-label={slide.title}
                onClick={() => setBannerIndex(idx)}
                className={`h-1.5 rounded-sm transition-all ${
                  idx === safeBannerIdx ? 'w-7 bg-accent' : 'w-2 bg-[#2B3344] hover:bg-[#414D66]'
                }`}
              />
            ))}
          </div>
        )}
      </section>
      )}

      {/* Exclusive Folders (PAID MATCHES / FREE MATCHES) */}
      <section aria-label="Match divisions" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-wide text-white flex items-center gap-2">
            <Flame className="w-4 h-4 text-accent" aria-hidden="true" />
            <span>{customization.divisionsTitle}</span>
          </h2>
          <Link
            to="/browse/all"
            className="inline-flex items-center min-h-[36px] text-xs font-semibold text-accent hover:text-accent-bright transition-colors whitespace-nowrap"
          >
            All Lobbies →
          </Link>
        </div>

        {configLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <div className="h-52 sm:h-60 rounded-2xl border border-[#222938] bg-[#10131A] animate-pulse" />
            <div className="h-52 sm:h-60 rounded-2xl border border-[#222938] bg-[#10131A] animate-pulse" />
          </div>
        ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Link
            to="/browse/paid"
            className="group relative h-52 sm:h-60 rounded-2xl overflow-hidden border border-[#222938] hover:border-accent transition-colors bg-[#10131A]"
          >
            <img
              src={customization.paidCardImageUrl}
              alt={customization.paidCardTitle}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07080A] via-[#07080A]/40 to-[#07080A]/10" />
            <div className="relative z-10 h-full p-3 sm:p-5 flex flex-col justify-between">
              <div className="text-[10px] sm:text-[11px] font-mono tabular-nums font-semibold text-emerald-300 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                {counts.paid} {counts.paid === 1 ? 'MATCH' : 'MATCHES'}
              </div>
              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-display text-lg sm:text-3xl font-bold tracking-wide text-white leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                    {customization.paidCardTitle}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 min-h-[28px] sm:min-h-[36px] px-2 sm:px-3.5 rounded-lg bg-accent text-on-accent text-[10px] sm:text-[11px] font-bold tracking-wide shrink-0">
                  <Play className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                  PLAY
                </span>
              </div>
            </div>
          </Link>

          <Link
            to="/browse/free"
            className="group relative h-52 sm:h-60 rounded-2xl overflow-hidden border border-[#222938] hover:border-accent transition-colors bg-[#10131A]"
          >
            <img
              src={customization.freeCardImageUrl}
              alt={customization.freeCardTitle}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07080A] via-[#07080A]/40 to-[#07080A]/10" />
            <div className="relative z-10 h-full p-3 sm:p-5 flex flex-col justify-between">
              <div className="text-[10px] sm:text-[11px] font-mono tabular-nums font-semibold text-accent-bright drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                {counts.free} {counts.free === 1 ? 'MATCH' : 'MATCHES'}
              </div>
              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-display text-lg sm:text-3xl font-bold tracking-wide text-white leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                    {customization.freeCardTitle}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 min-h-[28px] sm:min-h-[36px] px-2 sm:px-3.5 rounded-lg bg-accent text-on-accent text-[10px] sm:text-[11px] font-bold tracking-wide shrink-0">
                  <Play className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                  PLAY
                </span>
              </div>
            </div>
          </Link>
        </div>
        )}
      </section>

      {/* Popular Formats (Structured Esports Mode Tiles) */}
      <section aria-label="Popular modes" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg sm:text-2xl font-bold tracking-wide text-white">
            {customization.popularModesTitle}
          </h2>
          <Link
            to="/browse/all"
            className="inline-flex items-center min-h-[34px] text-xs font-semibold text-accent hover:text-accent-bright transition-colors whitespace-nowrap"
          >
            All Folders →
          </Link>
        </div>

        {configLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 sm:gap-3">
            {[0, 1, 2, 3, 4].map((slot) => (
              <div
                key={slot}
                className="aspect-[4/3] rounded-xl border border-[#222938] bg-[#10131A] animate-pulse"
              />
            ))}
          </div>
        ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 sm:gap-3">
          {popularModes.map((item) => (
            <Link
              key={item.id}
              to={`/browse/all/${item.routeParam}`}
              className="group flex flex-col rounded-xl bg-[#10131A] hover:bg-[#161B25] border border-[#222938] hover:border-accent/70 overflow-hidden transition-colors"
            >
              <div className="relative aspect-[4/3] sm:aspect-[16/10] w-full overflow-hidden bg-[#0A0C10]">
                <img
                  src={item.image}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#10131A] via-transparent to-transparent" />
              </div>
              <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                <span className="font-display text-sm sm:text-base font-bold tracking-wide text-white group-hover:text-accent transition-colors truncate">
                  {item.title}
                </span>
                <span
                  className={`font-mono tabular-nums text-[11px] font-bold shrink-0 ${
                    item.count > 0 ? 'text-accent' : 'text-slate-500'
                  }`}
                >
                  {item.count}
                </span>
              </div>
            </Link>
          ))}
        </div>
        )}
      </section>

      {/* Top Players Standings Preview */}
      <section aria-label="Top players ranking" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-wide text-white flex items-center gap-2">
            <Crown className="w-4 h-4 text-accent" aria-hidden="true" />
            <span>{customization.topPlayersTitle}</span>
          </h2>
          <Link
            to="/leaderboard"
            className="inline-flex items-center min-h-[36px] text-xs font-semibold text-accent hover:text-accent-bright transition-colors whitespace-nowrap"
          >
            Full Standings →
          </Link>
        </div>

        {playerRankings.length === 0 ? (
          <Link
            to="/leaderboard"
            className="flex items-center justify-between bg-[#10131A] border border-[#222938] hover:border-[#343E54] rounded-2xl px-4 py-4 transition-colors"
          >
            <div className="flex items-center gap-3">
              <Trophy className="w-5 h-5 text-slate-500" aria-hidden="true" />
              <span className="text-xs text-slate-400">No verified match points yet</span>
            </div>
            <span className="text-xs font-semibold text-accent">Standings →</span>
          </Link>
        ) : (
          <div className="bg-[#10131A] border border-[#222938] rounded-2xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#0C0E13] border-b border-[#1D222F] grid grid-cols-12 text-[11px] font-mono uppercase tracking-wider text-slate-500">
              <div className="col-span-2 sm:col-span-1">Rank</div>
              <div className="col-span-6 sm:col-span-8">Player</div>
              <div className="col-span-4 sm:col-span-3 text-right">Points</div>
            </div>
            <div className="divide-y divide-[#1D222F]">
              {playerRankings.slice(0, 5).map((entry, idx) => {
                const rank = idx + 1;
                const isMe = Boolean(user && entry.userId === user.uid);
                return (
                  <Link
                    key={entry.key}
                    to="/leaderboard"
                    className={`px-4 py-3 grid grid-cols-12 items-center gap-2 hover:bg-[#161B25] transition-colors ${
                      isMe ? 'bg-accent/[0.07]' : ''
                    }`}
                  >
                    <div
                      className={`col-span-2 sm:col-span-1 font-mono tabular-nums text-xs font-bold ${
                        rank === 1
                          ? 'text-accent'
                          : rank === 2
                            ? 'text-slate-200'
                            : rank === 3
                              ? 'text-amber-400'
                              : 'text-slate-400'
                      }`}
                    >
                      #{rank}
                    </div>
                    <div className="col-span-6 sm:col-span-8 min-w-0">
                      <div className="text-sm font-semibold text-white truncate flex items-center gap-1.5">
                        <span className="truncate">{entry.ffIgn}</span>
                        {isMe && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-accent text-on-accent shrink-0">
                            YOU
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                        {entry.totalKills} Kills · {entry.matchesPlayed} Matches
                      </div>
                    </div>
                    <div className="col-span-4 sm:col-span-3 text-right font-mono tabular-nums text-sm font-bold text-accent">
                      {formatPoints(entry.earnedPoints)} Pts
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
