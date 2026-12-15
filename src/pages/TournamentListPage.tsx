import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Trophy } from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  MAP_VISUALS,
  formatInr,
  formatMapLabel,
  formatModeLabel,
  getSlotAvailability,
  getTournamentPosterUrl,
  isCsOrLoneWolfMode,
  matchesTournamentModeFilter,
  type BrowseModeKey,
} from '../lib/scoring';
import { formatPoints } from '../lib/wallet';
import { CountdownTimer } from '../components/CountdownTimer';
import type { Tournament, TournamentMode, TournamentStatus } from '../types/models';

type StatusTab = 'upcoming' | 'live' | 'completed';

const STATUS_TABS: { value: StatusTab; label: string }[] = [
  { value: 'upcoming', label: 'UPCOMING' },
  { value: 'live', label: 'ONGOING' },
  { value: 'completed', label: 'RESULTS' },
];

const MODE_LABELS: Record<string, string> = {
  ALL: 'ALL MATCHES',
  BR_SOLO: 'BR SOLO',
  BR_DUO: 'BR DUO',
  BR_SQUAD: 'BR SQUAD',
  CLASH_SQUAD: 'CLASH SQUAD',
  CS_1V1: 'CS 1V1',
  CS_2V2: 'CS 2V2',
  CS_SQUAD: 'CS SQUAD',
  LONE_WOLF: 'LONE WOLF',
  LONE_WOLF_1V1: 'LONE WOLF 1V1',
  LONE_WOLF_2V2: 'LONE WOLF 2V2',
};

