import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flame,
  Play,
  Swords,
  Trophy,
  Wallet,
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
  formatInr,
  formatModeLabel,
  getSlotAvailability,
} from '../lib/scoring';
import { useAuth } from '../hooks/useAuth';
import { formatPoints } from '../lib/wallet';
import { CountdownTimer } from '../components/CountdownTimer';
import type { MatchResult, Tournament, TournamentMode, TournamentStatus } from '../types/models';

type StatusFilter = 'all' | TournamentStatus;
type ModeFilter = 'all' | TournamentMode;
type EntryFilter = 'all' | 'paid' | 'free';

const STATUS_TABS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'live', label: 'Live' },
  { value: 'completed', label: 'Completed' },
];

const MODE_TABS: { value: ModeFilter; label: string }[] = [
  { value: 'all', label: 'All Modes' },
  { value: 'BR_SOLO', label: 'Solo' },
  { value: 'BR_DUO', label: 'Duo' },
  { value: 'BR_SQUAD', label: 'Squad' },
  { value: 'CS_SQUAD', label: 'Clash Squad' },
];

const ENTRY_TABS: { value: EntryFilter; label: string }[] = [
  { value: 'all', label: 'All Entry' },
  { value: 'paid', label: 'Paid' },
  { value: 'free', label: 'Free' },
];

