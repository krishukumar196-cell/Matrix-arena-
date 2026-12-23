import {
  encodeCustomFolderParam,
  extractCustomFolderLabel,
  matchesTournamentModeFilter,
} from './scoring';
import type { Tournament } from '../types/models';

export function resolveModeRouteParam(modeItem: {
  key: string;
  filterTag?: string;
  label: string;
}): string {
  const cleanKey = modeItem.key.trim();
  const cleanTag = modeItem.filterTag?.trim() || '';
  if (
    cleanKey === 'ALL' ||
    cleanKey === 'BR_SOLO' ||
    cleanKey === 'BR_DUO' ||
    cleanKey === 'BR_SQUAD' ||
    cleanKey === 'CLASH_SQUAD' ||
    cleanKey === 'CS_1V1' ||
    cleanKey === 'CS_2V2' ||
    cleanKey === 'CS_SQUAD' ||
    cleanKey === 'LONE_WOLF' ||
    cleanKey === 'LONE_WOLF_1V1' ||
    cleanKey === 'LONE_WOLF_2V2' ||
    cleanKey.startsWith('FOLDER__')
  ) {
    return cleanKey;
  }
  return encodeCustomFolderParam(cleanTag || modeItem.label || cleanKey);
}

export function matchesCustomOrStandardMode(
  tournament: Pick<Tournament, 'mode' | 'rules' | 'title'>,
  modeItem: { key: string; filterTag?: string; label: string },
): boolean {
  const cleanKey = modeItem.key.trim();
  const cleanTag = (modeItem.filterTag?.trim() || '').toLowerCase();

  if (
    cleanKey === 'ALL' ||
    cleanKey === 'BR_SOLO' ||
    cleanKey === 'BR_DUO' ||
    cleanKey === 'BR_SQUAD' ||
    cleanKey === 'CLASH_SQUAD' ||
    cleanKey === 'CS_1V1' ||
    cleanKey === 'CS_2V2' ||
    cleanKey === 'CS_SQUAD' ||
    cleanKey === 'LONE_WOLF' ||
    cleanKey === 'LONE_WOLF_1V1' ||
    cleanKey === 'LONE_WOLF_2V2'
  ) {
    if (matchesTournamentModeFilter(tournament.mode, tournament.rules, cleanKey)) {
      return true;
    }
    if (!cleanTag) return false;
  }

  const target = cleanTag || modeItem.label.trim().toLowerCase();
  if (!target) return false;

  const docFolder = extractCustomFolderLabel(tournament.rules)?.toLowerCase() ?? '';
  if (docFolder && docFolder === target) return true;
  if (tournament.title.toLowerCase().includes(target)) return true;
  if (tournament.rules.toLowerCase().includes(target)) return true;
  return false;
}

export type MyMatchStageTab = 'upcoming' | 'live' | 'completed';

export function isTournamentJoinable(status: Tournament['status']): boolean {
  return status === 'upcoming';
}

export function getMyMatchStageTab(status: Tournament['status']): MyMatchStageTab {
  if (status === 'live') return 'live';
  if (status === 'completed' || status === 'cancelled') return 'completed';
  return 'upcoming';
}

export function filterBookedRegistrationsForUser<
  R extends { userId: string; tournamentId: string },
  T extends { status: Tournament['status'] },
>(
  registrations: R[],
  tournamentsById: Record<string, T | undefined>,
  currentUserId: string | null | undefined,
  stageTab: MyMatchStageTab,
): R[] {
  if (!currentUserId) return [];
  return registrations.filter((reg) => {
    if (reg.userId !== currentUserId) return false;
    const tourney = tournamentsById[reg.tournamentId];
    if (!tourney) return false;
    return getMyMatchStageTab(tourney.status) === stageTab;
  });
}

export type ResolvedBannerLink =
  | { kind: 'external'; href: string }
  | { kind: 'internal'; to: string }
  | { kind: 'none' };

export function resolveBannerLink(rawLink?: string | null): ResolvedBannerLink {
  const trimmed = typeof rawLink === 'string' ? rawLink.trim() : '';
  if (!trimmed) return { kind: 'none' };
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return { kind: 'none' };

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return { kind: 'external', href: trimmed };
      }
    } catch {
      return { kind: 'none' };
    }
    return { kind: 'none' };
  }

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return { kind: 'internal', to: trimmed };
  }

  return { kind: 'none' };
}

