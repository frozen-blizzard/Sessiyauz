import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  linkWithCredential,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
  type AuthCredential,
  type UserCredential,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const databaseId =
  (import.meta.env.VITE_FIREBASE_DATABASE_ID as string | undefined)?.trim() ||
  firebaseConfig.firestoreDatabaseId;
export const db = getFirestore(app, databaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function getCurrentIdToken(forceRefresh = false): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken(forceRefresh);
}

export async function refreshCurrentUser(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  await user.reload();
  await user.getIdToken(true);
  return user.emailVerified;
}

export function isEmbeddedIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

export interface GoogleAuthResult {
  status: 'signed_in' | 'redirecting';
  credential?: UserCredential;
}

/**
 * Desktop and embedded iframe environments use popup flow (reliable in preview iframes);
 * standalone mobile browsers use redirect flow to avoid mobile popup blockers.
 * If popup is blocked on desktop outside an iframe, it falls back cleanly to redirect.
 */
export async function startGoogleAuth(): Promise<GoogleAuthResult> {
  const preferRedirect = isMobileBrowser() && !isEmbeddedIframe();
  if (preferRedirect) {
    await signInWithRedirect(auth, googleProvider);
    return { status: 'redirecting' };
  }

  try {
    const credential = await signInWithPopup(auth, googleProvider);
    return { status: 'signed_in', credential };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (
      !isEmbeddedIframe() &&
      (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment')
    ) {
      await signInWithRedirect(auth, googleProvider);
      return { status: 'redirecting' };
    }
    throw err;
  }
}

export async function consumeGoogleRedirectResult(): Promise<UserCredential | null> {
  return getRedirectResult(auth);
}

export function extractPendingGoogleCredential(err: unknown): {
  credential: AuthCredential | null;
  email: string;
} {
  const authErr = err as { customData?: { email?: string } };
  const credential = GoogleAuthProvider.credentialFromError(err as Parameters<typeof GoogleAuthProvider.credentialFromError>[0]);
  return {
    credential,
    email: authErr?.customData?.email || '',
  };
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<UserCredential> {
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function registerWithEmailPassword(
  email: string,
  password: string,
  displayName: string
): Promise<UserCredential> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim() });
  }
  try {
    await sendEmailVerification(cred.user);
  } catch {
    // Non-fatal: user can request verification again later
  }
  return cred;
}

export async function linkEmailPasswordAccountWithGoogle(
  email: string,
  password: string,
  pendingGoogleCredential: AuthCredential
): Promise<UserCredential> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  await linkWithCredential(cred.user, pendingGoogleCredential);
  return cred;
}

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
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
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

