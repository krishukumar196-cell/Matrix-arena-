import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ARENA_ARTWORK,
  HERO_BANNER_IMAGE,
  MAP_VISUALS,
  matchesTournamentModeFilter,
  type BrowseModeKey,
} from '../lib/scoring';
import type { Tournament, TournamentMode, TournamentStatus } from '../types/models';

interface ModeFolderItem {
  key: BrowseModeKey;
  label: string;
  image: string;
}

const MODE_FOLDERS: ModeFolderItem[] = [
  { key: 'ALL', label: 'ALL MATCHES', image: ARENA_ARTWORK.promoBanner },
  { key: 'BR_SOLO', label: 'BR SOLO', image: MAP_VISUALS.Bermuda.imageUrl || HERO_BANNER_IMAGE },
  { key: 'BR_DUO', label: 'BR DUO', image: MAP_VISUALS.Kalahari.imageUrl || HERO_BANNER_IMAGE },
  { key: 'BR_SQUAD', label: 'BR SQUAD', image: MAP_VISUALS.Purgatory.imageUrl || HERO_BANNER_IMAGE },
  { key: 'CS_1V1', label: 'CS 1V1', image: ARENA_ARTWORK.clashMode },
  { key: 'CS_2V2', label: 'CS 2V2', image: ARENA_ARTWORK.paidCard },
  { key: 'CS_SQUAD', label: 'CS SQUAD', image: HERO_BANNER_IMAGE },
  { key: 'LONE_WOLF_1V1', label: 'LW 1V1', image: MAP_VISUALS['Iron Cage'].imageUrl || ARENA_ARTWORK.clashMode },
  { key: 'LONE_WOLF_2V2', label: 'LW 2V2', image: ARENA_ARTWORK.freeCard },
];

export function BrowseCategoryPage() {
  const navigate = useNavigate();
  const { category = 'all' } = useParams<{ category?: string }>();
  const normalizedCategory =
    category === 'paid' || category === 'free' ? category : 'all';

  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);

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

  const categoryMatches = useMemo(() => {
    return tournaments.filter((t) => {
      if (t.status === 'cancelled') return false;
      if (normalizedCategory === 'paid') return t.entryFee > 0;
      if (normalizedCategory === 'free') return t.entryFee === 0;
      return true;
    });
  }, [tournaments, normalizedCategory]);

  const folderCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const folder of MODE_FOLDERS) {
      map[folder.key] = categoryMatches.filter((t) =>
        matchesTournamentModeFilter(t.mode, t.rules, folder.key),
      ).length;
    }
    return map;
  }, [categoryMatches]);

  const heading =
    normalizedCategory === 'paid'
      ? 'PAID MATCHES'
      : normalizedCategory === 'free'
        ? 'FREE MATCHES'
        : 'ALL MATCHES';

  return (
    <div className="space-y-5">
      {/* Compact Folder Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/')}
            aria-label="Back to Home"
            className="w-10 h-10 rounded-full bg-[#11141B] hover:bg-[#1B202B] border border-[#242A37] flex items-center justify-center text-white shrink-0 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white truncate">
              {heading}
            </h1>
            <p className="text-xs text-slate-400 font-mono tabular-nums">
              {categoryMatches.length} {categoryMatches.length === 1 ? 'Lobby' : 'Lobbies'}
            </p>
          </div>
        </div>
      </div>

      {/* 3-Column Visual Mode Folder Grid */}
      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-7 h-7 text-[#C6FF2E] animate-spin" aria-label="Loading folders" />
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3 sm:gap-4">
          {MODE_FOLDERS.map((folder) => {
            const count = folderCounts[folder.key] ?? 0;
            return (
              <Link
                key={folder.key}
                to={`/browse/${normalizedCategory}/${folder.key}`}
                className="group flex flex-col items-center gap-2 rounded-2xl bg-[#11141B] hover:bg-[#181C25] border border-[#242A37] hover:border-[#C6FF2E]/70 p-3 transition-all"
              >
                <div className="relative w-20 h-20 sm:w-24 sm:h-24">
                  <div className="w-full h-full rounded-full overflow-hidden border-2 border-[#2E3646] group-hover:border-[#C6FF2E] transition-colors bg-[#0C0E13]">
                    <img
                      src={folder.image}
                      alt={folder.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <span
                    className={`absolute -top-1 -right-1 min-w-[24px] h-6 px-1.5 rounded-full font-mono tabular-nums text-[11px] font-bold flex items-center justify-center border ${
                      count > 0
                        ? 'bg-[#C6FF2E] text-[#07080A] border-[#07080A]'
                        : 'bg-[#1A1F29] text-slate-400 border-[#2E3646]'
                    }`}
                  >
                    {count}
                  </span>
                </div>
                <span className="font-display text-sm sm:text-base font-bold tracking-wide text-white text-center leading-tight group-hover:text-[#C6FF2E] transition-colors">
                  {folder.label}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
