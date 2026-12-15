import type {
  FreeFireMap,
  MatchResult,
  PaymentStatus,
  ScoringRules,
  TournamentMode,
} from '../types/models';

export const DEFAULT_SCORING_RULES: ScoringRules = {
  kill: 1,
  placement: {
    '1': 12,
    '2': 9,
    '3': 8,
    '4': 7,
    '5': 6,
    '6': 5,
    '7': 4,
    '8': 3,
    '9': 2,
    '10': 1,
  },
};

export const DEFAULT_PRIZE_BREAKDOWN: Record<string, number> = {
  '1st': 500,
  '2nd': 300,
  '3rd': 200,
};

export const MAP_VISUALS: Record<
  string,
  { imageUrl: string | null; accentGradient: string; tagline: string }
> = {
  Bermuda: {
    imageUrl: '/src/assets/images/map_bermuda_thumb_1797230610583.jpg',
    accentGradient: 'from-[#1A2029]/80 via-[#101319] to-[#07080A]',
    tagline: 'Clock Tower · Peak · Factory',
  },
  Kalahari: {
    imageUrl: '/src/assets/images/map_kalahari_thumb_1797230612998.jpg',
    accentGradient: 'from-[#1C222B]/80 via-[#101319] to-[#07080A]',
    tagline: 'Refinery · Shrine · Council Hall',
  },
  Purgatory: {
    imageUrl: '/src/assets/images/map_purgatory_thumb_1797230627266.jpg',
    accentGradient: 'from-[#1A202A]/75 via-[#101319] to-[#07080A]',
    tagline: 'Brasilia · Marbleworks · Central',
  },
  Alpine: {
    imageUrl: null,
    accentGradient: 'from-[#1A2029]/80 via-[#101319] to-[#07080A]',
    tagline: 'Snowfall · Militia · Dock',
  },
  Nextera: {
    imageUrl: null,
    accentGradient: 'from-[#1A2128]/75 via-[#131720] to-[#07080A]',
    tagline: 'Intellect Center · Grav Labs · Museum',
  },
  'Iron Cage': {
    imageUrl: '/src/assets/images/arena_mode_clash_1797313182515.jpg',
    accentGradient: 'from-[#18211B]/80 via-[#101319] to-[#07080A]',
    tagline: 'Close Quarters · 1v1 / 2v2 Duel',
  },
};

export const HERO_BANNER_IMAGE = '/src/assets/images/hero_arena_banner_1797230611231.jpg';

export const ARENA_ARTWORK = {
  promoBanner: '/src/assets/images/arena_promo_banner_1797313179989.jpg',
  paidCard: '/src/assets/images/arena_paid_card_1797313181787.jpg',
  freeCard: '/src/assets/images/arena_free_card_1797313180397.jpg',
  clashMode: '/src/assets/images/arena_mode_clash_1797313182515.jpg',
  playerAvatar: '/src/assets/images/esports_player_logo_1797315108793.jpg',
} as const;

export interface ParsedTournamentRuleMeta {
  formatLabel: string | null;
  mapLabel: string | null;
  cleanRules: string;
}

const RULE_META_REGEX = /^\s*\[FORMAT:\s*([^|\]]+?)(?:\s*\|\s*MAP:\s*([^\]]+?))?\]\s*/i;

export function parseTournamentRuleMeta(rules?: string | null): ParsedTournamentRuleMeta {
  const raw = String(rules ?? '');
  const match = raw.match(RULE_META_REGEX);
  if (!match) {
    return {
      formatLabel: null,
      mapLabel: null,
      cleanRules: raw.trim(),
    };
  }
  const formatLabel = match[1]?.trim() || null;
  const mapLabel = match[2]?.trim() || null;
  const cleanRules = raw.slice(match[0].length).trim();
  return { formatLabel, mapLabel, cleanRules };
}

export function getTournamentPosterUrl(tournament: {
  posterDataUrl?: string | null;
  upiId?: string | null;
  upiQrDataUrl?: string | null;
}): string | null {
  const direct = tournament.posterDataUrl?.trim();
  if (direct) return direct;
  if (
    tournament.upiId?.trim().toLowerCase() === 'wallet@points' &&
    tournament.upiQrDataUrl?.trim()
  ) {
    return tournament.upiQrDataUrl.trim();
  }
  return null;
}

export function isClashSquadMode(mode: TournamentMode, rules?: string | null): boolean {
  if (mode === 'CS_1V1' || mode === 'CS_2V2' || mode === 'CS_SQUAD') return true;
  const fmt = parseTournamentRuleMeta(rules).formatLabel?.toLowerCase() ?? '';
  return fmt.includes('clash squad') || /\bcs\b/.test(fmt) || fmt.startsWith('cs ');
}

