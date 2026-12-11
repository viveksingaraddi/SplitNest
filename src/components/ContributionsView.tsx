import React, { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { apiFetch, formatInr, formatMonthLabel } from '../utils/format';
import type { WorkspacePayload } from '../types/splitnest';

interface ContributionsViewProps {
  token: string;
  workspace: WorkspacePayload;
  onUpdated: (workspace: WorkspacePayload) => void;
}

export const ContributionsView: React.FC<ContributionsViewProps> = ({
  token,
  workspace,
  onUpdated,
}) => {
  const activeMembers = useMemo(
    () => workspace.members.filter((m) => m.active),
    [workspace.members]
  );

  const [userId, setUserId] = useState<number>(workspace.user.id);
  const [amount, setAmount] = useState('');
  const [contributionDate, setContributionDate] = useState(new Date().toISOString().slice(0, 10));
  const [fundType, setFundType] = useState('Common Grocery Fund');
  const [notes, setNotes] = useState('');
  const [monthFilter, setMonthFilter] = useState<string>('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = workspace.myRole === 'GROUP_ADMIN';

  const months = useMemo(
    () =>
      Array.from(new Set(workspace.contributions.map((c) => c.contributionMonth))).sort((a, b) =>
        b.localeCompare(a)
      ),
    [workspace.contributions]
  );

  const filtered = useMemo(() => {
    if (monthFilter === 'ALL') return workspace.contributions;
    return workspace.contributions.filter((c) => c.contributionMonth === monthFilter);
  }, [workspace.contributions, monthFilter]);

  const currentMonthKey = new Date().toISOString().slice(0, 7);
  const currentMonthTotal = useMemo(
    () =>
      workspace.contributions
        .filter((c) => c.contributionMonth === currentMonthKey)
        .reduce((acc, c) => acc + c.amount, 0),
    [workspace.contributions, currentMonthKey]
  );

  const memberMonthlyTotals = useMemo(() => {
    const targetMonth = monthFilter === 'ALL' ? currentMonthKey : monthFilter;
    return activeMembers.map((m) => {
      const sum = workspace.contributions
        .filter((c) => c.userId === m.userId && c.contributionMonth === targetMonth)
        .reduce((acc, c) => acc + c.amount, 0);
      return { userId: m.userId, fullName: m.fullName, amount: sum, month: targetMonth };
    });
  }, [activeMembers, workspace.contributions, monthFilter, currentMonthKey]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const ws = await apiFetch<WorkspacePayload>(
        '/api/contributions',
        {
          method: 'POST',
          body: JSON.stringify({
            userId: Number(userId),
            amount: Number(amount),
            contributionDate,
            fundType,
            notes,
          }),
        },
        token
      );
      setAmount('');
      setNotes('');
      onUpdated(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    try {
      const ws = await apiFetch<WorkspacePayload>(`/api/contributions/${id}`, { method: 'DELETE' }, token);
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
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Monthly Fund Contributions</h1>
          <div className="text-sm text-slate-500 mt-0.5">
            Track monthly grocery and common household fund deposits per roommate
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-right">
          <div className="text-[11px] text-slate-500">{formatMonthLabel(currentMonthKey)} Pool Total</div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-700">
            {formatInr(currentMonthTotal)}
          </div>
        </div>
      </div>

      {/* Record Contribution Form */}
      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-base font-bold text-slate-900">Record Common Fund Deposit</h2>
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Roommate</label>
            <select
              value={userId}
              onChange={(e) => setUserId(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {activeMembers.map((m) => (
                <option key={m.userId} value={m.userId}>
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
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="2500.00"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Deposit Date</label>
            <input
              type="date"
              required
              value={contributionDate}
              onChange={(e) => setContributionDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Fund Category</label>
            <select
              value={fundType}
              onChange={(e) => setFundType(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="Common Grocery Fund">Common Grocery Fund</option>
              <option value="Utility & Maintenance Pool">Utility & Maintenance Pool</option>
              <option value="Kitchen & Dairy Pool">Kitchen & Dairy Pool</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="py-2 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg"
          >
            {submitting ? 'Saving...' : 'Record Deposit'}
          </button>
        </div>
        <div>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional note (e.g. December grocery kitty contribution)"
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>
      </form>

      {/* Per-Member Monthly Breakdown */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-900">
            Individual Contributions ({formatMonthLabel(monthFilter === 'ALL' ? currentMonthKey : monthFilter)})
          </h2>
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="ALL">All Historical Months</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          {memberMonthlyTotals.map((item) => (
            <div key={item.userId} className="p-4 border border-slate-200 rounded-lg">
              <div className="text-xs font-medium text-slate-500">{item.fullName}</div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-1">
                {formatInr(item.amount)}
              </div>
            </div>
          ))}
        </div>

        <h3 className="text-sm font-bold text-slate-900 mb-3">Contribution History</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="text-left py-2.5 font-semibold">Date</th>
                <th className="text-left py-2.5 font-semibold">Month</th>
                <th className="text-left py-2.5 font-semibold">Roommate</th>
                <th className="text-left py-2.5 font-semibold">Fund & Notes</th>
                <th className="text-right py-2.5 font-semibold">Amount</th>
                <th className="text-right py-2.5 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c) => {
                const canDelete = isAdmin || c.userId === workspace.user.id;
                return (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 font-mono tabular-nums text-xs text-slate-500">{c.contributionDate}</td>
                    <td className="py-2.5 font-mono tabular-nums text-xs text-slate-600">{c.contributionMonth}</td>
                    <td className="py-2.5 font-semibold text-slate-900">{c.userName}</td>
                    <td className="py-2.5 text-xs text-slate-600">
                      {c.fundType}
                      {c.notes ? ` · ${c.notes}` : ''}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-bold text-emerald-700">
                      {formatInr(c.amount)}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      {canDelete ? (
                        confirmDeleteId === c.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDelete(c.id)}
                              className="px-2 py-0.5 text-[11px] font-semibold bg-red-600 text-white rounded"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-0.5 text-[11px] text-slate-600"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(c.id)}
                            title="Remove Deposit"
                            className="p-1 text-slate-400 hover:text-red-700 rounded hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
