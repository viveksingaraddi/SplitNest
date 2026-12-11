import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  QrCode,
  Upload,
  UserCheck,
  Shield,
  MailCheck,
  KeyRound,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { ApiError, apiFetch } from '../utils/format';
import { extractUpiIdFromQrDataUrl } from '../utils/upi';
import type { AccountRole, WorkspacePayload } from '../types/splitnest';

interface AuthScreenProps {
  onAuthenticated: (token: string, workspace: WorkspacePayload) => void;
  initialResetToken?: string | null;
  initialActivationError?: string | null;
  initialInviteCode?: string;
}

type AuthMode = 'login' | 'register' | 'pending_activation' | 'forgot_password' | 'reset_password';

interface RegisterResponse {
  requiresActivation: boolean;
  email: string;
  emailSent: boolean;
  emailConfigured: boolean;
  missingSecrets?: string[];
  reason?: string | null;
}

interface ResendResponse {
  emailSent?: boolean;
  emailConfigured: boolean;
  missingSecrets?: string[];
  reason?: string | null;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthenticated,
  initialResetToken,
  initialActivationError,
  initialInviteCode,
}) => {
  const [mode, setMode] = useState<AuthMode>(() =>
    initialResetToken ? 'reset_password' : 'login'
  );
  const [accountRole, setAccountRole] = useState<AccountRole>(() =>
    initialInviteCode ? 'ROOM_MEMBER' : 'ROOM_ADMIN'
  );
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [upiId, setUpiId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [qrFileName, setQrFileName] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [pendingEmail, setPendingEmail] = useState('');
  const [emailSent, setEmailSent] = useState(false);
  const [emailConfigured, setEmailConfigured] = useState(true);
  const [missingSecrets, setMissingSecrets] = useState<string[]>([]);
  const [unverifiedLoginEmail, setUnverifiedLoginEmail] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(initialActivationError || null);

  useEffect(() => {
    if (initialResetToken) setMode('reset_password');
  }, [initialResetToken]);

  useEffect(() => {
    if (initialActivationError) setError(initialActivationError);
  }, [initialActivationError]);

  const handleQrUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('QR code image must be smaller than 2 MB.');
      return;
    }
    setQrFileName(file.name);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
      setQrCodeDataUrl(dataUrl);
      if (dataUrl && !upiId.trim()) {
        const detectedUpi = await extractUpiIdFromQrDataUrl(dataUrl);
        if (detectedUpi) setUpiId(detectedUpi);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleLoginOrRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setUnverifiedLoginEmail(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const data = await apiFetch<{ token: string; workspace: WorkspacePayload }>(
          '/api/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ email, password, accountRole }),
          }
        );
        onAuthenticated(data.token, data.workspace);
      } else {
        const res = await apiFetch<RegisterResponse>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            email,
            phoneNumber,
            upiId,
            password,
            accountRole,
            qrCodeDataUrl,
          }),
        });
        setPendingEmail(res.email);
        setEmailSent(res.emailSent);
        setEmailConfigured(res.emailConfigured);
        setMissingSecrets(res.missingSecrets || []);
        if (res.reason && !res.emailSent) {
          setError(res.reason);
        }
        setMode('pending_activation');
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        setUnverifiedLoginEmail(err.email || email.trim());
      }
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleResendActivation = async (targetEmail: string) => {
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const res = await apiFetch<ResendResponse>('/api/auth/resend-activation', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail }),
      });
      setPendingEmail(targetEmail);
      setEmailSent(!!res.emailSent);
      setEmailConfigured(res.emailConfigured);
      setMissingSecrets(res.missingSecrets || []);
      setMode('pending_activation');
      if (res.emailSent) {
        setMessage(`Activation link resent to ${targetEmail}.`);
      } else if (res.reason) {
        setError(res.reason);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const res = await apiFetch<ResendResponse>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setEmailConfigured(res.emailConfigured);
      setMissingSecrets(res.missingSecrets || []);
      if (res.emailConfigured && res.emailSent !== false) {
        setMessage(`If an account exists for ${email.trim().toLowerCase()}, a password reset link has been sent.`);
      } else if (res.reason) {
        setError(res.reason);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; workspace: WorkspacePayload }>(
        '/api/auth/reset-password',
        {
          method: 'POST',
          body: JSON.stringify({ token: initialResetToken, newPassword: password }),
        }
      );
      onAuthenticated(data.token, data.workspace);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      <div className="lg:w-5/12 bg-slate-900 text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="text-2xl font-bold tracking-tight">SplitNest</div>
          <p className="text-slate-400 text-sm mt-2 max-w-sm">
            Shared accommodation expense ledger, editable splits with admin verification, and mobile UPI settlements.
          </p>
        </div>

        <div className="my-10 space-y-6 max-w-md">
          <h1 className="text-3xl lg:text-4xl font-bold tracking-tight leading-tight text-balance">
            Built for transparent shared living.
          </h1>
          <div className="space-y-4 text-sm text-slate-300 border-t border-slate-800 pt-6">
            <div>
              <div className="font-semibold text-white">1. Verified Email Accounts &amp; Roles</div>
              <div className="text-slate-400 mt-0.5">
                Room Admins create rooms, send email invitations, and verify every split share.
              </div>
            </div>
            <div>
              <div className="font-semibold text-white">2. Mobile UPI App &amp; QR Payments</div>
              <div className="text-slate-400 mt-0.5">
                Scan any member&apos;s QR code or launch GPay, PhonePe, Paytm, BHIM, or any UPI app directly.
              </div>
            </div>
            <div>
              <div className="font-semibold text-white">3. Editable Splits &amp; Person-Specific Alerts</div>
              <div className="text-slate-400 mt-0.5">
                Customize each member&apos;s share, get admin approval, and receive instant in-app and email alerts.
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Email-activated accounts, scrypt password security, and full financial audit logs</span>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          {initialInviteCode && (mode === 'login' || mode === 'register') && (
            <div className="mb-4 p-3 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-800">
              Room invite code <span className="font-mono font-bold">{initialInviteCode}</span> detected. Sign in or register as a <span className="font-semibold">Room Member</span> to join.
            </div>
          )}

          {mode === 'pending_activation' ? (
            <div className="space-y-5">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-slate-100 text-slate-900">
                  <MailCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Activate Your Account</h2>
                  <p className="text-xs text-slate-500">{pendingEmail}</p>
                </div>
              </div>

              {emailSent ? (
                <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 leading-relaxed">
                  We sent an activation email to <span className="font-semibold">{pendingEmail}</span>. Click the <span className="font-semibold">Activate SplitNest Account</span> button in your inbox to verify and sign in.
                </div>
              ) : (
                <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2 leading-relaxed">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>Email Delivery Waiting for SMTP Credentials</span>
                  </div>
                  <p>
                    Your account was created, but the activation email could not be sent yet because server email secrets are not configured.
                  </p>
                  {missingSecrets.length > 0 && (
                    <div className="font-mono text-[11px] bg-white/80 border border-amber-200 rounded p-2 text-amber-900">
                      Missing secrets: {missingSecrets.join(', ')}
                    </div>
                  )}
                  <p>
                    Add those credentials in AI Studio Secrets, then click <span className="font-semibold">Resend Activation Email</span> below.
                  </p>
                </div>
              )}

              {message && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  {message}
                </div>
              )}
              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleResendActivation(pendingEmail)}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>{loading ? 'Sending...' : 'Resend Activation Email'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setMessage(null);
                  }}
                  className="w-full py-2 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Back to Sign In
                </button>
              </div>
            </div>
          ) : mode === 'forgot_password' ? (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-5 h-5 text-slate-900" />
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Reset Your Password</h2>
                  <p className="text-xs text-slate-500">Enter your email to receive a password reset link</p>
                </div>
              </div>

              {!emailConfigured && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950">
                  SMTP secrets required ({missingSecrets.join(', ')}) to send reset emails.
                </div>
              )}
              {message && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  {message}
                </div>
              )}
              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg"
              >
                {loading ? 'Sending Reset Link...' : 'Send Password Reset Email'}
              </button>
              <button
                type="button"
                onClick={() => { setMode('login'); setError(null); setMessage(null); }}
                className="w-full py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Back to Sign In
              </button>
            </form>
          ) : mode === 'reset_password' ? (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Choose a New Password</h2>
                <p className="text-xs text-slate-500 mt-0.5">Minimum 6 characters</p>
              </div>
              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">New Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Confirm Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg"
              >
                {loading ? 'Updating Password...' : 'Update Password & Sign In'}
              </button>
            </form>
          ) : (
            <>
              <div className="mb-5">
                <h2 className="text-xl font-bold text-slate-900">
                  {mode === 'login' ? 'Sign in to SplitNest' : 'Create your account'}
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Select your role and {mode === 'login' ? 'enter your credentials' : 'register to verify via email'}
                </p>
              </div>

              {/* Sign In / Register Switch */}
              <div className="flex p-1 bg-slate-100 rounded-lg mb-5">
                <button
                  type="button"
                  onClick={() => { setMode('login'); setError(null); setMessage(null); }}
                  className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('register'); setError(null); setMessage(null); }}
                  className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {/* Two Explicit Roles: Room Admin & Room Member */}
              <div className="mb-5">
                <div className="text-xs font-semibold text-slate-700 mb-2">Select Role</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => { setAccountRole('ROOM_ADMIN'); setError(null); }}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      accountRole === 'ROOM_ADMIN'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Shield className="w-3.5 h-3.5 shrink-0" />
                      <span>Room Admin</span>
                    </div>
                    <div className={`text-[11px] mt-1 ${accountRole === 'ROOM_ADMIN' ? 'text-slate-300' : 'text-slate-500'}`}>
                      Create room, invite &amp; verify shares
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setAccountRole('ROOM_MEMBER'); setError(null); }}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      accountRole === 'ROOM_MEMBER'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <UserCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Room Member</span>
                    </div>
                    <div className={`text-[11px] mt-1 ${accountRole === 'ROOM_MEMBER' ? 'text-slate-300' : 'text-slate-500'}`}>
                      Join room, log bills &amp; pay via UPI
                    </div>
                  </button>
                </div>
              </div>

              {error && (
                <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 space-y-2">
                  <div>{error}</div>
                  {unverifiedLoginEmail && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleResendActivation(unverifiedLoginEmail)}
                      className="font-semibold text-red-900 underline underline-offset-2"
                    >
                      Resend activation email to {unverifiedLoginEmail}
                    </button>
                  )}
                </div>
              )}

              <form onSubmit={handleLoginOrRegister} className="space-y-4">
                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                {mode === 'register' && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Phone</label>
                        <input
                          type="text"
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          placeholder="+91-..."
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">UPI ID</label>
                        <input
                          type="text"
                          value={upiId}
                          onChange={(e) => setUpiId(e.target.value)}
                          placeholder="name@okbank"
                          className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Payment QR Code (Recommended)
                      </label>
                      <label className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-slate-600 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                        <span className="flex items-center gap-2 truncate">
                          <QrCode className="w-4 h-4 text-slate-500 shrink-0" />
                          <span className="truncate">{qrFileName || 'Upload your UPI / Payment QR image'}</span>
                        </span>
                        <Upload className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <input type="file" accept="image/*" onChange={handleQrUpload} className="hidden" />
                      </label>
                    </div>
                  </>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700">Password</label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => { setMode('forgot_password'); setError(null); setMessage(null); }}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full px-3.5 py-2.5 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label="Toggle password visibility"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  <span>
                    {loading
                      ? 'Processing...'
                      : mode === 'login'
                      ? `Sign In as ${accountRole === 'ROOM_ADMIN' ? 'Room Admin' : 'Room Member'}`
                      : `Register as ${accountRole === 'ROOM_ADMIN' ? 'Room Admin' : 'Room Member'}`}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
