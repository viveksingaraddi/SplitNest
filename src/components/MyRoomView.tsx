import React, { useState } from 'react';
import { Copy, Check, MailPlus, UserMinus, Settings, QrCode, X } from 'lucide-react';
import { apiFetch, formatInr } from '../utils/format';
import type { GroupMemberView, WorkspacePayload } from '../types/splitnest';

interface MyRoomViewProps {
  token: string;
  workspace: WorkspacePayload;
  onUpdated: (workspace: WorkspacePayload) => void;
}

export const MyRoomView: React.FC<MyRoomViewProps> = ({ token, workspace, onUpdated }) => {
  const group = workspace.group;
  const isAdmin = workspace.myRole === 'GROUP_ADMIN';

  const [copied, setCopied] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [groupNameEdit, setGroupNameEdit] = useState(group?.groupName || '');
  const [addressEdit, setAddressEdit] = useState(group?.addressLabel || '');
  const [budgetEdit, setBudgetEdit] = useState(String(group?.monthlyBudgetTarget || 0));
  const [qrModalMember, setQrModalMember] = useState<GroupMemberView | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!group) return null;

  const copyInvite = () => {
    navigator.clipboard?.writeText(group.inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const ws = await apiFetch<WorkspacePayload>(
        '/api/groups/invitations',
        {
          method: 'POST',
          body: JSON.stringify({ invitedEmail: inviteEmail, invitedName: inviteName }),
        },
        token
      );
      setInviteEmail('');
      setInviteName('');
      setMessage(`Invitation sent to ${inviteEmail}. When they log in or register with that email, they can accept and access the room.`);
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeInvite = async (invId: number) => {
    setError(null);
    setBusy(true);
    try {
      const ws = await apiFetch<WorkspacePayload>(
        `/api/groups/invitations/${invId}/revoke`,
        { method: 'POST' },
        token
      );
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (userId: number, name: string) => {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const ws = await apiFetch<WorkspacePayload>(
        `/api/groups/members/${userId}/remove`,
        { method: 'POST' },
        token
      );
      setMessage(`${name} removed from active roster. Historical expense records remain intact.`);
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const ws = await apiFetch<WorkspacePayload>(
        '/api/groups/settings',
        {
          method: 'PUT',
          body: JSON.stringify({
            groupName: groupNameEdit,
            addressLabel: addressEdit,
            monthlyBudgetTarget: Number(budgetEdit || 0),
          }),
        },
        token
      );
      setMessage('Room settings updated.');
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{group.groupName}</h1>
          <div className="text-sm text-slate-500 mt-0.5">
            {group.addressLabel || 'Shared Room'} · Your role:{' '}
            <span className="font-semibold text-slate-800">{isAdmin ? 'Room Admin' : 'Room Member'}</span>
          </div>
        </div>

        <div className="flex items-center gap-3 bg-white border border-slate-200 rounded-xl px-4 py-2.5">
          <div>
            <div className="text-[11px] text-slate-500">Room Invite Code</div>
            <div className="text-sm font-mono font-bold tracking-wider text-slate-900">{group.inviteCode}</div>
          </div>
          <button
            type="button"
            onClick={copyInvite}
            className="px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg flex items-center gap-1.5"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {message && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Active Members & QR Status */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-base font-bold text-slate-900 mb-1">Room Members &amp; Payment QR Status</h2>
        <p className="text-xs text-slate-500 mb-4">
          Every member uploads their payment QR code so roommates can settle grocery and shared purchases directly.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="text-left py-2.5 font-semibold">Member</th>
                <th className="text-left py-2.5 font-semibold">Role</th>
                <th className="text-left py-2.5 font-semibold">Payment QR</th>
                <th className="text-right py-2.5 font-semibold">Total Paid</th>
                <th className="text-right py-2.5 font-semibold">Contributions</th>
                <th className="text-left py-2.5 font-semibold pl-4">Status</th>
                {isAdmin && <th className="text-right py-2.5 font-semibold">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {workspace.members.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/70">
                  <td className="py-3">
                    <div className="font-semibold text-slate-900">
                      {m.fullName}
                      {m.userId === workspace.user.id ? ' (You)' : ''}
                    </div>
                    <div className="text-xs text-slate-500">
                      {m.email}
                      {m.upiId ? ` · ${m.upiId}` : ''}
                    </div>
                  </td>
                  <td className="py-3 text-xs font-medium text-slate-700">
                    {m.role === 'GROUP_ADMIN' ? 'Room Admin' : 'Room Member'}
                  </td>
                  <td className="py-3 text-xs">
                    {m.qrCodeDataUrl ? (
                      <button
                        type="button"
                        onClick={() => setQrModalMember(m)}
                        className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>View QR</span>
                      </button>
                    ) : (
                      <span className="text-amber-700 font-medium">Not uploaded</span>
                    )}
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums text-slate-800">
                    {formatInr(m.totalPaid)}
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums text-emerald-700 font-medium">
                    {formatInr(m.totalContributed)}
                  </td>
                  <td className="py-3 pl-4 text-xs">
                    {m.active ? (
                      <span className="text-emerald-700 font-semibold">Active</span>
                    ) : (
                      <span className="text-slate-400">Left ({m.leftAt?.slice(0, 10)})</span>
                    )}
                  </td>
                  {isAdmin && (
                    <td className="py-3 text-right">
                      {m.active && m.userId !== workspace.user.id ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRemoveMember(m.userId, m.fullName)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md border border-red-200"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Room Admin: Send Invitations & Manage Room Settings */}
      {isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <form onSubmit={handleSendInvite} className="space-y-4">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <MailPlus className="w-4 h-4" />
                <h2>Send Invitation to Room Member</h2>
              </div>
              <p className="text-xs text-slate-500">
                Enter your roommate&apos;s email address. When they sign in or register as a Room Member, this invitation appears in their account to unlock the shared room.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Member Email</label>
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="roommate@example.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Member Name (Optional)</label>
                  <input
                    type="text"
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="Roommate name"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg"
              >
                Send Room Invitation
              </button>
            </form>

            {workspace.groupInvitations.length > 0 && (
              <div className="pt-4 border-t border-slate-200 space-y-2">
                <div className="text-xs font-bold text-slate-700">Sent Invitations</div>
                <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                  {workspace.groupInvitations.map((inv) => (
                    <div key={inv.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-semibold text-slate-900">{inv.invitedEmail}</span>
                        <span className="text-slate-500"> · {inv.status}</span>
                      </div>
                      {inv.status === 'PENDING' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRevokeInvite(inv.id)}
                          className="text-red-700 hover:underline font-medium"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <Settings className="w-4 h-4" />
              <h2>Room Settings</h2>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Room Name</label>
              <input
                type="text"
                required
                value={groupNameEdit}
                onChange={(e) => setGroupNameEdit(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Address Label</label>
                <input
                  type="text"
                  value={addressEdit}
                  onChange={(e) => setAddressEdit(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Monthly Target (INR)</label>
                <input
                  type="number"
                  min="0"
                  step="100"
                  value={budgetEdit}
                  onChange={(e) => setBudgetEdit(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 rounded-lg"
            >
              Update Room Settings
            </button>
          </form>
        </div>
      )}

      {qrModalMember && qrModalMember.qrCodeDataUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          onClick={() => setQrModalMember(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl p-6 max-w-sm w-full text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">{qrModalMember.fullName}&apos;s Payment QR</div>
              <button type="button" onClick={() => setQrModalMember(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={qrModalMember.qrCodeDataUrl}
              alt={`${qrModalMember.fullName} QR`}
              className="w-56 h-56 mx-auto object-contain rounded-lg border border-slate-200 p-2"
            />
            {qrModalMember.upiId && (
              <div className="text-xs font-mono text-slate-600">UPI ID: {qrModalMember.upiId}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
