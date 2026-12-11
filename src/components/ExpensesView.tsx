import React, { useMemo, useState } from 'react';
import {
  Search,
  Trash2,
  ChevronDown,
  ChevronUp,
  Receipt,
  Edit3,
  CheckCircle2,
  Clock,
  AlertCircle,
  QrCode,
} from 'lucide-react';
import { apiFetch, formatInr } from '../utils/format';
import { isValidUpiId } from '../utils/upi';
import { UpiPayModal } from './UpiPayModal';
import type { ExpenseView, WorkspacePayload } from '../types/splitnest';

interface ExpensesViewProps {
  token: string;
  workspace: WorkspacePayload;
  onOpenAddExpense: () => void;
  onUpdated: (workspace: WorkspacePayload) => void;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  token,
  workspace,
  onOpenAddExpense,
  onUpdated,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [payerFilter, setPayerFilter] = useState<string>('ALL');
  const [verificationFilter, setVerificationFilter] = useState<string>('ALL');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [editingExpenseId, setEditingExpenseId] = useState<number | null>(null);
  const [editedShares, setEditedShares] = useState<Record<string, string>>({});
  const [verifyNotes, setVerifyNotes] = useState<Record<number, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<ExpenseView | null>(null);
  const [qrPreviewExp, setQrPreviewExp] = useState<ExpenseView | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = workspace.myRole === 'GROUP_ADMIN';

