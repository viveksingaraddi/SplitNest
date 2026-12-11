import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, ArrowRight, QrCode, Smartphone, AlertTriangle } from 'lucide-react';
import { apiFetch, formatInr } from '../utils/format';
import { buildUpiPayLink, isValidUpiId } from '../utils/upi';
import { UpiPayModal } from './UpiPayModal';
import type { SettlementSuggestion, WorkspacePayload } from '../types/splitnest';

interface SettlementsViewProps {
  token: string;
  workspace: WorkspacePayload;
  onUpdated: (workspace: WorkspacePayload) => void;
}

export const SettlementsView: React.FC<SettlementsViewProps> = ({
  token,
  workspace,
  onUpdated,
}) => {
  const dash = workspace.dashboard;
  const currentUserId = workspace.user.id;

  const [payingSuggestion, setPayingSuggestion] = useState<SettlementSuggestion | null>(null);
  const [qrModalSuggestion, setQrModalSuggestion] = useState<SettlementSuggestion | null>(null);
  const [paymentMethod, setPaymentMethod] = useState('UPI QR');
  const [referenceNote, setReferenceNote] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [manualReceiverId, setManualReceiverId] = useState<string>('');
  const [manualAmount, setManualAmount] = useState('');
  const [manualNote, setManualNote] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'MY_PAID' | 'TO_CONFIRM'>('ALL');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'MY_PAID') {
      return workspace.settlements.filter((s) => s.payerUserId === currentUserId);
    }
    if (historyFilter === 'TO_CONFIRM') {
      return workspace.settlements.filter(
        (s) => s.receiverUserId === currentUserId && s.status === 'MARKED_PAID'
      );
    }
    return workspace.settlements;
  }, [workspace.settlements, historyFilter, currentUserId]);

  if (!dash) return null;

  const otherActiveMembers = workspace.members.filter(
    (m) => m.active && m.userId !== currentUserId
  );

  const handleMarkPaid = async (
    receiverUserId: number,
    amount: number,
    method: string,
    note: string
  ) => {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const idempotencyKey = `SN-${currentUserId}-${receiverUserId}-${Date.now()}`;
      const ws = await apiFetch<WorkspacePayload>(
        '/api/settlements/mark-paid',
        {
          method: 'POST',
          body: JSON.stringify({
            receiverUserId,
            amount,
            paymentMethod: method,
            referenceNote: note,
            idempotencyKey,
          }),
        },
        token
      );
      setPayingSuggestion(null);
      setReferenceNote('');
      setManualAmount('');
      setManualNote('');
      setMessage('Payment marked as paid. The receiver has been notified to confirm receipt.');
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async (settlementId: number) => {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const ws = await apiFetch<WorkspacePayload>(
        `/api/settlements/${settlementId}/confirm`,
        { method: 'POST' },
        token
      );
      setMessage('Payment confirmed. Roommate balances have been updated.');
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDispute = async (settlementId: number) => {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const ws = await apiFetch<WorkspacePayload>(
        `/api/settlements/${settlementId}/dispute`,
        { method: 'POST', body: JSON.stringify({ reason: 'Amount not credited yet' }) },
        token
      );
      setMessage('Payment flagged as not received. The sender has been notified.');
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Payments &amp; Settlements</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Scan the buyer&apos;s uploaded QR code, record your payment, and track receiver confirmations.
        </p>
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

      {/* Person-specific Money to Pay with QR */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-base font-bold text-slate-900">Money You Need to Pay</h2>
          <span className="text-sm font-mono tabular-nums font-bold text-red-700">
            {formatInr(dash.myPendingToPayTotal)}
          </span>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          Use the receiver&apos;s uploaded Payment QR code below, then click Mark as Paid.
        </p>

        {dash.myPayables.length === 0 ? (
          <div className="py-5 text-sm text-emerald-700 font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>You have zero pending dues right now.</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {dash.myPayables.map((s, idx) => {
              const isEditingThis =
                payingSuggestion?.payerUserId === s.payerUserId &&
                payingSuggestion?.receiverUserId === s.receiverUserId;

              return (
                <div key={`pay-${idx}`} className="py-3.5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-slate-900">Pay {s.receiverName}</div>
                      <div className="text-xs text-slate-500">
                        {s.receiverUpiId ? `UPI: ${s.receiverUpiId}` : 'Payment QR attached'}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-bold font-mono tabular-nums text-red-700 mr-1">
                        {formatInr(s.amount)}
                      </span>
                      {isValidUpiId(s.receiverUpiId) && (
                        <a
                          href={
                            buildUpiPayLink('any', {
                              upiId: s.receiverUpiId,
                              payeeName: s.receiverName,
                              amount: s.amount,
                              note: `SplitNest ${workspace.group?.groupName || ''}`,
                            }) || '#'
                          }
                          className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg inline-flex items-center gap-1"
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                          <span>Open UPI App</span>
                        </a>
                      )}
                      {(s.receiverQrCodeDataUrl || isValidUpiId(s.receiverUpiId)) && (
                        <button
                          type="button"
                          onClick={() => setQrModalSuggestion(s)}
                          className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>QR &amp; Apps</span>
                        </button>
                      )}
                      {!isEditingThis && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayingSuggestion(s);
                            setPayAmount(String(s.amount));
                          }}
                          className="px-3.5 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg"
                        >
                          Mark as Paid
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditingThis && (
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Amount Paid (INR)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="1"
                          value={payAmount}
                          onChange={(e) => setPayAmount(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Method</label>
                        <select
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                        >
                          <option value="UPI QR">UPI QR</option>
                          <option value="Bank Transfer">Bank Transfer (IMPS/NEFT)</option>
                          <option value="Cash">Cash</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">UTR / Reference Note</label>
                        <input
                          type="text"
                          value={referenceNote}
                          onChange={(e) => setReferenceNote(e.target.value)}
                          placeholder="e.g. GPay UTR 4329..."
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleMarkPaid(s.receiverUserId, Number(payAmount || s.amount), paymentMethod, referenceNote)
                          }
                          className="flex-1 py-1.5 px-3 text-xs font-semibold bg-slate-900 text-white rounded hover:bg-slate-800"
                        >
                          Submit
                        </button>
                        <button
                          type="button"
                          onClick={() => setPayingSuggestion(null)}
                          className="py-1.5 px-2.5 text-xs text-slate-600 bg-white border border-slate-300 rounded"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* All Roommate Settlement Suggestions */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-base font-bold text-slate-900 mb-1">Room-Wide Settlement Plan</h2>
        <p className="text-xs text-slate-500 mb-4">
          Optimized transfers across all members in {workspace.group?.groupName}
        </p>

        {dash.settlementSuggestions.length === 0 ? (
          <div className="py-4 text-sm text-emerald-700 font-medium">All room balances are settled.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {dash.settlementSuggestions.map((s, idx) => (
              <div key={`all-${idx}`} className="py-2.5 flex items-center justify-between text-sm">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-900">{s.payerName}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  <span className="font-semibold text-slate-900">{s.receiverName}</span>
                </div>
                <span className="font-mono tabular-nums font-bold text-slate-900">{formatInr(s.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Record Custom Manual Payment */}
      {otherActiveMembers.length > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!manualReceiverId) return;
            handleMarkPaid(Number(manualReceiverId), Number(manualAmount), paymentMethod, manualNote);
          }}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
        >
          <h2 className="text-base font-bold text-slate-900">Record a Manual Roommate Payment</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Paid To</label>
              <select
                required
                value={manualReceiverId}
                onChange={(e) => setManualReceiverId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select member</option>
                {otherActiveMembers.map((m) => (
                  <option key={m.userId} value={String(m.userId)}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (INR)</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={manualAmount}
                onChange={(e) => setManualAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reference / Note</label>
              <input
                type="text"
                value={manualNote}
                onChange={(e) => setManualNote(e.target.value)}
                placeholder="UPI ref or cash note"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="py-2 px-4 text-sm font-semibold bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 rounded-lg"
            >
              Mark Payment Paid
            </button>
          </div>
        </form>
      )}

      {/* Paid History & Confirmations */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Paid History &amp; Confirmations</h2>
            <p className="text-xs text-slate-500">
              Receivers confirm receipt to finalize payments and update balances
            </p>
          </div>
          <div className="flex p-1 bg-slate-100 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setHistoryFilter('ALL')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
                historyFilter === 'ALL' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              All ({workspace.settlements.length})
            </button>
            <button
              type="button"
              onClick={() => setHistoryFilter('MY_PAID')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
                historyFilter === 'MY_PAID' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Paid by You
            </button>
            <button
              type="button"
              onClick={() => setHistoryFilter('TO_CONFIRM')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
                historyFilter === 'TO_CONFIRM' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              To Confirm
            </button>
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">No settlement transactions match this filter.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="text-left py-2.5 font-semibold">Date</th>
                  <th className="text-left py-2.5 font-semibold">Payer</th>
                  <th className="text-left py-2.5 font-semibold">Receiver</th>
                  <th className="text-left py-2.5 font-semibold">Method &amp; Reference</th>
                  <th className="text-left py-2.5 font-semibold">Status</th>
                  <th className="text-right py-2.5 font-semibold">Amount</th>
                  <th className="text-right py-2.5 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHistory.map((s) => {
                  const canConfirm = s.status === 'MARKED_PAID' && s.receiverUserId === currentUserId;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-3 font-mono tabular-nums text-xs text-slate-500">
                        {s.createdAt.slice(0, 10)}
                      </td>
                      <td className="py-3 font-medium text-slate-900">
                        {s.payerName}
                        {s.payerUserId === currentUserId ? ' (You)' : ''}
                      </td>
                      <td className="py-3 font-medium text-slate-900">
                        {s.receiverName}
                        {s.receiverUserId === currentUserId ? ' (You)' : ''}
                      </td>
                      <td className="py-3 text-xs text-slate-600">
                        {s.paymentMethod}
                        {s.referenceNote ? ` · ${s.referenceNote}` : ''}
                      </td>
                      <td className="py-3 text-xs font-semibold">
                        {s.status === 'CONFIRMED' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Confirmed</span>
                          </span>
                        ) : s.status === 'DISPUTED' ? (
                          <span className="inline-flex items-center gap-1 text-red-700">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Not Received</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Awaiting Receiver Confirmation</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatInr(s.amount)}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        {canConfirm ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleConfirm(s.id)}
                              className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
                            >
                              Confirm Receipt
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDispute(s.id)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg"
                            >
                              Not Received
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            {s.status === 'CONFIRMED'
                              ? s.confirmedAt?.slice(0, 10)
                              : s.status === 'DISPUTED'
                              ? 'Flagged'
                              : 'Pending receiver'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Audit Trail */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-base font-bold text-slate-900 mb-3">Financial Audit Trail</h2>
        {workspace.auditLogs.length === 0 ? (
          <div className="text-xs text-slate-400">No activity recorded yet.</div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
            {workspace.auditLogs.map((log) => (
              <div key={log.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                <div className="text-slate-700">
                  <span className="font-semibold text-slate-900">{log.actorName}</span> · {log.details}
                </div>
                <div className="font-mono tabular-nums text-slate-400 shrink-0">
                  {log.createdAt.slice(0, 10)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Mobile UPI & QR Scanner Modal */}
      {qrModalSuggestion && (
        <UpiPayModal
          payeeName={qrModalSuggestion.receiverName}
          upiId={qrModalSuggestion.receiverUpiId}
          qrCodeDataUrl={qrModalSuggestion.receiverQrCodeDataUrl}
          amount={qrModalSuggestion.amount}
          note={`SplitNest ${workspace.group?.groupName || ''}`}
          primaryActionLabel="I Have Paid — Mark as Paid"
          onPrimaryAction={() => {
            setPayingSuggestion(qrModalSuggestion);
            setPayAmount(String(qrModalSuggestion.amount));
            setQrModalSuggestion(null);
          }}
          onClose={() => setQrModalSuggestion(null)}
        />
      )}
    </div>
  );
};
