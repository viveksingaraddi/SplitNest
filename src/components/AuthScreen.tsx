import React, { useState } from 'react';
import { Eye, EyeOff, ArrowRight, ShieldCheck, QrCode, Upload, UserCheck, Shield } from 'lucide-react';
import { apiFetch } from '../utils/format';
import type { AccountRole, WorkspacePayload } from '../types/splitnest';

interface AuthScreenProps {
  onAuthenticated: (token: string, workspace: WorkspacePayload) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [accountRole, setAccountRole] = useState<AccountRole>('ROOM_ADMIN');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [upiId, setUpiId] = useState('');
  const [password, setPassword] = useState('');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [qrFileName, setQrFileName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleQrUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('QR code image must be smaller than 2 MB.');
      return;
    }
    setQrFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setQrCodeDataUrl(typeof reader.result === 'string' ? reader.result : null);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { email, password, accountRole }
          : { fullName, email, phoneNumber, upiId, password, accountRole, qrCodeDataUrl };
      const data = await apiFetch<{ token: string; workspace: WorkspacePayload }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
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
            Shared accommodation expense ledger, editable splits with admin verification, and QR-ready settlements.
          </p>
        </div>

        <div className="my-10 space-y-6 max-w-md">
          <h1 className="text-3xl lg:text-4xl font-bold tracking-tight leading-tight text-balance">
            Built for transparent shared living.
          </h1>
          <div className="space-y-4 text-sm text-slate-300 border-t border-slate-800 pt-6">
            <div>
              <div className="font-semibold text-white">1. Room Admin &amp; Member Roles</div>
              <div className="text-slate-400 mt-0.5">
                Room Admins create flats, send member invitations, and verify every split share.
              </div>
            </div>
            <div>
              <div className="font-semibold text-white">2. Member Payment QR Codes</div>
              <div className="text-slate-400 mt-0.5">
                Every member uploads their payment QR so roommates can scan and pay immediately after purchases.
              </div>
            </div>
            <div>
              <div className="font-semibold text-white">3. Editable Splits &amp; Person-Specific Alerts</div>
              <div className="text-slate-400 mt-0.5">
                Customize each member&apos;s share, get admin approval, and track money owed and paid history.
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Role-verified access, scrypt password security, and full financial audit logs</span>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          <div className="mb-5">
            <h2 className="text-xl font-bold text-slate-900">
              {mode === 'login' ? 'Sign in to SplitNest' : 'Create your account'}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Select your role and {mode === 'login' ? 'enter your credentials' : 'register your profile'}
            </p>
          </div>

          {/* Sign In / Register Switch */}
          <div className="flex p-1 bg-slate-100 rounded-lg mb-5">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); }}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(null); }}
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
                  Join room, log bills &amp; pay via QR
                </div>
              </button>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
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
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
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
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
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
        </div>
      </div>
    </div>
  );
};
