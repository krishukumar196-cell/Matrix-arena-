import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile as updateFirebaseAuthProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from '../lib/firebase';
import { isProfileComplete } from '../lib/validation';
import type { UserProfile } from '../types/models';

const BOOTSTRAPPED_ADMIN_EMAIL = 'kg233594@gmail.com';

export interface SignUpProfileInput {
  fullName: string;
  ffIgn: string;
  ffUid: string;
  phone: string;
  payoutUpi: string;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  loading: boolean;
  isAdmin: boolean;
  profileComplete: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    email: string,
    password: string,
    profileData: SignUpProfileInput,
  ) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  updateUserProfile: (updates: SignUpProfileInput) => Promise<void>;
  updateUserAvatar: (avatarDataUrl: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function ensureUserDoc(firebaseUser: User, initial?: Partial<SignUpProfileInput>): Promise<void> {
  if (!db) return;
  const userRef = doc(db, 'users', firebaseUser.uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const displayName = (initial?.fullName || firebaseUser.displayName || 'Player').trim().slice(0, 80);
      await setDoc(userRef, {
        fullName: displayName.length >= 2 ? displayName : 'Player',
        email: (firebaseUser.email || '').trim().slice(0, 160),
        ffIgn: (initial?.ffIgn || '').trim().slice(0, 32),
        ffUid: (initial?.ffUid || '').trim(),
        phone: (initial?.phone || '').replace(/\s+/g, ''),
        payoutUpi: (initial?.payoutUpi || '').trim().slice(0, 80),
        role: 'player',
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}`);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [loading, setLoading] = useState(isFirebaseConfigured);

  useEffect(() => {
    if (!auth || !isFirebaseConfigured) {
      setAuthReady(true);
      setLoading(false);
      return;
    }

    const unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setLoading(false);
      }
    });

    return unsubscribeAuth;
  }, []);

  useEffect(() => {
    if (!authReady || !user || !db) return;

    setLoading(true);
    const userRef = doc(db, 'users', user.uid);
    const unsubscribeProfile = onSnapshot(
      userRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setProfile({
            id: snap.id,
            fullName: String(data.fullName ?? ''),
            email: String(data.email ?? ''),
            ffIgn: String(data.ffIgn ?? ''),
            ffUid: String(data.ffUid ?? ''),
            phone: String(data.phone ?? ''),
            payoutUpi: String(data.payoutUpi ?? ''),
            avatarDataUrl: typeof data.avatarDataUrl === 'string' ? data.avatarDataUrl : '',
            role: data.role === 'admin' ? 'admin' : 'player',
            createdAt: data.createdAt ?? null,
          });
        } else {
          setProfile(null);
        }
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
      },
    );

    return unsubscribeProfile;
  }, [authReady, user]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    if (!auth) throw new Error('Firebase is not configured.');
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    await ensureUserDoc(cred.user);
  }, []);

  const signUpWithEmail = useCallback(
    async (email: string, password: string, profileData: SignUpProfileInput) => {
      if (!auth || !db) throw new Error('Firebase is not configured.');
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (profileData.fullName.trim()) {
        await updateFirebaseAuthProfile(cred.user, {
          displayName: profileData.fullName.trim(),
        });
      }
      await ensureUserDoc(cred.user, profileData);
    },
    [],
  );

  const signInWithGoogle = useCallback(async () => {
    if (!auth) throw new Error('Firebase is not configured.');
    const cred = await signInWithPopup(auth, googleProvider);
    await ensureUserDoc(cred.user);
  }, []);

  const updateUserProfile = useCallback(
    async (updates: SignUpProfileInput) => {
      if (!db || !user) throw new Error('You must be signed in to update your profile.');
      const userRef = doc(db, 'users', user.uid);
      const payload = {
        fullName: updates.fullName.trim().slice(0, 80),
        email: (user.email || profile?.email || '').trim().slice(0, 160),
        ffIgn: updates.ffIgn.trim().slice(0, 32),
        ffUid: updates.ffUid.trim(),
        phone: updates.phone.replace(/\s+/g, ''),
        payoutUpi: updates.payoutUpi.trim().slice(0, 80),
      };
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          await setDoc(userRef, {
            ...payload,
            role: 'player',
            createdAt: serverTimestamp(),
          });
        } else {
          await updateDoc(userRef, payload);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user, profile?.email],
  );

  const updateUserAvatar = useCallback(
    async (avatarDataUrl: string) => {
      if (!db || !user) throw new Error('You must be signed in to update your profile photo.');
      const userRef = doc(db, 'users', user.uid);
      const cleaned = avatarDataUrl.trim();
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const displayName = (user.displayName || 'Player').trim().slice(0, 80);
          await setDoc(userRef, {
            fullName: displayName.length >= 2 ? displayName : 'Player',
            email: (user.email || '').trim().slice(0, 160),
            ffIgn: '',
            ffUid: '',
            phone: '',
            payoutUpi: '',
            avatarDataUrl: cleaned,
            role: 'player',
            createdAt: serverTimestamp(),
          });
        } else {
          await updateDoc(userRef, { avatarDataUrl: cleaned });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user],
  );

  const logout = useCallback(async () => {
    if (!auth) return;
    await signOut(auth);
  }, []);

  const isAdmin = Boolean(
    profile?.role === 'admin' ||
      (user?.email === BOOTSTRAPPED_ADMIN_EMAIL && user?.emailVerified === true),
  );

  const profileComplete = isProfileComplete(profile);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        loading,
        isAdmin,
        profileComplete,
        signInWithEmail,
        signUpWithEmail,
        signInWithGoogle,
        updateUserProfile,
        updateUserAvatar,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
