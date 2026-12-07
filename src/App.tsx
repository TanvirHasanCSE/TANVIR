import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Download } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FlutterLoginFrame } from './components/FlutterLoginFrame';
import { WorkbenchPanels } from './components/WorkbenchPanels';
import { buildFlutterProjectFiles, type FlutterFileEntry } from './data/flutterTemplates';
import {
  auth,
  fetchFirestoreSnapshot,
  recordFirestoreAuthLog,
  signInWithGoogleFirebase,
  signOutFirebase,
  syncGoogleUserToFirestore,
  testConnection,
  updatePolicyInFirestore,
  updateUserRoleInFirestore,
} from './lib/firebase';
import type {
  ActiveSession,
  ApiResourceItem,
  AuthTraceEvent,
  FirestoreAuthLogRecord,
  FirestorePolicyRecord,
  FirestoreUserRecord,
  FlutterPlatform,
  UserRole,
  WorkbenchTab,
} from './types/auth';

function nowTimeString(): string {
  return new Date().toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function AppContent() {
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('simulator');
  const [platform, setPlatform] = useState<FlutterPlatform>('flutter_android');
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [traces, setTraces] = useState<AuthTraceEvent[]>([]);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  // Firestore live state
  const [dbProfile, setDbProfile] = useState<FirestoreUserRecord | null>(null);
  const [dbUsers, setDbUsers] = useState<FirestoreUserRecord[]>([]);
  const [dbPolicies, setDbPolicies] = useState<FirestorePolicyRecord[]>([]);
  const [dbLogs, setDbLogs] = useState<FirestoreAuthLogRecord[]>([]);
  const [dbLoading, setDbLoading] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);

  const apiOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const flutterFiles = useMemo(() => buildFlutterProjectFiles(apiOrigin), [apiOrigin]);

  const appendTrace = useCallback((event: Omit<AuthTraceEvent, 'id' | 'timestamp'>) => {
    setTraces((prev) => [
      {
        ...event,
        id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowTimeString(),
      },
      ...prev.slice(0, 29),
    ]);
  }, []);

  const loadFirestoreState = useCallback(async (uid: string, roleHint: UserRole) => {
    setDbLoading(true);
    setDbError(null);
    try {
      const snap = await fetchFirestoreSnapshot(uid, roleHint === 'admin');
      setDbProfile(snap.profile);
      setDbUsers(snap.usersList);
      setDbPolicies(snap.policies);
      setDbLogs(snap.logs);
    } catch (err) {
      setDbError(err instanceof Error ? err.message : 'Unable to load Firestore data.');
    } finally {
      setDbLoading(false);
    }
  }, []);

  // Boot Firestore connection check and subscribe to Firebase Auth state
  useEffect(() => {
    void testConnection();
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setDbProfile(null);
        setDbUsers([]);
        setDbPolicies([]);
        setDbLogs([]);
        setSession((prev) => (prev?.authMode === 'firebase_google' ? null : prev));
        return;
      }

      try {
        const start = performance.now();
        const synced = await syncGoogleUserToFirestore(user, platform);
        const idToken = await user.getIdToken();
        const latencyMs = Math.round(performance.now() - start);

        const verifyStart = performance.now();
        const verifyRes = await fetch('/api/session/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ platform }),
        });
        const verifyBody = (await verifyRes.json()) as {
          verified?: boolean;
          caller?: { expiresAt?: number; role?: UserRole };
        };
        const verifyLatency = Math.round(performance.now() - verifyStart);

        setSession({
          uid: user.uid,
          email: user.email || '',
          displayName: synced.displayName,
          role: synced.role,
          authMode: 'firebase_google',
          bearerToken: idToken,
          expiresAt: verifyBody.caller?.expiresAt || Math.floor(Date.now() / 1000) + 3600,
          emailVerified: user.emailVerified,
          platform,
        });

        appendTrace({
          method: 'FIRESTORE',
          endpoint: `users/${user.uid}`,
          statusCode: 200,
          latencyMs,
          authMode: 'firebase_google',
          summary: `Synced profile & PII document (${synced.role})`,
          responsePayload: synced,
        });

        appendTrace({
          method: 'POST',
          endpoint: '/api/session/verify',
          statusCode: verifyRes.status,
          latencyMs: verifyLatency,
          authMode: 'firebase_google',
          summary: 'Verified Firebase ID Token via Express backend',
          responsePayload: verifyBody,
        });

        await loadFirestoreState(user.uid, synced.role);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Firebase sync failed.');
      }
    });

    return unsubscribe;
  }, [appendTrace, loadFirestoreState, platform]);

  const handleApiLogin = async (email: string, password: string) => {
    setIsBusy(true);
    setAuthError(null);
    const start = performance.now();
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as {
        accessToken?: string;
        expiresAt?: number;
        message?: string;
        user?: { uid: string; email: string; displayName: string; role: UserRole };
      };
      const latencyMs = Math.round(performance.now() - start);

      appendTrace({
        method: 'POST',
        endpoint: '/api/auth/login',
        statusCode: res.status,
        latencyMs,
        authMode: 'api_jwt',
        summary: res.ok ? `Issued API JWT (${data.user?.role})` : data.message || 'Login rejected',
        requestPayload: { email, password: '********' },
        responsePayload: res.ok ? { ...data, accessToken: '[REDACTED_JWT]' } : data,
      });

      if (!res.ok || !data.accessToken || !data.user) {
        setAuthError(data.message || 'Sign in failed.');
        return;
      }

      setSession({
        uid: data.user.uid,
        email: data.user.email,
        displayName: data.user.displayName,
        role: data.user.role,
        authMode: 'api_jwt',
        bearerToken: data.accessToken,
        expiresAt: data.expiresAt || Math.floor(Date.now() / 1000) + 3600,
        emailVerified: true,
        platform,
      });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleApiRegister = async (
    email: string,
    password: string,
    displayName: string,
    requestedRole: 'viewer' | 'developer'
  ) => {
    setIsBusy(true);
    setAuthError(null);
    const start = performance.now();
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, displayName, requestedRole }),
      });
      const data = (await res.json()) as {
        accessToken?: string;
        expiresAt?: number;
        message?: string;
        user?: { uid: string; email: string; displayName: string; role: UserRole };
      };
      const latencyMs = Math.round(performance.now() - start);

      appendTrace({
        method: 'POST',
        endpoint: '/api/auth/register',
        statusCode: res.status,
        latencyMs,
        authMode: 'api_jwt',
        summary: res.ok
          ? `Registered scrypt account (${data.user?.role})`
          : data.message || 'Registration rejected',
        requestPayload: { email, displayName, requestedRole, password: '********' },
        responsePayload: res.ok ? { ...data, accessToken: '[REDACTED_JWT]' } : data,
      });

      if (!res.ok || !data.accessToken || !data.user) {
        setAuthError(data.message || 'Registration failed.');
        return;
      }

      setSession({
        uid: data.user.uid,
        email: data.user.email,
        displayName: data.user.displayName,
        role: data.user.role,
        authMode: 'api_jwt',
        bearerToken: data.accessToken,
        expiresAt: data.expiresAt || Math.floor(Date.now() / 1000) + 3600,
        emailVerified: true,
        platform,
      });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogleFirebase();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSignOut = async () => {
    setIsBusy(true);
    try {
      if (session?.authMode === 'firebase_google' && auth.currentUser) {
        await recordFirestoreAuthLog({
          uid: auth.currentUser.uid,
          eventType: 'logout',
          endpoint: 'firebase.auth.signOut',
          statusCode: 200,
          platform,
        });
        await signOutFirebase();
      }
      setSession(null);
      setAuthError(null);
      appendTrace({
        method: 'POST',
        endpoint: '/session/logout',
        statusCode: 200,
        latencyMs: 4,
        authMode: session?.authMode || 'none',
        summary: 'Cleared active session and in-memory Bearer token',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const buildAuthHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (session?.bearerToken) {
      headers.Authorization = `Bearer ${session.bearerToken}`;
    }
    return headers;
  };

  const handleFetchResources = async (): Promise<ApiResourceItem[]> => {
    const start = performance.now();
    const res = await fetch('/api/resources', { headers: buildAuthHeaders() });
    const data = (await res.json()) as { items?: ApiResourceItem[]; message?: string };
    const latencyMs = Math.round(performance.now() - start);

    appendTrace({
      method: 'GET',
      endpoint: '/api/resources',
      statusCode: res.status,
      latencyMs,
      authMode: session?.authMode || 'none',
      summary: res.ok ? `Fetched ${data.items?.length ?? 0} authorized items` : data.message || 'Denied',
      responsePayload: data,
    });

    if (session?.authMode === 'firebase_google' && auth.currentUser) {
      void recordFirestoreAuthLog({
        uid: auth.currentUser.uid,
        eventType: res.ok ? 'api_authorized' : 'api_denied',
        endpoint: '/api/resources',
        statusCode: res.status,
        platform,
      });
    }

    if (!res.ok) {
      throw new Error(data.message || `HTTP ${res.status}`);
    }
    return data.items || [];
  };

  const handleCreateResource = async (title: string): Promise<{ ok: boolean; message: string }> => {
    const start = performance.now();
    const payload = { title, category: 'Flutter Client', minRole: 'developer' };
    const res = await fetch('/api/resources', {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { created?: ApiResourceItem; message?: string };
    const latencyMs = Math.round(performance.now() - start);

    appendTrace({
      method: 'POST',
      endpoint: '/api/resources',
      statusCode: res.status,
      latencyMs,
      authMode: session?.authMode || 'none',
      summary: res.ok ? `Created "${data.created?.title}"` : data.message || 'Authorization denied',
      requestPayload: payload,
      responsePayload: data,
    });

    if (session?.authMode === 'firebase_google' && auth.currentUser) {
      void recordFirestoreAuthLog({
        uid: auth.currentUser.uid,
        eventType: res.ok ? 'api_authorized' : 'api_denied',
        endpoint: 'POST /api/resources',
        statusCode: res.status,
        platform,
      });
    }

    return res.ok
      ? { ok: true, message: `201 Created — ${data.created?.title}` }
      : { ok: false, message: `${res.status} — ${data.message || 'Forbidden'}` };
  };

  const handleRunApiExplorer = async (input: {
    method: 'GET' | 'POST';
    endpoint: string;
    attachToken: boolean;
    bodyText: string;
  }) => {
    const start = performance.now();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (input.attachToken && session?.bearerToken) {
      headers.Authorization = `Bearer ${session.bearerToken}`;
    }

    let parsedBody: unknown = undefined;
    if (input.method === 'POST') {
      try {
        parsedBody = JSON.parse(input.bodyText || '{}');
      } catch {
        return {
          status: 400,
          latencyMs: 0,
          data: { error: 'InvalidJsonBody', message: 'Fix JSON syntax in request body.' },
        };
      }
    }

    const res = await fetch(input.endpoint, {
      method: input.method,
      headers,
      body: input.method === 'POST' ? JSON.stringify(parsedBody) : undefined,
    });
    const data = (await res.json()) as unknown;
    const latencyMs = Math.round(performance.now() - start);

    appendTrace({
      method: input.method,
      endpoint: input.endpoint,
      statusCode: res.status,
      latencyMs,
      authMode: input.attachToken && session ? session.authMode : 'none',
      summary: `API Explorer ${input.method} ${input.endpoint}`,
      requestPayload: parsedBody,
      responsePayload: data,
    });

    return { status: res.status, latencyMs, data };
  };

  const handleUpdateUserRole = async (uid: string, role: UserRole) => {
    await updateUserRoleInFirestore(uid, role);
    if (auth.currentUser) {
      await recordFirestoreAuthLog({
        uid: auth.currentUser.uid,
        eventType: 'role_updated',
        endpoint: `users/${uid}`,
        statusCode: 200,
        platform,
      });
      await loadFirestoreState(auth.currentUser.uid, dbProfile?.role || 'admin');
    }
  };

  const handleUpdatePolicy = async (policyId: string, minRole: UserRole, enabled: boolean) => {
    await updatePolicyInFirestore(policyId, { minRole, enabled });
    if (auth.currentUser) {
      await loadFirestoreState(auth.currentUser.uid, dbProfile?.role || 'admin');
    }
  };

  const handleExportBundle = () => {
    const bundle = flutterFiles
      .map((f) => `/* ===== ${f.path} ===== */\n${f.content}`)
      .join('\n\n');
    downloadTextFile('dartgate_flutter_bundle.txt', bundle);
    setActiveTab('code');
  };

  const handleDownloadSingleFile = (file: FlutterFileEntry) => {
    const basename = file.path.split('/').pop() || 'flutter_file.dart';
    downloadTextFile(basename, file.content);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1380px] mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('simulator');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            DartGate
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            {(
              [
                { id: 'simulator', label: 'Login Simulator' },
                { id: 'database', label: 'Database & Rules' },
                { id: 'api', label: 'API Explorer' },
                { id: 'code', label: 'Flutter Source' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'border-sky-700 text-slate-900 font-semibold'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleExportBundle}
              className="px-4 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Dart Code</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Nav Switcher */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: 'simulator', label: 'Simulator' },
            { id: 'database', label: 'Database' },
            { id: 'api', label: 'API Explorer' },
            { id: 'code', label: 'Flutter Source' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              activeTab === item.id
                ? 'bg-sky-700 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Split Workspace */}
      <main id="top" className="flex-1 max-w-[1380px] w-full mx-auto px-6 py-8">
        <div className="mb-8 max-w-2xl">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
            Flutter Login Window with API Integration &amp; Database Authorization
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Test live authentication in the Material 3 Flutter window, inspect Bearer JWT and Firebase ID token verification, manage Cloud Firestore RBAC rules, and export the Dart source files.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Focal Anchor: Interactive Flutter Mobile Simulator */}
          <section className="lg:col-span-5 xl:col-span-4">
            <FlutterLoginFrame
              session={session}
              platform={platform}
              onPlatformChange={setPlatform}
              onApiLogin={handleApiLogin}
              onApiRegister={handleApiRegister}
              onGoogleSignIn={handleGoogleSignIn}
              onSignOut={handleSignOut}
              onTestFetchResources={handleFetchResources}
              onTestCreateResource={handleCreateResource}
              authError={authError}
              isBusy={isBusy}
            />
          </section>

          {/* Right Workbench: Traces, Firestore RBAC, API Explorer, Dart Code */}
          <section className="lg:col-span-7 xl:col-span-8 min-w-0">
            <WorkbenchPanels
              activeTab={activeTab}
              session={session}
              traces={traces}
              dbProfile={dbProfile}
              dbUsers={dbUsers}
              dbPolicies={dbPolicies}
              dbLogs={dbLogs}
              dbLoading={dbLoading}
              dbError={dbError}
              flutterFiles={flutterFiles}
              onRefreshDb={() =>
                auth.currentUser
                  ? loadFirestoreState(auth.currentUser.uid, dbProfile?.role || 'viewer')
                  : Promise.resolve()
              }
              onGoogleSignIn={handleGoogleSignIn}
              onUpdateUserRole={handleUpdateUserRole}
              onUpdatePolicy={handleUpdatePolicy}
              onRunApiRequest={handleRunApiExplorer}
              onDownloadFile={handleDownloadSingleFile}
            />
          </section>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
