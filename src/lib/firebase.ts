import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  FacebookAuthProvider,
  signInWithPopup,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  updatePassword,
} from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  memoryLocalCache,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  addDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  deleteDoc,
  serverTimestamp,
  getDocFromServer,
  increment,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  AdminSessionRecord,
  AuditEventRecord,
  CleaningActionType,
  CleaningRecipe,
  DeletionRequestRecord,
  PlanTier,
  BillingCycle,
  UserProfile,
  UserRole,
} from '../types/data';

const app = initializeApp(firebaseConfig);
let firestoreInstance;
try {
  firestoreInstance = initializeFirestore(app, {
    localCache: memoryLocalCache(),
    experimentalForceLongPolling: true,
  }, firebaseConfig.firestoreDatabaseId);
} catch {
  firestoreInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}
export const db = firestoreInstance;
export const auth = getAuth(app);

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
    providerInfo?: { providerId?: string | null; email?: string | null }[];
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
  const errStr = errInfo.error;
  if (errStr.includes('offline') || errStr.includes('backend') || errStr.includes('timeout') || errStr.includes('network')) {
    console.warn('Firestore offline/unreachable. Operating in local mode:', errStr);
    throw new Error('Firestore is offline. Operating in local fallback mode.');
  }
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connectivity verification
export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('offline') || msg.includes('timeout') || msg.includes('backend')) {
      console.warn('Firestore backend unreachable (offline mode active).');
      return false;
    }
    return true;
  }
}

testConnection().catch(() => undefined);

export async function signInWithGoogle(): Promise<void> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(auth, provider);
}

export async function signInWithFacebook(): Promise<void> {
  const provider = new FacebookAuthProvider();
  provider.addScope('email');
  provider.addScope('public_profile');
  await signInWithPopup(auth, provider);
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string,
): Promise<void> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 120) });
  }
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function loadOrCreateUserProfile(
  uid: string,
  email: string,
  displayName: string,
  ageConfirmed = true,
  marketingOptIn = false,
): Promise<UserProfile> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: data.uid,
        email: data.email,
        displayName: data.displayName,
        role: data.email === 'guenang4degois@gmail.com' ? 'admin' : data.role,
        plan: data.plan,
        billingCycle: data.billingCycle,
        planStatus: data.planStatus,
        ageConfirmed: Boolean(data.ageConfirmed),
        marketingOptIn: Boolean(data.marketingOptIn),
        lastIdempotencyKey: data.lastIdempotencyKey,
        intermediateAnalysesUsed:
          typeof data.intermediateAnalysesUsed === 'number' && Number.isFinite(data.intermediateAnalysesUsed)
            ? Math.max(0, Math.floor(data.intermediateAnalysesUsed))
            : 0,
      };
    }

    const profile: UserProfile = {
      uid,
      email: (email || '').slice(0, 254),
      displayName: (displayName || email?.split('@')[0] || 'User').slice(0, 120),
      role: 'user',
      plan: 'free',
      billingCycle: 'monthly',
      planStatus: 'active',
      ageConfirmed,
      marketingOptIn,
      intermediateAnalysesUsed: 0,
    };

    await setDoc(ref, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      ...profile,
      role: profile.email === 'guenang4degois@gmail.com' ? 'admin' : 'user',
    };
  } catch (error) {
    const errStr = error instanceof Error ? error.message : String(error);
    console.warn('Could not reach Firestore for user profile. Falling back to local profile:', errStr);
    return {
      uid,
      email: (email || '').slice(0, 254),
      displayName: (displayName || email?.split('@')[0] || 'User').slice(0, 120),
      role: email === 'guenang4degois@gmail.com' ? 'admin' : 'user',
      plan: 'free',
      billingCycle: 'monthly',
      planStatus: 'active',
      ageConfirmed,
      marketingOptIn,
      intermediateAnalysesUsed: 0,
    };
  }
}

export async function updateUserPlan(
  uid: string,
  plan: PlanTier,
  billingCycle: BillingCycle,
  planStatus: 'active' | 'canceled',
  lastIdempotencyKey?: string,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      plan,
      billingCycle,
      planStatus,
      updatedAt: serverTimestamp(),
    };
    if (lastIdempotencyKey) {
      payload.lastIdempotencyKey = lastIdempotencyKey.slice(0, 128);
    }
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserConsentPreferences(
  uid: string,
  marketingOptIn: boolean,
  ageConfirmed: boolean,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      marketingOptIn,
      ageConfirmed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function incrementStarterIntermediateUsage(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      intermediateAnalysesUsed: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    const errStr = error instanceof Error ? error.message : String(error);
    console.warn('Could not persist Starter intermediate usage count to Firestore:', errStr);
  }
}

