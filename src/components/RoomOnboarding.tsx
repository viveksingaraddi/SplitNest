import React, { useState } from 'react';
import { Home, UserPlus, LogOut, MailCheck, QrCode, Upload, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../utils/format';
import { extractUpiIdFromQrDataUrl } from '../utils/upi';
import type { WorkspacePayload } from '../types/splitnest';

interface RoomOnboardingProps {
  token: string;
  workspace: WorkspacePayload;
  initialInviteCode?: string;
  activationNotice?: string | null;
  onDismissNotice?: () => void;
  onUpdated: (workspace: WorkspacePayload) => void;
  onLogout: () => void;
}

export const RoomOnboarding: React.FC<RoomOnboardingProps> = ({
  token,
  workspace,
  initialInviteCode,
  activationNotice,
  onDismissNotice,
  onUpdated,
  onLogout,
}) => {
  const isAdmin = workspace.user.accountRole === 'ROOM_ADMIN';
  const [groupName, setGroupName] = useState('');
  const [addressLabel, setAddressLabel] = useState('');
  const [monthlyBudgetTarget, setMonthlyBudgetTarget] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInviteCode || '');
  const [upiId, setUpiId] = useState(workspace.user.upiId || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qrSuccess, setQrSuccess] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const ws = await apiFetch<WorkspacePayload>(
        '/api/groups',
        {
          method: 'POST',
          body: JSON.stringify({
            groupName,
            addressLabel,
            monthlyBudgetTarget: Number(monthlyBudgetTarget || 0),
          }),
        },
        token
      );
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptInvite = async (invitationId: number) => {
    setError(null);
    setLoading(true);
    try {
      const ws = await apiFetch<WorkspacePayload>(
        `/api/groups/invitations/${invitationId}/accept`,
        { method: 'POST' },
        token
      );
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const ws = await apiFetch<WorkspacePayload>(
        '/api/groups/join',
        {
          method: 'POST',
          body: JSON.stringify({ inviteCode }),
        },
        token
      );
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleQrFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('QR image must be under 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
      if (!dataUrl) return;
      setLoading(true);
      try {
        let detectedUpi = upiId;
        if (!detectedUpi.trim()) {
          const found = await extractUpiIdFromQrDataUrl(dataUrl);
          if (found) {
            detectedUpi = found;
            setUpiId(found);
          }
        }
        const ws = await apiFetch<WorkspacePayload>(
          '/api/profile/qr',
          {
            method: 'PUT',
            body: JSON.stringify({ qrCodeDataUrl: dataUrl, upiId: detectedUpi }),
          },
          token
        );
        setQrSuccess('Payment QR code uploaded.');
        onUpdated(ws);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="min-h-screen bg-slate-50 p-6 lg:p-12">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200">
          <div>
            <div className="text-lg font-bold text-slate-900">SplitNest</div>
            <div className="text-sm text-slate-500">
              {workspace.user.fullName} · {isAdmin ? 'Room Admin' : 'Room Member'} ({workspace.user.email})
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>

        {activationNotice && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{activationNotice}</span>
            </div>
            {onDismissNotice && (
              <button type="button" onClick={onDismissNotice} className="text-xs font-semibold text-emerald-700 hover:underline">
                Dismiss
              </button>
            )}
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}
        {qrSuccess && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{qrSuccess}</span>
          </div>
        )}

        {/* QR Upload Prompt if not uploaded yet */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-slate-100 rounded-lg shrink-0">
              <QrCode className="w-5 h-5 text-slate-800" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {workspace.user.qrCodeDataUrl ? 'Payment QR Code Ready' : 'Upload Your Payment QR Code'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Required so roommates can scan and pay you whenever you buy groceries or shared household supplies.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <input
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="Optional UPI ID"
              className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg w-36"
            />
            <label className="px-3.5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>{workspace.user.qrCodeDataUrl ? 'Replace QR' : 'Upload QR'}</span>
              <input type="file" accept="image/*" onChange={handleQrFile} className="hidden" />
            </label>
          </div>
        </div>

        {isAdmin ? (
          <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
              <Home className="w-4 h-4" />
              <h2>Create Your Shared Room</h2>
            </div>
            <p className="text-xs text-slate-500">
              As Room Admin, create your room first. You will receive an invite code and can send direct email invitations to your room members.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Room / Flat Name</label>
                <input
                  type="text"
                  required
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="e.g. Room 204 Green View"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Address / Locality</label>
                <input
                  type="text"
                  value={addressLabel}
                  onChange={(e) => setAddressLabel(e.target.value)}
                  placeholder="City / Hostel / Block"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Monthly Budget Target (INR)</label>
                <input
                  type="number"
                  min="0"
                  step="100"
                  value={monthlyBudgetTarget}
                  onChange={(e) => setMonthlyBudgetTarget(e.target.value)}
                  placeholder="25000"
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="py-2.5 px-5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {loading ? 'Creating Room...' : 'Create Room & Open Dashboard'}
            </button>
          </form>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-slate-900 font-bold">
                <MailCheck className="w-4 h-4" />
                <h2>Pending Room Invitations</h2>
              </div>
              {workspace.pendingInvitations.length === 0 ? (
                <p className="text-xs text-slate-500 leading-relaxed">
                  No invitations found yet for <span className="font-semibold text-slate-800">{workspace.user.email}</span>.
                  Ask your Room Admin to send an invitation to your email address, or enter the room&apos;s invite code on the right.
                </p>
              ) : (
                <div className="space-y-3">
                  {workspace.pendingInvitations.map((inv) => (
                    <div key={inv.id} className="p-4 border border-slate-200 rounded-lg space-y-2.5">
                      <div>
                        <div className="text-sm font-bold text-slate-900">{inv.groupName}</div>
                        <div className="text-xs text-slate-500">
                          Invited by {inv.invitedByName}
                          {inv.addressLabel ? ` · ${inv.addressLabel}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => handleAcceptInvite(inv.id)}
                        className="w-full py-2 px-4 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg"
                      >
                        Accept Invitation &amp; Enter Room
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleJoinByCode} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-slate-900 font-bold">
                  <UserPlus className="w-4 h-4" />
                  <h2>Join with Invitation Code</h2>
                </div>
                <p className="text-xs text-slate-500">
                  If your Room Admin gave you an 8-character room code directly, enter it below to access the shared dashboard.
                </p>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Room Invite Code</label>
                  <input
                    type="text"
                    required
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    placeholder="Enter 8-character code"
                    className="w-full px-3.5 py-2.5 text-sm font-mono uppercase tracking-wider border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 text-sm font-semibold rounded-lg"
              >
                Join Room
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
