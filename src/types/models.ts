import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'player' | 'admin';

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  ffIgn: string;
  ffUid: string;
  phone: string;
  payoutUpi: string;
  avatarDataUrl?: string;
  role: UserRole;
  createdAt: Timestamp | null;
}

export type TournamentMode =
  | 'BR_SOLO'
  | 'BR_DUO'
  | 'BR_SQUAD'
  | 'CS_1V1'
  | 'CS_2V2'
  | 'CS_SQUAD'
  | 'LONE_WOLF_1V1'
  | 'LONE_WOLF_2V2';

export type FreeFireMap =
  | 'Bermuda'
  | 'Purgatory'
  | 'Kalahari'
  | 'Alpine'
  | 'Nextera'
  | 'Iron Cage'
  | (string & {});

export type TournamentStatus = 'upcoming' | 'live' | 'completed' | 'cancelled';

export interface ScoringRules {
  kill: number;
  placement: Record<string, number>;
}

export interface Tournament {
  id: string;
  title: string;
  mode: TournamentMode;
  map: FreeFireMap;
  entryFee: number;
  prizePool: number;
  perKillPrize: number;
  prizeBreakdown: Record<string, number>;
  scoringRules: ScoringRules;
  maxSlots: number;
  filledSlots: number;
  startTime: Timestamp;
  revealAt: Timestamp;
  status: TournamentStatus;
  rules: string;
  upiId: string;
  upiQrDataUrl: string;
  posterDataUrl?: string;
  createdAt: Timestamp | null;
}

export interface TournamentRoom {
  id: string;
  roomId: string;
  roomPassword: string;
  isPublished: boolean;
  revealAt: Timestamp;
  updatedAt: Timestamp | null;
}

export interface SquadMember {
  ign: string;
  uid: string;
}

export type PaymentStatus = 'pending' | 'approved' | 'rejected';

export interface Registration {
  id: string;
  tournamentId: string;
  userId: string;
  slotNumber: number | null;
  teamName: string;
  squadMembers: SquadMember[];
  utrNumber: string;
  paymentProofId: string;
  paymentStatus: PaymentStatus;
  adminNote: string;
  createdAt: Timestamp | null;
}

export interface UsedUtr {
  id: string;
  userId: string;
  tournamentId: string;
  createdAt: Timestamp | null;
}

export type ProofType = 'payment' | 'result' | 'wallet_topup';

export interface Proof {
  id: string;
  userId: string;
  type: ProofType;
  tournamentId?: string;
  imageDataUrl: string;
  createdAt: Timestamp | null;
}

export type VerificationStatus = 'pending' | 'verified' | 'rejected';
export type PayoutStatus = 'unpaid' | 'paid';

export interface MatchResult {
  id: string;
  tournamentId: string;
  registrationId: string;
  userId: string;
  teamName: string;
  ffIgn: string;
  rankPosition: number;
  kills: number;
  placementPoints: number;
  killPoints: number;
  totalPoints: number;
  prizeWon: number;
  resultProofId: string;
  verificationStatus: VerificationStatus;
  payoutStatus: PayoutStatus;
  payoutReference: string;
  createdAt: Timestamp | null;
}

export interface PaymentSettings {
  upiId: string;
  payeeName: string;
  upiQrDataUrl: string;
  pointsPerRupee: number;
  minDeposit: number;
  maxDeposit: number;
  minWithdraw?: number;
  instructions: string;
  isEnabled: boolean;
}

export interface WalletDoc {
  balance: number;
  lastWithdrawalId?: string;
  lastRegistrationId?: string;
  updatedAt?: Timestamp | null;
}

export type WalletTopupStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'expired'
  | 'failed';

export interface WalletTopup {
  id: string;
  userId: string;
  amount: number;
  points: number;
  utrNumber: string;
  paymentProofId: string;
  status: WalletTopupStatus;
  adminNote: string;
  createdAt: Timestamp | null;
  clientOrderId?: string;
}

export type WalletWithdrawalStatus = 'pending' | 'approved' | 'paid' | 'rejected';

export interface WalletWithdrawal {
  id: string;
  userId: string;
  userName: string;
  ffIgn: string;
  upiId: string;
  points: number;
  amount: number;
  status: WalletWithdrawalStatus;
  payoutReference: string;
  adminNote: string;
  balanceDeducted?: boolean;
  createdAt: Timestamp | null;
}

export type NotificationCategory = 'room' | 'match' | 'wallet' | 'prize' | 'announcement';
export type NotificationAudience = 'all' | 'tournament' | 'player';

export interface NotificationDoc {
  id: string;
  title: string;
  body: string;
  audience?: NotificationAudience;
  tournamentId?: string | null;
  targetUserId?: string | null;
  userId?: string | null;
  category?: NotificationCategory;
  link?: string;
  createdAt: Timestamp | null;
}

export interface PushSettings {
  vapidKey: string;
  enabled?: boolean;
  updatedAt?: Timestamp | null;
}

export interface PushTokenDoc {
  userId: string;
  token: string;
  role: UserRole;
  platform: string;
  updatedAt: Timestamp | null;
}

export interface PlayerCustomization {
  appName?: string;
  appTagline?: string;
  logoUrl?: string;
  announcementEnabled?: boolean;
  announcementText?: string;
  announcementLink?: string;
  divisionsTitle?: string;
  paidCardTitle?: string;
  paidCardImageUrl?: string;
  freeCardTitle?: string;
  freeCardImageUrl?: string;
  popularModesTitle?: string;
  allMatchesFolderTitle?: string;
  allMatchesFolderImageUrl?: string;
  topPlayersTitle?: string;
  mapPosters?: Record<string, string>;
  supportTelegram?: string;
  supportWhatsapp?: string;
  youtubeUrl?: string;
  instagramUrl?: string;
  telegramChannelUrl?: string;
  whatsappChannelUrl?: string;
  communityTitle?: string;
  communitySubtitle?: string;
  updatedAt?: Timestamp | null;
}

export interface SupportSettings {
  telegramId?: string;
  whatsappNumber?: string;
  supportNote?: string;
  youtubeUrl?: string;
  instagramUrl?: string;
  telegramChannelUrl?: string;
  whatsappChannelUrl?: string;
  communityTitle?: string;
  communitySubtitle?: string;
  updatedAt?: Timestamp | null;
}

export interface PlayerBannerDoc {
  id: string;
  title: string;
  kicker?: string;
  subtitle?: string;
  ctaLabel?: string;
  link?: string;
  imageUrl: string;
  order: number;
  active: boolean;
  updatedAt?: Timestamp | null;
}

export interface PlayerModeDoc {
  id: string;
  key: string;
  label: string;
  filterTag?: string;
  imageUrl: string;
  showInLobby: boolean;
  showInBrowse: boolean;
  order: number;
  active: boolean;
  updatedAt?: Timestamp | null;
}
