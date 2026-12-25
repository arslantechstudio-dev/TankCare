import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

export function getAuthErrorMessage(error: unknown, lang: 'en' | 'ur'): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/unauthorized-domain') {
    return lang === 'ur'
      ? `یہ ڈومین (${host}) Firebase Auth میں مجاز نہیں ہے۔ Firebase Console → Authentication → Settings → Authorized domains میں "${host}" شامل کریں۔`
      : `This domain (${host}) is not authorized for Google Sign-In. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (code === 'auth/popup-blocked') {
    return lang === 'ur'
      ? 'لاگ ان پاپ اپ بلاک ہو گیا۔ براہ کرم براؤزر میں Pop-ups کی اجازت دیں یا Chrome/Safari میں کھولیں۔'
      : 'Sign-in popup was blocked by your browser. Allow pop-ups or open this link in Chrome/Safari.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return lang === 'ur'
      ? 'گوگل لاگ ان ونڈو بند ہو گئی۔ براہ کرم دوبارہ کوشش کریں۔'
      : 'Google Sign-In window was closed. Please try again.';
  }
  if (code === 'auth/operation-not-allowed') {
    return lang === 'ur'
      ? 'Firebase Console میں Google Sign-In آن نہیں ہے۔'
      : 'Google Sign-In is not enabled in Firebase Console → Authentication → Sign-in method.';
  }
  if (code === 'auth/network-request-failed') {
    return lang === 'ur'
      ? 'انٹرنیٹ کنکشن کا مسئلہ ہے۔ نیٹ ورک چیک کر کے دوبارہ کوشش کریں۔'
      : 'Network error during sign-in. Check your internet connection and try again.';
  }

  return lang === 'ur'
    ? `لاگ ان نہ ہو سکا${code ? ` (${code})` : ''}۔ براہ کرم دوبارہ کوشش کریں۔`
    : `Could not sign in${code ? ` (${code})` : ''}. Please try again.`;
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
  path: string | null,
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

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
