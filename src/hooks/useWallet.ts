import { useCallback, useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, isFirebaseConfigured, OperationType } from '../lib/firebase';
import {
  fetchPaymentSettingsCached,
  fetchUserWalletWithdrawalsCached,
  invalidateUserWithdrawalsCache,
  readWarmPaymentSettingsSync,
  subscribeUserWalletTopups,
  subscribeWalletBalance,
} from '../lib/firestoreCache';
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
    const unsub = subscribeWalletBalance(
      user.uid,
      (bal) => {
        setBalance(bal);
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
  const [settings, setSettings] = useState<PaymentSettings | null>(() => readWarmPaymentSettingsSync());
  const [loading, setLoading] = useState<boolean>(() => readWarmPaymentSettingsSync() === null);
  const [error, setError] = useState<string | null>(null);

  const loadSettings = useCallback(async (forceRefresh = false) => {
    if (!db || !isFirebaseConfigured || !user) {
      setSettings(null);
      setLoading(false);
      return;
    }
    setLoading((prev) => prev || forceRefresh);
    setError(null);
    try {
      const result = await fetchPaymentSettingsCached(forceRefresh);
      setSettings(result);
    } catch {
      setError('Unable to load payment settings right now.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authReady) return;
    if (!db || !isFirebaseConfigured || !user) {
      setSettings(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const warm = readWarmPaymentSettingsSync();
    if (warm) {
      setSettings(warm);
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setLoading(true);
    setError(null);
    void fetchPaymentSettingsCached(false)
      .then((result) => {
        if (!cancelled) {
          setSettings(result);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Unable to load payment settings right now.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid]);

  const refresh = useCallback(() => loadSettings(true), [loadSettings]);

  return { settings, loading, error, refresh };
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
    const unsub = subscribeUserWalletTopups(
      user.uid,
      (list) => {
        setTopups(list);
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

const TOPUP_ALERT_WEBHOOK_URL =
  'https://matrix-admin-rho.vercel.app/api/public/topup-alert';
const WITHDRAWAL_ALERT_WEBHOOK_URL =
  'https://matrix-admin-rho.vercel.app/api/public/withdrawal-alert';

export async function submitWalletTopup(params: {
  userId: string;
  amount: number;
  points: number;
  utrNumber: string;
  imageDataUrl?: string;
}): Promise<string> {
  if (!db) throw new Error('Firebase is not configured.');

  let proofId = '';
  if (params.imageDataUrl) {
    try {
      const proofRef = await addDoc(collection(db, 'proofs'), {
        userId: params.userId,
        imageDataUrl: params.imageDataUrl,
        type: 'wallet_topup',
        createdAt: serverTimestamp(),
      });
      proofId = proofRef.id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'proofs');
    }
  }

  try {
    const topupRef = await addDoc(collection(db, 'wallet_topups'), {
      userId: params.userId,
      amount: Number(params.amount),
      points: params.points,
      utrNumber: params.utrNumber,
      paymentProofId: proofId || '',
      status: 'pending',
      adminNote: '',
      createdAt: serverTimestamp(),
    });

    try {
      fetch(TOPUP_ALERT_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topupId: topupRef.id }),
      }).catch(() => {});
    } catch {
      // Silently ignore network/fetch errors so Firestore submission never fails
    }

    return topupRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'wallet_topups');
  }
}

export async function cancelWalletTopupOrder(params: {
  clientOrderId: string;
  topups: WalletTopup[];
}): Promise<boolean> {
  if (!db || !isFirebaseConfigured) return false;
  const targetId = params.clientOrderId.trim();
  if (!targetId) return false;

  const matched = params.topups.find(
    (item) =>
      item.id === targetId ||
      item.clientOrderId === targetId ||
      (item.utrNumber && item.utrNumber === targetId),
  );

  // Never try to overwrite an already-approved or non-pending record.
  if (matched && matched.status !== 'pending') return false;

  const docId = matched?.id || targetId;
  try {
    await updateDoc(doc(db, 'wallet_topups', docId), {
      status: 'cancelled',
    });
    return true;
  } catch {
    return false;
  }
}

export function useUserWalletWithdrawals() {
  const { user, authReady } = useAuth();
  const [withdrawals, setWithdrawals] = useState<WalletWithdrawal[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadWithdrawals = useCallback(async (forceRefresh = false) => {
    if (!db || !isFirebaseConfigured || !user) {
      setWithdrawals([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await fetchUserWalletWithdrawalsCached(user.uid, forceRefresh);
      setWithdrawals(list);
    } catch (err) {
      setError('Unable to load withdrawal history.');
      try {
        handleFirestoreError(err, OperationType.LIST, 'wallet_withdrawals');
      } catch {
        // Keep history panel resilient
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authReady) return;
    if (!db || !isFirebaseConfigured || !user) {
      setWithdrawals([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetchUserWalletWithdrawalsCached(user.uid, false)
      .then((list) => {
        if (!cancelled) {
          setWithdrawals(list);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError('Unable to load withdrawal history.');
          setLoading(false);
          try {
            handleFirestoreError(err, OperationType.LIST, 'wallet_withdrawals');
          } catch {
            // Keep history panel resilient
          }
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid]);

  const refresh = useCallback(() => loadWithdrawals(true), [loadWithdrawals]);

  return { withdrawals, loading, error, refresh };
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

    invalidateUserWithdrawalsCache(params.userId);

    try {
      fetch(WITHDRAWAL_ALERT_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ withdrawalId: withdrawalRef.id }),
      }).catch(() => {});
    } catch {
      // Silently ignore network/fetch errors so Firestore submission never fails
    }

    return withdrawalRef.id;
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (!code) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `wallet_withdrawals/${withdrawalRef.id}`);
  }
}
