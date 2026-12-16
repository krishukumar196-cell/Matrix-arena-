import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Crown,
  Flame,
  Play,
  Trophy,
} from 'lucide-react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ARENA_ARTWORK,
  HERO_BANNER_IMAGE,
  MAP_VISUALS,
  aggregatePlayerRankings,
  formatInr,
  isClashSquadMode,
  isCsOrLoneWolfMode,
  isLoneWolfMode,
  type BrowseModeKey,
} from '../lib/scoring';
import { useAuth } from '../hooks/useAuth';
import { formatPoints } from '../lib/wallet';
import type { MatchResult, Tournament, TournamentMode, TournamentStatus } from '../types/models';

export function LobbyPage() {
  const { user } = useAuth();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [verifiedResults, setVerifiedResults] = useState<MatchResult[]>([]);
  const [bannerIndex, setBannerIndex] = useState(0);

  useEffect(() => {
    if (!db) return;

    const q = query(
      collection(db, 'tournaments'),
      orderBy('startTime', 'desc'),
      limit(80),
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: Tournament[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: String(data.title ?? ''),
            mode: data.mode as TournamentMode,
            map: data.map,
            entryFee: Number(data.entryFee ?? 0),
            prizePool: Number(data.prizePool ?? 0),
            perKillPrize: Number(data.perKillPrize ?? 0),
            prizeBreakdown: (data.prizeBreakdown ?? {}) as Record<string, number>,
            scoringRules: data.scoringRules ?? { kill: 1, placement: {} },
            maxSlots: Number(data.maxSlots ?? 48),
            filledSlots: Number(data.filledSlots ?? 0),
            startTime: data.startTime,
            revealAt: data.revealAt,
            status: data.status as TournamentStatus,
            rules: String(data.rules ?? ''),
            upiId: String(data.upiId ?? ''),
            upiQrDataUrl: String(data.upiQrDataUrl ?? ''),
            posterDataUrl: typeof data.posterDataUrl === 'string' ? data.posterDataUrl : '',
            createdAt: data.createdAt ?? null,
          };
        });
        setTournaments(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'tournaments');
      },
    );

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!db) return;
    const rankingsQuery = query(
      collection(db, 'match_results'),
      where('verificationStatus', '==', 'verified'),
      limit(150),
    );
    const unsub = onSnapshot(
      rankingsQuery,
      (snap) => {
        setVerifiedResults(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MatchResult, 'id'>),
          })),
        );
      },
      () => {},
    );
    return unsub;
  }, []);

  const playerRankings = useMemo(
    () => aggregatePlayerRankings(verifiedResults),
    [verifiedResults],
  );

  const counts = useMemo(() => {
    const active = tournaments.filter((t) => t.status !== 'cancelled');
    return {
      upcoming: active.filter((t) => t.status === 'upcoming').length,
      live: active.filter((t) => t.status === 'live').length,
      completed: active.filter((t) => t.status === 'completed').length,
      paid: active.filter((t) => t.entryFee > 0).length,
      free: active.filter((t) => t.entryFee === 0).length,
      solo: active.filter((t) => t.mode === 'BR_SOLO' && !isCsOrLoneWolfMode(t.mode, t.rules)).length,
      duo: active.filter((t) => t.mode === 'BR_DUO' && !isCsOrLoneWolfMode(t.mode, t.rules)).length,
      squad: active.filter((t) => t.mode === 'BR_SQUAD' && !isCsOrLoneWolfMode(t.mode, t.rules)).length,
      clash: active.filter((t) => isClashSquadMode(t.mode, t.rules)).length,
      loneWolf: active.filter((t) => isLoneWolfMode(t.mode, t.rules)).length,
      openCount: active.filter((t) => t.status === 'upcoming' || t.status === 'live').length,
      totalPrizePool: active.reduce((sum, t) => sum + t.prizePool, 0),
    };
  }, [tournaments]);

  const slides = useMemo(
    () => [
      {
        image: ARENA_ARTWORK.promoBanner,
        kicker: 'COMPETITIVE CUSTOM LOBBIES',
        title: 'PLAY & WIN PRIZES',
        meta:
          counts.openCount > 0
            ? `${counts.openCount} Open Lobbies · ${formatInr(counts.totalPrizePool)} Prize Pool`
            : 'Daily Free Fire Custom Rooms',
        cta: 'Enter Paid Arena',
        to: '/browse/paid',
      },
      {
        image: HERO_BANNER_IMAGE,
        kicker: 'WALLET & UPI PAYOUTS',
        title: 'INSTANT WALLET',
        meta: 'Deposit via UPI · Withdraw Winnings Anytime',
        cta: 'Open Wallet',
        to: '/wallet',
      },
      {
        image: MAP_VISUALS.Kalahari.imageUrl || HERO_BANNER_IMAGE,
        kicker: 'SEASON STANDINGS',
        title: 'TOP RANKINGS',
        meta:
          playerRankings.length > 0
            ? `${playerRankings.length} Ranked Players · Verified Points`
            : 'Verified Match Points Leaderboard',
        cta: 'View Ranks',
        to: '/leaderboard',
      },
    ],
    [counts.openCount, counts.totalPrizePool, playerRankings.length],
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setBannerIndex((prev) => (prev + 1) % slides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  const activeSlide = slides[bannerIndex] ?? slides[0];

  const popularModes: {
    key: BrowseModeKey;
    title: string;
    count: number;
    image: string;
  }[] = [
    {
      key: 'BR_SOLO',
      title: 'BR Solo',
      count: counts.solo,
      image: MAP_VISUALS.Bermuda.imageUrl || HERO_BANNER_IMAGE,
    },
    {
      key: 'BR_DUO',
      title: 'BR Duo',
      count: counts.duo,
      image: MAP_VISUALS.Kalahari.imageUrl || HERO_BANNER_IMAGE,
    },
    {
      key: 'BR_SQUAD',
      title: 'BR Squad',
      count: counts.squad,
      image: MAP_VISUALS.Purgatory.imageUrl || HERO_BANNER_IMAGE,
    },
    {
      key: 'CLASH_SQUAD',
      title: 'Clash Squad',
      count: counts.clash,
      image: ARENA_ARTWORK.clashMode,
    },
    {
      key: 'LONE_WOLF',
      title: 'Lone Wolf',
      count: counts.loneWolf,
      image: MAP_VISUALS['Iron Cage'].imageUrl || ARENA_ARTWORK.clashMode,
    },
  ];

  return (
    <div className="space-y-7">
      {/* Hero Tournament Showcase */}
      <section className="relative overflow-hidden rounded-2xl border border-[#222938] bg-[#10131A]">
        <div className="relative h-48 sm:h-64">
          <Link to={activeSlide.to} className="block w-full h-full group">
            <img
              src={activeSlide.image}
              alt={activeSlide.title}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.02]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07080A] via-[#07080A]/50 to-[#07080A]/15" />
            <div className="relative z-10 h-full p-4 sm:p-7 flex flex-col justify-end">
              <div className="flex items-end justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[10px] sm:text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-[#C6FF2E]">
                    {activeSlide.kicker}
                  </div>
                  <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-wide text-white leading-none mt-1 drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)]">
                    {activeSlide.title}
                  </h1>
                  <p className="text-xs sm:text-sm font-mono tabular-nums text-slate-200 mt-1.5 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                    {activeSlide.meta}
                  </p>
                </div>

                <span className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#C6FF2E] text-[#07080A] text-xs font-bold tracking-wide shrink-0 group-hover:brightness-110 transition-all">
                  <span>{activeSlide.cta}</span>
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </span>
              </div>
            </div>
          </Link>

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
        <div className="bg-[#0B0D12] border-t border-[#1D222F] px-4 py-2 flex items-center justify-center gap-2">
          {slides.map((slide, idx) => (
            <button
              key={slide.title}
              type="button"
              aria-label={slide.title}
              onClick={() => setBannerIndex(idx)}
              className={`h-1.5 rounded-sm transition-all ${
                idx === bannerIndex ? 'w-7 bg-[#C6FF2E]' : 'w-2 bg-[#2B3344] hover:bg-[#414D66]'
              }`}
            />
          ))}
        </div>
      </section>

      {/* Exclusive Folders (PAID MATCHES / FREE MATCHES) */}
      <section aria-label="Match divisions" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-wide text-white flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#C6FF2E]" aria-hidden="true" />
            <span>TOURNAMENT DIVISIONS</span>
          </h2>
          <Link
            to="/browse/all"
            className="inline-flex items-center min-h-[36px] text-xs font-semibold text-[#C6FF2E] hover:text-[#E3FF8A] transition-colors whitespace-nowrap"
          >
            All Lobbies →
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Link
            to="/browse/paid"
            className="group relative h-44 sm:h-56 rounded-2xl overflow-hidden border border-[#222938] hover:border-[#C6FF2E] transition-colors bg-[#10131A]"
          >
            <img
              src={ARENA_ARTWORK.paidCard}
              alt="Paid Matches"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07080A] via-[#07080A]/40 to-[#07080A]/10" />
            <div className="relative z-10 h-full p-3.5 sm:p-5 flex flex-col justify-between">
              <div className="text-[11px] font-mono tabular-nums font-semibold text-emerald-300 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                {counts.paid} {counts.paid === 1 ? 'MATCH' : 'MATCHES'}
              </div>
              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-display text-xl sm:text-3xl font-bold tracking-wide text-white leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                    PAID MATCHES
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 min-h-[34px] sm:min-h-[38px] px-2.5 sm:px-3.5 rounded-xl bg-[#C6FF2E] text-[#07080A] text-[11px] font-bold tracking-wide shrink-0">
                  <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                  PLAY
                </span>
              </div>
            </div>
          </Link>

          <Link
            to="/browse/free"
            className="group relative h-44 sm:h-56 rounded-2xl overflow-hidden border border-[#222938] hover:border-[#C6FF2E] transition-colors bg-[#10131A]"
          >
            <img
              src={ARENA_ARTWORK.freeCard}
              alt="Free Matches"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07080A] via-[#07080A]/40 to-[#07080A]/10" />
            <div className="relative z-10 h-full p-3.5 sm:p-5 flex flex-col justify-between">
              <div className="text-[11px] font-mono tabular-nums font-semibold text-[#D9FF6E] drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                {counts.free} {counts.free === 1 ? 'MATCH' : 'MATCHES'}
              </div>
              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-display text-xl sm:text-3xl font-bold tracking-wide text-white leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                    FREE MATCHES
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 min-h-[34px] sm:min-h-[38px] px-2.5 sm:px-3.5 rounded-xl bg-[#C6FF2E] text-[#07080A] text-[11px] font-bold tracking-wide shrink-0">
                  <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                  PLAY
                </span>
              </div>
            </div>
          </Link>
        </div>
      </section>

      {/* Popular Formats (Structured Esports Mode Tiles) */}
      <section aria-label="Popular modes" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-wide text-white">
            POPULAR MODES
          </h2>
          <Link
            to="/browse/all"
            className="inline-flex items-center min-h-[36px] text-xs font-semibold text-[#C6FF2E] hover:text-[#E3FF8A] transition-colors whitespace-nowrap"
          >
            All Folders →
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 sm:gap-3">
          {popularModes.map((item) => (
            <Link
              key={item.key}
              to={`/browse/all/${item.key}`}
              className="group flex flex-col rounded-xl bg-[#10131A] hover:bg-[#161B25] border border-[#222938] hover:border-[#C6FF2E]/70 overflow-hidden transition-colors"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0A0C10]">
                <img
                  src={item.image}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#10131A] via-transparent to-transparent" />
              </div>
              <div className="px-3 py-2.5 flex items-center justify-between gap-2">
                <span className="font-display text-base font-bold tracking-wide text-white group-hover:text-[#C6FF2E] transition-colors truncate">
                  {item.title}
                </span>
                <span
                  className={`font-mono tabular-nums text-[11px] font-bold shrink-0 ${
                    item.count > 0 ? 'text-[#C6FF2E]' : 'text-slate-500'
                  }`}
                >
                  {item.count}
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Top Players Standings Preview */}
      <section aria-label="Top players ranking" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-wide text-white flex items-center gap-2">
            <Crown className="w-4 h-4 text-[#C6FF2E]" aria-hidden="true" />
            <span>TOP PLAYERS</span>
          </h2>
          <Link
            to="/leaderboard"
            className="inline-flex items-center min-h-[36px] text-xs font-semibold text-[#C6FF2E] hover:text-[#E3FF8A] transition-colors whitespace-nowrap"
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
            <span className="text-xs font-semibold text-[#C6FF2E]">Standings →</span>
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
                      isMe ? 'bg-[#C6FF2E]/[0.07]' : ''
                    }`}
                  >
                    <div
                      className={`col-span-2 sm:col-span-1 font-mono tabular-nums text-xs font-bold ${
                        rank === 1
                          ? 'text-[#C6FF2E]'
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
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#C6FF2E] text-[#07080A] shrink-0">
                            YOU
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                        {entry.totalKills} Kills · {entry.matchesPlayed} Matches
                      </div>
                    </div>
                    <div className="col-span-4 sm:col-span-3 text-right font-mono tabular-nums text-sm font-bold text-[#C6FF2E]">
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
