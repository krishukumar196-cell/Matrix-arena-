import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Loader2 } from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ARENA_ARTWORK,
  encodeCustomFolderParam,
  extractCustomFolderLabel,
  formatMapLabel,
  getTournamentPosterUrl,
} from '../lib/scoring';
import {
  DEFAULT_MODE_TEMPLATES,
  matchesCustomOrStandardMode,
  resolveModeRouteParam,
  usePlayerConfig,
} from '../hooks/usePlayerConfig';
import type { Tournament, TournamentMode, TournamentStatus } from '../types/models';

interface RenderFolderCard {
  id: string;
  param: string;
  label: string;
  image: string;
  count: number;
  isCustom?: boolean;
}

export function BrowseCategoryPage() {
  const navigate = useNavigate();
  const { category = 'all' } = useParams<{ category?: string }>();
  const normalizedCategory =
    category === 'paid' || category === 'free' ? category : 'all';

  const {
    customization,
    modes,
    hasCustomModes,
    getMapPosterUrl,
    loading: configLoading,
  } = usePlayerConfig();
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
      if (t.status !== 'upcoming') return false;
      if (normalizedCategory === 'paid') return t.entryFee > 0;
      if (normalizedCategory === 'free') return t.entryFee === 0;
      return true;
    });
  }, [tournaments, normalizedCategory]);

  const folderCards = useMemo<RenderFolderCard[]>(() => {
    const allCard: RenderFolderCard = {
      id: 'ALL',
      param: 'ALL',
      label: customization.allMatchesFolderTitle,
      image: customization.allMatchesFolderImageUrl,
      count: categoryMatches.length,
    };

    const configuredSource = hasCustomModes
      ? modes.filter((m) => m.active && m.showInBrowse)
      : DEFAULT_MODE_TEMPLATES.filter((m) => m.showInBrowse);

    const configuredTagSet = new Set<string>();
    const configuredCards: RenderFolderCard[] = configuredSource.map((folder) => {
      configuredTagSet.add(folder.label.trim().toLowerCase());
      if (folder.filterTag?.trim()) {
        configuredTagSet.add(folder.filterTag.trim().toLowerCase());
      }
      return {
        id: folder.id,
        param: resolveModeRouteParam(folder),
        label: folder.label.toUpperCase(),
        image: folder.imageUrl || ARENA_ARTWORK.clashMode,
        count: categoryMatches.filter((t) => matchesCustomOrStandardMode(t, folder)).length,
        isCustom: Boolean(folder.filterTag?.trim() || folder.key.startsWith('FOLDER__')),
      };
    });

    // Auto-build extra custom folders for special Admin Panel tags like [FOLDER: UMP Headshot] if not already defined in player_modes
    const customMap = new Map<string, { label: string; image: string; count: number }>();
    for (const t of categoryMatches) {
      const customLabel = extractCustomFolderLabel(t.rules);
      if (!customLabel) continue;
      const key = customLabel.toLowerCase();
      if (configuredTagSet.has(key)) continue;

      const existing = customMap.get(key);
      const poster = getTournamentPosterUrl(t);
      const mapLabel = formatMapLabel(t.map, t.rules);
      const fallbackImg =
        poster ||
        getMapPosterUrl(mapLabel) ||
        getMapPosterUrl(t.map) ||
        ARENA_ARTWORK.clashMode;

      if (!existing) {
        customMap.set(key, {
          label: customLabel.toUpperCase(),
          image: fallbackImg,
          count: 1,
        });
      } else {
        existing.count += 1;
        if (poster) {
          existing.image = poster;
        }
      }
    }

    const extraCustomCards: RenderFolderCard[] = Array.from(customMap.entries()).map(
      ([key, item]) => ({
        id: `custom:${key}`,
        param: encodeCustomFolderParam(item.label),
        label: item.label,
        image: item.image,
        count: item.count,
        isCustom: true,
      }),
    );

    return [allCard, ...extraCustomCards, ...configuredCards];
  }, [
    categoryMatches,
    customization.allMatchesFolderTitle,
    customization.allMatchesFolderImageUrl,
    hasCustomModes,
    modes,
    getMapPosterUrl,
  ]);

  const heading =
    normalizedCategory === 'paid'
      ? customization.paidCardTitle
      : normalizedCategory === 'free'
        ? customization.freeCardTitle
        : customization.allMatchesFolderTitle;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/')}
            aria-label="Back to Lobby"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#10131A] hover:bg-[#171C26] border border-[#222938] flex items-center justify-center text-white shrink-0 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white truncate">
              {heading}
            </h1>
            <p className="text-xs text-slate-400 font-mono tabular-nums">
              {categoryMatches.length} {categoryMatches.length === 1 ? 'Lobby' : 'Lobbies'} · Select
              Mode Folder
            </p>
          </div>
        </div>
      </div>

      {/* Mode Folders Grid */}
      {loading || configLoading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-7 h-7 text-[#C6FF2E] animate-spin" aria-label="Loading folders" />
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-4">
          {folderCards.map((folder) => (
            <Link
              key={folder.id}
              to={`/browse/${normalizedCategory}/${folder.param}`}
              className={`group flex flex-col rounded-xl overflow-hidden border transition-colors bg-[#10131A] hover:bg-[#161B25] ${
                folder.isCustom
                  ? 'border-[#C6FF2E]/45 hover:border-[#C6FF2E]'
                  : 'border-[#222938] hover:border-[#C6FF2E]/70'
              }`}
            >
              <div className="relative aspect-[4/3] sm:aspect-[16/10] w-full overflow-hidden bg-[#0A0C10]">
                <img
                  src={folder.image}
                  alt={folder.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#10131A] via-[#10131A]/20 to-transparent" />
              </div>

              <div className="p-2.5 sm:p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-display text-sm sm:text-base font-bold tracking-wide text-white group-hover:text-[#C6FF2E] transition-colors truncate">
                    {folder.label}
                  </div>
                  <div
                    className={`font-mono tabular-nums text-[10px] sm:text-[11px] font-semibold ${
                      folder.count > 0 ? 'text-[#C6FF2E]' : 'text-slate-500'
                    }`}
                  >
                    {folder.count} {folder.count === 1 ? 'Lobby' : 'Lobbies'}
                  </div>
                </div>
                <ChevronRight
                  className="w-3.5 h-3.5 text-slate-500 group-hover:text-[#C6FF2E] shrink-0 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