export async function logAuditEvent(
  eventType: AuditEventRecord['eventType'],
  summary: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = 'auditEvents';
  try {
    await addDoc(collection(db, path), {
      ownerId: user.uid,
      actorEmail: (user.email || 'unknown').slice(0, 254),
      eventType,
      summary: summary.slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Could not persist audit event:', error instanceof Error ? error.message : String(error));
  }
}

export async function fetchAuditEvents(isAdmin: boolean): Promise<AuditEventRecord[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'auditEvents';
  try {
    const q = isAdmin
      ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(40))
      : query(collection(db, path), where('ownerId', '==', user.uid), orderBy('createdAt', 'desc'), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        actorEmail: data.actorEmail ?? '',
        eventType: data.eventType,
        summary: data.summary ?? '',
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCleaningRecipeToCloud(
  name: string,
  description: string,
  ruleTypes: CleaningActionType[],
): Promise<CleaningRecipe> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to save cloud recipes.');
  const path = 'cleaningRecipes';
  try {
    const docRef = await addDoc(collection(db, path), {
      ownerId: user.uid,
      name: name.slice(0, 120),
      description: description.slice(0, 400),
      ruleIds: ruleTypes.slice(0, 40),
      createdAt: serverTimestamp(),
    });
    return {
      id: docRef.id,
      name: name.slice(0, 120),
      description: description.slice(0, 400),
      ruleTypes,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchCloudRecipes(): Promise<CleaningRecipe[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'cleaningRecipes';
  try {
    const q = query(collection(db, path), where('ownerId', '==', user.uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: data.name ?? '',
        description: data.description ?? '',
        ruleTypes: (data.ruleIds ?? []) as CleaningActionType[],
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitDeletionRequest(reason: string): Promise<DeletionRequestRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const path = 'deletionRequests';
  try {
    const ref = await addDoc(collection(db, path), {
      ownerId: user.uid,
      email: (user.email || '').slice(0, 254),
      reason: reason.slice(0, 400) || 'User requested complete account & data removal',
      status: 'pending',
      createdAt: serverTimestamp(),
    });
    await logAuditEvent('deletion_request', 'Submitted privacy data deletion request');
    return {
      id: ref.id,
      email: user.email || '',
      reason,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchDeletionRequests(isAdmin: boolean): Promise<DeletionRequestRecord[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'deletionRequests';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(30))
      : query(collection(db, path), where('ownerId', '==', user.uid), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        email: data.email ?? '',
        reason: data.reason ?? '',
        status: data.status ?? 'pending',
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteUserSessionRecord(sessionId: string): Promise<void> {
  const path = `spreadsheetSessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, 'spreadsheetSessions', sessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSpreadsheetSessionMeta(meta: {
  sessionId: string;
  fileName: string;
  sha256: string;
  sheetName: string;
  inputRows: number;
  cleanRows: number;
  excludedRows: number;
  approvedStepsCount: number;
  healthScore: number;
  stepIndex: number;
  expiresAtIso: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const safeId = meta.sessionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
  const path = `spreadsheetSessions/${safeId}`;
  const ref = doc(db, 'spreadsheetSessions', safeId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        sheetName: meta.sheetName.slice(0, 120),
        inputRows: meta.inputRows,
        cleanRows: meta.cleanRows,
        excludedRows: meta.excludedRows,
        approvedStepsCount: meta.approvedStepsCount,
        healthScore: meta.healthScore,
        stepIndex: meta.stepIndex,
        expiresAtIso: meta.expiresAtIso.slice(0, 40),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: user.uid,
        fileName: meta.fileName.slice(0, 240),
        sha256: meta.sha256,
        sheetName: meta.sheetName.slice(0, 120),
        inputRows: meta.inputRows,
        cleanRows: meta.cleanRows,
        excludedRows: meta.excludedRows,
        approvedStepsCount: meta.approvedStepsCount,
        healthScore: meta.healthScore,
        stepIndex: meta.stepIndex,
        expiresAtIso: meta.expiresAtIso.slice(0, 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    console.warn('Could not sync session metadata:', error instanceof Error ? error.message : String(error));
  }
}

export async function fetchAllUsersForAdmin(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: data.uid ?? d.id,
        email: data.email ?? '',
        displayName: data.displayName ?? '',
        role: (data.role ?? 'user') as UserRole,
        plan: (data.plan ?? 'free') as PlanTier,
        billingCycle: (data.billingCycle ?? 'monthly') as BillingCycle,
        planStatus: (data.planStatus ?? 'active') as 'active' | 'canceled',
        ageConfirmed: Boolean(data.ageConfirmed),
        marketingOptIn: Boolean(data.marketingOptIn),
        lastIdempotencyKey: data.lastIdempotencyKey,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserForAdmin(
  uid: string,
  patch: { role?: UserRole; plan?: PlanTier; planStatus?: 'active' | 'canceled' },
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllSessionsForAdmin(): Promise<AdminSessionRecord[]> {
  const path = 'spreadsheetSessions';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId ?? '',
        fileName: data.fileName ?? '',
        sheetName: data.sheetName ?? '',
        inputRows: Number(data.inputRows ?? 0),
        cleanRows: Number(data.cleanRows ?? 0),
        excludedRows: Number(data.excludedRows ?? 0),
        healthScore: Number(data.healthScore ?? 0),
        expiresAtIso: data.expiresAtIso ?? '',
        updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateDeletionRequestStatusForAdmin(
  requestId: string,
  status: 'pending' | 'completed',
): Promise<void> {
  const path = `deletionRequests/${requestId}`;
  try {
    await updateDoc(doc(db, 'deletionRequests', requestId), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDeletionRequestForAdmin(requestId: string): Promise<void> {
  const path = `deletionRequests/${requestId}`;
  try {
    await deleteDoc(doc(db, 'deletionRequests', requestId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateUserProfile(uid: string, patch: Partial<UserProfile>): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function purgeAllUserFiles(uid: string): Promise<void> {
  const path = 'spreadsheetSessions';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    const batchPromises = snap.docs.map((d) => deleteDoc(doc(db, path, d.id)));
    await Promise.all(batchPromises);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateUserPassword(newPassword: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to update your password.');
  }
  await updatePassword(user, newPassword);
}




