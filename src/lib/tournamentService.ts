import {
  Timestamp,
  collection,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { calculatePoints, calculatePrize } from './scoring';
import { buildDeterministicId, generateProofId } from './validation';
import type {
  FreeFireMap,
  MatchResult,
  Proof,
  ScoringRules,
  SquadMember,
  Tournament,
  TournamentMode,
  TournamentStatus,
} from '../types/models';

export interface RegisterSlotInput {
  tournamentId: string;
  userId: string;
  teamName: string;
  squadMembers: SquadMember[];
  utrNumber: string;
  compressedPaymentDataUrl: string;
}

export async function submitRegistrationTransaction(input: RegisterSlotInput): Promise<string> {
  if (!db) throw new Error('Firebase is not configured.');

  const regId = buildDeterministicId(input.tournamentId, input.userId);
  const proofId = generateProofId('pay', input.userId);
  const cleanUtr = input.utrNumber.trim();

  const tournamentRef = doc(db, 'tournaments', input.tournamentId);
  const regRef = doc(db, 'registrations', regId);
  const utrRef = doc(db, 'used_utrs', cleanUtr);
  const proofRef = doc(db, 'proofs', proofId);

  try {
    await runTransaction(db, async (tx) => {
      const [tourneySnap, existingRegSnap, existingUtrSnap] = await Promise.all([
        tx.get(tournamentRef),
        tx.get(regRef),
        tx.get(utrRef),
      ]);

      if (!tourneySnap.exists()) {
        throw new Error('BUSINESS:This tournament no longer exists.');
      }

      const tourneyData = tourneySnap.data();
      if (tourneyData.status !== 'upcoming') {
        throw new Error('BUSINESS:Registration is closed for this tournament.');
      }
      if (Number(tourneyData.filledSlots) >= Number(tourneyData.maxSlots)) {
        throw new Error('BUSINESS:All slots for this tournament are already filled.');
      }
      if (existingRegSnap.exists()) {
        throw new Error('BUSINESS:You have already registered for this tournament.');
      }
      if (existingUtrSnap.exists()) {
        throw new Error('BUSINESS:This 12-digit UTR number has already been used for a registration.');
      }

      tx.set(utrRef, {
        userId: input.userId,
        tournamentId: input.tournamentId,
        createdAt: serverTimestamp(),
      });

      tx.set(proofRef, {
        userId: input.userId,
        type: 'payment',
        tournamentId: input.tournamentId,
        imageDataUrl: input.compressedPaymentDataUrl,
        createdAt: serverTimestamp(),
      });

      tx.set(regRef, {
        tournamentId: input.tournamentId,
        userId: input.userId,
        slotNumber: null,
        teamName: input.teamName.trim().slice(0, 48),
        squadMembers: input.squadMembers.map((m) => ({
          ign: m.ign.trim().slice(0, 32),
          uid: m.uid.trim(),
        })),
        utrNumber: cleanUtr,
        paymentProofId: proofId,
        paymentStatus: 'pending',
        adminNote: '',
        createdAt: serverTimestamp(),
      });
    });

    return regId;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('BUSINESS:')) {
      throw new Error(error.message.replace('BUSINESS:', ''));
    }
    if (error instanceof Error && error.message.includes('permission-denied')) {
      throw new Error(
        'Registration blocked. Verify your UTR has not already been used and your payment proof is under 200 KB.',
      );
    }
    handleFirestoreError(error, OperationType.WRITE, `registrations/${regId}`);
  }
}

export interface SubmitResultInput {
  tournamentId: string;
  userId: string;
  teamName: string;
  ffIgn: string;
  rankPosition: number;
  kills: number;
  compressedResultDataUrl: string;
}

