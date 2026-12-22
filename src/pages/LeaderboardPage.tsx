import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Crown, Loader2, RefreshCw, Search, Trophy } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  fetchLeaderboardTournamentsCached,
  fetchTournamentResultsCached,
  fetchVerifiedRankingsCached,
} from '../lib/firestoreCache';
import {
  aggregatePlayerRankings,
  formatInr,
  formatMapLabel,
  formatModeLabel,
} from '../lib/scoring';
import { formatPoints } from '../lib/wallet';
import { useAuth } from '../hooks/useAuth';
import type { MatchResult, Tournament } from '../types/models';

type RankView = 'overall' | 'tournament';

export function LeaderboardPage() {
  const { user } = useAuth();
  const [view, setView] = useState<RankView>('overall');
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [allVerifiedResults, setAllVerifiedResults] = useState<MatchResult[]>([]);
  const [tournamentResults, setTournamentResults] = useState<MatchResult[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingOverall, setLoadingOverall] = useState(true);
  const [loadingTourneys, setLoadingTourneys] = useState(true);
  const [loadingTournamentResults, setLoadingTournamentResults] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadOverall = useCallback(async (forceRefresh = false) => {
    if (!db) {
      setLoadingOverall(false);
      return;
    }
    setLoadingOverall(true);
    try {
      const list = await fetchVerifiedRankingsCached(forceRefresh);
      setAllVerifiedResults(list);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'match_results');
    } finally {
      setLoadingOverall(false);
    }
  }, []);

  const loadTourneys = useCallback(async (forceRefresh = false) => {
    if (!db) {
      setLoadingTourneys(false);
      return;
    }
    setLoadingTourneys(true);
    try {
      const list = await fetchLeaderboardTournamentsCached(forceRefresh);
      setTournaments(list);
      if (list.length > 0) {
        setSelectedId((prev) => {
          if (prev && list.some((t) => t.id === prev)) return prev;
          const preferred =
            list.find((t) => t.status === 'completed') ||
            list.find((t) => t.status === 'live') ||
            list[0];
          return preferred.id;
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'tournaments');
    } finally {
      setLoadingTourneys(false);
    }
  }, []);

  const loadTournamentStandings = useCallback(
    async (tourneyId: string, forceRefresh = false) => {
      if (!db || !tourneyId) {
        setTournamentResults([]);
        return;
      }
      setLoadingTournamentResults(true);
      try {
        const list = await fetchTournamentResultsCached(tourneyId, forceRefresh);
        setTournamentResults(list);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'match_results');
      } finally {
        setLoadingTournamentResults(false);
      }
    },
    [],
  );

  // Initial cached load for Overall Player Points Rankings & Tournament list
  useEffect(() => {
    void loadOverall(false);
    void loadTourneys(false);
  }, [loadOverall, loadTourneys]);

  useEffect(() => {
    if (!selectedId) {
      setTournamentResults([]);
      return;
    }
    void loadTournamentStandings(selectedId, false);
  }, [selectedId, loadTournamentStandings]);

  const handleRefreshAll = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        loadOverall(true),
        loadTourneys(true),
        selectedId ? loadTournamentStandings(selectedId, true) : Promise.resolve(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const overallRankings = useMemo(
    () => aggregatePlayerRankings(allVerifiedResults),
    [allVerifiedResults],
  );

  const visibleOverall = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return overallRankings;
    return overallRankings.filter(
      (r) =>
        r.ffIgn.toLowerCase().includes(q) ||
        r.teamName.toLowerCase().includes(q),
    );
  }, [overallRankings, searchQuery]);

  const selectedTournament = useMemo(
    () => tournaments.find((t) => t.id === selectedId) ?? null,
    [tournaments, selectedId],
  );

  const visibleTournamentResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tournamentResults;
    return tournamentResults.filter(
      (r) =>
        r.teamName.toLowerCase().includes(q) ||
        r.ffIgn.toLowerCase().includes(q),
    );
  }, [tournamentResults, searchQuery]);

  const overallTopThree = overallRankings.slice(0, 3);
  const tournamentTopThree = tournamentResults.slice(0, 3);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-wide text-white">
            Ranks
          </h1>
          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            disabled={refreshing}
            aria-label="Refresh standings"
            className="md:hidden inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-[#10131A] hover:bg-[#171C26] border border-[#222938] text-xs font-semibold text-slate-200 whitespace-nowrap transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-accent ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            disabled={refreshing}
            aria-label="Refresh standings"
            className="hidden md:inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-[#10131A] hover:bg-[#171C26] border border-[#222938] text-xs font-semibold text-slate-200 whitespace-nowrap transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-accent ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>

          {/* View Switcher: Overall Points vs By Tournament */}
          <div
            role="tablist"
            aria-label="Ranking view"
            className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[#10131A] border border-[#222938] w-full sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={view === 'overall'}
              onClick={() => setView('overall')}
              className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                view === 'overall'
                  ? 'bg-accent text-on-accent font-bold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Overall Points
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'tournament'}
              onClick={() => setView('tournament')}
              className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                view === 'tournament'
                  ? 'bg-accent text-on-accent font-bold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              By Tournament
            </button>
          </div>
        </div>
      </div>

      {/* Search + Tournament Selector Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="relative">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="leaderboard-search" className="sr-only">
            Search players
          </label>
          <input
            id="leaderboard-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search player IGN or team..."
            className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#10131A] border border-[#222938] focus:border-accent focus:outline-none text-sm text-white placeholder:text-slate-500"
          />
        </div>

        {view === 'tournament' && tournaments.length > 0 && (
          <div>
            <label htmlFor="leaderboard-tournament" className="sr-only">
              Select tournament
            </label>
            <select
              id="leaderboard-tournament"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[#10131A] border border-[#222938] focus:border-accent focus:outline-none text-sm text-white"
            >
              {tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({formatMapLabel(t.map, t.rules)} · {formatModeLabel(t.mode, t.rules)})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* OVERALL POINTS TAB */}
      {view === 'overall' ? (
        <>
          {!loadingOverall && overallTopThree.length >= 3 && !searchQuery.trim() && (
            <div className="grid grid-cols-3 gap-2.5 sm:gap-4 items-end pt-2">
              {overallTopThree.map((entry, idx) => {
                const rank = idx + 1;
                const isMe = Boolean(user && entry.userId === user.uid);
                const podiumOrder =
                  rank === 1 ? 'order-2 sm:-mt-2' : rank === 2 ? 'order-1' : 'order-3';
                const ringStyle =
                  rank === 1
                    ? 'border-accent bg-gradient-to-b from-[#1A2112] to-[#10131A]'
                    : rank === 2
                      ? 'border-slate-400/50 bg-[#10131A]'
                      : 'border-amber-500/45 bg-[#10131A]';
                return (
                  <div
                    key={entry.key}
                    className={`rounded-2xl border p-3 sm:p-5 text-center space-y-2 ${podiumOrder} ${ringStyle}`}
                  >
                    <div className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#0A0C10] border border-[#2A3242] mx-auto">
                      <Crown
                        className={`w-4 h-4 ${
                          rank === 1
                            ? 'text-accent'
                            : rank === 2
                              ? 'text-slate-200'
                              : 'text-amber-400'
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                    <div className="text-[11px] font-mono font-bold text-slate-400">
                      #{rank}
                      {isMe ? ' · You' : ''}
                    </div>
                    <div className="text-sm sm:text-base font-bold text-white truncate">
                      {entry.ffIgn}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {entry.teamName}
                    </div>
                    <div className="font-mono tabular-nums text-sm sm:text-base font-bold text-accent">
                      {formatPoints(entry.earnedPoints)} Pts
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-400">
                      {entry.totalKills} Kills · {entry.matchesPlayed}M
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="bg-[#10131A] border border-[#222938] rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#202632] flex items-center justify-between gap-3">
              <h2 className="font-display text-xl font-bold tracking-wide text-white">
                Overall Points
              </h2>
              <span className="text-xs font-mono tabular-nums text-accent font-semibold">
                {overallRankings.length} Players
              </span>
            </div>

            {loadingOverall ? (
              <div className="py-14 flex justify-center">
                <Loader2
                  className="w-6 h-6 text-accent animate-spin"
                  aria-label="Loading player rankings"
                />
              </div>
            ) : visibleOverall.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <Award className="w-8 h-8 text-slate-500 mx-auto" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-400">
                  {overallRankings.length === 0 ? 'No verified points yet' : 'No matching players'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#202632] text-xs text-slate-400 bg-[#0C0E13]/70">
                      <th className="py-3 px-4 font-semibold">#</th>
                      <th className="py-3 px-4 font-semibold">Player / Team</th>
                      <th className="py-3 px-4 font-semibold text-right">Matches</th>
                      <th className="py-3 px-4 font-semibold text-right">Best Pos</th>
                      <th className="py-3 px-4 font-semibold text-right">Kills</th>
                      <th className="py-3 px-4 font-semibold text-right">Points Earned</th>
                      <th className="py-3 px-4 font-semibold text-right">Prize Won</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E232E] text-sm">
                    {visibleOverall.map((row) => {
                      const standing =
                        overallRankings.findIndex((item) => item.key === row.key) + 1;
                      const isMe = Boolean(user && row.userId === user.uid);
                      return (
                        <tr
                          key={row.key}
                          className={`hover:bg-[#1B202B]/60 transition-colors ${
                            isMe ? 'bg-accent/[0.07]' : ''
                          }`}
                        >
                          <td className="py-3.5 px-4 font-mono tabular-nums font-bold">
                            <span
                              className={
                                standing === 1
                                  ? 'text-accent'
                                  : standing === 2
                                    ? 'text-slate-200'
                                    : standing === 3
                                      ? 'text-amber-400'
                                      : 'text-slate-400'
                              }
                            >
                              #{standing}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-white flex items-center gap-1.5">
                              <span>{row.ffIgn}</span>
                              {isMe && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-accent text-on-accent">
                                  YOU
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-400">{row.teamName}</div>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                            {row.matchesPlayed}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                            {row.bestRank < 999 ? `#${row.bestRank}` : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200">
                            {row.totalKills}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-accent">
                            {formatPoints(row.earnedPoints)} Pts
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-400">
                            {row.totalPrizeWon > 0 ? formatInr(row.totalPrizeWon) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        /* BY TOURNAMENT TAB */
        <>
          {!loadingTourneys &&
            !loadingTournamentResults &&
            tournamentTopThree.length >= 3 &&
            !searchQuery.trim() && (
              <div className="grid grid-cols-3 gap-2.5 sm:gap-4 items-end pt-2">
                {tournamentTopThree.map((entry, idx) => {
                  const rank = idx + 1;
                  const podiumOrder =
                    rank === 1 ? 'order-2 sm:-mt-2' : rank === 2 ? 'order-1' : 'order-3';
                  const ringStyle =
                    rank === 1
                      ? 'border-accent bg-gradient-to-b from-[#1A2112] to-[#10131A]'
                      : rank === 2
                        ? 'border-slate-400/50 bg-[#10131A]'
                        : 'border-amber-500/45 bg-[#10131A]';
                  return (
                    <div
                      key={entry.id}
                      className={`rounded-2xl border p-3 sm:p-5 text-center space-y-2 ${podiumOrder} ${ringStyle}`}
                    >
                      <div className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#0A0C10] border border-[#2A3242] mx-auto">
                        <Crown
                          className={`w-4 h-4 ${
                            rank === 1
                              ? 'text-accent'
                              : rank === 2
                                ? 'text-slate-200'
                                : 'text-amber-400'
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                      <div className="text-[11px] font-mono font-bold text-slate-400">#{rank}</div>
                      <div className="text-sm sm:text-base font-bold text-white truncate">
                        {entry.teamName}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{entry.ffIgn}</div>
                      <div className="font-mono tabular-nums text-sm font-bold text-accent">
                        {formatPoints(entry.totalPoints)} Pts
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

          {loadingTourneys ? (
            <div className="py-16 flex justify-center">
              <Loader2
                className="w-7 h-7 text-accent animate-spin"
                aria-label="Loading tournaments"
              />
            </div>
          ) : tournaments.length === 0 ? (
            <div className="rounded-2xl bg-[#10131A] border border-[#222938] p-8 text-center space-y-2">
              <Trophy className="w-9 h-9 text-slate-500 mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-400">No tournaments yet</p>
            </div>
          ) : (
            <div className="bg-[#10131A] border border-[#222938] rounded-2xl overflow-hidden">
              {selectedTournament && (
                <div className="px-5 py-4 border-b border-[#202632] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-2xl font-bold tracking-wide text-white">
                      {selectedTournament.title}
                    </h2>
                    <div className="text-xs text-slate-400">
                      {formatMapLabel(selectedTournament.map, selectedTournament.rules)} ·{' '}
                      {formatModeLabel(selectedTournament.mode, selectedTournament.rules)} · Pool{' '}
                      <span className="font-mono text-accent">
                        {formatInr(selectedTournament.prizePool)}
                      </span>
                    </div>
                  </div>
                  <Link
                    to={`/tournaments/${selectedTournament.id}`}
                    className="text-xs font-semibold text-accent hover:text-accent-bright transition-colors"
                  >
                    View Rules &amp; Scoring →
                  </Link>
                </div>
              )}

              {loadingTournamentResults ? (
                <div className="py-14 flex justify-center">
                  <Loader2
                    className="w-6 h-6 text-accent animate-spin"
                    aria-label="Loading ranks"
                  />
                </div>
              ) : visibleTournamentResults.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <Award className="w-8 h-8 text-slate-500 mx-auto" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-400">
                    {tournamentResults.length === 0
                      ? 'No verified standings yet'
                      : 'No matching players'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#202632] text-xs text-slate-400 bg-[#0C0E13]/70">
                        <th className="py-3 px-4 font-semibold">#</th>
                        <th className="py-3 px-4 font-semibold">Team / IGN</th>
                        <th className="py-3 px-4 font-semibold text-right">Match Pos</th>
                        <th className="py-3 px-4 font-semibold text-right">Kills</th>
                        <th className="py-3 px-4 font-semibold text-right">Place Pts</th>
                        <th className="py-3 px-4 font-semibold text-right">Total Pts</th>
                        <th className="py-3 px-4 font-semibold text-right">Prize Won</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E232E] text-sm">
                      {visibleTournamentResults.map((row, index) => {
                        const standing = index + 1;
                        const isMe = Boolean(user && row.userId === user.uid);
                        return (
                          <tr
                            key={row.id}
                            className={`hover:bg-[#1B202B]/60 transition-colors ${
                              isMe ? 'bg-accent/[0.07]' : ''
                            }`}
                          >
                            <td className="py-3.5 px-4 font-mono tabular-nums font-bold">
                              <span
                                className={
                                  standing === 1
                                    ? 'text-accent'
                                    : standing === 2
                                      ? 'text-slate-200'
                                      : standing === 3
                                        ? 'text-amber-400'
                                        : 'text-slate-400'
                                }
                              >
                                #{standing}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-white flex items-center gap-1.5">
                                <span>{row.teamName}</span>
                                {isMe && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-accent text-on-accent">
                                    YOU
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-400">{row.ffIgn}</div>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                              #{row.rankPosition}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200">
                              {row.kills}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                              {row.placementPoints}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-accent">
                              {formatPoints(row.totalPoints)} Pts
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-400">
                              {row.prizeWon > 0 ? formatInr(row.prizeWon) : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
