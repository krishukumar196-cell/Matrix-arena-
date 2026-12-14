import type { SquadMember, TournamentMode, UserProfile } from '../types/models';
import { getRequiredSquadSize } from './scoring';

export const FF_UID_REGEX = /^[0-9]{8,12}$/;
export const UTR_REGEX = /^[0-9]{12}$/;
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
