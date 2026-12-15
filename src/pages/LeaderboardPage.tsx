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
import { formatInr, formatModeLabel, sortLeaderboard } from '../lib/scoring';
import type { MatchResult, Tournament } from '../types/models';

export function LeaderboardPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [results, setResults] = useState<MatchResult[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingTourneys, setLoadingTourneys] = useState(true);
  const [loadingResults, setLoadingResults] = useState(false);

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
      setResults([]);
      return;
    }
    setLoadingResults(true);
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
        setResults(sortLeaderboard(list));
        setLoadingResults(false);
      },
      (error) => {
        setLoadingResults(false);
        handleFirestoreError(error, OperationType.LIST, 'match_results');
      },
    );
    return unsub;
  }, [selectedId]);

  const selectedTournament = useMemo(
    () => tournaments.find((t) => t.id === selectedId) ?? null,
    [tournaments, selectedId],
  );

  const visibleResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return results;
    return results.filter(
      (r) =>
        r.teamName.toLowerCase().includes(q) ||
        r.ffIgn.toLowerCase().includes(q),
    );
  }, [results, searchQuery]);

  const topThree = results.slice(0, 3);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#FFB020] uppercase tracking-wider">
            Global Rankings
          </p>
          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-wide text-white mt-0.5">
            Top Players &amp; Squads
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Admin-verified match standings, placement points, kill counts, and prize awards.
          </p>
        </div>

        {tournaments.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full md:w-auto md:min-w-[440px]">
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
                placeholder="Search players or teams..."
                className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#16122B] border border-[#2A234A] focus:border-[#FFB020] focus:outline-none text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div>
              <label htmlFor="leaderboard-tournament" className="sr-only">
                Select tournament
              </label>
              <select
                id="leaderboard-tournament"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#16122B] border border-[#2A234A] focus:border-[#FFB020] focus:outline-none text-sm text-white"
              >
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.map} · {formatModeLabel(t.mode)})
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Top 3 Podium Showcase (when verified results exist) */}
      {!loadingTourneys && !loadingResults && topThree.length > 0 && !searchQuery.trim() && (
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          {topThree.map((entry, idx) => {
            const rank = idx + 1;
            const ringStyle =
              rank === 1
                ? 'border-[#FFB020] bg-gradient-to-b from-[#251D4A] to-[#16122B]'
                : rank === 2
                  ? 'border-slate-400/50 bg-[#16122B]'
                  : 'border-orange-500/45 bg-[#16122B]';
            return (
              <div
                key={entry.id}
                className={`rounded-2xl border p-3.5 sm:p-5 text-center space-y-2 ${ringStyle}`}
              >
                <div className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#100D1E] border border-[#2F285B] mx-auto">
                  <Crown
                    className={`w-4 h-4 ${
                      rank === 1
                        ? 'text-[#FFB020]'
                        : rank === 2
                          ? 'text-slate-200'
                          : 'text-orange-400'
                    }`}
                    aria-hidden="true"
                  />
                </div>
                <div className="text-[11px] font-mono font-bold text-slate-400">#{rank}</div>
                <div className="text-sm sm:text-base font-bold text-white truncate">
                  {entry.teamName}
                </div>
                <div className="text-[11px] text-slate-400 truncate">{entry.ffIgn}</div>
                <div className="font-mono tabular-nums text-sm font-bold text-[#FFB020]">
                  {entry.totalPoints} Pts
                </div>
              </div>
            );
          })}
        </div>
      )}

      {loadingTourneys ? (
        <div className="py-16 flex justify-center">
          <Loader2
            className="w-7 h-7 text-[#FFB020] animate-spin"
            aria-label="Loading tournaments"
          />
        </div>
      ) : tournaments.length === 0 ? (
        <div className="rounded-3xl bg-[#16122B] border border-[#2A234A] p-10 text-center space-y-3">
          <Trophy className="w-10 h-10 text-slate-500 mx-auto" aria-hidden="true" />
          <h2 className="font-display text-2xl font-bold text-white">No Tournaments Yet</h2>
          <p className="text-sm text-slate-400">
            Verified leaderboards will appear here once tournaments conclude and admins verify
            match results.
          </p>
        </div>
      ) : (
        <div className="bg-[#16122B] border border-[#2A234A] rounded-3xl overflow-hidden">
          {selectedTournament && (
            <div className="px-5 py-4 border-b border-[#262045] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-wide text-white">
                  {selectedTournament.title}
                </h2>
                <div className="text-xs text-slate-400">
                  {selectedTournament.map} · {formatModeLabel(selectedTournament.mode)} · Pool{' '}
                  <span className="font-mono text-[#FFB020]">
                    {formatInr(selectedTournament.prizePool)}
                  </span>
                </div>
              </div>
              <Link
                to={`/tournaments/${selectedTournament.id}`}
                className="text-xs font-semibold text-[#FFB020] hover:text-amber-200 transition-colors"
              >
                View Rules &amp; Scoring →
              </Link>
            </div>
          )}

          {loadingResults ? (
            <div className="py-14 flex justify-center">
              <Loader2 className="w-6 h-6 text-[#FFB020] animate-spin" aria-label="Loading ranks" />
            </div>
          ) : visibleResults.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Award className="w-9 h-9 text-slate-500 mx-auto" aria-hidden="true" />
              <h3 className="font-display text-xl font-bold text-white">
                {results.length === 0 ? 'No Verified Standings Yet' : 'No Matching Players'}
              </h3>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                {results.length === 0
                  ? 'Results appear here immediately after the organizer verifies submitted match screenshots.'
                  : 'Try another team name or Free Fire IGN in your search.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#262045] text-xs text-slate-400 bg-[#100D1E]/70">
                    <th className="py-3 px-4 font-semibold">#</th>
                    <th className="py-3 px-4 font-semibold">Team / IGN</th>
                    <th className="py-3 px-4 font-semibold text-right">Match Pos</th>
                    <th className="py-3 px-4 font-semibold text-right">Kills</th>
                    <th className="py-3 px-4 font-semibold text-right">Place Pts</th>
                    <th className="py-3 px-4 font-semibold text-right">Total Pts</th>
                    <th className="py-3 px-4 font-semibold text-right">Prize Won</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#241E42] text-sm">
                  {visibleResults.map((row, index) => {
                    const standing = index + 1;
                    return (
                      <tr key={row.id} className="hover:bg-[#1E193A]/60 transition-colors">
                        <td className="py-3.5 px-4 font-mono tabular-nums font-bold">
                          <span
                            className={
                              standing === 1
                                ? 'text-[#FFB020]'
                                : standing === 2
                                  ? 'text-slate-200'
                                  : standing === 3
                                    ? 'text-orange-400'
                                    : 'text-slate-400'
                            }
                          >
                            #{standing}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-white">{row.teamName}</div>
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
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-white">
                          {row.totalPoints}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#FFB020]">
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
    </div>
  );
}
