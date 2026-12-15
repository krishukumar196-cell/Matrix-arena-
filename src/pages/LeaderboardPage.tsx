import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Crown, Loader2, Search, Trophy } from 'lucide-react';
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
  aggregatePlayerRankings,
  formatInr,
  formatMapLabel,
  formatModeLabel,
  sortLeaderboard,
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

  // Live subscription to all verified match results for Overall Player Points Rankings
  useEffect(() => {
    if (!db) {
      setLoadingOverall(false);
      return;
    }
    const q = query(
      collection(db, 'match_results'),
      where('verificationStatus', '==', 'verified'),
      limit(200),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MatchResult, 'id'>),
        }));
        setAllVerifiedResults(list);
        setLoadingOverall(false);
      },
      (error) => {
        setLoadingOverall(false);
        handleFirestoreError(error, OperationType.LIST, 'match_results');
      },
    );
    return unsub;
  }, []);

  useEffect(() => {
    if (!db) {
      setLoadingTourneys(false);
      return;
    }
    const q = query(collection(db, 'tournaments'), orderBy('startTime', 'desc'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Tournament, 'id'>),
        }));
        setTournaments(list);
        if (list.length > 0 && !selectedId) {
          const preferred =
            list.find((t) => t.status === 'completed') ||
            list.find((t) => t.status === 'live') ||
            list[0];
          setSelectedId(preferred.id);
        }
        setLoadingTourneys(false);
      },
      (error) => {
        setLoadingTourneys(false);
        handleFirestoreError(error, OperationType.LIST, 'tournaments');
      },
    );
    return unsub;
  }, [selectedId]);

  useEffect(() => {
    if (!db || !selectedId) {
      setTournamentResults([]);
      return;
    }
    setLoadingTournamentResults(true);
    const q = query(
      collection(db, 'match_results'),
      where('tournamentId', '==', selectedId),
      where('verificationStatus', '==', 'verified'),
      limit(100),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MatchResult, 'id'>),
        }));
        setTournamentResults(sortLeaderboard(list));
        setLoadingTournamentResults(false);
      },
      (error) => {
        setLoadingTournamentResults(false);
        handleFirestoreError(error, OperationType.LIST, 'match_results');
      },
    );
    return unsub;
  }, [selectedId]);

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
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#C6FF2E] uppercase tracking-wider">
            Global Rankings
          </p>
          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-wide text-white mt-0.5">
            Top Players &amp; Points
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Live admin-verified player points earned, kills, and tournament standings.
          </p>
        </div>

        {/* View Switcher: Overall Points vs By Tournament */}
        <div
          role="tablist"
          aria-label="Ranking view"
          className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[#11141B] border border-[#242A37] w-full sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === 'overall'}
            onClick={() => setView('overall')}
            className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              view === 'overall'
                ? 'bg-gradient-to-r from-[#C6FF2E] to-[#9BE814] text-[#07080A] font-bold'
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
                ? 'bg-gradient-to-r from-[#C6FF2E] to-[#9BE814] text-[#07080A] font-bold'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            By Tournament
          </button>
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
            className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#11141B] border border-[#242A37] focus:border-[#C6FF2E] focus:outline-none text-sm text-white placeholder:text-slate-500"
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
              className="w-full h-11 px-3.5 rounded-xl bg-[#11141B] border border-[#242A37] focus:border-[#C6FF2E] focus:outline-none text-sm text-white"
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
            <div className="grid grid-cols-3 gap-3 sm:gap-4">
              {overallTopThree.map((entry, idx) => {
                const rank = idx + 1;
                const isMe = Boolean(user && entry.userId === user.uid);
                const ringStyle =
                  rank === 1
                    ? 'border-[#C6FF2E] bg-gradient-to-b from-[#1B2213] to-[#11141B]'
                    : rank === 2
                      ? 'border-slate-400/50 bg-[#11141B]'
                      : 'border-amber-500/45 bg-[#11141B]';
                return (
                  <div
                    key={entry.key}
                    className={`rounded-2xl border p-3.5 sm:p-5 text-center space-y-2 ${ringStyle}`}
                  >
                    <div className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#0C0E13] border border-[#2E3646] mx-auto">
                      <Crown
                        className={`w-4 h-4 ${
                          rank === 1
                            ? 'text-[#C6FF2E]'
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
                    <div className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#C6FF2E]">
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

          <div className="bg-[#11141B] border border-[#242A37] rounded-3xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#202632] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-wide text-white">
                  Overall Player Points
                </h2>
                <div className="text-xs text-slate-400">
                  Total points earned across all admin-verified matches
                </div>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#C6FF2E] font-semibold">
                {overallRankings.length}{' '}
                {overallRankings.length === 1 ? 'Ranked Player' : 'Ranked Players'}
              </span>
            </div>

            {loadingOverall ? (
              <div className="py-14 flex justify-center">
                <Loader2
                  className="w-6 h-6 text-[#C6FF2E] animate-spin"
                  aria-label="Loading player rankings"
                />
              </div>
            ) : visibleOverall.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Award className="w-9 h-9 text-slate-500 mx-auto" aria-hidden="true" />
                <h3 className="font-display text-xl font-bold text-white">
                  {overallRankings.length === 0
                    ? 'No Verified Player Points Yet'
                    : 'No Matching Players'}
                </h3>
                <p className="text-sm text-slate-400 max-w-md mx-auto">
                  {overallRankings.length === 0
                    ? 'Player rankings update automatically as soon as admins verify submitted match results.'
                    : 'Try another player IGN or team name in your search.'}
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
                            isMe ? 'bg-[#C6FF2E]/[0.07]' : ''
                          }`}
                        >
                          <td className="py-3.5 px-4 font-mono tabular-nums font-bold">
                            <span
                              className={
                                standing === 1
                                  ? 'text-[#C6FF2E]'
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
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#C6FF2E] text-[#07080A]">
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
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-[#C6FF2E]">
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
              <div className="grid grid-cols-3 gap-3 sm:gap-4">
                {tournamentTopThree.map((entry, idx) => {
                  const rank = idx + 1;
                  const ringStyle =
                    rank === 1
                      ? 'border-[#C6FF2E] bg-gradient-to-b from-[#1B2213] to-[#11141B]'
                      : rank === 2
                        ? 'border-slate-400/50 bg-[#11141B]'
                        : 'border-amber-500/45 bg-[#11141B]';
                  return (
                    <div
                      key={entry.id}
                      className={`rounded-2xl border p-3.5 sm:p-5 text-center space-y-2 ${ringStyle}`}
                    >
                      <div className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#0C0E13] border border-[#2E3646] mx-auto">
                        <Crown
                          className={`w-4 h-4 ${
                            rank === 1
                              ? 'text-[#C6FF2E]'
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
                      <div className="font-mono tabular-nums text-sm font-bold text-[#C6FF2E]">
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
                className="w-7 h-7 text-[#C6FF2E] animate-spin"
                aria-label="Loading tournaments"
              />
            </div>
          ) : tournaments.length === 0 ? (
            <div className="rounded-3xl bg-[#11141B] border border-[#242A37] p-10 text-center space-y-3">
              <Trophy className="w-10 h-10 text-slate-500 mx-auto" aria-hidden="true" />
              <h2 className="font-display text-2xl font-bold text-white">No Tournaments Yet</h2>
              <p className="text-sm text-slate-400">
                Verified leaderboards will appear here once tournaments conclude and admins verify
                match results.
              </p>
            </div>
          ) : (
            <div className="bg-[#11141B] border border-[#242A37] rounded-3xl overflow-hidden">
              {selectedTournament && (
                <div className="px-5 py-4 border-b border-[#202632] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-2xl font-bold tracking-wide text-white">
                      {selectedTournament.title}
                    </h2>
                    <div className="text-xs text-slate-400">
                      {formatMapLabel(selectedTournament.map, selectedTournament.rules)} ·{' '}
                      {formatModeLabel(selectedTournament.mode, selectedTournament.rules)} · Pool{' '}
                      <span className="font-mono text-[#C6FF2E]">
                        {formatInr(selectedTournament.prizePool)}
                      </span>
                    </div>
                  </div>
                  <Link
                    to={`/tournaments/${selectedTournament.id}`}
                    className="text-xs font-semibold text-[#C6FF2E] hover:text-[#E3FF8A] transition-colors"
                  >
                    View Rules &amp; Scoring →
                  </Link>
                </div>
              )}

              {loadingTournamentResults ? (
                <div className="py-14 flex justify-center">
                  <Loader2
                    className="w-6 h-6 text-[#C6FF2E] animate-spin"
                    aria-label="Loading ranks"
                  />
                </div>
              ) : visibleTournamentResults.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <Award className="w-9 h-9 text-slate-500 mx-auto" aria-hidden="true" />
                  <h3 className="font-display text-xl font-bold text-white">
                    {tournamentResults.length === 0
                      ? 'No Verified Standings Yet'
                      : 'No Matching Players'}
                  </h3>
                  <p className="text-sm text-slate-400 max-w-md mx-auto">
                    {tournamentResults.length === 0
                      ? 'Results appear here immediately after the organizer verifies submitted match screenshots.'
                      : 'Try another team name or Free Fire IGN in your search.'}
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
                              isMe ? 'bg-[#C6FF2E]/[0.07]' : ''
                            }`}
                          >
                            <td className="py-3.5 px-4 font-mono tabular-nums font-bold">
                              <span
                                className={
                                  standing === 1
                                    ? 'text-[#C6FF2E]'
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
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#C6FF2E] text-[#07080A]">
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
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-[#C6FF2E]">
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
