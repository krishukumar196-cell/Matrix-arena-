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
  FreeFireMap,
  { imageUrl: string | null; accentGradient: string; tagline: string }
> = {
  Bermuda: {
    imageUrl: '/src/assets/images/map_bermuda_thumb_1797230610583.jpg',
    accentGradient: 'from-amber-900/50 via-[#131A2A] to-[#0B0F19]',
    tagline: 'Clock Tower · Peak · Factory',
  },
  Kalahari: {
    imageUrl: '/src/assets/images/map_kalahari_thumb_1797230612998.jpg',
    accentGradient: 'from-orange-950/60 via-[#131A2A] to-[#0B0F19]',
    tagline: 'Refinery · Shrine · Council Hall',
  },
  Purgatory: {
    imageUrl: '/src/assets/images/map_purgatory_thumb_1797230627266.jpg',
    accentGradient: 'from-slate-800/70 via-[#131A2A] to-[#0B0F19]',
    tagline: 'Brasilia · Marbleworks · Central',
  },
  Alpine: {
    imageUrl: null,
    accentGradient: 'from-sky-950/70 via-[#131A2A] to-[#0B0F19]',
    tagline: 'Snowfall · Militia · Dock',
  },
  Nextera: {
    imageUrl: null,
    accentGradient: 'from-amber-950/60 via-[#161E31] to-[#0B0F19]',
    tagline: 'Intellect Center · Grav Labs · Museum',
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

export function getRequiredSquadSize(mode: TournamentMode): number {
  switch (mode) {
    case 'BR_SOLO':
      return 1;
    case 'BR_DUO':
      return 2;
    case 'BR_SQUAD':
    case 'CS_SQUAD':
      return 4;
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

export function formatModeLabel(mode: TournamentMode): string {
  switch (mode) {
    case 'BR_SOLO':
      return 'BR Solo';
    case 'BR_DUO':
      return 'BR Duo';
    case 'BR_SQUAD':
      return 'BR Squad';
    case 'CS_SQUAD':
      return 'Clash Squad';
  }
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