export function isLoneWolfMode(mode: TournamentMode, rules?: string | null): boolean {
  if (mode === 'LONE_WOLF_1V1' || mode === 'LONE_WOLF_2V2') return true;
  const fmt = parseTournamentRuleMeta(rules).formatLabel?.toLowerCase() ?? '';
  return fmt.includes('lone wolf') || fmt.includes('lonewolf');
}

export function isCsOrLoneWolfMode(mode: TournamentMode, rules?: string | null): boolean {
  return isClashSquadMode(mode, rules) || isLoneWolfMode(mode, rules);
}

export function getRequiredSquadSize(mode: TournamentMode): number {
  switch (mode) {
    case 'BR_SOLO':
    case 'CS_1V1':
    case 'LONE_WOLF_1V1':
      return 1;
    case 'BR_DUO':
    case 'CS_2V2':
    case 'LONE_WOLF_2V2':
      return 2;
    case 'BR_SQUAD':
    case 'CS_SQUAD':
      return 4;
    default:
      return 1;
  }
}

export function calculateTotalEntryFee(
  entryFeePerPlayer: number,
  mode: TournamentMode,
): number {
  const safePerPlayer = Number.isFinite(entryFeePerPlayer)
    ? Math.max(0, Math.floor(entryFeePerPlayer))
    : 0;
  return safePerPlayer * getRequiredSquadSize(mode);
}

export function formatModeLabel(mode: TournamentMode, rules?: string | null): string {
  const parsed = parseTournamentRuleMeta(rules);
  if (parsed.formatLabel) {
    return parsed.formatLabel;
  }
  switch (mode) {
    case 'BR_SOLO':
      return 'BR Solo';
    case 'BR_DUO':
      return 'BR Duo';
    case 'BR_SQUAD':
      return 'BR Squad';
    case 'CS_1V1':
      return 'CS 1v1';
    case 'CS_2V2':
      return 'CS 2v2';
    case 'CS_SQUAD':
      return 'CS Squad (4v4)';
    case 'LONE_WOLF_1V1':
      return 'Lone Wolf 1v1';
    case 'LONE_WOLF_2V2':
      return 'Lone Wolf 2v2';
    default:
      return String(mode);
  }
}

export function formatMapLabel(map: FreeFireMap, rules?: string | null): string {
  const parsed = parseTournamentRuleMeta(rules);
  return parsed.mapLabel || String(map || 'Bermuda');
}

export function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `₹${safe.toLocaleString('en-IN')}`;
}