export async function submitMatchResultTransaction(input: SubmitResultInput): Promise<string> {
  if (!db) throw new Error('Firebase is not configured.');

  const resultId = buildDeterministicId(input.tournamentId, input.userId);
  const proofId = generateProofId('res', input.userId);

  const regRef = doc(db, 'registrations', resultId);
  const resultRef = doc(db, 'match_results', resultId);
  const proofRef = doc(db, 'proofs', proofId);

  try {
    await runTransaction(db, async (tx) => {
      const [regSnap, existingResultSnap] = await Promise.all([
        tx.get(regRef),
        tx.get(resultRef),
      ]);

      if (!regSnap.exists() || regSnap.data().paymentStatus !== 'approved') {
        throw new Error('BUSINESS:Only approved participants can submit match results.');
      }

      if (existingResultSnap.exists() && existingResultSnap.data().verificationStatus === 'verified') {
        throw new Error('BUSINESS:Your result has already been verified and locked by an admin.');
      }

      tx.set(proofRef, {
        userId: input.userId,
        type: 'result',
        tournamentId: input.tournamentId,
        imageDataUrl: input.compressedResultDataUrl,
        createdAt: serverTimestamp(),
      });

      if (!existingResultSnap.exists()) {
        tx.set(resultRef, {
          tournamentId: input.tournamentId,
          registrationId: resultId,
          userId: input.userId,
          teamName: input.teamName.trim().slice(0, 48),
          ffIgn: input.ffIgn.trim().slice(0, 32),
          rankPosition: Math.max(1, Math.min(100, Math.floor(input.rankPosition))),
          kills: Math.max(0, Math.min(99, Math.floor(input.kills))),
          placementPoints: 0,
          killPoints: 0,
          totalPoints: 0,
          prizeWon: 0,
          resultProofId: proofId,
          verificationStatus: 'pending',
          payoutStatus: 'unpaid',
          payoutReference: '',
          createdAt: serverTimestamp(),
        });
      } else {
        tx.update(resultRef, {
          rankPosition: Math.max(1, Math.min(100, Math.floor(input.rankPosition))),
          kills: Math.max(0, Math.min(99, Math.floor(input.kills))),
          resultProofId: proofId,
          verificationStatus: 'pending',
        });
      }
    });

    return resultId;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('BUSINESS:')) {
      throw new Error(error.message.replace('BUSINESS:', ''));
    }
    handleFirestoreError(error, OperationType.WRITE, `match_results/${resultId}`);
  }
}

export async function fetchProofById(proofId: string): Promise<Proof | null> {
  if (!db) throw new Error('Firebase is not configured.');
  const proofRef = doc(db, 'proofs', proofId);
  try {
    const snap = await getDoc(proofRef);
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: snap.id,
      userId: String(data.userId),
      type: data.type === 'result' ? 'result' : 'payment',
      tournamentId: String(data.tournamentId),
      imageDataUrl: String(data.imageDataUrl),
      createdAt: data.createdAt ?? null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `proofs/${proofId}`);
  }
}

export interface SaveTournamentInput {
  id?: string;
  title: string;
  mode: TournamentMode;
  map: FreeFireMap;
  entryFee: number;
  prizePool: number;
  perKillPrize: number;
  prizeBreakdown: Record<string, number>;
  scoringRules: ScoringRules;
  maxSlots: number;
  startTime: Date;
  revealAt: Date;
  status: TournamentStatus;
  rules: string;
  upiId: string;
  upiQrDataUrl: string;
}

export async function adminSaveTournament(input: SaveTournamentInput): Promise<string> {
  if (!db) throw new Error('Firebase is not configured.');

  const isEdit = Boolean(input.id);
  const tournamentRef = input.id
    ? doc(db, 'tournaments', input.id)
    : doc(collection(db, 'tournaments'));

  const basePayload = {
    title: input.title.trim().slice(0, 100),
    mode: input.mode,
    map: input.map,
    entryFee: Math.max(0, Number(input.entryFee)),
    prizePool: Math.max(0, Number(input.prizePool)),
    perKillPrize: Math.max(0, Number(input.perKillPrize)),
    prizeBreakdown: input.prizeBreakdown,
    scoringRules: input.scoringRules,
    maxSlots: Math.max(2, Math.min(100, Math.floor(input.maxSlots))),
    startTime: Timestamp.fromDate(input.startTime),
    revealAt: Timestamp.fromDate(input.revealAt),
    status: input.status,
    rules: input.rules.trim().slice(0, 4000),
    upiId: input.upiId.trim().slice(0, 80),
    upiQrDataUrl: input.upiQrDataUrl,
  };

  try {
    if (isEdit) {
      await updateDoc(tournamentRef, basePayload);
    } else {
      await setDoc(tournamentRef, {
        ...basePayload,
        filledSlots: 0,
        createdAt: serverTimestamp(),
      });
    }
    return tournamentRef.id;
  } catch (error) {
    handleFirestoreError(
      error,
      isEdit ? OperationType.UPDATE : OperationType.CREATE,
      `tournaments/${tournamentRef.id}`,
    );
  }
}

