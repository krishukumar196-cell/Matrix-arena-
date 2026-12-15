import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { calculateTotalEntryFee, getRequiredSquadSize } from './scoring';
import { buildDeterministicId, generateProofId } from './validation';
import type { Proof, SquadMember, TournamentMode } from '../types/models';

export interface RegisterSlotInput {
  tournamentId: string;
  userId: string;
  teamName: string;
  squadMembers: SquadMember[];
}

export async function submitRegistrationTransaction(input: RegisterSlotInput): Promise<string> {
  if (!db) throw new Error('Firebase is not configured.');

  const regId = buildDeterministicId(input.tournamentId, input.userId);

  const tournamentRef = doc(db, 'tournaments', input.tournamentId);
  const regRef = doc(db, 'registrations', regId);
  const walletRef = doc(db, 'wallets', input.userId);

  try {
    await runTransaction(db, async (tx) => {
      const [tourneySnap, existingRegSnap] = await Promise.all([
        tx.get(tournamentRef),
        tx.get(regRef),
      ]);

      if (!tourneySnap.exists()) {
        throw new Error('BUSINESS:This tournament no longer exists.');
      }

      const tourneyData = tourneySnap.data();
      if (tourneyData.status !== 'upcoming') {
        throw new Error('BUSINESS:Registration is closed for this tournament.');
      }

      const currentFilled = Math.max(0, Math.floor(Number(tourneyData.filledSlots ?? 0)));
      const maxSlots = Math.max(1, Math.floor(Number(tourneyData.maxSlots ?? 0)));
      if (currentFilled >= maxSlots) {
        throw new Error('BUSINESS:All slots for this tournament are already filled.');
      }
      if (existingRegSnap.exists()) {
        throw new Error('BUSINESS:You have already registered for this tournament.');
      }

      const mode = (tourneyData.mode as TournamentMode) || 'BR_SOLO';
      const squadSize = getRequiredSquadSize(mode);
      const perPlayerFee = Math.max(0, Math.floor(Number(tourneyData.entryFee ?? 0)));
      const totalEntryFee = calculateTotalEntryFee(perPlayerFee, mode);
      let walletBalance = 0;

      if (totalEntryFee > 0) {
        const walletSnap = await tx.get(walletRef);
        walletBalance = walletSnap.exists() ? Number(walletSnap.data().balance ?? 0) : 0;
        if (!walletSnap.exists() || !Number.isFinite(walletBalance) || walletBalance < totalEntryFee) {
          throw new Error(
            squadSize > 1
              ? `BUSINESS:Insufficient wallet balance. Need ${totalEntryFee} Pts (${perPlayerFee} × ${squadSize} players).`
              : 'BUSINESS:Insufficient wallet balance. Add points in your Wallet first.',
          );
        }
      }

      const nextSlot = currentFilled + 1;

      if (totalEntryFee > 0) {
        tx.update(walletRef, {
          balance: walletBalance - totalEntryFee,
          lastRegistrationId: regId,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(tournamentRef, {
        filledSlots: nextSlot,
      });

      const note =
        totalEntryFee === 0
          ? 'Free Entry'
          : squadSize > 1
            ? `Joined using ${totalEntryFee} Wallet Pts (${perPlayerFee} × ${squadSize} players)`
            : 'Joined using Wallet Points';

      tx.set(regRef, {
        tournamentId: input.tournamentId,
        userId: input.userId,
        slotNumber: nextSlot,
        teamName: input.teamName.trim().slice(0, 48),
        squadMembers: input.squadMembers.map((m) => ({
          ign: m.ign.trim().slice(0, 32),
          uid: m.uid.trim(),
        })),
        utrNumber: totalEntryFee > 0 ? 'WALLET' : 'FREE',
        paymentProofId: '',
        paymentStatus: 'approved',
        adminNote: note,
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
        'Unable to reserve slot. Check your wallet points balance and make sure slots are still open.',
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