export function getOrdinalKey(rankPosition: number): string {
  const mod100 = rankPosition % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${rankPosition}th`;
  switch (rankPosition % 10) {
    case 1:
      return `${rankPosition}st`;
    case 2:
      return `${rankPosition}nd`;
    case 3:
      return `${rankPosition}rd`;
    default:
      return `${rankPosition}th`;
  }
}

export function calculatePoints(
  rankPosition: number,
  kills: number,
  scoringRules: ScoringRules,
): { placementPoints: number; killPoints: number; totalPoints: number } {
  const safeRank = Math.max(1, Math.floor(rankPosition));
  const safeKills = Math.max(0, Math.floor(kills));
  const placementPoints = Number(scoringRules.placement[String(safeRank)] ?? 0);
  const killPoints = safeKills * Number(scoringRules.kill ?? 0);
  return {
    placementPoints,
    killPoints,
    totalPoints: placementPoints + killPoints,
  };
}

export function calculatePrize(
  rankPosition: number,
  kills: number,
  prizeBreakdown: Record<string, number>,
  perKillPrize: number,
): number {
  const safeRank = Math.max(1, Math.floor(rankPosition));
  const safeKills = Math.max(0, Math.floor(kills));
  const ordinalKey = getOrdinalKey(safeRank);
  const placementReward = Number(
    prizeBreakdown[ordinalKey] ?? prizeBreakdown[String(safeRank)] ?? 0,
  );
  const killReward = safeKills * Math.max(0, Number(perKillPrize ?? 0));
  return Math.max(0, Math.round(placementReward + killReward));
}

export function sortLeaderboard<
  T extends Pick<MatchResult, 'totalPoints' | 'rankPosition' | 'kills' | 'teamName'>,
>(results: T[]): T[] {
  return [...results].sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (a.rankPosition !== b.rankPosition) return a.rankPosition - b.rankPosition;
    if (b.kills !== a.kills) return b.kills - a.kills;
    return a.teamName.localeCompare(b.teamName);
  });
}

export interface PlayerRankingEntry {
  key: string;
  userId: string;
  ffIgn: string;
  teamName: string;
  earnedPoints: number;
  totalKills: number;
  totalPrizeWon: number;
  matchesPlayed: number;
  bestRank: number;
}

export type RankableMatchResult = Pick<
  MatchResult,
  'userId' | 'ffIgn' | 'teamName' | 'totalPoints' | 'kills' | 'prizeWon' | 'rankPosition'
> & {
  createdAt?: MatchResult['createdAt'] | number | null;
};

function getResultTimestampMs(createdAt: RankableMatchResult['createdAt']): number {
  if (typeof createdAt === 'number' && Number.isFinite(createdAt)) return createdAt;
  if (createdAt && typeof createdAt === 'object' && typeof createdAt.toMillis === 'function') {
    return createdAt.toMillis();
  }
  return 0;
}

export function aggregatePlayerRankings(results: RankableMatchResult[]): PlayerRankingEntry[] {
  const map = new Map<string, PlayerRankingEntry & { latestAtMs: number }>();

  for (const row of results) {
    const cleanUid = String(row.userId ?? '').trim();
    const cleanIgn = String(row.ffIgn ?? '').trim();
    const cleanTeam = String(row.teamName ?? '').trim();
    const key = cleanUid || (cleanIgn || cleanTeam).toLowerCase();
    if (!key) continue;

    const pts = Number.isFinite(row.totalPoints) ? Math.max(0, Number(row.totalPoints)) : 0;
    const kills = Number.isFinite(row.kills) ? Math.max(0, Math.floor(Number(row.kills))) : 0;
    const prize = Number.isFinite(row.prizeWon) ? Math.max(0, Number(row.prizeWon)) : 0;
    const rank =
      Number.isFinite(row.rankPosition) && row.rankPosition > 0
        ? Math.floor(Number(row.rankPosition))
        : 999;
    const tsMs = getResultTimestampMs(row.createdAt);

    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        key,
        userId: cleanUid,
        ffIgn: cleanIgn || cleanTeam || 'Player',
        teamName: cleanTeam || cleanIgn || 'Squad',
        earnedPoints: pts,
        totalKills: kills,
        totalPrizeWon: prize,
        matchesPlayed: 1,
        bestRank: rank,
        latestAtMs: tsMs,
      });
    } else {
      existing.earnedPoints += pts;
      existing.totalKills += kills;
      existing.totalPrizeWon += prize;
      existing.matchesPlayed += 1;
      existing.bestRank = Math.min(existing.bestRank, rank);
      if (tsMs >= existing.latestAtMs) {
        existing.latestAtMs = tsMs;
        if (cleanIgn) existing.ffIgn = cleanIgn;
        if (cleanTeam) existing.teamName = cleanTeam;
      }
    }
  }

  return Array.from(map.values())
    .map(({ latestAtMs: _ignore, ...entry }) => entry)
    .sort((a, b) => {
      if (b.earnedPoints !== a.earnedPoints) return b.earnedPoints - a.earnedPoints;
      if (b.totalPrizeWon !== a.totalPrizeWon) return b.totalPrizeWon - a.totalPrizeWon;
      if (b.totalKills !== a.totalKills) return b.totalKills - a.totalKills;
      if (a.bestRank !== b.bestRank) return a.bestRank - b.bestRank;
      return a.ffIgn.localeCompare(b.ffIgn);
    });
}

export interface CountdownParts {
  isPast: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  label: string;
}

export function formatCountdown(targetMs: number, nowMs: number): CountdownParts {
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return {
      isPast: true,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      label: 'Started',
    };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  const label =
    days > 0
      ? `${days}d ${pad(hours)}h ${pad(minutes)}m`
      : `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;

  return { isPast: false, days, hours, minutes, seconds, label };
}

export function canRevealRoom(
  paymentStatus: PaymentStatus,
  isPublished: boolean,
  revealAtMs: number,
  nowMs: number,
): boolean {
  return paymentStatus === 'approved' && isPublished && nowMs >= revealAtMs;
}

export function getSlotAvailability(
  filledSlots: number,
  maxSlots: number,
): { remaining: number; percentage: number; isFull: boolean } {
  const safeMax = Math.max(1, maxSlots);
  const safeFilled = Math.min(safeMax, Math.max(0, filledSlots));
  const remaining = Math.max(0, safeMax - safeFilled);
  const percentage = Math.round((safeFilled / safeMax) * 100);
  return {
    remaining,
    percentage,
    isFull: remaining === 0,
  };
}
