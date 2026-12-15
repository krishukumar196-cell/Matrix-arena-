import { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, isFirebaseConfigured, OperationType } from '../lib/firebase';
import { sortTopupsNewestFirst } from '../lib/wallet';
import { useAuth } from './useAuth';
import type { PaymentSettings, WalletTopup, WalletWithdrawal } from '../types/models';

export function useWalletBalance() {
  const { user, authReady } = useAuth();
  const [balance, setBalance] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    if (!authReady) return;
    if (!db || !isFirebaseConfigured || !user) {
      setBalance(0);
      setLoading(false);
      return;
    }

    setLoading(true);
    const ref = doc(db, 'wallets', user.uid);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const raw = Number(snap.data().balance ?? 0);
          setBalance(Number.isFinite(raw) ? raw : 0);
        } else {
          setBalance(0);
        }
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        try {
          handleFirestoreError(err, OperationType.GET, `wallets/${user.uid}`);
        } catch {
          // Keep header badge resilient if transient network/permission error occurs
        }
      },
    );

    return unsub;
  }, [authReady, user?.uid]);

  return { balance, loading };
}

export function usePaymentSettings() {
  const { user, authReady } = useAuth();
  const [settings, setSettings] = useState<PaymentSettings | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady) return;
    if (!db || !isFirebaseConfigured || !user) {
      setSettings(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    const ref = doc(db, 'app_config', 'payment_settings');
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setSettings({
            upiId: String(data.upiId ?? ''),
            payeeName: String(data.payeeName ?? ''),
            upiQrDataUrl: String(data.upiQrDataUrl ?? ''),
            pointsPerRupee: Number(data.pointsPerRupee ?? 1) || 1,
            minDeposit: Number(data.minDeposit ?? 10) || 10,
            maxDeposit: Number(data.maxDeposit ?? 10000) || 10000,
            minWithdraw:
              data.minWithdraw !== undefined && Number(data.minWithdraw) > 0
                ? Number(data.minWithdraw)
                : 10,
            instructions: String(data.instructions ?? ''),
            isEnabled: data.isEnabled !== false,
          });
        } else {
          setSettings(null);
        }
        setLoading(false);
      },
      (err) => {
        setError('Unable to load payment settings right now.');
        setLoading(false);
        try {
          handleFirestoreError(err, OperationType.GET, 'app_config/payment_settings');
        } catch {
          // Surface inline error banner rather than crashing page
        }
      },
    );

    return unsub;
  }, [authReady, user?.uid]);

  return { settings, loading, error };
}

export function useUserWalletTopups() {
  const { user, authReady } = useAuth();
  const [topups, setTopups] = useState<WalletTopup[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady) return;
    if (!db || !isFirebaseConfigured || !user) {
      setTopups([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    const q = query(
      collection(db, 'wallet_topups'),
      where('userId', '==', user.uid),
      limit(50),
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: WalletTopup[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId ?? ''),
            amount: Number(data.amount ?? 0),
            points: Number(data.points ?? 0),
            utrNumber: String(data.utrNumber ?? ''),
            paymentProofId: String(data.paymentProofId ?? ''),
            status: (data.status as WalletTopup['status']) || 'pending',
            adminNote: String(data.adminNote ?? ''),
            createdAt: data.createdAt ?? null,
          };
        });
        setTopups(sortTopupsNewestFirst(list));
        setLoading(false);
      },
      (err) => {
        setError('Unable to load top-up history.');
        setLoading(false);
        try {
          handleFirestoreError(err, OperationType.LIST, 'wallet_topups');
        } catch {
          // Keep history panel resilient
        }
      },
    );

    return unsub;
  }, [authReady, user?.uid]);

  return { topups, loading, error };
}

export async function submitWalletTopup(params: {
  userId: string;
  amount: number;
  points: number;
  utrNumber: string;
}): Promise<string> {
  if (!db) throw new Error('Firebase is not configured.');
  try {
    const docRef = await addDoc(collection(db, 'wallet_topups'), {
      userId: params.userId,
      amount: params.amount,
      points: params.points,
      utrNumber: params.utrNumber,
      paymentProofId: '',
      status: 'pending',
      adminNote: '',
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'wallet_topups');
  }
}

export function useUserWalletWithdrawals() {
  const { user, authReady } = useAuth();
  const [withdrawals, setWithdrawals] = useState<WalletWithdrawal[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady) return;
    if (!db || !isFirebaseConfigured || !user) {
      setWithdrawals([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    const q = query(
      collection(db, 'wallet_withdrawals'),
      where('userId', '==', user.uid),
      limit(50),
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: WalletWithdrawal[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId ?? ''),
            userName: String(data.userName ?? ''),
            ffIgn: String(data.ffIgn ?? ''),
            upiId: String(data.upiId ?? ''),
            points: Number(data.points ?? 0),
            amount: Number(data.amount ?? 0),
            status: (data.status as WalletWithdrawal['status']) || 'pending',
            payoutReference: String(data.payoutReference ?? ''),
            adminNote: String(data.adminNote ?? ''),
            balanceDeducted: data.balanceDeducted === true,
            createdAt: data.createdAt ?? null,
          };
        });
        setWithdrawals(sortTopupsNewestFirst(list));
        setLoading(false);
      },
      (err) => {
        setError('Unable to load withdrawal history.');
        setLoading(false);
        try {
          handleFirestoreError(err, OperationType.LIST, 'wallet_withdrawals');
        } catch {
          // Keep history panel resilient
        }
      },
    );

    return unsub;
  }, [authReady, user?.uid]);

  return { withdrawals, loading, error };
}

export async function submitWalletWithdrawal(params: {
  userId: string;
  userName: string;
  ffIgn: string;
  upiId: string;
  points: number;
  amount: number;
}): Promise<string> {
  if (!db) throw new Error('Firebase is not configured.');
  const withdrawPoints = Math.floor(params.points);
  if (!Number.isInteger(withdrawPoints) || withdrawPoints <= 0) {
    throw new Error('Enter a valid whole number of points to withdraw.');
  }

  const walletRef = doc(db, 'wallets', params.userId);
  const withdrawalRef = doc(collection(db, 'wallet_withdrawals'));

  try {
    await runTransaction(db, async (tx) => {
      const walletSnap = await tx.get(walletRef);
      if (!walletSnap.exists()) {
        throw new Error('Wallet account not found. Add points before requesting a withdrawal.');
      }

      const currentBalance = Number(walletSnap.data().balance ?? 0);
      if (!Number.isFinite(currentBalance) || currentBalance < withdrawPoints) {
        throw new Error('Insufficient wallet balance for this withdrawal.');
      }

      const nextBalance = currentBalance - withdrawPoints;

      tx.set(withdrawalRef, {
        userId: params.userId,
        userName: params.userName.trim().slice(0, 80),
        ffIgn: params.ffIgn.trim().slice(0, 32),
        upiId: params.upiId.trim().slice(0, 80),
        points: withdrawPoints,
        amount: params.amount,
        status: 'pending',
        payoutReference: '',
        adminNote: '',
        balanceDeducted: true,
        createdAt: serverTimestamp(),
      });

      tx.update(walletRef, {
        balance: nextBalance,
        lastWithdrawalId: withdrawalRef.id,
        updatedAt: serverTimestamp(),
      });
    });

    return withdrawalRef.id;
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (!code) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `wallet_withdrawals/${withdrawalRef.id}`);
  }
}
