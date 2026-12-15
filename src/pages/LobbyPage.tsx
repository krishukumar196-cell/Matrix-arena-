import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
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

  // Live verified player rankings synced with Rank page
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
        title: 'PLAY & WIN PRIZES',
        meta:
          counts.openCount > 0
            ? `${counts.openCount} Open · ${formatInr(counts.totalPrizePool)} Pool`
            : 'Free Fire Custom Lobbies',
        to: '/browse/paid',
      },
      {
        image: HERO_BANNER_IMAGE,
        title: 'INSTANT WALLET',
        meta: 'Add Points · Fast Payouts',
        to: '/wallet',
      },
      {
        image: MAP_VISUALS.Kalahari.imageUrl || HERO_BANNER_IMAGE,
        title: 'TOP RANKINGS',
        meta: 'Verified Points Leaderboard',
        to: '/leaderboard',
      },
    ],
    [counts.openCount, counts.totalPrizePool],
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setBannerIndex((prev) => (prev + 1) % slides.length);
    }, 5000);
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
    <div className="space-y-6">
      {/* Compact Visual Promo Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[#242A37] bg-[#101319]">
        <Link to={activeSlide.to} className="block relative h-44 sm:h-56">
          <img
            src={activeSlide.image}
            alt={activeSlide.title}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-top opacity-95"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#07080A] via-[#07080A]/35 to-transparent" />
          <div className="relative z-10 h-full p-4 sm:p-6 flex flex-col justify-end">
            <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-wide text-white leading-none drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
              {activeSlide.title}
            </h1>
            <p className="text-xs font-mono text-[#C6FF2E] mt-1.5 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
              {activeSlide.meta}
            </p>
          </div>
        </Link>

        {/* Minimal Slide Dots */}
        <div className="bg-[#0C0E13] px-4 py-2 flex items-center justify-center gap-1.5">
          {slides.map((slide, idx) => (
            <button
              key={slide.title}
              type="button"
              aria-label={slide.title}
              onClick={() => setBannerIndex(idx)}
              className={`h-1.5 rounded-full transition-all ${
                idx === bannerIndex ? 'w-5 bg-[#C6FF2E]' : 'w-1.5 bg-[#2E3646]'
              }`}
            />
          ))}
        </div>
      </section>

      {/* Exclusive Folders (PAID MATCHES / FREE MATCHES) */}
      <section aria-label="Exclusive match folders" className="space-y-3">
        <h2 className="font-display text-xl font-bold tracking-wide text-white flex items-center gap-2">
          <Flame className="w-4 h-4 text-[#C6FF2E]" aria-hidden="true" />
          <span>Exclusive</span>
        </h2>

        <div className="grid grid-cols-2 gap-3">
          <Link
            to="/browse/paid"
            className="group relative h-44 sm:h-56 rounded-2xl overflow-hidden border border-[#282F3E] hover:border-[#C6FF2E] transition-colors"
          >
            <img
              src={ARENA_ARTWORK.paidCard}
              alt="Paid Matches"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07080A] via-[#07080A]/30 to-transparent" />
            <div className="relative z-10 h-full p-3.5 flex flex-col justify-between">
              <span className="text-[11px] font-mono font-semibold text-emerald-300 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                {counts.paid} Matches
              </span>
              <div className="flex items-end justify-between gap-2">
                <div className="font-display text-lg sm:text-2xl font-bold tracking-wide text-white leading-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                  PAID MATCHES
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#C6FF2E] text-[#07080A] text-[11px] font-bold shrink-0">
                  <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                  PLAY
                </span>
              </div>
            </div>
          </Link>

          <Link
            to="/browse/free"
            className="group relative h-44 sm:h-56 rounded-2xl overflow-hidden border border-[#282F3E] hover:border-[#C6FF2E] transition-colors"
          >
            <img
              src={ARENA_ARTWORK.freeCard}
              alt="Free Matches"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07080A] via-[#07080A]/30 to-transparent" />
            <div className="relative z-10 h-full p-3.5 flex flex-col justify-between">
              <span className="text-[11px] font-mono font-semibold text-[#D9FF6E] drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                {counts.free} Matches
              </span>
              <div className="flex items-end justify-between gap-2">
                <div className="font-display text-lg sm:text-2xl font-bold tracking-wide text-white leading-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                  FREE MATCHES
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#C6FF2E] text-[#07080A] text-[11px] font-bold shrink-0">
                  <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                  PLAY
                </span>
              </div>
            </div>
          </Link>
        </div>
      </section>

      {/* Popular Modes (Circular Visual Folders) */}
      <section aria-label="Popular modes" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold tracking-wide text-white">
            Popular Modes
          </h2>
          <Link to="/browse/all" className="text-xs font-semibold text-[#C6FF2E]">
            All Folders →
          </Link>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
          {popularModes.map((item) => (
            <Link
              key={item.key}
              to={`/browse/all/${item.key}`}
              className="group flex flex-col items-center gap-2 rounded-2xl bg-[#11141B] hover:bg-[#181C25] border border-[#242A37] hover:border-[#C6FF2E]/70 p-3 transition-all"
            >
              <div className="relative w-16 h-16 sm:w-20 sm:h-20">
                <div className="w-full h-full rounded-full overflow-hidden border-2 border-[#2E3646] group-hover:border-[#C6FF2E] transition-colors bg-[#0C0E13]">
                  <img
                    src={item.image}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <span
                  className={`absolute -top-1 -right-1 min-w-[22px] h-5 px-1.5 rounded-full font-mono tabular-nums text-[10px] font-bold flex items-center justify-center border ${
                    item.count > 0
                      ? 'bg-[#C6FF2E] text-[#07080A] border-[#07080A]'
                      : 'bg-[#1A1F29] text-slate-400 border-[#2E3646]'
                  }`}
                >
                  {item.count}
                </span>
              </div>
              <span className="font-display text-sm font-bold tracking-wide text-white text-center leading-tight">
                {item.title}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Compact Top Players Ranking (Synced with Rank Page) */}
      <section aria-label="Top players ranking" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold tracking-wide text-white flex items-center gap-2">
            <Crown className="w-4 h-4 text-[#C6FF2E]" aria-hidden="true" />
            <span>Top Players</span>
          </h2>
          <Link to="/leaderboard" className="text-xs font-semibold text-[#C6FF2E]">
            Full Ranks →
          </Link>
        </div>

        {playerRankings.length === 0 ? (
          <Link
            to="/leaderboard"
            className="flex items-center justify-between bg-[#11141B] border border-[#242A37] rounded-2xl px-4 py-3.5 hover:border-[#394358] transition-colors"
          >
            <div className="flex items-center gap-3">
              <Trophy className="w-5 h-5 text-slate-500" aria-hidden="true" />
              <span className="text-xs text-slate-400">No verified points yet</span>
            </div>
            <span className="text-xs font-semibold text-[#C6FF2E]">Rank Page →</span>
          </Link>
        ) : (
          <div className="bg-[#11141B] border border-[#242A37] rounded-2xl divide-y divide-[#1E232E] overflow-hidden">
            {playerRankings.slice(0, 5).map((entry, idx) => {
              const rank = idx + 1;
              const isMe = Boolean(user && entry.userId === user.uid);
              return (
                <Link
                  key={entry.key}
                  to="/leaderboard"
                  className={`px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#181C25] transition-colors ${
                    isMe ? 'bg-[#C6FF2E]/[0.07]' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-7 font-mono tabular-nums text-xs font-bold shrink-0 ${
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
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate flex items-center gap-1.5">
                        <span className="truncate">{entry.ffIgn}</span>
                        {isMe && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#C6FF2E] text-[#07080A] shrink-0">
                            YOU
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                        {entry.totalKills}K · {entry.matchesPlayed}M
                      </div>
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-sm font-bold text-[#C6FF2E] shrink-0">
                    {formatPoints(entry.earnedPoints)} Pts
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
