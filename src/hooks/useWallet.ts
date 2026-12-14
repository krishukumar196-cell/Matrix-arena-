import { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, isFirebaseConfigured, OperationType } from '../lib/firebase';
import { sortTopupsNewestFirst } from '../lib/wallet';
import { useAuth } from './useAuth';
import type { PaymentSettings, WalletTopup } from '../types/models';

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
