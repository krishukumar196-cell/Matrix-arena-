import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import provisionedConfig from '../../firebase-applet-config.json';

export interface ResolvedFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId?: string;
}

function readEnvConfig(): ResolvedFirebaseConfig | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim();
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
  const storageBucket = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim();
  const messagingSenderId = import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim();
  const appId = import.meta.env.VITE_FIREBASE_APP_ID?.trim();
  const firestoreDatabaseId = import.meta.env.VITE_FIREBASE_DATABASE_ID?.trim();

  if (
    !apiKey ||
    !authDomain ||
    !projectId ||
    !appId ||
    apiKey === 'YOUR_FIREBASE_API_KEY' ||
    projectId === 'your-project-id'
  ) {
    return null;
  }

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket: storageBucket || `${projectId}.firebasestorage.app`,
    messagingSenderId: messagingSenderId || '',
    appId,
    firestoreDatabaseId: firestoreDatabaseId || undefined,
  };
}

function readProvisionedConfig(): ResolvedFirebaseConfig | null {
  const cfg = provisionedConfig as Partial<ResolvedFirebaseConfig> | undefined;
  if (
    !cfg ||
    !cfg.apiKey ||
    !cfg.projectId ||
    !cfg.appId ||
    cfg.projectId === 'remixed-project-id'
  ) {
    return null;
  }
  return {
    apiKey: cfg.apiKey,
    authDomain: cfg.authDomain || `${cfg.projectId}.firebaseapp.com`,
    projectId: cfg.projectId,
    storageBucket: cfg.storageBucket || `${cfg.projectId}.firebasestorage.app`,
    messagingSenderId: cfg.messagingSenderId || '',
    appId: cfg.appId,
    firestoreDatabaseId: cfg.firestoreDatabaseId || undefined,
  };
}

const envConfig = readEnvConfig();
const fallbackProvisioned = envConfig ? null : readProvisionedConfig();
export const resolvedFirebaseConfig: ResolvedFirebaseConfig | null =
  envConfig ?? fallbackProvisioned;

export const firebaseConfigSource: 'env' | 'provisioned' | 'missing' = envConfig
  ? 'env'
  : fallbackProvisioned
    ? 'provisioned'
    : 'missing';

export const isFirebaseConfigured = resolvedFirebaseConfig !== null;

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

if (resolvedFirebaseConfig) {
  appInstance = getApps().length
    ? getApps()[0]
    : initializeApp({
        apiKey: resolvedFirebaseConfig.apiKey,
        authDomain: resolvedFirebaseConfig.authDomain,
        projectId: resolvedFirebaseConfig.projectId,
        storageBucket: resolvedFirebaseConfig.storageBucket,
        messagingSenderId: resolvedFirebaseConfig.messagingSenderId,
        appId: resolvedFirebaseConfig.appId,
      });

  authInstance = getAuth(appInstance);
  const databaseId = resolvedFirebaseConfig.firestoreDatabaseId;
  if (typeof window !== 'undefined') {
    const settings = {
      experimentalAutoDetectLongPolling: true,
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    };
    try {
      dbInstance = databaseId
        ? initializeFirestore(appInstance, settings, databaseId)
        : initializeFirestore(appInstance, settings);
    } catch {
      const memorySettings = {
        experimentalAutoDetectLongPolling: true,
        localCache: memoryLocalCache(),
      };
      try {
        dbInstance = databaseId
          ? initializeFirestore(appInstance, memorySettings, databaseId)
          : initializeFirestore(appInstance, memorySettings);
      } catch {
        dbInstance = databaseId
          ? getFirestore(appInstance, databaseId)
          : getFirestore(appInstance);
      }
    }
  } else {
    dbInstance = databaseId
      ? getFirestore(appInstance, databaseId)
      : getFirestore(appInstance);
  }
}

export const app = appInstance;
export const auth = authInstance;
export const db = dbInstance;
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function extractFriendlyError(error: unknown, fallback = 'Something went wrong.'): string {
  if (!error) return fallback;
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed.error) {
      if (parsed.error.includes('permission-denied') || parsed.error.includes('Missing or insufficient permissions')) {
        return 'Permission denied by Firestore rules. Please verify your account status or contact the organizer.';
      }
      if (parsed.error.includes('Quota exceeded')) {
        return 'Firestore free-tier daily quota exceeded. Quota resets at midnight Pacific.';
      }
      return parsed.error;
    }
  } catch {
    // Non-JSON error message
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is not enabled yet in Firebase Console. Use Google Sign-In or enable Email/Password under Authentication → Sign-in method.';
  }
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password')) {
    return 'Invalid email or password.';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists.';
  }
  if (raw.includes('auth/weak-password')) {
    return 'Password should be at least 6 characters.';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Sign-in popup was closed before completing.';
  }
  return raw || fallback;
}

async function testConnection(attempt = 1): Promise<void> {
  if (!db) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 2500));
        return testConnection(attempt + 1);
      }
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        console.error('Please check your Firebase configuration: Firestore client is offline.');
      }
    }
  }
}

if (typeof window !== 'undefined') {
  window.setTimeout(() => {
    void testConnection();
  }, 1200);
  window.addEventListener(
    'online',
    () => {
      void testConnection();
    },
    { once: true },
  );
} else {
  void testConnection();
}
