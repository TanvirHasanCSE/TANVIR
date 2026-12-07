import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type { ActiveSession, ApiResourceItem, FlutterPlatform, UserRole } from '../types/auth';

interface FlutterLoginFrameProps {
  session: ActiveSession | null;
  platform: FlutterPlatform;
  onPlatformChange: (platform: FlutterPlatform) => void;
  onApiLogin: (email: string, password: string) => Promise<void>;
  onApiRegister: (
    email: string,
    password: string,
    displayName: string,
    requestedRole: 'viewer' | 'developer'
  ) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onTestFetchResources: () => Promise<ApiResourceItem[]>;
  onTestCreateResource: (title: string) => Promise<{ ok: boolean; message: string }>;
  authError: string | null;
  isBusy: boolean;
}

export const FlutterLoginFrame: React.FC<FlutterLoginFrameProps> = ({
  session,
  platform,
  onPlatformChange,
  onApiLogin,
  onApiRegister,
  onGoogleSignIn,
  onSignOut,
  onTestFetchResources,
  onTestCreateResource,
  authError,
  isBusy,
}) => {
  const [deviceDark, setDeviceDark] = useState(false);
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [requestedRole, setRequestedRole] = useState<'viewer' | 'developer'>('developer');
  const [obscurePassword, setObscurePassword] = useState(true);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [resources, setResources] = useState<ApiResourceItem[]>([]);
  const [actionFeedback, setActionFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [newResourceTitle, setNewResourceTitle] = useState('Mobile Telemetry Sync');
  const [copiedToken, setCopiedToken] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setActionFeedback(null);

    const trimmedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setValidationError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setValidationError('Password must be at least 8 characters.');
      return;
    }
    if (isRegisterMode && displayName.trim().length < 2) {
      setValidationError('Enter your display name (min 2 characters).');
      return;
    }

    if (isRegisterMode) {
      await onApiRegister(trimmedEmail, password, displayName.trim(), requestedRole);
    } else {
      await onApiLogin(trimmedEmail, password);
    }
  };

  const handleFetchResources = async () => {
    setActionFeedback(null);
    try {
      const items = await onTestFetchResources();
      setResources(items);
      setActionFeedback({
        ok: true,
        text: `200 OK — Loaded ${items.length} role-filtered items.`,
      });
    } catch (err) {
      setActionFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Request failed',
      });
    }
  };

  const handleCreateResource = async () => {
    setActionFeedback(null);
    const result = await onTestCreateResource(newResourceTitle);
    setActionFeedback({ ok: result.ok, text: result.message });
    if (result.ok) {
      const items = await onTestFetchResources();
      setResources(items);
    }
  };

  const copyToken = async () => {
    if (!session?.bearerToken) return;
    await navigator.clipboard.writeText(session.bearerToken);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 1800);
  };

  const roleCapabilities: Record<UserRole, string[]> = {
    viewer: ['Verify session token', 'Read viewer resources', 'Write own audit logs'],
    developer: ['Verify session token', 'Read & create resources', 'Write own audit logs'],
    admin: ['Full API resource access', 'Manage Firestore RBAC roles', 'Edit endpoint policies'],
  };

  return (
    <div className="flex flex-col items-center">
      {/* Device Controls Bar above the frame */}
      <div className="w-full max-w-[388px] flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
          {(
            [
              { id: 'flutter_android', label: 'Android' },
              { id: 'flutter_ios', label: 'iOS' },
              { id: 'flutter_web', label: 'Web' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onPlatformChange(item.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                platform === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setDeviceDark((prev) => !prev)}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          {deviceDark ? 'Material Light' : 'Material Dark'}
        </button>
      </div>

      {/* Smartphone Bezel */}
      <div className="w-full max-w-[388px] rounded-[36px] bg-slate-900 p-3 shadow-xl border border-slate-800">
        <div
          className={`rounded-[26px] overflow-hidden min-h-[640px] flex flex-col transition-colors ${
            deviceDark ? 'bg-slate-950 text-slate-100' : 'bg-white text-slate-900'
          }`}
        >
          {/* Mobile OS Status Bar */}
          <div
            className={`px-5 pt-3 pb-2 flex items-center justify-between text-[11px] font-medium tabular-nums ${
              deviceDark ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            <span>9:41</span>
            <div className="w-20 h-4 rounded-full bg-slate-900/90 border border-slate-800" />
            <span className="flex items-center gap-1">
              <Smartphone className="w-3 h-3" />
              <span>5G</span>
            </span>
          </div>

          {/* Flutter AppBar */}
          <div
            className={`px-5 py-3 border-b flex items-center justify-between ${
              deviceDark ? 'border-slate-800 bg-slate-900/50' : 'border-slate-100 bg-slate-50/70'
            }`}
          >
            <div>
              <p className="text-sm font-semibold tracking-tight">DartGate Mobile</p>
              <p className={`text-[11px] ${deviceDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {session ? 'Authorized Session' : 'Material 3 Auth Window'}
              </p>
            </div>
            {session ? (
              <button
                type="button"
                onClick={onSignOut}
                disabled={isBusy}
                title="Sign Out"
                className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg transition-colors ${
                  deviceDark ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-slate-200/70 text-slate-700'
                }`}
              >
                <LogOut className="w-4 h-4" />
              </button>
            ) : (
              <Lock className={`w-4 h-4 ${deviceDark ? 'text-sky-400' : 'text-sky-700'}`} />
            )}
          </div>

          {/* Screen Content */}
          {!session ? (
            <div className="flex-1 p-5 flex flex-col justify-between">
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold tracking-tight">
                    {isRegisterMode ? 'Create Account' : 'Welcome Back'}
                  </h2>
                  <p className={`text-xs mt-1 leading-relaxed ${deviceDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Sign in via the Express JWT API or authenticate with Google and Cloud Firestore.
                  </p>
                </div>

                {/* Flutter SegmentedButton */}
                <div
                  className={`grid grid-cols-2 p-1 rounded-xl border ${
                    deviceDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-100 border-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setIsRegisterMode(false);
                      setValidationError(null);
                    }}
                    className={`py-2 text-xs font-medium rounded-lg transition-colors ${
                      !isRegisterMode
                        ? deviceDark
                          ? 'bg-sky-600 text-white'
                          : 'bg-white text-slate-900 shadow-xs'
                        : deviceDark
                          ? 'text-slate-400'
                          : 'text-slate-600'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsRegisterMode(true);
                      setValidationError(null);
                    }}
                    className={`py-2 text-xs font-medium rounded-lg transition-colors ${
                      isRegisterMode
                        ? deviceDark
                          ? 'bg-sky-600 text-white'
                          : 'bg-white text-slate-900 shadow-xs'
                        : deviceDark
                          ? 'text-slate-400'
                          : 'text-slate-600'
                    }`}
                  >
                    Register
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-3">
                  {isRegisterMode && (
                    <div>
                      <label className={`block text-[11px] font-medium mb-1 ${deviceDark ? 'text-slate-300' : 'text-slate-700'}`}>
                        Display Name
                      </label>
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Alex Rivera"
                        className={`w-full px-3 py-2.5 text-sm rounded-xl border outline-none transition-colors ${
                          deviceDark
                            ? 'bg-slate-900 border-slate-700 text-slate-100 focus:border-sky-400'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-sky-700'
                        }`}
                      />
                    </div>
                  )}

                  <div>
                    <label className={`block text-[11px] font-medium mb-1 ${deviceDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="developer@company.com"
                      className={`w-full px-3 py-2.5 text-sm rounded-xl border outline-none transition-colors ${
                        deviceDark
                          ? 'bg-slate-900 border-slate-700 text-slate-100 focus:border-sky-400'
                          : 'bg-white border-slate-300 text-slate-900 focus:border-sky-700'
                      }`}
                    />
                  </div>

                  <div>
                    <label className={`block text-[11px] font-medium mb-1 ${deviceDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={obscurePassword ? 'password' : 'text'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 8 characters"
                        className={`w-full pl-3 pr-10 py-2.5 text-sm rounded-xl border outline-none transition-colors ${
                          deviceDark
                            ? 'bg-slate-900 border-slate-700 text-slate-100 focus:border-sky-400'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-sky-700'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setObscurePassword((prev) => !prev)}
                        aria-label={obscurePassword ? 'Show password' : 'Hide password'}
                        className={`absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg ${
                          deviceDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {obscurePassword ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {isRegisterMode && (
                    <div>
                      <label className={`block text-[11px] font-medium mb-1 ${deviceDark ? 'text-slate-300' : 'text-slate-700'}`}>
                        Requested API Role
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(['viewer', 'developer'] as const).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setRequestedRole(r)}
                            className={`py-2 px-3 text-xs font-medium rounded-xl border transition-colors capitalize ${
                              requestedRole === r
                                ? deviceDark
                                  ? 'bg-sky-900/50 border-sky-500 text-sky-200'
                                  : 'bg-sky-50 border-sky-700 text-sky-900'
                                : deviceDark
                                  ? 'bg-slate-900 border-slate-700 text-slate-400'
                                  : 'bg-white border-slate-200 text-slate-600'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {(validationError || authError) && (
                    <div
                      className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${
                        deviceDark
                          ? 'bg-red-950/60 border-red-800 text-red-200'
                          : 'bg-red-50 border-red-200 text-red-800'
                      }`}
                    >
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{validationError || authError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isBusy}
                    className={`w-full min-h-[46px] rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${
                      deviceDark
                        ? 'bg-sky-500 hover:bg-sky-400 text-slate-950 disabled:opacity-50'
                        : 'bg-sky-700 hover:bg-sky-800 text-white disabled:opacity-50'
                    }`}
                  >
                    {isBusy ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <KeyRound className="w-4 h-4" />
                    )}
                    <span>{isRegisterMode ? 'Create API Account' : 'Sign In via API'}</span>
                  </button>
                </form>

                <div className="flex items-center gap-3 py-1">
                  <div className={`h-px flex-1 ${deviceDark ? 'bg-slate-800' : 'bg-slate-200'}`} />
                  <span className={`text-[11px] ${deviceDark ? 'text-slate-500' : 'text-slate-400'}`}>or</span>
                  <div className={`h-px flex-1 ${deviceDark ? 'bg-slate-800' : 'bg-slate-200'}`} />
                </div>

                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  disabled={isBusy}
                  className={`w-full min-h-[46px] rounded-xl text-sm font-medium border transition-colors flex items-center justify-center gap-2 ${
                    deviceDark
                      ? 'bg-slate-900 border-slate-700 text-slate-100 hover:bg-slate-800'
                      : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4 text-sky-600" />
                  <span>Continue with Google (Firebase)</span>
                </button>
              </div>

              <p className={`text-[11px] text-center pt-4 ${deviceDark ? 'text-slate-500' : 'text-slate-400'}`}>
                FlutterSecureStorage · Bearer Token Auth
              </p>
            </div>
          ) : (
            /* Authorized Flutter Workspace Screen */
            <div className="flex-1 p-5 flex flex-col gap-4 overflow-y-auto">
              <div
                className={`p-4 rounded-2xl border ${
                  deviceDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-base font-semibold truncate">{session.displayName}</p>
                    <p className={`text-xs truncate ${deviceDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      {session.email}
                    </p>
                  </div>
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                </div>
                <div className={`mt-3 pt-3 border-t flex items-center justify-between text-xs ${deviceDark ? 'border-slate-800 text-slate-300' : 'border-slate-200 text-slate-700'}`}>
                  <span>
                    Role: <strong className="capitalize">{session.role}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{session.authMode === 'firebase_google' ? 'Firebase ID Token' : 'API JWT'}</span>
                </div>
              </div>

              {/* Active Bearer Token Preview */}
              <div
                className={`p-3.5 rounded-2xl border space-y-2 ${
                  deviceDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-medium ${deviceDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    Active Bearer Token
                  </span>
                  <button
                    type="button"
                    onClick={copyToken}
                    className="text-xs font-medium text-sky-600 hover:text-sky-500 flex items-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedToken ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <p className={`font-mono text-[11px] truncate ${deviceDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {session.bearerToken}
                </p>
              </div>

              {/* Role Clearance List */}
              <div className="space-y-1.5">
                <p className={`text-xs font-semibold ${deviceDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  Authorized Capabilities
                </p>
                <ul className={`text-xs space-y-1 ${deviceDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  {roleCapabilities[session.role].map((cap) => (
                    <li key={cap} className="flex items-center gap-2">
                      <span className="text-emerald-600">✓</span>
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Interactive API Test Inside Flutter Screen */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleFetchResources}
                  disabled={isBusy}
                  className={`w-full min-h-[44px] rounded-xl text-xs font-semibold transition-colors ${
                    deviceDark
                      ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                      : 'bg-sky-700 hover:bg-sky-800 text-white'
                  }`}
                >
                  GET /api/resources
                </button>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newResourceTitle}
                    onChange={(e) => setNewResourceTitle(e.target.value)}
                    placeholder="New record title"
                    className={`flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border outline-none ${
                      deviceDark
                        ? 'bg-slate-900 border-slate-700 text-slate-100'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={handleCreateResource}
                    disabled={isBusy}
                    title="POST /api/resources (requires developer or admin)"
                    className={`px-3 min-h-[40px] rounded-xl text-xs font-medium border flex items-center gap-1 shrink-0 ${
                      deviceDark
                        ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                        : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>POST</span>
                  </button>
                </div>

                {actionFeedback && (
                  <p
                    className={`text-xs p-2.5 rounded-xl border ${
                      actionFeedback.ok
                        ? deviceDark
                          ? 'bg-emerald-950/60 border-emerald-800 text-emerald-200'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : deviceDark
                          ? 'bg-red-950/60 border-red-800 text-red-200'
                          : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    {actionFeedback.text}
                  </p>
                )}

                {resources.length > 0 && (
                  <div
                    className={`rounded-xl border divide-y ${
                      deviceDark
                        ? 'border-slate-800 divide-slate-800 bg-slate-900/50'
                        : 'border-slate-200 divide-slate-100 bg-slate-50/70'
                    }`}
                  >
                    {resources.map((item) => (
                      <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium truncate">{item.title}</span>
                        <span className={`text-[11px] capitalize shrink-0 ${deviceDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          {item.minRole}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Home Indicator */}
          <div className="py-2 flex justify-center">
            <div className={`w-28 h-1 rounded-full ${deviceDark ? 'bg-slate-700' : 'bg-slate-300'}`} />
          </div>
        </div>
      </div>
    </div>
  );
};
