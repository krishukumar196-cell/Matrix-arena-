import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { Award, Loader2, Trophy } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatInr, formatModeLabel, sortLeaderboard } from '../lib/scoring';
import type { MatchResult, Tournament } from '../types/models';

export function LeaderboardPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [results, setResults] = useState<MatchResult[]>([]);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-wide text-white">
            Official Leaderboards
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Admin-verified match standings, placement points, kill counts, and prize awards.
          </p>
        </div>

        {tournaments.length > 0 && (
          <div className="w-full md:w-80">
            <label htmlFor="leaderboard-tournament" className="sr-only">
              Select tournament
            </label>
            <select
              id="leaderboard-tournament"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[#131A2A] border border-slate-700 focus:border-[#FF5E1A] focus:outline-none text-sm text-white"
            >
              {tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.map} · {formatModeLabel(t.mode)})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {loadingTourneys ? (
        <div className="py-16 flex justify-center">
          <Loader2
            className="w-7 h-7 text-[#FF5E1A] animate-spin"
            aria-label="Loading tournaments"
          />
        </div>
      ) : tournaments.length === 0 ? (
        <div className="rounded-2xl bg-[#131A2A] border border-slate-800 p-10 text-center space-y-3">
          <Trophy className="w-10 h-10 text-slate-500 mx-auto" aria-hidden="true" />
          <h2 className="font-display text-2xl font-bold text-white">No Tournaments Yet</h2>
          <p className="text-sm text-slate-400">
            Verified leaderboards will appear here once tournaments conclude and admins verify
            match results.
          </p>
        </div>
      ) : (
        <div className="bg-[#131A2A] border border-slate-800 rounded-2xl overflow-hidden">
          {selectedTournament && (
            <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-wide text-white">
                  {selectedTournament.title}
                </h2>
                <div className="text-xs text-slate-400">
                  {selectedTournament.map} · {formatModeLabel(selectedTournament.mode)} · Pool{' '}
                  <span className="font-mono text-[#F59E0B]">
                    {formatInr(selectedTournament.prizePool)}
                  </span>
                </div>
              </div>
              <Link
                to={`/tournaments/${selectedTournament.id}`}
                className="text-xs font-semibold text-[#FF5E1A] hover:text-orange-400 transition-colors"
              >
                View Rules &amp; Scoring
              </Link>
            </div>
          )}

          {loadingResults ? (
            <div className="py-14 flex justify-center">
              <Loader2 className="w-6 h-6 text-[#FF5E1A] animate-spin" aria-label="Loading ranks" />
            </div>
          ) : results.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Award className="w-9 h-9 text-slate-500 mx-auto" aria-hidden="true" />
              <h3 className="font-display text-xl font-bold text-white">
                No Verified Standings Yet
              </h3>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                Results appear here immediately after the organizer verifies submitted match
                screenshots.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0B0F19]/60">
                    <th className="py-3 px-4 font-semibold">#</th>
                    <th className="py-3 px-4 font-semibold">Team / IGN</th>
                    <th className="py-3 px-4 font-semibold text-right">Match Pos</th>
                    <th className="py-3 px-4 font-semibold text-right">Kills</th>
                    <th className="py-3 px-4 font-semibold text-right">Place Pts</th>
                    <th className="py-3 px-4 font-semibold text-right">Total Pts</th>
                    <th className="py-3 px-4 font-semibold text-right">Prize Won</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {results.map((row, index) => {
                    const standing = index + 1;
                    return (
                      <tr key={row.id} className="hover:bg-[#1A2338]/60 transition-colors">
                        <td className="py-3.5 px-4 font-mono tabular-nums font-bold">
                          <span
                            className={
                              standing === 1
                                ? 'text-[#F59E0B]'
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
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#F59E0B]">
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
