import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  FileCode2,
  Play,
  RefreshCw,
  Shield,
  Terminal,
} from 'lucide-react';
import type { FlutterFileEntry } from '../data/flutterTemplates';
import type {
  ActiveSession,
  AuthTraceEvent,
  FirestoreAuthLogRecord,
  FirestorePolicyRecord,
  FirestoreUserRecord,
  UserRole,
  WorkbenchTab,
} from '../types/auth';

interface WorkbenchPanelsProps {
  activeTab: WorkbenchTab;
  session: ActiveSession | null;
  traces: AuthTraceEvent[];
  dbProfile: FirestoreUserRecord | null;
  dbUsers: FirestoreUserRecord[];
  dbPolicies: FirestorePolicyRecord[];
  dbLogs: FirestoreAuthLogRecord[];
  dbLoading: boolean;
  dbError: string | null;
  flutterFiles: FlutterFileEntry[];
  onRefreshDb: () => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  onUpdateUserRole: (uid: string, role: UserRole) => Promise<void>;
  onUpdatePolicy: (policyId: string, minRole: UserRole, enabled: boolean) => Promise<void>;
  onRunApiRequest: (input: {
    method: 'GET' | 'POST';
    endpoint: string;
    attachToken: boolean;
    bodyText: string;
  }) => Promise<{ status: number; latencyMs: number; data: unknown }>;
  onDownloadFile: (file: FlutterFileEntry) => void;
}

function decodeTokenClaims(token: string | undefined): {
  header: Record<string, unknown> | null;
  payload: Record<string, unknown> | null;
} {
  if (!token) return { header: null, payload: null };
  const parts = token.split('.');
  if (parts.length !== 3) return { header: null, payload: null };
  const decodePart = (segment: string) => {
    try {
      const padded =
        segment.replaceAll('-', '+').replaceAll('_', '/') +
        '='.repeat((4 - (segment.length % 4)) % 4);
      return JSON.parse(atob(padded)) as Record<string, unknown>;
    } catch {
      return null;
    }
  };
  return {
    header: decodePart(parts[0]),
    payload: decodePart(parts[1]),
  };
}

function statusLabel(code: number): { text: string; className: string } {
  if (code >= 200 && code < 300) {
    return { text: `${code} OK`, className: 'text-emerald-700' };
  }
  if (code === 401) {
    return { text: '401 Unauthorized', className: 'text-amber-700' };
  }
  if (code === 403) {
    return { text: '403 Forbidden', className: 'text-red-700' };
  }
  return { text: `${code} Error`, className: 'text-red-700' };
}

