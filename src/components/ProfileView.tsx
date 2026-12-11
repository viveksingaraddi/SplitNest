import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, QrCode, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { apiFetch } from '../utils/format';
import { extractUpiIdFromQrDataUrl } from '../utils/upi';
import type { WorkspacePayload } from '../types/splitnest';

interface ProfileViewProps {
  token: string;
  workspace: WorkspacePayload;
  onUpdated: (workspace: WorkspacePayload) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  token,
  workspace,
  onUpdated,
}) => {
  const [fullName, setFullName] = useState(workspace.user.fullName);
  const [phoneNumber, setPhoneNumber] = useState(workspace.user.phoneNumber);
  const [upiId, setUpiId] = useState(workspace.user.upiId);
  const [qrPreview, setQrPreview] = useState<string | null>(workspace.user.qrCodeDataUrl);
  const [joinCode, setJoinCode] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setFullName(workspace.user.fullName);
    setPhoneNumber(workspace.user.phoneNumber);
    setUpiId(workspace.user.upiId);
    setQrPreview(workspace.user.qrCodeDataUrl);
  }, [
    workspace.user.fullName,
    workspace.user.phoneNumber,
    workspace.user.upiId,
    workspace.user.qrCodeDataUrl,
  ]);

  const handleQrSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('QR image must be smaller than 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
      if (!dataUrl) return;
      setQrPreview(dataUrl);
      setSaving(true);
      setError(null);
      setMessage(null);
      try {
        let nextUpiId = upiId;
        if (!nextUpiId.trim()) {
          const detected = await extractUpiIdFromQrDataUrl(dataUrl);
          if (detected) {
            nextUpiId = detected;
            setUpiId(detected);
          }
        }
        const ws = await apiFetch<WorkspacePayload>(
          '/api/profile/qr',
          { method: 'PUT', body: JSON.stringify({ qrCodeDataUrl: dataUrl, upiId: nextUpiId }) },
          token
        );
        setMessage('Payment QR code uploaded and visible to room members.');
        onUpdated(ws);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setSaving(false);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemoveQr = async () => {
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const ws = await apiFetch<WorkspacePayload>(
        '/api/profile',
        {
          method: 'PUT',
          body: JSON.stringify({ fullName, phoneNumber, upiId, qrCodeDataUrl: null }),
        },
        token
      );
      setQrPreview(null);
      setMessage('Payment QR code removed. Upload a new QR code anytime.');
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const ws = await apiFetch<WorkspacePayload>(
        '/api/profile',
        {
          method: 'PUT',
          body: JSON.stringify({ fullName, phoneNumber, upiId, qrCodeDataUrl: qrPreview }),
        },
        token
      );
      setMessage('Profile updated.');
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setSaving(true);
    try {
      await apiFetch<{ ok: boolean }>(
        '/api/profile/password',
        {
          method: 'PUT',
          body: JSON.stringify({ currentPassword, newPassword }),
        },
        token
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMessage('Password updated successfully.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSwitchGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const ws = await apiFetch<WorkspacePayload>(
        '/api/groups/join',
        {
          method: 'POST',
          body: JSON.stringify({ inviteCode: joinCode }),
        },
        token
      );
      setJoinCode('');
      setMessage('Joined room successfully.');
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Profile &amp; Payment QR</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Manage your payment QR code, UPI ID for mobile deep-link payments, and account security
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Payment QR Code Card */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <QrCode className="w-4 h-4" />
            <h2>Your Payment QR Code</h2>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Whenever you buy groceries or household items for the room, roommates can scan this QR code or launch any mobile UPI app using your UPI ID.
          </p>

          {qrPreview ? (
            <div className="p-4 border border-slate-200 rounded-xl bg-slate-50 flex flex-col items-center gap-3">
              <img
                src={qrPreview}
                alt="Your uploaded payment QR"
                className="w-48 h-48 object-contain rounded-lg bg-white border border-slate-200 p-2"
              />
              <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Active for room payments</span>
              </div>
            </div>
          ) : (
            <div className="p-8 border border-dashed border-slate-300 rounded-xl bg-slate-50 text-center text-xs text-slate-500">
              No Payment QR uploaded yet. Upload your UPI QR image below so roommates can settle shares with you.
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <label className="flex-1 py-2.5 px-4 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg cursor-pointer flex items-center justify-center gap-2">
              <Upload className="w-3.5 h-3.5" />
              <span>{qrPreview ? 'Replace QR Image' : 'Upload Payment QR Image'}</span>
              <input type="file" accept="image/*" onChange={handleQrSelect} className="hidden" />
            </label>
            {qrPreview && (
              <button
                type="button"
                disabled={saving}
                onClick={handleRemoveQr}
                className="py-2.5 px-3.5 text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-lg flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            )}
          </div>
        </div>

        {/* Account & Room Details */}
        <div className="lg:col-span-7 space-y-6">
          <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">Personal Details</h2>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <ShieldCheck className="w-3.5 h-3.5 text-slate-900" />
                <span>{workspace.user.accountRole === 'ROOM_ADMIN' ? 'Room Admin' : 'Room Member'}</span>
              </span>
            </div>

            {message && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{message}</span>
              </div>
            )}
            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
              <input
                type="email"
                disabled
                value={workspace.user.email}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 bg-slate-50 text-slate-500 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  UPI ID (Enables 1-Tap Mobile App Pay)
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="name@okbank"
                  className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                />
              </div>
            </div>

            <div className="pt-1 flex items-center justify-between gap-4">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm font-semibold bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-lg"
              >
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
              {workspace.group && (
                <span className="text-xs text-slate-500">
                  Active Room: <span className="font-semibold text-slate-700">{workspace.group.groupName}</span>
                </span>
              )}
            </div>
          </form>

          {/* Change Password */}
          <form onSubmit={handleChangePassword} className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <KeyRound className="w-4 h-4" />
              <h2 className="text-base">Update Password</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (6+ chars)"
                className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 rounded-lg"
            >
              Change Password
            </button>
          </form>

          {workspace.user.accountRole === 'ROOM_MEMBER' && (
            <form onSubmit={handleSwitchGroup} className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Join Another Room via Invite Code</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Switch your active room by entering an 8-character code shared by a Room Admin.
                </p>
              </div>
              <div className="flex gap-3">
                <input
                  type="text"
                  required
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="8-character room invite code"
                  className="flex-1 px-3.5 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 rounded-lg whitespace-nowrap"
                >
                  Switch Room
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
