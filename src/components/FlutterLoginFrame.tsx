import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Terminal,
  User,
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

type MobileHomeTab = 'home' | 'api' | 'security';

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
  const [confirmPassword, setConfirmPassword] = useState('');
  const [requestedRole, setRequestedRole] = useState<'viewer' | 'developer'>('developer');
  const [obscurePassword, setObscurePassword] = useState(true);
  const [obscureConfirmPassword, setObscureConfirmPassword] = useState(true);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [mobileTab, setMobileTab] = useState<MobileHomeTab>('home');
  const [resources, setResources] = useState<ApiResourceItem[]>([]);
  const [actionFeedback, setActionFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [newResourceTitle, setNewResourceTitle] = useState('Mobile Telemetry Sync');
  const [copiedToken, setCopiedToken] = useState(false);

  const initials = useMemo(() => {
    if (!session?.displayName) return 'DG';
    return session.displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('');
  }, [session?.displayName]);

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
    if (isRegisterMode && password !== confirmPassword) {
      setValidationError('Passwords do not match.');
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
        text: `200 OK · Loaded ${items.length} authorized records.`,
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

  const roleCapabilities: Record<UserRole, { title: string; detail: string }[]> = {
    viewer: [
      { title: 'Session Verification', detail: 'Validate JWT & ID token claims' },
      { title: 'Read Viewer Resources', detail: 'GET /api/resources permitted' },
      { title: 'Personal Audit Trail', detail: 'Append own Firestore auth logs' },
    ],
    developer: [
      { title: 'Session Verification', detail: 'Validate JWT & ID token claims' },
      { title: 'Read & Write Resources', detail: 'GET & POST /api/resources permitted' },
      { title: 'Personal Audit Trail', detail: 'Append own Firestore auth logs' },
    ],
    admin: [
      { title: 'Full API Clearance', detail: 'All protected GET & POST routes' },
      { title: 'Firestore RBAC Control', detail: 'Assign user roles & admin access' },
      { title: 'Policy Governance', detail: 'Enable or restrict API endpoints' },
    ],
  };

  const passwordMeetsMin = password.length >= 8;
  const passwordsMatch = confirmPassword.length > 0 && confirmPassword === password;

  return (
    <div className="flex flex-col items-center">
      {/* Device Controls Bar above the frame */}
      <div className="w-full max-w-[392px] flex items-center justify-between gap-2 mb-3.5">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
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
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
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
          className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          {deviceDark ? 'Material Light' : 'Material Dark'}
        </button>
      </div>

      {/* Sculpted Smartphone Chassis */}
      <div className="w-full max-w-[392px] rounded-[42px] bg-slate-900 p-3 shadow-2xl shadow-slate-900/20 border border-slate-800 ring-1 ring-white/10">
        <div
          className={`rounded-[32px] overflow-hidden min-h-[670px] flex flex-col transition-colors ${
            deviceDark ? 'bg-[#0B1120] text-slate-100' : 'bg-[#F8FAFC] text-slate-900'
          }`}
        >
          {/* Mobile OS Status Bar */}
          <div
            className={`px-6 pt-3.5 pb-2 flex items-center justify-between text-[11px] font-semibold tabular-nums ${
              deviceDark ? 'text-slate-300' : 'text-slate-700'
            }`}
          >
            <span>9:41</span>
            <div className="w-24 h-5 rounded-full bg-slate-950 border border-slate-800/80 flex items-center justify-end pr-2">
              <div className="w-2 h-2 rounded-full bg-slate-800" />
            </div>
            <span className="flex items-center gap-1.5">
              <Smartphone className="w-3 h-3" />
              <span>5G</span>
            </span>
          </div>

          {/* Screen Content */}
          {!session ? (
            <div className="flex-1 flex flex-col justify-between px-5 pb-4 pt-2">
              <div className="space-y-4">
                {/* Brand & Architectural Header */}
                <div
                  className={`rounded-2xl p-4 border relative overflow-hidden ${
                    deviceDark
                      ? 'bg-gradient-to-br from-slate-900 via-slate-900 to-[#0C2540] border-slate-800'
                      : 'bg-gradient-to-br from-white via-slate-50 to-sky-50/80 border-slate-200/90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          deviceDark
                            ? 'bg-sky-500/15 border border-sky-400/25'
                            : 'bg-[#02569B] shadow-sm shadow-sky-900/20'
                        }`}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          className={`w-5 h-5 ${deviceDark ? 'text-sky-400' : 'text-white'}`}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M13 2L4 14h7l-1 8 10-12h-7l0-8z" />
                        </svg>
                      </div>
                      <div>
                        <h2 className="font-display text-lg font-bold tracking-tight leading-tight">
                          {isRegisterMode ? 'Sign Up' : 'Log In'}
                        </h2>
                        <p
                          className={`text-[11px] mt-0.5 ${
                            deviceDark ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          DartGate · Flutter Auth &amp; API
                        </p>
                      </div>
                    </div>
                    <Lock
                      className={`w-4 h-4 shrink-0 ${
                        deviceDark ? 'text-sky-400/80' : 'text-[#02569B]/70'
                      }`}
                    />
                  </div>
                  <p
                    className={`text-xs mt-3 leading-relaxed ${
                      deviceDark ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    Log in via the Express JWT API or authenticate with Google and Cloud Firestore.
                  </p>
                </div>

                {/* Material 3 Segmented Switch */}
                <div
                  className={`grid grid-cols-2 p-1 rounded-xl border ${
                    deviceDark
                      ? 'bg-slate-900 border-slate-800'
                      : 'bg-slate-200/70 border-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setIsRegisterMode(false);
                      setValidationError(null);
                    }}
                    className={`py-2.5 text-xs font-semibold rounded-lg transition-all ${
                      !isRegisterMode
                        ? deviceDark
                          ? 'bg-[#0284C7] text-white shadow-sm'
                          : 'bg-white text-slate-900 shadow-sm'
                        : deviceDark
                          ? 'text-slate-400 hover:text-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Log In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsRegisterMode(true);
                      setValidationError(null);
                    }}
                    className={`py-2.5 text-xs font-semibold rounded-lg transition-all ${
                      isRegisterMode
                        ? deviceDark
                          ? 'bg-[#0284C7] text-white shadow-sm'
                          : 'bg-white text-slate-900 shadow-sm'
                        : deviceDark
                          ? 'text-slate-400 hover:text-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sign Up
                  </button>
                </div>

                {/* Auth Form Card */}
                <form
                  onSubmit={handleSubmit}
                  className={`rounded-2xl p-4 border space-y-3 ${
                    deviceDark ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-slate-200/90 shadow-xs'
                  }`}
                >
                  {isRegisterMode && (
                    <div>
                      <label
                        className={`block text-[11px] font-semibold mb-1.5 ${
                          deviceDark ? 'text-slate-300' : 'text-slate-700'
                        }`}
                      >
                        Display Name
                      </label>
                      <div className="relative">
                        <User
                          className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${
                            deviceDark ? 'text-slate-500' : 'text-slate-400'
                          }`}
                        />
                        <input
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Alex Rivera"
                          className={`w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border outline-none transition-all ${
                            deviceDark
                              ? 'bg-slate-950 border-slate-700 text-slate-100 focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20'
                              : 'bg-slate-50/70 border-slate-200 text-slate-900 focus:bg-white focus:border-[#02569B] focus:ring-2 focus:ring-[#02569B]/15'
                          }`}
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      className={`block text-[11px] font-semibold mb-1.5 ${
                        deviceDark ? 'text-slate-300' : 'text-slate-700'
                      }`}
                    >
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail
                        className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${
                          deviceDark ? 'text-slate-500' : 'text-slate-400'
                        }`}
                      />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="developer@company.com"
                        className={`w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border outline-none transition-all ${
                          deviceDark
                            ? 'bg-slate-950 border-slate-700 text-slate-100 focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20'
                            : 'bg-slate-50/70 border-slate-200 text-slate-900 focus:bg-white focus:border-[#02569B] focus:ring-2 focus:ring-[#02569B]/15'
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        className={`block text-[11px] font-semibold ${
                          deviceDark ? 'text-slate-300' : 'text-slate-700'
                        }`}
                      >
                        Password
                      </label>
                      {password.length > 0 && (
                        <span
                          className={`text-[11px] font-medium ${
                            passwordMeetsMin
                              ? deviceDark
                                ? 'text-emerald-400'
                                : 'text-emerald-700'
                              : deviceDark
                                ? 'text-amber-400'
                                : 'text-amber-700'
                          }`}
                        >
                          {passwordMeetsMin ? '8+ chars ready' : `${password.length}/8 chars`}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <Lock
                        className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${
                          deviceDark ? 'text-slate-500' : 'text-slate-400'
                        }`}
                      />
                      <input
                        type={obscurePassword ? 'password' : 'text'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 8 characters"
                        className={`w-full pl-10 pr-10 py-2.5 text-sm rounded-xl border outline-none transition-all ${
                          deviceDark
                            ? 'bg-slate-950 border-slate-700 text-slate-100 focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20'
                            : 'bg-slate-50/70 border-slate-200 text-slate-900 focus:bg-white focus:border-[#02569B] focus:ring-2 focus:ring-[#02569B]/15'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setObscurePassword((prev) => !prev)}
                        aria-label={obscurePassword ? 'Show password' : 'Hide password'}
                        className={`absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg ${
                          deviceDark
                            ? 'text-slate-400 hover:text-slate-200'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {obscurePassword ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {isRegisterMode && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          className={`block text-[11px] font-semibold ${
                            deviceDark ? 'text-slate-300' : 'text-slate-700'
                          }`}
                        >
                          Confirm Password
                        </label>
                        {confirmPassword.length > 0 && (
                          <span
                            className={`text-[11px] font-medium ${
                              passwordsMatch
                                ? deviceDark
                                  ? 'text-emerald-400'
                                  : 'text-emerald-700'
                                : deviceDark
                                  ? 'text-red-400'
                                  : 'text-red-600'
                            }`}
                          >
                            {passwordsMatch ? 'Matched' : 'Does not match'}
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <ShieldCheck
                          className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${
                            deviceDark ? 'text-slate-500' : 'text-slate-400'
                          }`}
                        />
                        <input
                          type={obscureConfirmPassword ? 'password' : 'text'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter 8+ character password"
                          className={`w-full pl-10 pr-10 py-2.5 text-sm rounded-xl border outline-none transition-all ${
                            confirmPassword.length > 0 && confirmPassword !== password
                              ? deviceDark
                                ? 'bg-slate-950 border-red-500 text-slate-100'
                                : 'bg-red-50/40 border-red-500 text-slate-900'
                              : deviceDark
                                ? 'bg-slate-950 border-slate-700 text-slate-100 focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20'
                                : 'bg-slate-50/70 border-slate-200 text-slate-900 focus:bg-white focus:border-[#02569B] focus:ring-2 focus:ring-[#02569B]/15'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setObscureConfirmPassword((prev) => !prev)}
                          aria-label={
                            obscureConfirmPassword ? 'Show confirm password' : 'Hide confirm password'
                          }
                          className={`absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg ${
                            deviceDark
                              ? 'text-slate-400 hover:text-slate-200'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {obscureConfirmPassword ? (
                            <Eye className="w-4 h-4" />
                          ) : (
                            <EyeOff className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {isRegisterMode && (
                    <div>
                      <label
                        className={`block text-[11px] font-semibold mb-1.5 ${
                          deviceDark ? 'text-slate-300' : 'text-slate-700'
                        }`}
                      >
                        Requested API Role
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(['viewer', 'developer'] as const).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setRequestedRole(r)}
                            className={`py-2 px-3 text-xs font-semibold rounded-xl border transition-colors capitalize ${
                              requestedRole === r
                                ? deviceDark
                                  ? 'bg-sky-500/15 border-sky-400 text-sky-200'
                                  : 'bg-sky-50 border-[#02569B] text-[#02569B]'
                                : deviceDark
                                  ? 'bg-slate-950 border-slate-700 text-slate-400'
                                  : 'bg-slate-50 border-slate-200 text-slate-600'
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
                    className={`w-full min-h-[48px] rounded-xl text-sm font-semibold transition-all active:scale-[0.985] flex items-center justify-center gap-2 ${
                      deviceDark
                        ? 'bg-sky-400 hover:bg-sky-300 text-slate-950 disabled:opacity-50'
                        : 'bg-[#02569B] hover:bg-[#01467F] text-white shadow-md shadow-sky-900/15 disabled:opacity-50'
                    }`}
                  >
                    {isBusy ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <KeyRound className="w-4 h-4" />
                    )}
                    <span>{isRegisterMode ? 'Sign Up via API' : 'Log In via API'}</span>
                    {!isBusy && <ArrowRight className="w-4 h-4 opacity-80" />}
                  </button>
                </form>

                {/* Google OAuth Divider & Button */}
                <div className="flex items-center gap-3 px-1">
                  <div className={`h-px flex-1 ${deviceDark ? 'bg-slate-800' : 'bg-slate-200'}`} />
                  <span className={`text-[11px] font-medium ${deviceDark ? 'text-slate-500' : 'text-slate-400'}`}>
                    or continue with
                  </span>
                  <div className={`h-px flex-1 ${deviceDark ? 'bg-slate-800' : 'bg-slate-200'}`} />
                </div>

                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  disabled={isBusy}
                  className={`w-full min-h-[48px] rounded-xl text-sm font-semibold border transition-all active:scale-[0.985] flex items-center justify-center gap-2.5 ${
                    deviceDark
                      ? 'bg-slate-900 border-slate-700 text-slate-100 hover:bg-slate-800'
                      : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50 shadow-xs'
                  }`}
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                    />
                  </svg>
                  <span>Continue with Google (Firebase)</span>
                </button>
              </div>

              <p
                className={`text-[11px] text-center pt-4 ${
                  deviceDark ? 'text-slate-500' : 'text-slate-400'
                }`}
              >
                FlutterSecureStorage · Bearer Token Auth
              </p>
            </div>
          ) : (
            /* Authorized Flutter App Homepage */
            <div className="flex-1 flex flex-col justify-between overflow-hidden">
              {/* Top AppBar */}
              <div
                className={`px-5 py-3 border-b flex items-center justify-between ${
                  deviceDark ? 'border-slate-800 bg-slate-900/60' : 'border-slate-200/80 bg-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                      deviceDark ? 'bg-sky-500/20 text-sky-300' : 'bg-[#02569B] text-white'
                    }`}
                  >
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold tracking-tight truncate">
                      {session.displayName}
                    </p>
                    <p
                      className={`text-[11px] truncate ${
                        deviceDark ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      {session.role} · {session.authMode === 'firebase_google' ? 'Firebase' : 'API JWT'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  disabled={isBusy}
                  title="Sign Out"
                  className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border transition-colors ${
                    deviceDark
                      ? 'border-slate-800 hover:bg-slate-800 text-slate-300'
                      : 'border-slate-200 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Mobile Body */}
              <div className="flex-1 p-4 overflow-y-auto space-y-4">
                {mobileTab === 'home' && (
                  <>
                    {/* Hero Account Card */}
                    <div
                      className={`rounded-2xl p-4 text-white relative overflow-hidden ${
                        deviceDark
                          ? 'bg-gradient-to-br from-[#0B3B66] to-slate-900 border border-sky-500/20'
                          : 'bg-gradient-to-br from-[#02569B] to-[#0B355E] shadow-md shadow-sky-950/15'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] text-sky-100/80 font-medium">
                            Verified Session Active
                          </p>
                          <p className="font-display text-lg font-bold tracking-tight mt-0.5 truncate">
                            {session.displayName}
                          </p>
                          <p className="text-xs text-sky-100/90 truncate">{session.email}</p>
                        </div>
                        <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0" />
                      </div>

                      <div className="mt-4 pt-3 border-t border-white/15 grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <p className="text-[10px] text-sky-100/70">RBAC Clearance</p>
                          <p className="font-semibold capitalize mt-0.5">{session.role}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-sky-100/70">Token Expiry</p>
                          <p className="font-mono tabular-nums font-medium mt-0.5">
                            {new Date(session.expiresAt * 1000).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Quick Action Row */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setMobileTab('api')}
                        className={`p-3 rounded-2xl border text-left transition-colors ${
                          deviceDark
                            ? 'bg-slate-900 border-slate-800 hover:bg-slate-800'
                            : 'bg-white border-slate-200 hover:bg-slate-50 shadow-xs'
                        }`}
                      >
                        <Terminal
                          className={`w-4 h-4 mb-2 ${
                            deviceDark ? 'text-sky-400' : 'text-[#02569B]'
                          }`}
                        />
                        <p className="text-xs font-semibold">Test API Routes</p>
                        <p
                          className={`text-[11px] mt-0.5 ${
                            deviceDark ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          Run GET &amp; POST calls
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setMobileTab('security')}
                        className={`p-3 rounded-2xl border text-left transition-colors ${
                          deviceDark
                            ? 'bg-slate-900 border-slate-800 hover:bg-slate-800'
                            : 'bg-white border-slate-200 hover:bg-slate-50 shadow-xs'
                        }`}
                      >
                        <Database
                          className={`w-4 h-4 mb-2 ${
                            deviceDark ? 'text-sky-400' : 'text-[#02569B]'
                          }`}
                        />
                        <p className="text-xs font-semibold">Bearer &amp; Auth</p>
                        <p
                          className={`text-[11px] mt-0.5 ${
                            deviceDark ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          Inspect active token
                        </p>
                      </button>
                    </div>

                    {/* Authorized Capabilities List */}
                    <div
                      className={`rounded-2xl border divide-y ${
                        deviceDark
                          ? 'bg-slate-900/70 border-slate-800 divide-slate-800'
                          : 'bg-white border-slate-200 divide-slate-100 shadow-xs'
                      }`}
                    >
                      <div className="px-4 py-2.5 flex items-center justify-between">
                        <span className="text-xs font-semibold">Authorized Permissions</span>
                        <span
                          className={`text-[11px] capitalize ${
                            deviceDark ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          {session.role}
                        </span>
                      </div>
                      {roleCapabilities[session.role].map((cap) => (
                        <div key={cap.title} className="px-4 py-3 flex items-start gap-3">
                          <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="text-xs font-medium">{cap.title}</p>
                            <p
                              className={`text-[11px] ${
                                deviceDark ? 'text-slate-400' : 'text-slate-500'
                              }`}
                            >
                              {cap.detail}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {mobileTab === 'api' && (
                  <div className="space-y-3">
                    <div
                      className={`rounded-2xl p-4 border space-y-3 ${
                        deviceDark
                          ? 'bg-slate-900 border-slate-800'
                          : 'bg-white border-slate-200 shadow-xs'
                      }`}
                    >
                      <div>
                        <p className="text-xs font-semibold">Protected API Client</p>
                        <p
                          className={`text-[11px] mt-0.5 ${
                            deviceDark ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          Sends your Bearer token automatically in the Authorization header.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={handleFetchResources}
                        disabled={isBusy}
                        className={`w-full min-h-[44px] rounded-xl text-xs font-semibold transition-colors ${
                          deviceDark
                            ? 'bg-sky-400 hover:bg-sky-300 text-slate-950'
                            : 'bg-[#02569B] hover:bg-[#01467F] text-white'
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
                          className={`flex-1 min-w-0 px-3 py-2.5 text-xs rounded-xl border outline-none ${
                            deviceDark
                              ? 'bg-slate-950 border-slate-700 text-slate-100'
                              : 'bg-slate-50 border-slate-200 text-slate-900'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={handleCreateResource}
                          disabled={isBusy}
                          title="POST /api/resources (requires developer or admin)"
                          className={`px-3.5 min-h-[42px] rounded-xl text-xs font-semibold border flex items-center gap-1 shrink-0 ${
                            deviceDark
                              ? 'bg-slate-950 border-slate-700 text-slate-200 hover:bg-slate-800'
                              : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>POST</span>
                        </button>
                      </div>
                    </div>

                    {actionFeedback && (
                      <p
                        className={`text-xs p-3 rounded-xl border ${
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
                        className={`rounded-2xl border divide-y ${
                          deviceDark
                            ? 'border-slate-800 divide-slate-800 bg-slate-900'
                            : 'border-slate-200 divide-slate-100 bg-white shadow-xs'
                        }`}
                      >
                        {resources.map((item) => (
                          <div
                            key={item.id}
                            className="px-4 py-3 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-medium truncate">{item.title}</p>
                              <p
                                className={`text-[11px] ${
                                  deviceDark ? 'text-slate-400' : 'text-slate-500'
                                }`}
                              >
                                {item.category}
                              </p>
                            </div>
                            <span
                              className={`text-[11px] capitalize font-medium shrink-0 ${
                                deviceDark ? 'text-sky-300' : 'text-[#02569B]'
                              }`}
                            >
                              {item.minRole}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {mobileTab === 'security' && (
                  <div className="space-y-3">
                    <div
                      className={`p-4 rounded-2xl border space-y-2.5 ${
                        deviceDark
                          ? 'bg-slate-900 border-slate-800'
                          : 'bg-white border-slate-200 shadow-xs'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">Active Bearer Token</span>
                        <button
                          type="button"
                          onClick={copyToken}
                          className="text-xs font-semibold text-sky-600 hover:text-sky-500 flex items-center gap-1"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>{copiedToken ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                      <p
                        className={`font-mono text-[11px] break-all p-2.5 rounded-xl border ${
                          deviceDark
                            ? 'bg-slate-950 border-slate-800 text-slate-400'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        {session.bearerToken}
                      </p>
                    </div>

                    <div
                      className={`p-4 rounded-2xl border space-y-2 text-xs ${
                        deviceDark
                          ? 'bg-slate-900 border-slate-800'
                          : 'bg-white border-slate-200 shadow-xs'
                      }`}
                    >
                      <p className="font-semibold">Session Metadata</p>
                      <div className="flex justify-between gap-2">
                        <span className={deviceDark ? 'text-slate-400' : 'text-slate-500'}>UID</span>
                        <span className="font-mono truncate max-w-[180px]">{session.uid}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className={deviceDark ? 'text-slate-400' : 'text-slate-500'}>
                          Platform
                        </span>
                        <span className="font-mono">{session.platform}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className={deviceDark ? 'text-slate-400' : 'text-slate-500'}>
                          Verified Email
                        </span>
                        <span>{session.emailVerified ? 'Yes' : 'No'}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Material 3 Bottom NavigationBar */}
              <div
                className={`border-t grid grid-cols-3 px-2 py-1.5 ${
                  deviceDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200'
                }`}
              >
                {(
                  [
                    { id: 'home', label: 'Home', Icon: Home },
                    { id: 'api', label: 'API', Icon: Terminal },
                    { id: 'security', label: 'Token', Icon: ShieldCheck },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = mobileTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMobileTab(id)}
                      className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-colors ${
                        active
                          ? deviceDark
                            ? 'text-sky-300 bg-sky-500/10'
                            : 'text-[#02569B] bg-sky-50'
                          : deviceDark
                            ? 'text-slate-400 hover:text-slate-200'
                            : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Home Indicator */}
          <div className="py-2 flex justify-center">
            <div
              className={`w-28 h-1 rounded-full ${deviceDark ? 'bg-slate-700' : 'bg-slate-300'}`}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