  const filtered = useMemo(() => {
    return workspace.expenses.filter((exp) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const match =
          exp.title.toLowerCase().includes(q) ||
          exp.description.toLowerCase().includes(q) ||
          exp.paidByName.toLowerCase().includes(q) ||
          exp.categoryName.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (categoryFilter !== 'ALL' && String(exp.categoryId) !== categoryFilter) return false;
      if (payerFilter !== 'ALL' && String(exp.paidByUserId) !== payerFilter) return false;
      if (verificationFilter !== 'ALL' && exp.verificationStatus !== verificationFilter) return false;
      return true;
    });
  }, [workspace.expenses, search, categoryFilter, payerFilter, verificationFilter]);

  const filteredTotal = useMemo(
    () => filtered.reduce((acc, e) => acc + e.amount, 0),
    [filtered]
  );

  const startEditingSplits = (exp: ExpenseView) => {
    setExpandedId(exp.id);
    setEditingExpenseId(exp.id);
    setError(null);
    setMessage(null);
    setEditedShares(
      Object.fromEntries(exp.splits.map((s) => [String(s.userId), String(s.shareAmount)]))
    );
  };

  const handleSaveEditedSplits = async (exp: ExpenseView) => {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const payload = Object.fromEntries(
        Object.entries(editedShares).map(([uid, val]) => [uid, Number(val || 0)])
      );
      const ws = await apiFetch<WorkspacePayload>(
        `/api/expenses/${exp.id}/splits`,
        {
          method: 'PUT',
          body: JSON.stringify({ memberShares: payload }),
        },
        token
      );
      setEditingExpenseId(null);
      setMessage('Member shares updated and queued for Room Admin verification.');
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleAdminVerify = async (exp: ExpenseView, decision: 'VERIFIED' | 'CHANGES_REQUESTED') => {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const memberShares =
        editingExpenseId === exp.id
          ? Object.fromEntries(
              Object.entries(editedShares).map(([uid, val]) => [uid, Number(val || 0)])
            )
          : undefined;
      const ws = await apiFetch<WorkspacePayload>(
        `/api/expenses/${exp.id}/verify`,
        {
          method: 'POST',
          body: JSON.stringify({ decision, note: verifyNotes[exp.id] || '', memberShares }),
        },
        token
      );
      setEditingExpenseId(null);
      setVerifyNotes((prev) => ({ ...prev, [exp.id]: '' }));
      setMessage(
        decision === 'VERIFIED'
          ? `Shares for "${exp.title}" verified and approved.`
          : `Requested member edits on "${exp.title}".`
      );
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (expenseId: number) => {
    setError(null);
    try {
      const ws = await apiFetch<WorkspacePayload>(
        `/api/expenses/${expenseId}`,
        { method: 'DELETE' },
        token
      );
      setConfirmDeleteId(null);
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Shared Expense Ledger</h1>
          <div className="text-sm text-slate-500 mt-0.5">
            {filtered.length} entries · Total{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-900">{formatInr(filteredTotal)}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenAddExpense}
          className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg whitespace-nowrap shrink-0"
        >
          + Add Expense
        </button>
      </div>

      {message && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">{message}</div>
      )}
      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search groceries, bills, members..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="ALL">All Categories</option>
          {workspace.categories.map((c) => (
            <option key={c.id} value={String(c.id)}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={payerFilter}
          onChange={(e) => setPayerFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="ALL">All Buyers</option>
          {workspace.members.map((m) => (
            <option key={m.userId} value={String(m.userId)}>
              Paid by {m.fullName}
            </option>
          ))}
        </select>
        <select
          value={verificationFilter}
          onChange={(e) => setVerificationFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="ALL">All Verification States</option>
          <option value="PENDING_VERIFICATION">Pending Admin Verification</option>
          <option value="VERIFIED">Verified by Admin</option>
          <option value="CHANGES_REQUESTED">Changes Requested</option>
        </select>
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="text-sm font-medium text-slate-700">
              {workspace.expenses.length === 0
                ? 'No expenses added yet. Record your first grocery or household bill.'
                : 'No expenses match your current filters.'}
            </div>
            {workspace.expenses.length === 0 ? (
              <button
                type="button"
                onClick={onOpenAddExpense}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg"
              >
                + Add First Expense
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('ALL');
                  setPayerFilter('ALL');
                  setVerificationFilter('ALL');
                }}
                className="px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <th className="text-left px-4 py-3 font-semibold">Date</th>
                  <th className="text-left px-4 py-3 font-semibold">Expense &amp; Category</th>
                  <th className="text-left px-4 py-3 font-semibold">Paid By</th>
                  <th className="text-left px-4 py-3 font-semibold">Admin Verification</th>
                  <th className="text-right px-4 py-3 font-semibold">Total</th>
                  <th className="text-right px-4 py-3 font-semibold">Shares &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((exp) => {
                  const isExpanded = expandedId === exp.id;
                  const isEditing = editingExpenseId === exp.id;
                  const canDelete = isAdmin || exp.paidByUserId === workspace.user.id;
                  const editedTotal = Object.values(editedShares).reduce(
                    (acc, v) => acc + Number(v || 0),
                    0
                  );

                  return (
                    <React.Fragment key={exp.id}>
                      <tr className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                          {exp.expenseDate}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{exp.title}</div>
                          <div className="text-xs text-slate-500">
                            {exp.categoryName} · {exp.splitType}
                            {exp.description ? ` · ${exp.description}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="text-slate-800 font-medium">{exp.paidByName}</div>
                          {(exp.paidByQrCodeDataUrl || isValidUpiId(exp.paidByUpiId)) && (
                            <button
                              type="button"
                              onClick={() => setQrPreviewExp(exp)}
                              className="text-[11px] font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1 mt-0.5"
                            >
                              <QrCode className="w-3 h-3" />
                              <span>Pay via UPI / QR</span>
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                          {exp.verificationStatus === 'VERIFIED' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Verified</span>
                            </span>
                          ) : exp.verificationStatus === 'CHANGES_REQUESTED' ? (
                            <span className="inline-flex items-center gap-1 text-red-700">
                              <AlertCircle className="w-3.5 h-3.5" />
                              <span>Changes Requested</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-700">
                              <Clock className="w-3.5 h-3.5" />
                              <span>Pending Verification</span>
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                          {formatInr(exp.amount)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {exp.receiptDataUrl && (
                              <button
                                type="button"
                                onClick={() => setReceiptPreview(exp)}
                                title="View Receipt"
                                className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                              >
                                <Receipt className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => startEditingSplits(exp)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded inline-flex items-center gap-1"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? null : exp.id)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded inline-flex items-center gap-1"
                            >
                              <span>Shares</span>
                              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                            {canDelete && (
                              confirmDeleteId === exp.id ? (
                                <div className="inline-flex items-center gap-1 ml-1">
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(exp.id)}
                                    className="px-2 py-1 text-[11px] font-semibold bg-red-600 text-white rounded"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-1.5 py-1 text-[11px] text-slate-600 hover:text-slate-900"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(exp.id)}
                                  title="Delete Expense"
                                  className="p-1.5 text-slate-400 hover:text-red-700 rounded hover:bg-red-50"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/90">
                          <td colSpan={6} className="px-4 py-4 space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div>
                                <div className="text-xs font-bold text-slate-800">
                                  Member Split Shares {isEditing ? '— Editing Mode' : ''}
                                </div>
                                {exp.verificationNote && (
                                  <div className="text-xs text-slate-500 mt-0.5">Note: {exp.verificationNote}</div>
                                )}
                              </div>
                              {isEditing && (
                                <div className={`text-xs font-mono tabular-nums font-semibold ${Math.abs(editedTotal - exp.amount) < 0.01 ? 'text-emerald-700' : 'text-red-700'}`}>
                                  Edited Sum: {formatInr(editedTotal)} / {formatInr(exp.amount)}
                                </div>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                              {exp.splits.map((sp) => (
                                <div key={sp.userId} className="bg-white border border-slate-200 rounded-lg px-3 py-2.5">
                                  <div className="text-xs font-semibold text-slate-800">
                                    {sp.userName}
                                    {sp.userId === workspace.user.id ? ' (You)' : ''}
                                  </div>
                                  {isEditing ? (
                                    <div className="mt-1.5 flex items-center gap-1.5">
                                      <span className="text-xs text-slate-500">₹</span>
                                      <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={editedShares[String(sp.userId)] ?? '0'}
                                        onChange={(e) =>
                                          setEditedShares((prev) => ({
                                            ...prev,
                                            [String(sp.userId)]: e.target.value,
                                          }))
                                        }
                                        className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-300 rounded"
                                      />
                                    </div>
                                  ) : (
                                    <div className="text-xs font-mono tabular-nums text-slate-700 mt-1">
                                      {sp.excluded
                                        ? 'Excluded (₹0.00)'
                                        : `${formatInr(sp.shareAmount)}${
                                            sp.sharePercentage != null ? ` · ${sp.sharePercentage}%` : ''
                                          }`}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                              <div className="flex items-center gap-2">
                                {isEditing ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleSaveEditedSplits(exp)}
                                      className="px-3.5 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg"
                                    >
                                      Save Edited Shares
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingExpenseId(null)}
                                      className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => startEditingSplits(exp)}
                                    className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                                  >
                                    Edit Individual Shares
                                  </button>
                                )}
                              </div>

                              {isAdmin && (
                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    type="text"
                                    value={verifyNotes[exp.id] || ''}
                                    onChange={(e) =>
                                      setVerifyNotes((prev) => ({ ...prev, [exp.id]: e.target.value }))
                                    }
                                    placeholder="Admin verification note (optional)"
                                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg w-52"
                                  />
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleAdminVerify(exp, 'VERIFIED')}
                                    className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
                                  >
                                    Verify &amp; Approve Shares
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleAdminVerify(exp, 'CHANGES_REQUESTED')}
                                    className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg"
                                  >
                                    Request Edit
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {receiptPreview && receiptPreview.receiptDataUrl && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" onClick={() => setReceiptPreview(null)}>
          <div className="bg-white rounded-xl p-4 max-w-lg w-full space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">{receiptPreview.title} — Receipt</div>
              <button type="button" onClick={() => setReceiptPreview(null)} className="text-xs font-semibold text-slate-600">
                Close
              </button>
            </div>
            <img
              src={receiptPreview.receiptDataUrl}
              alt="Receipt attachment"
              className="w-full max-h-[70vh] object-contain rounded-lg border border-slate-200"
            />
          </div>
        </div>
      )}

      {qrPreviewExp && (
        <UpiPayModal
          payeeName={qrPreviewExp.paidByName}
          upiId={qrPreviewExp.paidByUpiId}
          qrCodeDataUrl={qrPreviewExp.paidByQrCodeDataUrl}
          amount={
            qrPreviewExp.paidByUserId !== workspace.user.id
              ? qrPreviewExp.splits.find((s) => s.userId === workspace.user.id && !s.excluded)?.shareAmount
              : undefined
          }
          note={`SplitNest: ${qrPreviewExp.title}`}
          onClose={() => setQrPreviewExp(null)}
        />
      )}
    </div>
  );
};
