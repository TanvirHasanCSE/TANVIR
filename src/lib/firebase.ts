import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  FirestoreAuthLogRecord,
  FirestorePolicyRecord,
  FirestoreUserRecord,
  FlutterPlatform,
  UserRole,
} from '../types/auth';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = 'en.tanvir.cse@gmail.com';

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

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: the client is offline.');
      return false;
    }
    return true;
  }
}

function formatTimestamp(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return new Date().toISOString();
}

export async function signInWithGoogleFirebase(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export async function syncGoogleUserToFirestore(
  user: User,
  platform: FlutterPlatform
): Promise<FirestoreUserRecord> {
  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;
  const userRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');

  const isBootstrapAdmin =
    user.emailVerified && (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  let resolvedRole: UserRole = isBootstrapAdmin ? 'admin' : 'viewer';
  let displayName = user.displayName || (user.email ? user.email.split('@')[0] : 'Flutter User');

  if (!existingSnap.exists()) {
    try {
      await setDoc(userRef, {
        uid: user.uid,
        displayName: displayName.slice(0, 80),
        role: resolvedRole,
        authProvider: 'google',
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
  } else {
    const data = existingSnap.data();
    resolvedRole = (data.role as UserRole) || 'viewer';
    displayName = (data.displayName as string) || displayName;
    try {
      await updateDoc(userRef, {
        displayName: displayName.slice(0, 80),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  }

  // Bootstrap admin entry in /admins/{uid} when verified admin signs in
  if (isBootstrapAdmin) {
    const adminPath = `admins/${user.uid}`;
    const adminRef = doc(db, 'admins', user.uid);
    try {
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid: user.uid,
          grantedBy: 'system_bootstrap',
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, adminPath);
    }
  }

  // Isolated PII document (/users/{uid}/private/info)
  if (user.email) {
    try {
      const privSnap = await getDoc(privateRef);
      if (!privSnap.exists()) {
        await setDoc(privateRef, {
          uid: user.uid,
          email: user.email.slice(0, 160),
          devicePlatform: platform,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(privateRef, {
          email: user.email.slice(0, 160),
          devicePlatform: platform,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, privatePath);
    }
  }

  // Seed default API policies once when Admin signs in and collection is empty
  if (isBootstrapAdmin || resolvedRole === 'admin') {
    await seedDefaultPoliciesIfEmpty(user.uid);
  }

  await recordFirestoreAuthLog({
    uid: user.uid,
    eventType: 'login_success',
    endpoint: 'firebase.auth.google',
    statusCode: 200,
    platform,
  });

  return {
    uid: user.uid,
    displayName,
    role: resolvedRole,
    authProvider: 'google',
    isActive: true,
    email: user.email || undefined,
    devicePlatform: platform,
  };
}

async function seedDefaultPoliciesIfEmpty(adminUid: string): Promise<void> {
  const policiesPath = 'api_policies';
  try {
    const existing = await getDocs(query(collection(db, policiesPath), limit(1)));
    if (!existing.empty) return;

    const defaults: Array<Omit<FirestorePolicyRecord, 'updatedAt'>> = [
      {
        policyId: 'pol_session_verify',
        route: '/api/session/verify',
        method: 'POST',
        minRole: 'viewer',
        description: 'Verify Firebase ID Token or API Bearer JWT and decode claims.',
        enabled: true,
      },
      {
        policyId: 'pol_resources_read',
        route: '/api/resources',
        method: 'GET',
        minRole: 'viewer',
        description: 'Read role-filtered Flutter application resources.',
        enabled: true,
      },
      {
        policyId: 'pol_resources_write',
        route: '/api/resources',
        method: 'POST',
        minRole: 'developer',
        description: 'Create protected mobile resource items.',
        enabled: true,
      },
      {
        policyId: 'pol_admin_policies',
        route: '/api/admin/policies',
        method: 'POST',
        minRole: 'admin',
        description: 'Update endpoint RBAC rules in Firestore and Express.',
        enabled: true,
      },
    ];

    await Promise.all(
      defaults.map((pol) =>
        setDoc(doc(db, policiesPath, pol.policyId), {
          ...pol,
          createdBy: adminUid,
          updatedAt: serverTimestamp(),
        })
      )
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, policiesPath);
  }
}

export async function recordFirestoreAuthLog(input: {
  uid: string;
  eventType: FirestoreAuthLogRecord['eventType'];
  endpoint: string;
  statusCode: number;
  platform: FlutterPlatform;
}): Promise<void> {
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `auth_logs/${logId}`;
  try {
    await setDoc(doc(db, 'auth_logs', logId), {
      logId,
      uid: input.uid,
      eventType: input.eventType,
      endpoint: input.endpoint.slice(0, 120),
      statusCode: input.statusCode,
      platform: input.platform,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchFirestoreSnapshot(
  uid: string,
  isAdminUser: boolean
): Promise<{
  profile: FirestoreUserRecord | null;
  usersList: FirestoreUserRecord[];
  policies: FirestorePolicyRecord[];
  logs: FirestoreAuthLogRecord[];
}> {
  // 1. Own profile + private PII doc
  let profile: FirestoreUserRecord | null = null;
  try {
    const [pubSnap, privSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)),
      getDoc(doc(db, 'users', uid, 'private', 'info')),
    ]);
    if (pubSnap.exists()) {
      const pub = pubSnap.data();
      const priv = privSnap.exists() ? privSnap.data() : {};
      profile = {
        uid: String(pub.uid),
        displayName: String(pub.displayName),
        role: (pub.role as UserRole) || 'viewer',
        authProvider: (pub.authProvider as 'google' | 'api_jwt') || 'google',
        isActive: Boolean(pub.isActive),
        email: typeof priv.email === 'string' ? priv.email : undefined,
        devicePlatform: (priv.devicePlatform as FlutterPlatform) || 'flutter_android',
        createdAt: formatTimestamp(pub.createdAt),
        updatedAt: formatTimestamp(pub.updatedAt),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  // 2. Users list (admins only)
  const usersList: FirestoreUserRecord[] = [];
  if (isAdminUser) {
    try {
      const usersSnap = await getDocs(query(collection(db, 'users'), limit(20)));
      usersSnap.forEach((docSnap) => {
        const d = docSnap.data();
        usersList.push({
          uid: String(d.uid),
          displayName: String(d.displayName),
          role: (d.role as UserRole) || 'viewer',
          authProvider: (d.authProvider as 'google' | 'api_jwt') || 'google',
          isActive: Boolean(d.isActive),
          createdAt: formatTimestamp(d.createdAt),
          updatedAt: formatTimestamp(d.updatedAt),
        });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    }
  } else if (profile) {
    usersList.push(profile);
  }

  // 3. API Policies (scoped with where('enabled', '==', true) for non-admins)
  const policies: FirestorePolicyRecord[] = [];
  try {
    const policiesQuery = isAdminUser
      ? query(collection(db, 'api_policies'), limit(20))
      : query(collection(db, 'api_policies'), where('enabled', '==', true), limit(20));
    const polSnap = await getDocs(policiesQuery);
    polSnap.forEach((docSnap) => {
      const d = docSnap.data();
      policies.push({
        policyId: String(d.policyId),
        route: String(d.route),
        method: (d.method as FirestorePolicyRecord['method']) || 'GET',
        minRole: (d.minRole as UserRole) || 'viewer',
        description: String(d.description),
        enabled: Boolean(d.enabled),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'api_policies');
  }

  // 4. Auth Logs (admins can view recent logs; non-admins strictly scoped to own uid)
  const logs: FirestoreAuthLogRecord[] = [];
  try {
    const logsQuery = isAdminUser
      ? query(collection(db, 'auth_logs'), orderBy('createdAt', 'desc'), limit(20))
      : query(
          collection(db, 'auth_logs'),
          where('uid', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(20)
        );
    const logsSnap = await getDocs(logsQuery);
    logsSnap.forEach((docSnap) => {
      const d = docSnap.data();
      logs.push({
        logId: String(d.logId),
        uid: String(d.uid),
        eventType: d.eventType as FirestoreAuthLogRecord['eventType'],
        endpoint: String(d.endpoint),
        statusCode: Number(d.statusCode),
        platform: (d.platform as FlutterPlatform) || 'flutter_android',
        createdAt: formatTimestamp(d.createdAt),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'auth_logs');
  }

  return { profile, usersList, policies, logs };
}

export async function updateUserRoleInFirestore(
  targetUid: string,
  newRole: UserRole
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role: newRole,
      updatedAt: serverTimestamp(),
    });
    if (newRole === 'admin' && auth.currentUser) {
      await setDoc(doc(db, 'admins', targetUid), {
        uid: targetUid,
        grantedBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updatePolicyInFirestore(
  policyId: string,
  updates: { minRole: UserRole; enabled: boolean }
): Promise<void> {
  const path = `api_policies/${policyId}`;
  try {
    await updateDoc(doc(db, 'api_policies', policyId), {
      minRole: updates.minRole,
      enabled: updates.enabled,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
