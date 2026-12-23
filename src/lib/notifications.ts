import { calculateTotalEntryFee, formatInr, formatModeLabel } from './scoring';
import { sanitizeAdminNote, sanitizePayoutReference } from './validation';
import { formatPoints } from './wallet';
import type {
  MatchResult,
  NotificationCategory,
  NotificationDoc,
  Registration,
  Tournament,
  TournamentRoom,
  WalletTopup,
  WalletWithdrawal,
} from '../types/models';

export interface AppNotification {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  timestampMs: number;
  link: string;
  isImportant?: boolean;
}

export interface BuildNotificationsInput {
  userId?: string;
  userCreatedAtMs?: number;
  nowMs: number;
  registrations: Registration[];
  tournamentsById: Record<string, Tournament>;
  publishedRoomsById?: Record<string, TournamentRoom>;
  recentTournaments: Tournament[];
  topups: WalletTopup[];
  withdrawals: WalletWithdrawal[];
  matchResults: MatchResult[];
  adminNotifications: NotificationDoc[];
}

function getMs(ts?: { toMillis?: () => number } | null): number {
  if (ts && typeof ts.toMillis === 'function') {
    return ts.toMillis();
  }
  return 0;
}

export function isNotificationForPlayer(
  doc: NotificationDoc,
  userId: string | undefined,
  joinedTournamentIds: Set<string>,
  userCreatedAtMs?: number,
): boolean {
  if (doc.audience === 'all' || doc.userId === 'ALL') {
    const docMs = getMs(doc.createdAt);
    if (userCreatedAtMs && userCreatedAtMs > 0 && docMs > 0 && docMs < userCreatedAtMs - 60_000) {
      return false;
    }
    return true;
  }
  if (doc.audience === 'player') {
    return Boolean(userId && doc.targetUserId === userId);
  }
  if (doc.audience === 'tournament') {
    return Boolean(doc.tournamentId && joinedTournamentIds.has(doc.tournamentId));
  }
  // Legacy fallback using userId: uid
  if (doc.userId && userId) {
    return doc.userId === userId;
  }
  return false;
}