export function TournamentListPage() {
  const navigate = useNavigate();
  const { category, mode, status } = useParams<{
    category?: string;
    mode?: string;
    status?: string;
  }>();

  const isContestStatusRoute = Boolean(status);
  const initialTab: StatusTab =
    status === 'live' || status === 'completed' || status === 'upcoming'
      ? status
      : 'upcoming';

  const [activeTab, setActiveTab] = useState<StatusTab>(initialTab);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (status === 'live' || status === 'completed' || status === 'upcoming') {
      setActiveTab(status);
    }
  }, [status]);

  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }
    const q = query(collection(db, 'tournaments'), orderBy('startTime', 'desc'), limit(80));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items: Tournament[] = snap.docs.map((d) => {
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
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'tournaments');
      },
    );
    return unsub;
  }, []);

  const normalizedCategory = category === 'paid' || category === 'free' ? category : 'all';
  const normalizedMode = (
    mode && mode in MODE_LABELS ? mode : 'ALL'
  ) as BrowseModeKey;

  const baseMatches = useMemo(() => {
    return tournaments.filter((t) => {
      if (t.status === 'cancelled') return false;
      if (!isContestStatusRoute) {
        if (normalizedCategory === 'paid' && t.entryFee <= 0) return false;
        if (normalizedCategory === 'free' && t.entryFee > 0) return false;
        if (!matchesTournamentModeFilter(t.mode, t.rules, normalizedMode)) return false;
      }
      return true;
    });
  }, [tournaments, isContestStatusRoute, normalizedCategory, normalizedMode]);

  const tabCounts = useMemo(
    () => ({
      upcoming: baseMatches.filter((t) => t.status === 'upcoming').length,
      live: baseMatches.filter((t) => t.status === 'live').length,
      completed: baseMatches.filter((t) => t.status === 'completed').length,
    }),
    [baseMatches],
  );

  // Auto-select a populated tab on first load if upcoming is empty
  const [autoSwitched, setAutoSwitched] = useState(false);
  useEffect(() => {
    if (loading || autoSwitched || isContestStatusRoute) return;
    if (tabCounts.upcoming === 0 && tabCounts.live > 0) {
      setActiveTab('live');
    } else if (tabCounts.upcoming === 0 && tabCounts.live === 0 && tabCounts.completed > 0) {
      setActiveTab('completed');
    }
    setAutoSwitched(true);
  }, [loading, autoSwitched, isContestStatusRoute, tabCounts]);

  const visibleTournaments = useMemo(
    () => baseMatches.filter((t) => t.status === activeTab),
    [baseMatches, activeTab],
  );

  const pageTitle = isContestStatusRoute
    ? activeTab === 'live'
      ? 'ONGOING MATCHES'
      : activeTab === 'completed'
        ? 'COMPLETED MATCHES'
        : 'UPCOMING MATCHES'
    : MODE_LABELS[normalizedMode] || 'MATCHES';

  const breadcrumb = isContestStatusRoute
    ? 'MY CONTESTS'
    : normalizedCategory === 'paid'
      ? 'PAID MATCHES'
      : normalizedCategory === 'free'
        ? 'FREE MATCHES'
        : 'ALL MATCHES';

  const handleBack = () => {
    if (isContestStatusRoute || normalizedCategory === 'all') {
      navigate('/');
    } else {
      navigate(`/browse/${normalizedCategory}`);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Folder Header */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleBack}
          aria-label="Go back"
          className="w-10 h-10 rounded-full bg-[#11141B] hover:bg-[#1B202B] border border-[#242A37] flex items-center justify-center text-white shrink-0 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </button>
        <div className="min-w-0">
          <div className="flex items-baseline gap-2 min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-wide text-white truncate">
              {pageTitle}
            </h1>
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider shrink-0">
              {breadcrumb}
            </span>
          </div>
        </div>
      </div>

      {/* UPCOMING | ONGOING | RESULTS Tabs */}
      <div
        role="tablist"
        aria-label="Match status"
        className="grid grid-cols-3 border-b border-[#242A37]"
      >
        {STATUS_TABS.map((tab) => {
          const active = activeTab === tab.value;
          const count = tabCounts[tab.value];
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.value)}
              className={`relative py-3 text-xs font-bold tracking-wider transition-colors flex items-center justify-center gap-1.5 ${
                active ? 'text-[#C6FF2E]' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>{tab.label}</span>
              <span className="font-mono tabular-nums text-[11px] opacity-80">({count})</span>
              {active && (
                <span className="absolute bottom-0 left-3 right-3 h-0.5 rounded-full bg-[#C6FF2E]" />
              )}
            </button>
          );
        })}
      </div>

      {/* Tournament Cards */}
      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-7 h-7 text-[#C6FF2E] animate-spin" aria-label="Loading matches" />
        </div>
      ) : visibleTournaments.length === 0 ? (
        <div className="rounded-2xl bg-[#11141B] border border-[#242A37] p-8 text-center space-y-2">
          <Trophy className="w-8 h-8 text-slate-500 mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-400">No matches available</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleTournaments.map((tournament) => {
            const mapLabel = formatMapLabel(tournament.map, tournament.rules);
            const modeLabel = formatModeLabel(tournament.mode, tournament.rules);
            const visual =
              MAP_VISUALS[mapLabel] ?? MAP_VISUALS[tournament.map] ?? MAP_VISUALS.Bermuda;
            const posterUrl = getTournamentPosterUrl(tournament);
            const slots = getSlotAvailability(tournament.filledSlots, tournament.maxSlots);
            const startMs = tournament.startTime?.toMillis?.() ?? Date.now();
            const isArenaDuel = isCsOrLoneWolfMode(tournament.mode, tournament.rules);

            return (
              <Link
                key={tournament.id}
                to={`/tournaments/${tournament.id}`}
                className="group flex flex-col rounded-2xl bg-[#11141B] border border-[#242A37] hover:border-[#C6FF2E]/60 overflow-hidden transition-colors"
              >
                {/* Compact 16:9 Banner / Poster */}
                <div
                  className={`relative w-full overflow-hidden ${
                    posterUrl
                      ? 'aspect-video bg-[#0C0E13]'
                      : `h-36 bg-gradient-to-br ${visual.accentGradient}`
                  }`}
                >
                  {(posterUrl || visual.imageUrl) && (
                    <img
                      src={posterUrl || visual.imageUrl || ''}
                      alt={tournament.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#11141B] via-[#11141B]/25 to-transparent" />
                  <div className="absolute top-2.5 right-3">
                    {tournament.status === 'upcoming' ? (
                      <span className="px-2 py-0.5 rounded bg-[#07080A]/80 border border-[#2E3646] text-[11px] font-mono tabular-nums text-[#C6FF2E]">
                        <CountdownTimer targetMs={startMs} pastLabel="Starting" />
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-[#07080A]/80 border border-[#2E3646] text-[11px] font-bold uppercase text-emerald-400">
                        {tournament.status}
                      </span>
                    )}
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 space-y-3.5">
                  <div>
                    <h2 className="font-display text-xl font-bold tracking-wide text-white group-hover:text-[#C6FF2E] transition-colors line-clamp-1">
                      {tournament.title}
                    </h2>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {new Date(startMs).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>

                  {/* Metrics Grid */}
                  {isArenaDuel ? (
                    <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-[#1E232E] text-center">
                      <div>
                        <div className="text-[10px] text-slate-400 uppercase">Prize</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-[#C6FF2E] mt-0.5">
                          {formatPoints(tournament.prizePool)} Pts
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400 uppercase">Entry</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-white mt-0.5">
                          {tournament.entryFee === 0
                            ? 'FREE'
                            : `${formatPoints(tournament.entryFee)} Pts`}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400 uppercase">Map</div>
                        <div className="text-xs font-semibold text-slate-200 mt-1 truncate">
                          {mapLabel}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-[#1E232E] text-center">
                      <div>
                        <div className="text-[10px] text-slate-400 uppercase">Prize Pool</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-[#C6FF2E] mt-0.5">
                          {formatInr(tournament.prizePool)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400 uppercase">Per Kill</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-white mt-0.5">
                          {formatInr(tournament.perKillPrize)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400 uppercase">Entry</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-white mt-0.5">
                          {tournament.entryFee === 0
                            ? 'FREE'
                            : `${formatPoints(tournament.entryFee)} Pts`}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Mode / Map Meta */}
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-semibold text-slate-300">{modeLabel}</span>
                    <span>{mapLabel}</span>
                  </div>

                  {/* Slots Progress + JOIN CTA */}
                  <div className="flex items-center gap-3 pt-0.5">
                    <div className="flex-1 space-y-1.5 min-w-0">
                      <div className="h-1.5 w-full rounded-full bg-[#1E232E] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            slots.isFull
                              ? 'bg-rose-500'
                              : 'bg-gradient-to-r from-[#C6FF2E] to-[#9BE814]'
                          }`}
                          style={{ width: `${slots.percentage}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                        <span>
                          {slots.isFull ? 'Room Full' : `${slots.remaining} spots left`}
                        </span>
                        <span>
                          {tournament.filledSlots}/{tournament.maxSlots}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 min-w-[76px] h-9 px-4 rounded-xl text-xs font-bold flex items-center justify-center ${
                        tournament.status === 'upcoming' && !slots.isFull
                          ? 'bg-gradient-to-r from-[#C6FF2E] to-[#9BE814] text-[#07080A]'
                          : 'bg-[#1D2330] text-slate-200 border border-[#31394A]'
                      }`}
                    >
                      {tournament.status === 'completed'
                        ? 'RESULTS'
                        : slots.isFull
                          ? 'FULL'
                          : 'JOIN'}
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
