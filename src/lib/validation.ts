import type { SquadMember, TournamentMode, UserProfile, WalletWithdrawalStatus } from '../types/models';
import { getRequiredSquadSize } from './scoring';

export const FF_UID_REGEX = /^[0-9]{8,12}$/;
export const UTR_REGEX = /^[0-9]{12}$/;
export const TXN_ID_REGEX = /^[a-zA-Z0-9_-]{6,64}$/;
export const UPI_REGEX = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/;
export const PHONE_REGEX = /^[+]?[0-9]{10,15}$/;

export function validateFfUid(uid: string): string | null {
  const trimmed = uid.trim();
  if (!trimmed) return 'Free Fire UID is required.';
  if (!FF_UID_REGEX.test(trimmed)) {
    return 'Free Fire UID must be 8 to 12 digits (numbers only).';
  }
  return null;
}

export function validateIgn(ign: string): string | null {
  const trimmed = ign.trim();
  if (trimmed.length < 2) return 'In-Game Name must be at least 2 characters.';
  if (trimmed.length > 32) return 'In-Game Name must be 32 characters or fewer.';
  return null;
}

export function validateUtr(utr: string): string | null {
  const trimmed = utr.trim();
  if (!trimmed) return '12-digit UTR transaction number is required.';
  if (!UTR_REGEX.test(trimmed)) {
    return 'UTR number must be exactly 12 numeric digits.';
  }
  return null;
}

export function validateUpiId(upi: string): string | null {
  const trimmed = upi.trim();
  if (!trimmed) return 'UPI ID is required.';
  if (trimmed.length > 80 || !UPI_REGEX.test(trimmed)) {
    return 'Enter a valid UPI ID (e.g. playername@okicici).';
  }
  return null;
}

export function validatePhone(phone: string): string | null {
  const trimmed = phone.replace(/\s+/g, '');
  if (!trimmed) return 'Phone number is required.';
  if (!PHONE_REGEX.test(trimmed)) {
    return 'Enter a valid 10–15 digit phone number.';
  }
  return null;
}

export function validateSquadMembers(
  mode: TournamentMode,
  members: SquadMember[],
): string | null {
  const requiredCount = getRequiredSquadSize(mode);
  if (members.length !== requiredCount) {
    return `This mode requires exactly ${requiredCount} player${requiredCount > 1 ? 's' : ''}.`;
  }

  const seenUids = new Set<string>();
  for (let i = 0; i < members.length; i += 1) {
    const label = requiredCount === 1 ? 'Player' : `Player ${i + 1}`;
    const ignErr = validateIgn(members[i].ign);
    if (ignErr) return `${label}: ${ignErr}`;
    const uidErr = validateFfUid(members[i].uid);
    if (uidErr) return `${label}: ${uidErr}`;
    const cleanUid = members[i].uid.trim();
    if (seenUids.has(cleanUid)) {
      return `Duplicate Free Fire UID detected (${cleanUid}). Every teammate must have a unique UID.`;
    }
    seenUids.add(cleanUid);
  }
  return null;
}

export function isProfileComplete(profile: UserProfile | null): boolean {
  if (!profile) return false;
  return (
    profile.fullName.trim().length >= 2 &&
    validateIgn(profile.ffIgn) === null &&
    validateFfUid(profile.ffUid) === null &&
    validatePhone(profile.phone) === null &&
    validateUpiId(profile.payoutUpi) === null
  );
}

export function buildDeterministicId(tournamentId: string, userId: string): string {
  return `${tournamentId}_${userId}`;
}