export async function adminUpdateTournamentStatus(
  tournamentId: string,
  status: TournamentStatus,
): Promise<void> {
  if (!db) throw new Error('Firebase is not configured.');
  const ref = doc(db, 'tournaments', tournamentId);
  try {
    await updateDoc(ref, { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tournaments/${tournamentId}`);
  }
}

export async function adminPublishRoom(
  tournamentId: string,
  roomId: string,
  roomPassword: string,
  revealAt: Date,
  isPublished: boolean,
): Promise<void> {
  if (!db) throw new Error('Firebase is not configured.');
  const roomRef = doc(db, 'tournament_rooms', tournamentId);
  const payload = {
    roomId: roomId.trim().slice(0, 64),
    roomPassword: roomPassword.trim().slice(0, 64),
    isPublished,
    revealAt: Timestamp.fromDate(revealAt),
    updatedAt: serverTimestamp(),
  };
  try {
    const existing = await getDoc(roomRef);
    if (existing.exists()) {
      await updateDoc(roomRef, payload);
    } else {
      await setDoc(roomRef, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tournament_rooms/${tournamentId}`);
  }
}

export async function adminApproveRegistrationTransaction(
  tournamentId: string,
  regId: string,
  adminNote = 'Verified & approved',
): Promise<number> {
  if (!db) throw new Error('Firebase is not configured.');
  const tourneyRef = doc(db, 'tournaments', tournamentId);
  const regRef = doc(db, 'registrations', regId);

  try {
    let assignedSlot = 0;
    await runTransaction(db, async (tx) => {
      const [tourneySnap, regSnap] = await Promise.all([tx.get(tourneyRef), tx.get(regRef)]);
      if (!tourneySnap.exists()) {
        throw new Error('BUSINESS:Tournament not found.');
      }
      if (!regSnap.exists()) {
        throw new Error('BUSINESS:Registration not found.');
      }

      const tourney = tourneySnap.data();
      const reg = regSnap.data();

      if (reg.paymentStatus === 'approved') {
        throw new Error('BUSINESS:Registration is already approved.');
      }
      if (Number(tourney.filledSlots) >= Number(tourney.maxSlots)) {
        throw new Error('BUSINESS:Cannot approve — tournament slots are full.');
      }

      assignedSlot = Number(tourney.filledSlots) + 1;

      tx.update(tourneyRef, {
        filledSlots: assignedSlot,
      });

      tx.update(regRef, {
        paymentStatus: 'approved',
        slotNumber: assignedSlot,
        adminNote: adminNote.trim().slice(0, 500),
      });
    });

    return assignedSlot;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('BUSINESS:')) {
      throw new Error(error.message.replace('BUSINESS:', ''));
    }
    handleFirestoreError(error, OperationType.UPDATE, `registrations/${regId}`);
  }
}

export async function adminRejectRegistration(regId: string, reason: string): Promise<void> {
  if (!db) throw new Error('Firebase is not configured.');
  const regRef = doc(db, 'registrations', regId);
  try {
    await updateDoc(regRef, {
      paymentStatus: 'rejected',
      slotNumber: null,
      adminNote: reason.trim().slice(0, 500) || 'Payment verification failed.',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `registrations/${regId}`);
  }
}

export async function adminVerifyMatchResult(
  result: MatchResult,
  tournament: Tournament,
  confirmedRank: number,
  confirmedKills: number,
  status: 'verified' | 'rejected',
): Promise<void> {
  if (!db) throw new Error('Firebase is not configured.');
  const resultRef = doc(db, 'match_results', result.id);

  const safeRank = Math.max(1, Math.min(100, Math.floor(confirmedRank)));
  const safeKills = Math.max(0, Math.min(99, Math.floor(confirmedKills)));

  const points =
    status === 'verified'
      ? calculatePoints(safeRank, safeKills, tournament.scoringRules)
      : { placementPoints: 0, killPoints: 0, totalPoints: 0 };

  const prizeWon =
    status === 'verified'
      ? calculatePrize(safeRank, safeKills, tournament.prizeBreakdown, tournament.perKillPrize)
      : 0;

  try {
    await updateDoc(resultRef, {
      rankPosition: safeRank,
      kills: safeKills,
      placementPoints: points.placementPoints,
      killPoints: points.killPoints,
      totalPoints: points.totalPoints,
      prizeWon,
      verificationStatus: status,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `match_results/${result.id}`);
  }
}

export async function adminMarkPayoutPaid(
  resultId: string,
  payoutReference: string,
): Promise<void> {
  if (!db) throw new Error('Firebase is not configured.');
  const resultRef = doc(db, 'match_results', resultId);
  try {
    await updateDoc(resultRef, {
      payoutStatus: 'paid',
      payoutReference: payoutReference.trim().slice(0, 120),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `match_results/${resultId}`);
  }
}

export interface SaveApkConfigInput {
  apkUrl: string;
  versionName: string;
  fileSizeMb: string;
  releaseNotes: string;
  requireApkOnAndroid: boolean;
}

export async function adminSaveApkConfig(input: SaveApkConfigInput): Promise<void> {
  if (!db) throw new Error('Firebase is not configured.');
  const configRef = doc(db, 'app_config', 'android_apk');
  const payload = {
    apkUrl: input.apkUrl.trim().slice(0, 500),
    versionName: (input.versionName.trim() || '1.0.0').slice(0, 32),
    fileSizeMb: input.fileSizeMb.trim().slice(0, 24),
    releaseNotes: input.releaseNotes.trim().slice(0, 500),
    requireApkOnAndroid: Boolean(input.requireApkOnAndroid),
    updatedAt: serverTimestamp(),
  };
  try {
    const existing = await getDoc(configRef);
    if (existing.exists()) {
      await updateDoc(configRef, payload);
    } else {
      await setDoc(configRef, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'app_config/android_apk');
  }
}

