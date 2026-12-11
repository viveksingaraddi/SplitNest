import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { formatInr, formatMonthLabel } from '../utils/format';
import type { WorkspacePayload } from '../types/splitnest';

interface ReportsViewProps {
  token: string;
  workspace: WorkspacePayload;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ token, workspace }) => {
  const availableMonths = useMemo(() => {
    const set = new Set<string>([new Date().toISOString().slice(0, 7)]);
    workspace.expenses.forEach((e) => set.add(e.expenseDate.slice(0, 7)));
    workspace.contributions.forEach((c) => set.add(c.contributionMonth));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [workspace]);

  const [selectedMonth, setSelectedMonth] = useState<string>(availableMonths[0] || '');

  const monthExpenses = useMemo(
    () => workspace.expenses.filter((e) => e.expenseDate.startsWith(selectedMonth)),
    [workspace.expenses, selectedMonth]
  );

  const monthContributions = useMemo(
    () => workspace.contributions.filter((c) => c.contributionMonth === selectedMonth),
    [workspace.contributions, selectedMonth]
  );

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of monthExpenses) {
      map.set(e.categoryName, (map.get(e.categoryName) || 0) + e.amount);
    }
    return Array.from(map.entries())
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total);
  }, [monthExpenses]);

  const memberExpenditure = useMemo(() => {
    return workspace.members.map((m) => {
      const paid = monthExpenses
        .filter((e) => e.paidByUserId === m.userId)
        .reduce((acc, e) => acc + e.amount, 0);
      const share = monthExpenses.reduce((acc, e) => {
        const sp = e.splits.find((s) => s.userId === m.userId && !s.excluded);
        return acc + (sp?.shareAmount || 0);
      }, 0);
      const contributed = monthContributions
        .filter((c) => c.userId === m.userId)
        .reduce((acc, c) => acc + c.amount, 0);
      return {
        userId: m.userId,
        fullName: m.fullName,
        paid,
        share,
        contributed,
      };
    });
  }, [workspace.members, monthExpenses, monthContributions]);

  const totalMonthExpense = monthExpenses.reduce((acc, e) => acc + e.amount, 0);

  const handleDownloadCsv = async () => {
    const headers: Record<string, string> = { 'X-Requested-With': 'SplitNest' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/reports/export/csv?month=${encodeURIComponent(selectedMonth)}`, {
      credentials: 'include',
      headers,
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `splitnest-report-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Reports & Financial Statements</h1>
          <div className="text-sm text-slate-500 mt-0.5">
            {workspace.group?.groupName} · {formatMonthLabel(selectedMonth)}
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="px-3.5 py-2 text-xs font-semibold bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 rounded-lg inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Save PDF / Print</span>
          </button>
        </div>
      </div>

      {/* Category & Member Expenditure Reports */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-bold text-slate-900 mb-3">
            Category-Wise Expenditure ({formatMonthLabel(selectedMonth)})
          </h2>
          {categoryBreakdown.length === 0 ? (
            <div className="py-6 text-sm text-slate-400">No expenses recorded in this month.</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="text-left py-2 font-semibold">Category</th>
                  <th className="text-right py-2 font-semibold">Share</th>
                  <th className="text-right py-2 font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categoryBreakdown.map((c) => (
                  <tr key={c.name}>
                    <td className="py-2.5 font-medium text-slate-900">{c.name}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-xs text-slate-500">
                      {totalMonthExpense > 0 ? `${((c.total / totalMonthExpense) * 100).toFixed(1)}%` : '0%'}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatInr(c.total)}
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-slate-300 font-bold">
                  <td className="py-2.5 text-slate-900">Monthly Total</td>
                  <td className="py-2.5 text-right font-mono text-xs text-slate-500">100%</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-slate-900">
                    {formatInr(totalMonthExpense)}
                  </td>
                </tr>
              </tbody>
            </table>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-bold text-slate-900 mb-3">
            Member-Wise Monthly Summary ({formatMonthLabel(selectedMonth)})
          </h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="text-left py-2 font-semibold">Roommate</th>
                <th className="text-right py-2 font-semibold">Paid</th>
                <th className="text-right py-2 font-semibold">Share</th>
                <th className="text-right py-2 font-semibold">Contributed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {memberExpenditure.map((m) => (
                <tr key={m.userId}>
                  <td className="py-2.5 font-medium text-slate-900">{m.fullName}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-slate-700">{formatInr(m.paid)}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-slate-700">{formatInr(m.share)}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-emerald-700 font-medium">
                    {formatInr(m.contributed)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending Dues Report */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-base font-bold text-slate-900 mb-3">Cumulative Pending Dues Report</h2>
        {!workspace.dashboard || workspace.dashboard.settlementSuggestions.length === 0 ? (
          <div className="text-sm text-emerald-700 font-medium">No pending dues across roommates.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="text-left py-2 font-semibold">Debtor (Owes)</th>
                <th className="text-left py-2 font-semibold">Creditor (Receives)</th>
                <th className="text-left py-2 font-semibold">Creditor UPI</th>
                <th className="text-right py-2 font-semibold">Pending Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {workspace.dashboard.settlementSuggestions.map((s, idx) => (
                <tr key={idx}>
                  <td className="py-2.5 font-medium text-slate-900">{s.payerName}</td>
                  <td className="py-2.5 font-medium text-slate-900">{s.receiverName}</td>
                  <td className="py-2.5 font-mono text-xs text-slate-500">{s.receiverUpiId || '—'}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums font-bold text-red-700">
                    {formatInr(s.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