export function buildPlayerNotifications(input: BuildNotificationsInput): AppNotification[] {
  const items: AppNotification[] = [];
  const {
    userId,
    userCreatedAtMs,
    nowMs,
    registrations,
    tournamentsById,
    publishedRoomsById = {},
    recentTournaments,
    topups,
    withdrawals,
    matchResults,
    adminNotifications,
  } = input;

  const bookedTourneyIds = new Set<string>();
  registrations.forEach((reg) => {
    if (reg.paymentStatus !== 'rejected') {
      bookedTourneyIds.add(reg.tournamentId);
    }
  });

  // 1. Custom admin broadcasts, tournament announcements & player-targeted notifications
  adminNotifications.forEach((doc) => {
    if (!isNotificationForPlayer(doc, userId, bookedTourneyIds, userCreatedAtMs)) {
      return;
    }

    const cleanTitle = sanitizeAdminNote(doc.title);
    const cleanBody = sanitizeAdminNote(doc.body);
    if (!cleanTitle && !cleanBody) {
      return;
    }

    const derivedCategory: NotificationCategory =
      doc.category ||
      (doc.audience === 'tournament' ? 'match' : 'announcement');
    const derivedLink =
      doc.link && doc.link.startsWith('/')
        ? doc.link
        : doc.audience === 'tournament' && doc.tournamentId
          ? `/matches`
          : '/notifications';

    items.push({
      id: `admin:${doc.id}`,
      category: derivedCategory,
      title: cleanTitle || 'Tournament Update',
      message: cleanBody,
      timestampMs: getMs(doc.createdAt) || nowMs,
      link: derivedLink,
      isImportant: true,
    });
  });

  // 2. Booked matches: confirmations, live published Room ID & Password, unlock & starting soon
  registrations.forEach((reg) => {
    bookedTourneyIds.add(reg.tournamentId);
    const tourney = tournamentsById[reg.tournamentId];
    const tourneyTitle = tourney?.title || 'Tournament Match';
    const createdMs = getMs(reg.createdAt) || nowMs;

    if (reg.paymentStatus === 'approved') {
      const totalPts = tourney ? calculateTotalEntryFee(tourney.entryFee, tourney.mode) : 0;
      const entryText = totalPts > 0 ? `${formatPoints(totalPts)} Wallet Pts` : 'Free Entry';
      items.push({
        id: `reg:${reg.id}:approved`,
        category: 'match',
        title: `Slot #${reg.slotNumber ?? '—'} Confirmed`,
        message: `${tourneyTitle} · Team ${reg.teamName} (${entryText}).`,
        timestampMs: createdMs,
        link: '/matches',
      });

      if (tourney && tourney.status !== 'completed' && tourney.status !== 'cancelled') {
        const startMs = getMs(tourney.startTime) || createdMs;
        const revealMs = getMs(tourney.revealAt) || startMs - 15 * 60 * 1000;
        const publishedRoom = publishedRoomsById[tourney.id];

        if (publishedRoom && publishedRoom.isPublished && publishedRoom.roomId) {
          items.push({
            id: `room:${tourney.id}:published:${publishedRoom.roomId}`,
            category: 'room',
            title: 'Room ID & Password Live!',
            message: `${tourneyTitle} (${tourney.map}) · Room ID: ${publishedRoom.roomId} — Tap My Matches to join.`,
            timestampMs: Math.max(getMs(publishedRoom.updatedAt), revealMs, createdMs),
            link: '/matches',
            isImportant: true,
          });
        } else if (nowMs >= revealMs) {
          items.push({
            id: `room:${tourney.id}:unlocked`,
            category: 'room',
            title: 'Room ID & Password Unlocked!',
            message: `${tourneyTitle} (${tourney.map}) — Tap My Matches to check Room ID & Password.`,
            timestampMs: Math.max(revealMs, createdMs),
            link: '/matches',
            isImportant: true,
          });
        } else if (startMs > nowMs && startMs - nowMs <= 30 * 60 * 1000) {
          const minsLeft = Math.max(1, Math.ceil((startMs - nowMs) / 60000));
          items.push({
            id: `soon:${tourney.id}`,
            category: 'match',
            title: `Match Starts in ${minsLeft} min`,
            message: `${tourneyTitle} (${tourney.map} · ${formatModeLabel(tourney.mode)}) — Get ready!`,
            timestampMs: Math.max(nowMs - 60_000, createdMs),
            link: '/matches',
            isImportant: true,
          });
        }
      }
    } else if (reg.paymentStatus === 'rejected') {
      items.push({
        id: `reg:${reg.id}:rejected`,
        category: 'match',
        title: `Booking Rejected: ${tourneyTitle}`,
        message: sanitizeAdminNote(reg.adminNote) || 'Check My Matches for details.',
        timestampMs: createdMs,
        link: '/matches',
        isImportant: true,
      });
    }
  });

  // 3. Wallet Add Points (Top-ups)
  topups.forEach((top) => {
    const timeMs = getMs(top.createdAt) || nowMs;
    const refText = top.utrNumber ? `UTR ${top.utrNumber}` : 'Screenshot Proof';
    if (top.status === 'approved') {
      items.push({
        id: `topup:${top.id}:approved`,
        category: 'wallet',
        title: `+${formatPoints(top.points)} Pts Added to Wallet`,
        message: `${formatInr(top.amount)} top-up approved (${refText}).`,
        timestampMs: timeMs,
        link: '/wallet',
        isImportant: true,
      });
    } else if (top.status === 'rejected') {
      items.push({
        id: `topup:${top.id}:rejected`,
        category: 'wallet',
        title: 'Add Points Request Rejected',
        message: sanitizeAdminNote(top.adminNote) || `${formatInr(top.amount)} request (${refText}) was rejected.`,
        timestampMs: timeMs,
        link: '/wallet',
        isImportant: true,
      });
    } else if (top.status === 'cancelled' || top.status === 'expired' || top.status === 'failed') {
      const label =
        top.status === 'cancelled'
          ? 'Cancelled'
          : top.status === 'expired'
            ? 'Expired'
            : 'Failed';
      items.push({
        id: `topup:${top.id}:${top.status}`,
        category: 'wallet',
        title: `Add Points Order ${label}`,
        message: `${formatInr(top.amount)} order (${refText}) was ${label.toLowerCase()}.`,
        timestampMs: timeMs,
        link: '/wallet',
        isImportant: false,
      });
    } else {
      items.push({
        id: `topup:${top.id}:pending`,
        category: 'wallet',
        title: 'Add Points Under Review',
        message: `${formatInr(top.amount)} (+${formatPoints(top.points)} Pts) · ${refText}.`,
        timestampMs: timeMs,
        link: '/wallet',
      });
    }
  });

  // 4. Wallet Withdrawals
  withdrawals.forEach((wd) => {
    const timeMs = getMs(wd.createdAt) || nowMs;
    const cleanRef = sanitizePayoutReference(wd.payoutReference);
    if (wd.status === 'paid') {
      items.push({
        id: `wd:${wd.id}:paid`,
        category: 'wallet',
        title: `Withdrawal Paid: ${formatInr(wd.amount)}`,
        message: `Sent to ${wd.upiId}${cleanRef ? ` · Ref: ${cleanRef}` : ''}.`,
        timestampMs: timeMs,
        link: '/wallet',
        isImportant: true,
      });
    } else if (wd.status === 'approved') {
      items.push({
        id: `wd:${wd.id}:approved`,
        category: 'wallet',
        title: 'Withdrawal Approved',
        message: `${formatPoints(wd.points)} Pts (${formatInr(wd.amount)}) approved & paid to ${wd.upiId}.`,
        timestampMs: timeMs,
        link: '/wallet',
        isImportant: true,
      });
    } else if (wd.status === 'rejected') {
      items.push({
        id: `wd:${wd.id}:rejected`,
        category: 'wallet',
        title: 'Withdrawal Rejected (Points Refunded)',
        message: sanitizeAdminNote(wd.adminNote) || `${formatPoints(wd.points)} Pts returned to your wallet balance.`,
        timestampMs: timeMs,
        link: '/wallet',
        isImportant: true,
      });
    } else {
      items.push({
        id: `wd:${wd.id}:pending`,
        category: 'wallet',
        title: 'Withdrawal Request Submitted',
        message: `${formatPoints(wd.points)} Pts (${formatInr(wd.amount)}) queued for ${wd.upiId}.`,
        timestampMs: timeMs,
        link: '/wallet',
      });
    }
  });

  // 5. Match Results & Prize Payouts
  matchResults.forEach((res) => {
    const timeMs = getMs(res.createdAt) || nowMs;
    const tourneyTitle = tournamentsById[res.tournamentId]?.title || 'Tournament Match';

    if (res.verificationStatus === 'verified') {
      const cleanPrizeRef = sanitizePayoutReference(res.payoutReference);
      if (res.prizeWon > 0 && res.payoutStatus === 'paid') {
        items.push({
          id: `res:${res.id}:verified:paid`,
          category: 'prize',
          title: `Prize Paid: ${formatInr(res.prizeWon)}!`,
          message: `${tourneyTitle} · Rank #${res.rankPosition}, ${res.kills} Kills${cleanPrizeRef ? ` · Ref: ${cleanPrizeRef}` : ''}.`,
          timestampMs: timeMs,
          link: '/payouts',
          isImportant: true,
        });
      } else if (res.prizeWon > 0) {
        items.push({
          id: `res:${res.id}:verified:unpaid`,
          category: 'prize',
          title: `Won ${formatInr(res.prizeWon)} · Result Verified`,
          message: `${tourneyTitle} · Rank #${res.rankPosition}, ${res.kills} Kills (${res.totalPoints} pts).`,
          timestampMs: timeMs,
          link: '/payouts',
          isImportant: true,
        });
      } else {
        items.push({
          id: `res:${res.id}:verified:noprize`,
          category: 'prize',
          title: 'Match Result Verified',
          message: `${tourneyTitle} · Rank #${res.rankPosition} (${res.totalPoints} pts).`,
          timestampMs: timeMs,
          link: '/leaderboard',
        });
      }
    } else if (res.verificationStatus === 'rejected') {
      items.push({
        id: `res:${res.id}:rejected`,
        category: 'match',
        title: 'Match Result Rejected',
        message: `${tourneyTitle} · Tap My Matches to resubmit your scoreboard screenshot.`,
        timestampMs: timeMs,
        link: '/matches',
        isImportant: true,
      });
    }
  });

  // 6. Open upcoming tournaments the player hasn't joined yet
  recentTournaments.forEach((t) => {
    if (
      t.status === 'upcoming' &&
      t.filledSlots < t.maxSlots &&
      !bookedTourneyIds.has(t.id)
    ) {
      const startMs = getMs(t.startTime);
      if (startMs > nowMs) {
        const entryLabel = t.entryFee === 0 ? 'Free' : `${formatPoints(t.entryFee)} Pts/player`;
        items.push({
          id: `tourney:${t.id}:open`,
          category: 'match',
          title: `New Match Open: ${t.title}`,
          message: `${t.map} · ${formatModeLabel(t.mode)} · Prize ${formatInr(t.prizePool)} · Entry ${entryLabel}.`,
          timestampMs: getMs(t.createdAt) || startMs - 3600_000,
          link: `/tournaments/${t.id}`,
        });
      }
    }
  });

  return items.sort((a, b) => b.timestampMs - a.timestampMs);
}

export function formatNotificationTime(timestampMs: number, nowMs = Date.now()): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return 'Recently';
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestampMs));
  } catch {
    return 'Recent';
  }
}
