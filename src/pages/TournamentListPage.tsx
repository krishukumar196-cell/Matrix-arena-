import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Trophy } from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  MAP_VISUALS,
  decodeCustomFolderParam,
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
import {
  matchesCustomOrStandardMode,
  resolveModeRouteParam,
  usePlayerConfig,
} from '../hooks/usePlayerConfig';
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

  const { customization, modes, getMapPosterUrl, loading: configLoading } = usePlayerConfig();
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
  const customFolderLabel = decodeCustomFolderParam(mode);
  const normalizedMode: BrowseModeKey | string = customFolderLabel
    ? mode!
    : mode && mode in MODE_LABELS
      ? mode
      : 'ALL';

  const matchedConfiguredMode = useMemo(() => {
    if (!mode) return null;
    return (
      modes.find(
        (m) =>
          m.key === mode ||
          resolveModeRouteParam(m) === mode ||
          (customFolderLabel &&
            (m.label.trim().toLowerCase() === customFolderLabel.toLowerCase() ||
              (m.filterTag &&
                m.filterTag.trim().toLowerCase() === customFolderLabel.toLowerCase()))),
      ) ?? null
    );
  }, [modes, mode, customFolderLabel]);

  const baseMatches = useMemo(() => {
    return tournaments.filter((t) => {
      if (t.status === 'cancelled') return false;
      if (!isContestStatusRoute) {
        if (t.status !== 'upcoming') return false;
        if (normalizedCategory === 'paid' && t.entryFee <= 0) return false;
        if (normalizedCategory === 'free' && t.entryFee > 0) return false;
        if (matchedConfiguredMode) {
          if (!matchesCustomOrStandardMode(t, matchedConfiguredMode)) return false;
        } else if (!matchesTournamentModeFilter(t.mode, t.rules, normalizedMode)) {
          return false;
        }
      }
      return true;
    });
  }, [tournaments, isContestStatusRoute, normalizedCategory, normalizedMode, matchedConfiguredMode]);

  const tabCounts = useMemo(
    () => ({
      upcoming: baseMatches.filter((t) => t.status === 'upcoming').length,
      live: baseMatches.filter((t) => t.status === 'live').length,
      completed: baseMatches.filter((t) => t.status === 'completed').length,
    }),
    [baseMatches],
  );

  // Auto-select a populated tab on first load for /contests/:status route
  const [autoSwitched, setAutoSwitched] = useState(false);
  useEffect(() => {
    if (loading || autoSwitched || !isContestStatusRoute) return;
    if (tabCounts.upcoming === 0 && tabCounts.live > 0) {
      setActiveTab('live');
    } else if (tabCounts.upcoming === 0 && tabCounts.live === 0 && tabCounts.completed > 0) {
      setActiveTab('completed');
    }
    setAutoSwitched(true);
  }, [loading, autoSwitched, isContestStatusRoute, tabCounts]);

  const visibleTournaments = useMemo(
    () =>
      isContestStatusRoute
        ? baseMatches.filter((t) => t.status === activeTab)
        : baseMatches,
    [baseMatches, isContestStatusRoute, activeTab],
  );

  const pageTitle = isContestStatusRoute
    ? activeTab === 'live'
      ? 'ONGOING MATCHES'
      : activeTab === 'completed'
        ? 'COMPLETED MATCHES'
        : 'UPCOMING MATCHES'
    : matchedConfiguredMode
      ? matchedConfiguredMode.label.toUpperCase()
      : customFolderLabel || MODE_LABELS[normalizedMode] || 'MATCHES';

  const breadcrumb = isContestStatusRoute
    ? 'TOURNAMENTS'
    : normalizedCategory === 'paid'
      ? customization.paidCardTitle
      : normalizedCategory === 'free'
        ? customization.freeCardTitle
        : customization.allMatchesFolderTitle;

  const handleBack = () => {
    if (isContestStatusRoute) {
      navigate('/');
    } else {
      navigate(`/browse/${normalizedCategory}`);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleBack}
          aria-label="Go back"
          className="min-w-[44px] min-h-[44px] rounded-xl bg-[#10131A] hover:bg-[#171C26] border border-[#222938] flex items-center justify-center text-white shrink-0 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </button>
        <div className="min-w-0">
          <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#C6FF2E]">
            {breadcrumb}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white truncate leading-tight">
            {pageTitle}
          </h1>
        </div>
      </div>

      {/* Status Tabs (Only for /contests/:status; hidden on Browse / Join screens) */}
      {isContestStatusRoute && (
        <div
          role="tablist"
          aria-label="Match status"
          className="grid grid-cols-3 border-b border-[#222938]"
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
                className={`relative min-h-[44px] py-2.5 text-xs font-bold tracking-wider transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  active ? 'text-[#C6FF2E]' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono tabular-nums text-[11px] opacity-80">({count})</span>
                {active && <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-[#C6FF2E]" />}
              </button>
            );
          })}
        </div>
      )}

      {/* Tournament Fixture Cards */}
      {loading || configLoading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-7 h-7 text-[#C6FF2E] animate-spin" aria-label="Loading matches" />
        </div>
      ) : visibleTournaments.length === 0 ? (
        <div className="rounded-2xl bg-[#10131A] border border-[#222938] p-10 text-center space-y-2">
          <Trophy className="w-8 h-8 text-slate-500 mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-400">
            {isContestStatusRoute
              ? 'No matches in this stage'
              : 'No open matches available to join right now'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleTournaments.map((tournament) => {
            const mapLabel = formatMapLabel(tournament.map, tournament.rules);
            const modeLabel = formatModeLabel(tournament.mode, tournament.rules);
            const visual =
              MAP_VISUALS[mapLabel] ?? MAP_VISUALS[tournament.map] ?? MAP_VISUALS.Bermuda;
            const posterUrl = getTournamentPosterUrl(tournament);
            const fallbackMapPoster =
              getMapPosterUrl(mapLabel) ?? getMapPosterUrl(tournament.map) ?? visual.imageUrl;
            const slots = getSlotAvailability(tournament.filledSlots, tournament.maxSlots);
            const startMs = tournament.startTime?.toMillis?.() ?? Date.now();
            const isArenaDuel = isCsOrLoneWolfMode(tournament.mode, tournament.rules);

            return (
              <Link
                key={tournament.id}
                to={`/tournaments/${tournament.id}`}
                className="group flex flex-col rounded-2xl bg-[#10131A] border border-[#222938] hover:border-[#C6FF2E]/70 overflow-hidden transition-colors"
              >
                {/* Banner / Map Header */}
                <div
                  className={`relative w-full overflow-hidden ${
                    posterUrl
                      ? 'aspect-video bg-[#0A0C10]'
                      : `h-44 sm:h-48 bg-gradient-to-br ${visual.accentGradient}`
                  }`}
                >
                  {(posterUrl || fallbackMapPoster) && (
                    <img
                      src={posterUrl || fallbackMapPoster || ''}
                      alt={tournament.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#10131A] via-[#10131A]/30 to-[#07080A]/25" />

                  <div className="absolute top-2.5 right-2.5">
                    {tournament.status === 'upcoming' ? (
                      <span className="px-2 py-0.5 rounded-md bg-[#07080A]/85 border border-[#2A3242] text-[10px] font-mono tabular-nums text-[#C6FF2E]">
                        <CountdownTimer targetMs={startMs} pastLabel="Starting" />
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-md bg-[#07080A]/85 border border-[#2A3242] text-[10px] font-mono font-bold uppercase text-emerald-400">
                        {tournament.status}
                      </span>
                    )}
                  </div>

                  <div className="absolute inset-x-3.5 bottom-2 flex items-center justify-between gap-2 text-[11px] font-mono text-slate-200">
                    <span className="font-semibold text-[#C6FF2E] truncate">{modeLabel}</span>
                    <span className="truncate">{mapLabel}</span>
                  </div>
                </div>

                {/* Fixture Details */}
                <div className="p-3.5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-display text-lg sm:text-xl font-bold tracking-wide text-white group-hover:text-[#C6FF2E] transition-colors line-clamp-1">
                      {tournament.title}
                    </h2>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0 mt-1">
                      {new Date(startMs).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  {/* Structured 3-Column Hairline Stat Strip */}
                  {isArenaDuel ? (
                    <div className="grid grid-cols-3 divide-x divide-[#1D222F] py-2.5 border-y border-[#1D222F] text-center">
                      <div className="px-2">
                        <div className="text-[10px] font-mono text-slate-400 uppercase">Win Prize</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-[#C6FF2E] mt-0.5">
                          {formatPoints(tournament.prizePool)} Pts
                        </div>
                      </div>
                      <div className="px-2">
                        <div className="text-[10px] font-mono text-slate-400 uppercase">Entry</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-white mt-0.5">
                          {tournament.entryFee === 0
                            ? 'FREE'
                            : `${formatPoints(tournament.entryFee)} Pts`}
                        </div>
                      </div>
                      <div className="px-2">
                        <div className="text-[10px] font-mono text-slate-400 uppercase">Map</div>
                        <div className="text-xs font-semibold text-slate-200 mt-1 truncate">
                          {mapLabel}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 divide-x divide-[#1D222F] py-2.5 border-y border-[#1D222F] text-center">
                      <div className="px-2">
                        <div className="text-[10px] font-mono text-slate-400 uppercase">Prize Pool</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-[#C6FF2E] mt-0.5">
                          {formatInr(tournament.prizePool)}
                        </div>
                      </div>
                      <div className="px-2">
                        <div className="text-[10px] font-mono text-slate-400 uppercase">Per Kill</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-white mt-0.5">
                          {formatInr(tournament.perKillPrize)}
                        </div>
                      </div>
                      <div className="px-2">
                        <div className="text-[10px] font-mono text-slate-400 uppercase">Entry</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-white mt-0.5">
                          {tournament.entryFee === 0
                            ? 'FREE'
                            : `${formatPoints(tournament.entryFee)} Pts`}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Slot Progress + Join CTA */}
                  <div className="flex items-center gap-3 pt-0.5">
                    <div className="flex-1 space-y-1.5 min-w-0">
                      <div className="h-1.5 w-full rounded-sm bg-[#1A1F2B] overflow-hidden">
                        <div
                          className={`h-full rounded-sm transition-all ${
                            slots.isFull ? 'bg-rose-500' : 'bg-[#C6FF2E]'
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
                      className={`shrink-0 min-w-[84px] min-h-[40px] px-4 rounded-xl text-xs font-bold tracking-wide flex items-center justify-center whitespace-nowrap ${
                        tournament.status === 'upcoming' && !slots.isFull
                          ? 'bg-[#C6FF2E] text-[#07080A]'
                          : 'bg-[#171C26] text-slate-200 border border-[#2C3446]'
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