export const WorkbenchPanels: React.FC<WorkbenchPanelsProps> = ({
  activeTab,
  session,
  traces,
  dbProfile,
  dbUsers,
  dbPolicies,
  dbLogs,
  dbLoading,
  dbError,
  flutterFiles,
  onRefreshDb,
  onGoogleSignIn,
  onUpdateUserRole,
  onUpdatePolicy,
  onRunApiRequest,
  onDownloadFile,
}) => {
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [selectedFilePath, setSelectedFilePath] = useState<string>(
    flutterFiles[6]?.path || flutterFiles[0]?.path || 'lib/screens/login_screen.dart'
  );
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  // API Explorer state
  const [explorerMethod, setExplorerMethod] = useState<'GET' | 'POST'>('GET');
  const [explorerEndpoint, setExplorerEndpoint] = useState('/api/resources');
  const [attachBearer, setAttachBearer] = useState(true);
  const [explorerBody, setExplorerBody] = useState(
    JSON.stringify({ title: 'Flutter Push Token', category: 'Mobile Client', minRole: 'developer' }, null, 2)
  );
  const [explorerResult, setExplorerResult] = useState<{
    status: number;
    latencyMs: number;
    data: unknown;
  } | null>(null);
  const [explorerBusy, setExplorerBusy] = useState(false);

  const selectedTrace = useMemo(
    () => traces.find((t) => t.id === selectedTraceId) || traces[0] || null,
    [traces, selectedTraceId]
  );

  const decodedToken = useMemo(
    () => decodeTokenClaims(session?.bearerToken),
    [session?.bearerToken]
  );

  const activeFile = useMemo(
    () => flutterFiles.find((f) => f.path === selectedFilePath) || flutterFiles[0],
    [flutterFiles, selectedFilePath]
  );

  const handleCopyFile = async (file: FlutterFileEntry) => {
    await navigator.clipboard.writeText(file.content);
    setCopiedPath(file.path);
    setTimeout(() => setCopiedPath(null), 1800);
  };

  const handleExecuteExplorer = async () => {
    setExplorerBusy(true);
    try {
      const result = await onRunApiRequest({
        method: explorerMethod,
        endpoint: explorerEndpoint,
        attachToken: attachBearer,
        bodyText: explorerBody,
      });
      setExplorerResult(result);
    } finally {
      setExplorerBusy(false);
    }
  };

  const applyPreset = (
    method: 'GET' | 'POST',
    endpoint: string,
    body?: Record<string, unknown>
  ) => {
    setExplorerMethod(method);
    setExplorerEndpoint(endpoint);
    if (body) {
      setExplorerBody(JSON.stringify(body, null, 2));
    }
  };

  if (activeTab === 'simulator') {
    return (
      <div className="space-y-6">
        {/* Session Summary Header */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Authentication &amp; API Trace
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{session ? `Signed in as ${session.email}` : 'Awaiting sign-in from Flutter window'}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">Role: {session?.role || 'unauthenticated'}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{traces.length} recorded requests</span>
              </div>
            </div>
            <div className="text-right text-xs text-slate-500 tabular-nums">
              {session ? (
                <span>
                  Token expires{' '}
                  {new Date(session.expiresAt * 1000).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              ) : (
                <span>No active Bearer token</span>
              )}
            </div>
          </div>
        </div>

        {/* Request Trace Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Live Network &amp; Database Events</h3>
            <span className="text-xs text-slate-500">Click any row to inspect payload</span>
          </div>

          {traces.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Terminal className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-800">No requests captured yet</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Register an account, sign in via the API, or continue with Google in the Flutter window on the left to observe live token issuance and authorization checks.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                    <th className="py-2.5 px-4">Time</th>
                    <th className="py-2.5 px-3">Method</th>
                    <th className="py-2.5 px-3">Target</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4 text-right">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {traces.map((trace) => {
                    const st = statusLabel(trace.statusCode);
                    const isSelected = selectedTrace?.id === trace.id;
                    return (
                      <tr
                        key={trace.id}
                        onClick={() => setSelectedTraceId(trace.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 px-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                          {trace.timestamp}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-medium text-slate-800 whitespace-nowrap">
                          {trace.method}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 truncate max-w-[220px]">
                          {trace.endpoint}
                        </td>
                        <td className={`py-2.5 px-3 font-medium whitespace-nowrap tabular-nums ${st.className}`}>
                          {st.text}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {trace.latencyMs} ms
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Split Payload & Decoded Claims Inspector */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">Selected Exchange Payload</h3>
            </div>
            <div className="p-4 bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto min-h-[220px]">
              {selectedTrace ? (
                <pre className="leading-relaxed">
                  {JSON.stringify(
                    {
                      endpoint: selectedTrace.endpoint,
                      summary: selectedTrace.summary,
                      request: selectedTrace.requestPayload ?? null,
                      response: selectedTrace.responsePayload ?? null,
                    },
                    null,
                    2
                  )}
                </pre>
              ) : (
                <p className="text-slate-400">Select an event row to view request and response JSON.</p>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">Decoded Bearer Token Claims</h3>
            </div>
            <div className="p-4 bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto min-h-[220px]">
              {decodedToken.payload ? (
                <pre className="leading-relaxed">
                  {JSON.stringify(
                    {
                      header: decodedToken.header,
                      claims: decodedToken.payload,
                    },
                    null,
                    2
                  )}
                </pre>
              ) : (
                <p className="text-slate-400">
                  Authenticate in the Flutter window to inspect decoded JWT or Firebase ID token claims.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'database') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Firestore RBAC &amp; Database Authorization
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Split-collection PII isolation, server-verified roles, and immutable audit logging enforced by deployed security rules.
            </p>
          </div>
          {session?.authMode === 'firebase_google' ? (
            <button
              type="button"
              onClick={onRefreshDb}
              disabled={dbLoading}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${dbLoading ? 'animate-spin' : ''}`} />
              <span>Sync Firestore</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onGoogleSignIn}
              className="px-4 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Sign In with Google for Live DB
            </button>
          )}
        </div>

        {dbError && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-xs text-red-800">
            {dbError}
          </div>
        )}

        {/* Live Firestore Profile + Users & Policies */}
        {session?.authMode === 'firebase_google' ? (
          <div className="space-y-6">
            {/* Active User Profile & Isolated PII */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Active Firestore Identity Document
              </h3>
              {dbProfile ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <p className="font-medium text-slate-700">Public Role Document (/users/{'{uid}'})</p>
                    <p className="font-mono text-slate-600">uid: {dbProfile.uid}</p>
                    <p className="text-slate-600">displayName: {dbProfile.displayName}</p>
                    <p className="text-slate-900 font-semibold capitalize">role: {dbProfile.role}</p>
                  </div>
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <p className="font-medium text-slate-700">Isolated PII Document (/users/{'{uid}'}/private/info)</p>
                    <p className="text-slate-600">email: {dbProfile.email || 'restricted'}</p>
                    <p className="font-mono text-slate-600">platform: {dbProfile.devicePlatform}</p>
                    <p className="text-slate-500">Readable only by owner or verified admin</p>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">Loading profile document from Firestore...</p>
              )}
            </div>

            {/* Admin RBAC Directory (shows full list for admin, own record for others) */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Registered Users &amp; Role Assignments
                </h3>
                <span className="text-xs text-slate-500">
                  {dbProfile?.role === 'admin' ? 'Admin edit access enabled' : 'Read-only self view'}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2.5 px-4">User</th>
                      <th className="py-2.5 px-3">UID</th>
                      <th className="py-2.5 px-3">Provider</th>
                      <th className="py-2.5 px-4 text-right">Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dbUsers.map((u) => (
                      <tr key={u.uid}>
                        <td className="py-2.5 px-4 font-medium text-slate-900">{u.displayName}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-500 truncate max-w-[160px]">{u.uid}</td>
                        <td className="py-2.5 px-3 text-slate-600">{u.authProvider}</td>
                        <td className="py-2.5 px-4 text-right">
                          {dbProfile?.role === 'admin' ? (
                            <select
                              value={u.role}
                              onChange={(e) => onUpdateUserRole(u.uid, e.target.value as UserRole)}
                              className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md capitalize"
                            >
                              <option value="viewer">viewer</option>
                              <option value="developer">developer</option>
                              <option value="admin">admin</option>
                            </select>
                          ) : (
                            <span className="capitalize font-medium text-slate-800">{u.role}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* API Endpoint Authorization Policies */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Firestore API Policies</h3>
                <span className="text-xs text-slate-500 tabular-nums">{dbPolicies.length} policies</span>
              </div>
              {dbPolicies.length === 0 ? (
                <p className="p-5 text-xs text-slate-500">
                  No active API policies seeded yet. Sign in with the admin account to initialize default rules.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                        <th className="py-2.5 px-4">Endpoint</th>
                        <th className="py-2.5 px-3">Min Role</th>
                        <th className="py-2.5 px-3">Enabled</th>
                        <th className="py-2.5 px-4">Rule Purpose</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dbPolicies.map((pol) => (
                        <tr key={pol.policyId}>
                          <td className="py-2.5 px-4 font-mono text-slate-900 whitespace-nowrap">
                            {pol.method} {pol.route}
                          </td>
                          <td className="py-2.5 px-3">
                            {dbProfile?.role === 'admin' ? (
                              <select
                                value={pol.minRole}
                                onChange={(e) =>
                                  onUpdatePolicy(pol.policyId, e.target.value as UserRole, pol.enabled)
                                }
                                className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md capitalize"
                              >
                                <option value="viewer">viewer</option>
                                <option value="developer">developer</option>
                                <option value="admin">admin</option>
                              </select>
                            ) : (
                              <span className="capitalize font-medium text-slate-700">{pol.minRole}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            {dbProfile?.role === 'admin' ? (
                              <button
                                type="button"
                                onClick={() => onUpdatePolicy(pol.policyId, pol.minRole, !pol.enabled)}
                                className={`px-2.5 py-1 rounded-md text-xs font-medium border ${
                                  pol.enabled
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : 'bg-slate-100 border-slate-200 text-slate-600'
                                }`}
                              >
                                {pol.enabled ? 'Active' : 'Disabled'}
                              </button>
                            ) : (
                              <span>{pol.enabled ? 'Active' : 'Disabled'}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600">{pol.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Immutable Auth Audit Logs */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Firestore Auth Audit Logs</h3>
                <span className="text-xs text-slate-500">Append-only · Updates blocked by rules</span>
              </div>
              {dbLogs.length === 0 ? (
                <p className="p-5 text-xs text-slate-500">No Firestore audit events recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                        <th className="py-2.5 px-4">Event</th>
                        <th className="py-2.5 px-3">Target</th>
                        <th className="py-2.5 px-3">Platform</th>
                        <th className="py-2.5 px-4 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dbLogs.map((log) => (
                        <tr key={log.logId}>
                          <td className="py-2.5 px-4 font-mono text-slate-800">{log.eventType}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-600">{log.endpoint}</td>
                          <td className="py-2.5 px-3 text-slate-600">{log.platform}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                            {log.statusCode}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <Database className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-900">
                  Firestore Security Architecture Ready
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Currently inspecting schema rules in read-only reference mode. Use <strong>Continue with Google (Firebase)</strong> in the Flutter simulator to write and query live Firestore records under these deployed rules.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Deployed Security Rules Matrix */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
            <Shield className="w-4 h-4 text-sky-700" />
            <h3 className="text-sm font-semibold text-slate-900">Deployed Firestore Collections &amp; Access Rules</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="py-2.5 px-4">Collection Path</th>
                  <th className="py-2.5 px-3">Read / List Rule</th>
                  <th className="py-2.5 px-4">Write / Mutate Rule</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                <tr>
                  <td className="py-3 px-4 font-mono text-slate-900 whitespace-nowrap">/users/{'{userId}'}</td>
                  <td className="py-3 px-3">Get: Owner or Admin · List: Admin only</td>
                  <td className="py-3 px-4">Create as viewer (or verified bootstrap admin) · Role immutable for non-admins</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-mono text-slate-900 whitespace-nowrap">/users/{'{userId}'}/private/info</td>
                  <td className="py-3 px-3">Get: Owner or Admin · List: Denied</td>
                  <td className="py-3 px-4">Owner verified email write · Isolated PII boundary</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-mono text-slate-900 whitespace-nowrap">/admins/{'{userId}'}</td>
                  <td className="py-3 px-3">Get: Owner or Admin · List: Denied</td>
                  <td className="py-3 px-4">Bootstrap admin email or existing Admin only · Immutable updates</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-mono text-slate-900 whitespace-nowrap">/api_policies/{'{policyId}'}</td>
                  <td className="py-3 px-3">Signed-in users (enabled policies only)</td>
                  <td className="py-3 px-4">Strictly Admin only with strict field allowlist</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-mono text-slate-900 whitespace-nowrap">/auth_logs/{'{logId}'}</td>
                  <td className="py-3 px-3">Scoped to own UID or Admin</td>
                  <td className="py-3 px-4">Append-only on create (serverTimestamp) · Updates denied</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'api') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">REST API Authorization Explorer</h2>
              <p className="text-xs text-slate-500 mt-1">
                Test Bearer token verification, 401 unauthenticated rejections, and 403 RBAC role enforcement against the Express backend.
              </p>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={attachBearer}
                onChange={(e) => setAttachBearer(e.target.checked)}
                className="rounded border-slate-300 text-sky-700"
              />
              <span>Attach Active Bearer Token</span>
            </label>
          </div>

          {/* Preset Endpoint Buttons */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => applyPreset('GET', '/api/health')}
              className="px-3 py-1.5 text-xs font-mono bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors"
            >
              GET /api/health
            </button>
            <button
              type="button"
              onClick={() => applyPreset('POST', '/api/session/verify', {})}
              className="px-3 py-1.5 text-xs font-mono bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors"
            >
              POST /api/session/verify
            </button>
            <button
              type="button"
              onClick={() => applyPreset('GET', '/api/resources')}
              className="px-3 py-1.5 text-xs font-mono bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors"
            >
              GET /api/resources
            </button>
            <button
              type="button"
              onClick={() =>
                applyPreset('POST', '/api/resources', {
                  title: 'Flutter Push Token',
                  category: 'Mobile Client',
                  minRole: 'developer',
                })
              }
              className="px-3 py-1.5 text-xs font-mono bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors"
            >
              POST /api/resources (dev+)
            </button>
            <button
              type="button"
              onClick={() =>
                applyPreset('POST', '/api/admin/policies', {
                  policyId: 'pol_resources_write',
                  minRole: 'developer',
                  enabled: true,
                })
              }
              className="px-3 py-1.5 text-xs font-mono bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors"
            >
              POST /api/admin/policies (admin)
            </button>
          </div>

          {/* Request Bar */}
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              value={explorerMethod}
              onChange={(e) => setExplorerMethod(e.target.value as 'GET' | 'POST')}
              className="px-3 py-2 text-xs font-mono font-semibold bg-slate-50 border border-slate-300 rounded-lg"
            >
              <option value="GET">GET</option>
              <option value="POST">POST</option>
            </select>
            <input
              type="text"
              value={explorerEndpoint}
              onChange={(e) => setExplorerEndpoint(e.target.value)}
              className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={handleExecuteExplorer}
              disabled={explorerBusy}
              className="px-4 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{explorerBusy ? 'Sending...' : 'Send Request'}</span>
            </button>
          </div>

          {explorerMethod === 'POST' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Request JSON Body
              </label>
              <textarea
                rows={4}
                value={explorerBody}
                onChange={(e) => setExplorerBody(e.target.value)}
                className="w-full p-3 font-mono text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-700"
              />
            </div>
          )}
        </div>

        {/* Explorer Response */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900">Server Response</span>
            {explorerResult && (
              <div className="flex items-center gap-3 tabular-nums">
                <span className={statusLabel(explorerResult.status).className + ' font-medium'}>
                  {statusLabel(explorerResult.status).text}
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-mono text-slate-500">{explorerResult.latencyMs} ms</span>
              </div>
            )}
          </div>
          <div className="p-4 bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto min-h-[240px]">
            {explorerResult ? (
              <pre className="leading-relaxed">
                {JSON.stringify(explorerResult.data, null, 2)}
              </pre>
            ) : (
              <p className="text-slate-400">
                Execute a request above to inspect live HTTP status codes and RBAC server verification.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Flutter Source Tab
  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Flutter 3 / Dart 3 Source Code</h2>
          <p className="text-xs text-slate-500 mt-1">
            Configured for Firebase project and live API gateway URL using String.fromEnvironment and FlutterSecureStorage.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => activeFile && handleCopyFile(activeFile)}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {copiedPath === activeFile?.path ? (
              <Check className="w-3.5 h-3.5 text-emerald-700" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedPath === activeFile?.path ? 'Copied' : 'Copy File'}</span>
          </button>
          <button
            type="button"
            onClick={() => activeFile && onDownloadFile(activeFile)}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download File</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* File Tree */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/70 p-3 space-y-1">
          {flutterFiles.map((file) => {
            const selected = file.path === activeFile?.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedFilePath(file.path)}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono transition-colors flex items-center gap-2 ${
                  selected
                    ? 'bg-sky-700 text-white font-medium'
                    : 'text-slate-700 hover:bg-slate-200/60'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{file.path}</span>
              </button>
            );
          })}
        </div>

        {/* Code Viewer */}
        <div className="lg:col-span-8 flex flex-col min-w-0">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-white flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-medium text-slate-800 truncate">
              {activeFile?.path}
            </span>
            <span className="text-xs text-slate-500 truncate hidden sm:inline">
              {activeFile?.description}
            </span>
          </div>
          <div className="p-4 bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto max-h-[560px]">
            <pre className="leading-relaxed">{activeFile?.content}</pre>
          </div>
        </div>
      </div>
    </div>
  );
};