export function LobbyPage() {
  const { user } = useAuth();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [recentWinners, setRecentWinners] = useState<MatchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');
  const [entryFilter, setEntryFilter] = useState<EntryFilter>('all');
  const [bannerIndex, setBannerIndex] = useState(0);

  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, 'tournaments'),
      orderBy('startTime', 'desc'),
      limit(50),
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
            createdAt: data.createdAt ?? null,
          };
        });
        setTournaments(items);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'tournaments');
      },
    );

    return unsubscribe;
  }, []);

  // Optional real verified winners showcase (no mock data)
  useEffect(() => {
    if (!db) return;
    const winnersQuery = query(
      collection(db, 'match_results'),
      where('verificationStatus', '==', 'verified'),
      limit(12),
    );
    const unsub = onSnapshot(
      winnersQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<MatchResult, 'id'>) }))
          .filter((r) => r.prizeWon > 0)
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
          .slice(0, 6);
        setRecentWinners(list);
      },
      () => {
        // Keep silent if unauthenticated or no verified results
      },
    );
    return unsub;
  }, []);

  const counts = useMemo(() => {
    const active = tournaments.filter((t) => t.status !== 'cancelled');
    return {
      upcoming: active.filter((t) => t.status === 'upcoming').length,
      live: active.filter((t) => t.status === 'live').length,
      completed: active.filter((t) => t.status === 'completed').length,
      paid: active.filter((t) => t.entryFee > 0).length,
      free: active.filter((t) => t.entryFee === 0).length,
      solo: active.filter((t) => t.mode === 'BR_SOLO').length,
      duo: active.filter((t) => t.mode === 'BR_DUO').length,
      squad: active.filter((t) => t.mode === 'BR_SQUAD').length,
      clash: active.filter((t) => t.mode === 'CS_SQUAD').length,
      openCount: active.filter((t) => t.status === 'upcoming' || t.status === 'live').length,
      totalPrizePool: active.reduce((sum, t) => sum + t.prizePool, 0),
    };
  }, [tournaments]);

  const filtered = useMemo(() => {
    return tournaments.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (modeFilter !== 'all' && t.mode !== modeFilter) return false;
      if (entryFilter === 'paid' && t.entryFee <= 0) return false;
      if (entryFilter === 'free' && t.entryFee > 0) return false;
      return true;
    });
  }, [tournaments, statusFilter, modeFilter, entryFilter]);

  const scrollToFeed = () => {
    const el = document.getElementById('tournaments-feed');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const slides = useMemo(
    () => [
      {
        image: ARENA_ARTWORK.promoBanner,
        kicker: 'Featured Arena',
        title: 'Drop In. Claim Real INR Prizes.',
        subtitle:
          counts.openCount > 0
            ? `${counts.openCount} active lobbies live · ${formatInr(counts.totalPrizePool)} combined prize pool.`
            : 'Verified Free Fire BR and Clash Squad custom rooms — join with Wallet Points.',
        ctaLabel: user ? 'My Room IDs' : 'Join & Compete',
        ctaTo: user ? '/matches' : '/auth',
      },
      {
        image: HERO_BANNER_IMAGE,
        kicker: 'Wallet & Payouts',
        title: 'Add Points & Join Instant Lobbies',
        subtitle: 'Add points via UPI QR verification, book matches with points, and withdraw winnings directly.',
        ctaLabel: 'Open Wallet',
        ctaTo: '/wallet',
      },
      {
        image: MAP_VISUALS.Bermuda.imageUrl || HERO_BANNER_IMAGE,
        kicker: 'Official Standings',
        title: 'Verified Points & Kill Leaderboards',
        subtitle: 'Track verified Booyah placements, squad kills, and payout UTR records.',
        ctaLabel: 'View Ranks',
        ctaTo: '/leaderboard',
      },
    ],
    [counts.openCount, counts.totalPrizePool, user],
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setBannerIndex((prev) => (prev + 1) % slides.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  const activeSlide = slides[bannerIndex] ?? slides[0];

  const popularModes: {
    mode: TournamentMode;
    title: string;
    subtitle: string;
    count: number;
    image: string;
  }[] = [
    {
      mode: 'BR_SOLO',
      title: 'BR Solo',
      subtitle: '1v48 Survival',
      count: counts.solo,
      image: MAP_VISUALS.Bermuda.imageUrl || HERO_BANNER_IMAGE,
    },
    {
      mode: 'BR_DUO',
      title: 'BR Duo',
      subtitle: '2-Player Squad',
      count: counts.duo,
      image: MAP_VISUALS.Kalahari.imageUrl || HERO_BANNER_IMAGE,
    },
    {
      mode: 'BR_SQUAD',
      title: 'BR Squad',
      subtitle: '4v4 Full Map',
      count: counts.squad,
      image: MAP_VISUALS.Purgatory.imageUrl || HERO_BANNER_IMAGE,
    },
    {
      mode: 'CS_SQUAD',
      title: 'Clash Squad',
      subtitle: '4v4 Arena',
      count: counts.clash,
      image: ARENA_ARTWORK.clashMode,
    },
  ];

  return (
    <div className="space-y-7">
      {/* Live Announcement Ticker Bar (real tournament summary) */}
      {!loading && counts.openCount > 0 && (
        <div className="rounded-xl bg-[#16122B] border border-[#2A234A] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Flame className="w-4 h-4 text-[#FF8C1A] shrink-0" aria-hidden="true" />
            <span className="text-slate-200 truncate">
              {counts.openCount} Open Lobbies · {formatInr(counts.totalPrizePool)} Total Prize Pool ·
              {counts.free > 0 ? ` ${counts.free} Free Entry Open` : ' Verified Custom Rooms'}
            </span>
          </div>
          <button
            type="button"
            onClick={scrollToFeed}
            className="text-[#FFB020] font-semibold whitespace-nowrap shrink-0 hover:text-amber-200"
          >
            Explore →
          </button>
        </div>
      )}

      {/* Featured Carousel Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-[#2D2554] bg-[#141026] shadow-2xl">
        <div className="relative min-h-[210px] sm:min-h-[260px] flex items-end">
          <img
            src={activeSlide.image}
            alt={activeSlide.title}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-70 transition-opacity duration-300"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0917] via-[#0B0917]/75 to-[#0B0917]/20" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0B0917]/95 via-[#0B0917]/65 to-transparent" />

          <div className="relative z-10 w-full p-5 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-xl space-y-2">
              <div className="text-xs font-semibold text-[#FFB020] tracking-wide">
                {activeSlide.kicker}
              </div>
              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-wide text-white leading-[1.05]">
                {activeSlide.title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {activeSlide.subtitle}
              </p>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <Link
                to={activeSlide.ctaTo}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FFB020] to-[#FF6B1A] hover:brightness-110 text-[#0B0917] text-sm font-bold whitespace-nowrap transition-all"
              >
                <span>{activeSlide.ctaLabel}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Slide Navigation Controls */}
          <button
            type="button"
            aria-label="Previous slide"
            onClick={() => setBannerIndex((prev) => (prev - 1 + slides.length) % slides.length)}
            className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-[#0B0917]/70 hover:bg-[#1E193A] border border-[#2F285B] items-center justify-center text-white transition-colors"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Next slide"
            onClick={() => setBannerIndex((prev) => (prev + 1) % slides.length)}
            className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-[#0B0917]/70 hover:bg-[#1E193A] border border-[#2F285B] items-center justify-center text-white transition-colors"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Slide Indicator Strip */}
        <div className="bg-[#110D22] border-t border-[#241E42] px-5 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            {slides.map((slide, idx) => (
              <button
                key={slide.kicker}
                type="button"
                aria-label={`Show ${slide.kicker}`}
                onClick={() => setBannerIndex(idx)}
                className={`h-1.5 rounded-full transition-all ${
                  idx === bannerIndex ? 'w-6 bg-[#FFB020]' : 'w-2 bg-[#2F285B] hover:bg-slate-500'
                }`}
              />
            ))}
          </div>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            {bannerIndex + 1} / {slides.length}
          </span>
        </div>
      </section>

      {/* My Contests Journey + Quick Actions (Matching Reference Video Interior) */}
      <section aria-label="My contests and quick navigation" className="space-y-3.5">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-wide text-white flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#FFB020]" aria-hidden="true" />
              <span>My Contests</span>
            </h2>
            <p className="text-xs text-slate-400">Your tournament journey</p>
          </div>
          <Link
            to="/matches"
            className="text-xs font-semibold text-[#FFB020] hover:text-amber-200 whitespace-nowrap"
          >
            Room IDs →
          </Link>
        </div>

        {/* 3 Circular Status Tiles */}
        <div className="grid grid-cols-3 gap-3 bg-[#141026] border border-[#2A234A] rounded-2xl p-4">
          <button
            type="button"
            onClick={() => {
              setStatusFilter('upcoming');
              scrollToFeed();
            }}
            className="flex flex-col items-center gap-2 py-1 group"
          >
            <span
              className={`w-13 h-13 rounded-full flex items-center justify-center border transition-colors ${
                statusFilter === 'upcoming'
                  ? 'bg-[#FF7A18]/20 border-[#FFB020] text-[#FFB020]'
                  : 'bg-[#1C1736] border-[#332A5C] text-amber-300 group-hover:border-[#FFB020]/60'
              }`}
            >
              <CalendarClock className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="text-xs font-semibold text-white">Upcoming</span>
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              {counts.upcoming}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter('live');
              scrollToFeed();
            }}
            className="flex flex-col items-center gap-2 py-1 group"
          >
            <span
              className={`w-13 h-13 rounded-full flex items-center justify-center border transition-colors ${
                statusFilter === 'live'
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                  : 'bg-[#1C1736] border-[#332A5C] text-emerald-400 group-hover:border-emerald-400/60'
              }`}
            >
              <Flame className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="text-xs font-semibold text-white">Ongoing</span>
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              {counts.live}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter('completed');
              scrollToFeed();
            }}
            className="flex flex-col items-center gap-2 py-1 group"
          >
            <span
              className={`w-13 h-13 rounded-full flex items-center justify-center border transition-colors ${
                statusFilter === 'completed'
                  ? 'bg-violet-500/20 border-violet-400 text-violet-200'
                  : 'bg-[#1C1736] border-[#332A5C] text-slate-300 group-hover:border-slate-400'
              }`}
            >
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="text-xs font-semibold text-white">Completed</span>
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              {counts.completed}
            </span>
          </button>
        </div>

        {/* 2 Quick Navigation Feature Cards */}
        <div className="grid grid-cols-2 gap-3">
          <Link
            to="/matches"
            className="bg-[#16122B] hover:bg-[#1C1736] border border-[#2A234A] rounded-2xl p-3.5 flex items-center gap-3 transition-colors"
          >
            <span className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
              <Swords className="w-5 h-5 text-[#FFB020]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">My Matches</div>
              <div className="text-[11px] text-slate-400 truncate">Room IDs &amp; results</div>
            </div>
          </Link>

          <Link
            to="/wallet"
            className="bg-[#16122B] hover:bg-[#1C1736] border border-[#2A234A] rounded-2xl p-3.5 flex items-center gap-3 transition-colors"
          >
            <span className="w-10 h-10 rounded-xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5 text-[#FF8C1A]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">Wallet &amp; Payouts</div>
              <div className="text-[11px] text-slate-400 truncate">Add points or withdraw</div>
            </div>
          </Link>
        </div>
      </section>

      {/* Exclusive Match Categories (Paid vs Free Illustrated Warrior Cards) */}
      <section aria-label="Exclusive match categories" className="space-y-3.5">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-wide text-white flex items-center gap-2">
            <Flame className="w-5 h-5 text-[#FF8C1A]" aria-hidden="true" />
            <span>Exclusive</span>
          </h2>
          <p className="text-xs text-slate-400">Big winnings for every squad</p>
        </div>

        <div className="grid grid-cols-2 gap-3.5 sm:gap-5">
          {/* Paid Matches Card */}
          <button
            type="button"
            onClick={() => {
              setEntryFilter('paid');
              setStatusFilter('all');
              scrollToFeed();
            }}
            className={`group relative h-48 sm:h-64 rounded-2xl overflow-hidden border text-left transition-all ${
              entryFilter === 'paid'
                ? 'border-[#FFB020] ring-2 ring-[#FFB020]/40'
                : 'border-[#2D2554] hover:border-[#FFB020]/60'
            }`}
          >
            <img
              src={ARENA_ARTWORK.paidCard}
              alt="Paid Free Fire competitive tournaments"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0917] via-[#0B0917]/55 to-transparent" />
            <div className="relative z-10 h-full p-4 flex flex-col justify-between">
              <span className="text-[11px] font-semibold text-emerald-300">
                {counts.paid} Lobbies
              </span>
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div className="font-display text-xl sm:text-2xl font-bold tracking-wide text-white leading-tight">
                    PAID MATCHES
                  </div>
                  <div className="text-[11px] text-slate-300">High prize pools</div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FFB020] text-[#0B0917] text-[11px] font-bold whitespace-nowrap shrink-0">
                  <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                  PLAY
                </span>
              </div>
            </div>
          </button>

          {/* Free Matches Card */}
          <button
            type="button"
            onClick={() => {
              setEntryFilter('free');
              setStatusFilter('all');
              scrollToFeed();
            }}
            className={`group relative h-48 sm:h-64 rounded-2xl overflow-hidden border text-left transition-all ${
              entryFilter === 'free'
                ? 'border-[#FFB020] ring-2 ring-[#FFB020]/40'
                : 'border-[#2D2554] hover:border-[#FFB020]/60'
            }`}
          >
            <img
              src={ARENA_ARTWORK.freeCard}
              alt="Free entry Free Fire tournaments"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0917] via-[#0B0917]/55 to-transparent" />
            <div className="relative z-10 h-full p-4 flex flex-col justify-between">
              <span className="text-[11px] font-semibold text-amber-300">
                {counts.free} Lobbies
              </span>
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div className="font-display text-xl sm:text-2xl font-bold tracking-wide text-white leading-tight">
                    FREE MATCHES
                  </div>
                  <div className="text-[11px] text-slate-300">Zero entry fee</div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FFB020] text-[#0B0917] text-[11px] font-bold whitespace-nowrap shrink-0">
                  <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                  PLAY
                </span>
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Popular Modes Strip */}
      <section aria-label="Popular tournament modes" className="space-y-3.5">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-wide text-white">
            Popular Modes
          </h2>
          <p className="text-xs text-slate-400">Tap any mode to filter lobbies</p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {popularModes.map((item) => {
            const active = modeFilter === item.mode;
            return (
              <button
                key={item.mode}
                type="button"
                onClick={() => {
                  setModeFilter(active ? 'all' : item.mode);
                  scrollToFeed();
                }}
                className={`group relative h-32 sm:h-36 rounded-2xl overflow-hidden border text-left transition-all ${
                  active
                    ? 'border-[#FFB020] ring-2 ring-[#FFB020]/35'
                    : 'border-[#2A234A] hover:border-[#413575]'
                }`}
              >
                <img
                  src={item.image}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0917] via-[#0B0917]/60 to-transparent" />
                <div className="relative z-10 h-full p-3.5 flex flex-col justify-between">
                  <span className="self-end text-[11px] font-mono tabular-nums text-emerald-300 font-semibold">
                    {item.count} active
                  </span>
                  <div>
                    <div className="font-display text-xl font-bold text-white leading-none">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-slate-300 mt-1">{item.subtitle}</div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Live & Upcoming Tournaments Feed */}
      <section id="tournaments-feed" className="space-y-4 scroll-mt-20">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white whitespace-nowrap">
              Live Tournaments
            </h2>
            {!loading && (
              <span className="text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap">
                {filtered.length} Showing · {formatInr(counts.totalPrizePool)} Total Pool
              </span>
            )}
          </div>

          {/* Status Segmented Tabs */}
          <div
            role="tablist"
            aria-label="Filter tournaments by status"
            className="grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[#16122B] border border-[#2A234A] w-full sm:w-auto"
          >
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.value)}
                  className={`min-h-[38px] px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-gradient-to-r from-[#FF8C1A] to-[#FF6B1A] text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Mode + Entry Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Filter tournaments by mode"
            className="flex flex-wrap items-center gap-2"
          >
            {MODE_TABS.map((tab) => {
              const active = modeFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setModeFilter(tab.value)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                    active
                      ? 'bg-[#211A42] border-[#FFB020] text-[#FFB020]'
                      : 'bg-[#16122B] border-[#2A234A] text-slate-400 hover:text-slate-200 hover:border-[#3E346B]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Filter by entry fee"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#16122B] border border-[#2A234A]"
          >
            {ENTRY_TABS.map((tab) => {
              const active = entryFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setEntryFilter(tab.value)}
                  className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#2B234D] text-[#FFB020]'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tournaments Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="rounded-2xl bg-[#16122B] border border-[#2A234A] overflow-hidden animate-pulse"
              >
                <div className="h-40 bg-[#211B3D]" />
                <div className="p-5 space-y-4">
                  <div className="h-5 w-3/4 bg-[#211B3D] rounded" />
                  <div className="h-4 w-1/2 bg-[#211B3D] rounded" />
                  <div className="h-10 bg-[#211B3D] rounded-xl" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl bg-[#16122B] border border-[#2A234A] p-10 text-center space-y-4">
            <Trophy className="w-10 h-10 text-slate-500 mx-auto" aria-hidden="true" />
            <div className="space-y-1">
              <h3 className="font-display text-2xl font-bold text-white">
                {tournaments.length === 0
                  ? 'No Tournaments Scheduled Yet'
                  : 'No Tournaments Match Your Filter'}
              </h3>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                {tournaments.length === 0
                  ? 'No tournaments have been published yet. Check back soon for upcoming Free Fire lobbies.'
                  : 'Try resetting your status, mode, or entry filters to view open lobbies.'}
              </p>
            </div>
            {(statusFilter !== 'all' || modeFilter !== 'all' || entryFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setModeFilter('all');
                  setEntryFilter('all');
                }}
                className="px-4 py-2.5 rounded-xl bg-[#241D42] hover:bg-[#2F2654] text-sm font-medium text-white transition-colors"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((tournament) => {
              const visual = MAP_VISUALS[tournament.map] ?? MAP_VISUALS.Bermuda;
              const slots = getSlotAvailability(tournament.filledSlots, tournament.maxSlots);
              const startMs = tournament.startTime?.toMillis?.() ?? Date.now();
              const isClashSquad = tournament.mode === 'CS_SQUAD';
              const statusColor =
                tournament.status === 'live'
                  ? 'text-emerald-400'
                  : tournament.status === 'upcoming'
                    ? 'text-[#FFB020]'
                    : tournament.status === 'completed'
                      ? 'text-slate-400'
                      : 'text-rose-400';

              return (
                <Link
                  key={tournament.id}
                  to={`/tournaments/${tournament.id}`}
                  className="group flex flex-col rounded-2xl bg-[#16122B] border border-[#2A234A] hover:border-[#4A3C82] overflow-hidden transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8C1A]"
                >
                  {/* Map Header Image with Contrast Scrim */}
                  <div
                    className={`relative h-40 w-full overflow-hidden bg-gradient-to-br ${visual.accentGradient}`}
                  >
                    {visual.imageUrl && (
                      <img
                        src={visual.imageUrl}
                        alt={`${tournament.map} Free Fire map`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#16122B] via-[#16122B]/35 to-transparent" />
                    <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                      <span className="text-xs font-medium text-slate-200">
                        {tournament.map} · {formatModeLabel(tournament.mode)}
                      </span>
                      <span className={`text-xs font-semibold capitalize ${statusColor}`}>
                        {tournament.status}
                      </span>
                    </div>
                  </div>

                  {/* Card Content */}
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-1.5">
                      <h3 className="font-display text-2xl font-bold tracking-wide text-white group-hover:text-[#FFB020] transition-colors line-clamp-1">
                        {tournament.title}
                      </h3>
                      <div className="text-xs text-slate-400 flex items-center gap-2">
                        <span>
                          {new Date(startMs).toLocaleString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <span aria-hidden="true">·</span>
                        {tournament.status === 'upcoming' ? (
                          <CountdownTimer
                            targetMs={startMs}
                            pastLabel="Starting Soon"
                            className="text-amber-300"
                          />
                        ) : (
                          <span className="capitalize">{tournament.status}</span>
                        )}
                      </div>
                    </div>

                    {/* Clean Financial Metrics Strip */}
                    <div className="grid grid-cols-3 gap-3 py-3 border-y border-[#262045]">
                      <div>
                        <div className="text-[11px] text-slate-400">
                          {isClashSquad ? 'Winner Prize' : 'Prize Pool'}
                        </div>
                        <div className="font-mono tabular-nums text-sm font-semibold text-[#FFB020] mt-0.5">
                          {formatInr(tournament.prizePool)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-400">
                          {isClashSquad ? 'Format' : 'Per Kill'}
                        </div>
                        <div className="font-mono tabular-nums text-sm font-semibold text-white mt-0.5">
                          {isClashSquad ? 'Winner All' : formatInr(tournament.perKillPrize)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-slate-400">Entry / Player</div>
                        <div className="font-mono tabular-nums text-sm font-semibold text-white mt-0.5">
                          {tournament.entryFee === 0
                            ? 'Free'
                            : `${formatPoints(tournament.entryFee)} Pts`}
                        </div>
                      </div>
                    </div>

                    {/* Slot Progress */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono tabular-nums text-slate-300">
                          {tournament.filledSlots} / {tournament.maxSlots} Slots Filled
                        </span>
                        <span className="text-slate-400">
                          {slots.isFull ? 'Full' : `${slots.remaining} left`}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#241E42] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            slots.isFull
                              ? 'bg-rose-500'
                              : 'bg-gradient-to-r from-[#FFB020] to-[#FF6B1A]'
                          }`}
                          style={{ width: `${slots.percentage}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Real Verified Winners Showcase (only renders when real Firestore results exist) */}
      {recentWinners.length > 0 && (
        <section aria-label="Verified tournament winners" className="space-y-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-wide text-white">
                Recent Verified Winners
              </h2>
              <p className="text-xs text-slate-400">Real prize awards to verified players</p>
            </div>
            <Link
              to="/leaderboard"
              className="text-xs font-semibold text-[#FFB020] hover:text-amber-200 whitespace-nowrap"
            >
              Standings →
            </Link>
          </div>

          <div className="bg-[#16122B] border border-[#2A234A] rounded-2xl divide-y divide-[#241E42]">
            {recentWinners.map((winner) => (
              <div
                key={winner.id}
                className="px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold text-xs flex items-center justify-center shrink-0">
                    {(winner.ffIgn || winner.teamName || 'P').charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {winner.ffIgn || winner.teamName}
                    </div>
                    <div className="text-xs text-slate-400">
                      Rank #{winner.rankPosition} · {winner.kills} Kills
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono tabular-nums text-sm font-bold text-[#FFB020]">
                    {formatInr(winner.prizeWon)}
                  </div>
                  <div className="text-[11px] text-emerald-400 font-medium capitalize">
                    {winner.payoutStatus}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