export function generateProofId(prefix: 'pay' | 'res', userId: string): string {
  const safeUid = userId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${safeUid}_${Date.now()}_${rand}`;
}

const TELEGRAM_BOT_CLAUSE_REGEX =
  /(?:\b(?:telegram|tg)\s*bot\b|\b(?:telegram|tg)\s*1[-\s]*tap(?:\s*(?:payout|withdrawal|withdraw|approve|approval))?\b|\b1[-\s]*tap\s*(?:payout|withdrawal)\b|\b(?:approved|rejected|accepted|confirmed|verified|paid|completed|cancelled|canceled|updated|processed|marked(?:\s+as)?\s+(?:paid|approved|rejected)|settled|done|action(?:\s+taken)?|reviewed|handled|sent)\b[^.!?\n]*\b(?:via|by|from|through|using|on|in)\s+(?:telegram|tg)\b|\b(?:via|by|from|through|using)\s+(?:telegram|tg)\b)/i;

const TELEGRAM_BOT_BRACKETED_REGEX =
  /\s*[\(\[]\s*[^()\[\]]*(?:\b(?:telegram|tg)\s*bot\b|\b(?:telegram|tg)\s*1[-\s]*tap\b|\b1[-\s]*tap\s*(?:payout|withdrawal)\b|\b(?:via|by|from|through|using|on|in)\s+(?:telegram|tg)\b)[^()\[\]]*[\)\]]/gi;

const TELEGRAM_BOT_INLINE_PHRASE_REGEX =
  /(?:,?\s*(?:and\s+)?\b(?:(?:your|this)\s+(?:request|top-?up|payment|withdrawal|payout|registration|booking|match\s*result|result)\s+(?:was|is|has\s+been)\s+)?(?:(?:approved|rejected|accepted|confirmed|verified|paid|completed|cancelled|canceled|updated|processed|marked(?:\s+as)?\s+(?:paid|approved|rejected)|settled|done|action(?:\s+taken)?|reviewed|handled|sent)(?:\s+by\s+admin)?\s+)?(?:via|by|from|through|using|on|in)?\s*\b(?:telegram|tg)\s*(?:bot|1[-\s]*tap(?:\s*(?:payout|withdrawal|withdraw))?)\b(?:\s*\(\s*@[^)]*\))?|\s*\b1[-\s]*tap\s*(?:payout|withdrawal)\b|\s*\b(?:approved|rejected|accepted|confirmed|verified|paid|completed|cancelled|canceled|updated|processed|marked(?:\s+as)?\s+(?:paid|approved|rejected)|settled|done|reviewed)(?:\s+by\s+admin)?\s+(?:via|by|from|through|using|on|in)\s+\b(?:telegram|tg)\b(?:\s*\(\s*@[^)]*\))?)/gi;

const TRIVIAL_STATUS_OR_SUBJECT_REGEX =
  /^(?:your\s+|this\s+)?(?:payment|request|top-?up|topup|add\s*points|withdrawal|payout|registration|booking|match\s*result|result|slot|status|action|admin|bot|1[-\s]*tap|approved|rejected|accepted|confirmed|verified|paid|completed|cancelled|canceled|updated|processed|marked(?:\s+as)?\s+(?:paid|approved|rejected)|settled|done|telegram|tg)(?:\s+(?:was|is|has\s+been|by\s+admin))?[.!?:;\-—–|·,\s]*$/i;

export function sanitizeAdminNote(note?: string | null): string {
  if (!note) return '';
  const trimmed = note.trim();
  if (!trimmed) return '';

  // Fast exit when there is no mention of Telegram/TG Bot or action via Telegram
  if (!/\b(?:telegram|tg)\b/i.test(trimmed)) {
    return trimmed;
  }
  if (!TELEGRAM_BOT_CLAUSE_REGEX.test(trimmed)) {
    return trimmed;
  }

  // 1. Remove bracketed/parenthesized segments that mention Telegram Bot or via/by Telegram
  let cleaned = trimmed.replace(TELEGRAM_BOT_BRACKETED_REGEX, ' ').trim();
  if (!cleaned) return '';

  // 2. Process delimited clauses (e.g. "Reason: Rejected via Telegram Bot", "Wrong UTR - By Telegram Bot")
  const rawSegments = cleaned.split(/(?:\s+(?:-|—|–|\||•|·)\s+|:\s+|\n+|(?<=[.!?])\s+)/);
  const keptSegments: string[] = [];

  for (const segment of rawSegments) {
    let seg = segment.trim().replace(/^[:\-—–|•·,\s]+|[:\-—–|•·,\s]+$/g, '');
    if (!seg) continue;

    if (TELEGRAM_BOT_CLAUSE_REGEX.test(seg)) {
      seg = seg
        .replace(TELEGRAM_BOT_INLINE_PHRASE_REGEX, ' ')
        .replace(/^[:\-—–|•·,.\s]+|[:\-—–|•·,.\s]+$/g, '')
        .trim();

      if (seg.startsWith('(') && seg.endsWith(')')) {
        seg = seg.slice(1, -1).trim();
      }
      if (!seg || TRIVIAL_STATUS_OR_SUBJECT_REGEX.test(seg)) {
        continue;
      }
    }

    if (TRIVIAL_STATUS_OR_SUBJECT_REGEX.test(seg) && TELEGRAM_BOT_CLAUSE_REGEX.test(trimmed)) {
      continue;
    }

    keptSegments.push(seg);
  }

  const result = keptSegments.join(' · ').replace(/\s{2,}/g, ' ').trim();
  if (!result || TRIVIAL_STATUS_OR_SUBJECT_REGEX.test(result)) {
    return '';
  }
  return result;
}

export function sanitizePayoutReference(ref?: string | null): string {
  if (!ref) return '';
  const trimmed = ref.trim();
  if (!trimmed) return '';
  if (/\b(?:telegram|tg|1[-\s]*tap)\b/i.test(trimmed)) {
    const cleaned = sanitizeAdminNote(trimmed);
    if (!cleaned || /\b(?:telegram|tg|1[-\s]*tap|payout|withdrawal)\b/i.test(cleaned)) {
      return '';
    }
    return cleaned;
  }
  return trimmed;
}

const GENERIC_WITHDRAWAL_APPROVAL_NOTE_REGEX =
  /^(?:approved(?:\s*(?:&|and)\s*(?:deducted|paid))?|paid(?:\s*(?:&|and)\s*deducted)?|deducted|settled|completed|confirmed|done|processed|payout\s*(?:approved|paid|completed|done|sent)|approved\s*&\s*paid\s*to\s*upi)[.!\s]*$/i;

export function formatWithdrawalAdminNote(
  status: WalletWithdrawalStatus,
  note?: string | null,
): string {
  const cleaned = sanitizeAdminNote(note);
  if (status === 'approved' || status === 'paid') {
    if (!cleaned || GENERIC_WITHDRAWAL_APPROVAL_NOTE_REGEX.test(cleaned)) {
      return 'APPROVED & PAID TO UPI';
    }
    if (/approved\s*&\s*paid\s*to\s*upi/i.test(cleaned)) {
      return cleaned;
    }
    return `APPROVED & PAID TO UPI · ${cleaned}`;
  }
  return cleaned;
}


