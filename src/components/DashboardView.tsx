import React, { useState } from 'react';
import {
  ArrowUpRight,
  ArrowDownRight,
  CheckCircle2,
  Clock,
  QrCode,
  ShieldAlert,
  Smartphone,
  Upload,
} from 'lucide-react';
import { apiFetch, formatInr, formatMonthLabel } from '../utils/format';
import { buildUpiPayLink, extractUpiIdFromQrDataUrl, isValidUpiId } from '../utils/upi';
import { CategoryBarChart, MonthlyTrendChart } from './Charts';
import { UpiPayModal } from './UpiPayModal';
import type { SettlementSuggestion, WorkspacePayload } from '../types/splitnest';

interface DashboardViewProps {
  token: string;
  workspace: WorkspacePayload;
  selectedMonth: string;
  onMonthChange: (month: string) => void;
  onOpenAddExpense: () => void;
  onNavigate: (tab: string) => void;
  onUpdated: (workspace: WorkspacePayload) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  token,
  workspace,
  selectedMonth,
  onMonthChange,
  onOpenAddExpense,
  onNavigate,
  onUpdated,
}) => {
  const dash = workspace.dashboard;
  const [qrPreviewItem, setQrPreviewItem] = useState<SettlementSuggestion | null>(null);
  const [uploadingQr, setUploadingQr] = useState(false);

  if (!dash || !workspace.group) return null;

  const isAdmin = workspace.myRole === 'GROUP_ADMIN';
  const availableMonths = Array.from(
    new Set([
      selectedMonth,
      ...dash.monthlyTrend.map((m) => m.month),
      ...workspace.contributions.map((c) => c.contributionMonth),
    ])
  ).sort((a, b) => b.localeCompare(a));

  const myPaidHistory = workspace.settlements
    .filter((s) => s.payerUserId === workspace.user.id)
    .slice(0, 5);
  const recentExpenses = workspace.expenses.slice(0, 6);

  const handleQuickQrUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
      if (!dataUrl) return;
      setUploadingQr(true);
      try {
        const detectedUpi = !workspace.user.upiId ? await extractUpiIdFromQrDataUrl(dataUrl) : null;
        const ws = await apiFetch<WorkspacePayload>(
          '/api/profile/qr',
          {
            method: 'PUT',
            body: JSON.stringify({
              qrCodeDataUrl: dataUrl,
              ...(detectedUpi ? { upiId: detectedUpi } : {}),
            }),
          },
          token
        );
        onUpdated(ws);
      } finally {
        setUploadingQr(false);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Shared Room Dashboard</h1>
          <div className="text-sm text-slate-500 mt-0.5">
            {workspace.group.groupName} · {formatMonthLabel(dash.month)} ·{' '}
            {isAdmin ? 'Room Admin' : 'Room Member'}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <select
            aria-label="Select reporting month"
            value={selectedMonth}
            onChange={(e) => onMonthChange(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onOpenAddExpense}
            className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg whitespace-nowrap shrink-0"
          >
            + Add Expense
          </button>
        </div>
      </div>

      {/* Actionable Banners: QR Upload Prompt & Admin Share Verification Alert */}
      {!workspace.user.qrCodeDataUrl && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <QrCode className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-bold text-amber-950">Upload Your Payment QR Code</div>
              <div className="text-xs text-amber-800 mt-0.5">
                Every member must upload their payment QR so roommates can scan and pay you after grocery or household purchases.
              </div>
            </div>
          </div>
          <label className="px-3.5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg cursor-pointer inline-flex items-center gap-1.5 shrink-0 self-start sm:self-center">
            <Upload className="w-3.5 h-3.5" />
            <span>{uploadingQr ? 'Uploading...' : 'Upload QR Now'}</span>
            <input type="file" accept="image/*" onChange={handleQuickQrUpload} className="hidden" />
          </label>
        </div>
      )}

      {isAdmin && dash.pendingVerificationsCount > 0 && (
        <div className="bg-white border border-slate-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-bold text-slate-900">
                {dash.pendingVerificationsCount} Expense Split(s) Awaiting Your Verification
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Review each member&apos;s editable share amount and verify splits in the Expenses ledger.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('expenses')}
            className="px-3.5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg shrink-0 self-start sm:self-center"
          >
            Review &amp; Verify Shares
          </button>
        </div>
      )}

      {/* 4-column Person-Specific & Room KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Money You Need to Pay</div>
          <div className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${dash.myPendingToPayTotal > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
            {formatInr(dash.myPendingToPayTotal)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {dash.myPayables.length === 0 ? 'You have no pending dues' : `Across ${dash.myPayables.length} roommate(s)`}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Money You Will Receive</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
            {formatInr(dash.myPendingToReceiveTotal)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {dash.myReceivables.length === 0 ? 'No incoming dues right now' : `From ${dash.myReceivables.length} roommate(s)`}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Room Monthly Expenses</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {formatInr(dash.totalMonthlyExpenses)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Groceries &amp; dairy: {formatInr(dash.totalGroceryExpenses)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Monthly Fund Contributions</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {formatInr(dash.totalMonthlyContributions)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Pending share verifications: {dash.pendingVerificationsCount}
          </div>
        </div>
      </div>

      {/* Person-Specific: Money to Pay (with QR) & Paid History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Your Pending Payments (Pay via QR)</h2>
              <p className="text-xs text-slate-500">Scan the buyer&apos;s uploaded QR code and mark payment as paid</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settlements')}
              className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline underline-offset-4"
            >
              Pay &amp; Settle
            </button>
          </div>

          {dash.myPayables.length === 0 ? (
            <div className="py-8 text-center text-sm text-emerald-700 font-medium">
              You are all caught up — no pending payments owed.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {dash.myPayables.map((p, idx) => {
                const upiUrl = isValidUpiId(p.receiverUpiId)
                  ? buildUpiPayLink('any', {
                      upiId: p.receiverUpiId,
                      payeeName: p.receiverName,
                      amount: p.amount,
                      note: `SplitNest ${workspace.group?.groupName || ''}`,
                    })
                  : null;
                return (
                  <div key={idx} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">Pay {p.receiverName}</div>
                      <div className="text-xs text-slate-500">
                        {p.receiverUpiId ? `UPI: ${p.receiverUpiId}` : 'Scan uploaded QR to pay'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold font-mono tabular-nums text-red-700 mr-1">
                        {formatInr(p.amount)}
                      </span>
                      {upiUrl && (
                        <a
                          href={upiUrl}
                          className="px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg inline-flex items-center gap-1"
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                          <span>Pay UPI</span>
                        </a>
                      )}
                      {(p.receiverQrCodeDataUrl || upiUrl) ? (
                        <button
                          type="button"
                          onClick={() => setQrPreviewItem(p)}
                          className="px-2.5 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg inline-flex items-center gap-1"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>QR &amp; Apps</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onNavigate('settlements')}
                          className="px-2.5 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
                        >
                          Mark Paid
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Your Paid History</h2>
              <p className="text-xs text-slate-500">Payments you have recorded and their receiver confirmation status</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settlements')}
              className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline underline-offset-4"
            >
              Full History
            </button>
          </div>

          {myPaidHistory.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-400">
              No outgoing payments recorded by you yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {myPaidHistory.map((s) => (
                <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Paid {s.receiverName}</div>
                    <div className="text-xs text-slate-500">
                      {s.createdAt.slice(0, 10)} · {s.paymentMethod}
                      {s.referenceNote ? ` · ${s.referenceNote}` : ''}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                      {formatInr(s.amount)}
                    </div>
                    <div className={`text-[11px] font-semibold inline-flex items-center gap-1 ${s.status === 'CONFIRMED' ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {s.status === 'CONFIRMED' ? (
                        <>
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Confirmed</span>
                        </>
                      ) : (
                        <>
                          <Clock className="w-3 h-3" />
                          <span>Awaiting Confirmation</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Roommate Balances Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Roommate Balances &amp; Shares</h2>
            <p className="text-xs text-slate-500">Live paid amounts, split shares, and net positions across all members</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="text-left py-2.5 font-semibold">Member</th>
                <th className="text-right py-2.5 font-semibold">Paid</th>
                <th className="text-right py-2.5 font-semibold">Share</th>
                <th className="text-right py-2.5 font-semibold">Fund Deposit</th>
                <th className="text-right py-2.5 font-semibold">Net Position</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dash.memberBalances.map((b) => {
                const isPositive = b.netBalance >= 0;
                return (
                  <tr key={b.userId} className="hover:bg-slate-50/70">
                    <td className="py-3 font-medium text-slate-900">
                      {b.fullName}
                      {b.userId === workspace.user.id ? ' (You)' : ''}
                      {!b.active && <span className="text-xs text-slate-400"> · Left</span>}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-700">
                      {formatInr(b.totalPaid)}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-700">
                      {formatInr(b.totalShare)}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-600">
                      {formatInr(b.totalContributed)}
                    </td>
                    <td className={`py-3 text-right font-mono tabular-nums font-semibold ${isPositive ? 'text-emerald-700' : 'text-red-700'}`}>
                      <span className="inline-flex items-center justify-end gap-1">
                        {isPositive ? (
                          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {isPositive ? `+${formatInr(b.netBalance)} Receives` : `${formatInr(Math.abs(b.netBalance))} Owes`}
                        </span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-bold text-slate-900">Monthly Expenditure vs. Contributions</h2>
          <p className="text-xs text-slate-500 mb-4">Historical monthly spending and common fund collection trend</p>
          <MonthlyTrendChart data={dash.monthlyTrend} />
        </div>
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-bold text-slate-900">Category-Wise Spend</h2>
          <p className="text-xs text-slate-500 mb-4">Breakdown for {formatMonthLabel(dash.month)}</p>
          <CategoryBarChart categories={dash.categoryTotals} />
        </div>
      </div>

      {/* Recent Expenses */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-900">Recent Room Expenses</h2>
          <button
            type="button"
            onClick={() => onNavigate('expenses')}
            className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline underline-offset-4"
          >
            Open Expense Ledger
          </button>
        </div>
        {recentExpenses.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <div className="text-sm text-slate-500">No expenses logged in this room yet.</div>
            <button
              type="button"
              onClick={onOpenAddExpense}
              className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg"
            >
              Add First Expense
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="text-left py-2.5 font-semibold">Date</th>
                  <th className="text-left py-2.5 font-semibold">Expense</th>
                  <th className="text-left py-2.5 font-semibold">Paid By</th>
                  <th className="text-left py-2.5 font-semibold">Admin Verification</th>
                  <th className="text-right py-2.5 font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 font-mono tabular-nums text-xs text-slate-500">{exp.expenseDate}</td>
                    <td className="py-2.5">
                      <div className="font-medium text-slate-900">{exp.title}</div>
                      <div className="text-xs text-slate-500">{exp.categoryName}</div>
                    </td>
                    <td className="py-2.5 text-slate-700">{exp.paidByName}</td>
                    <td className="py-2.5 text-xs font-semibold">
                      {exp.verificationStatus === 'VERIFIED' ? (
                        <span className="text-emerald-700">Verified</span>
                      ) : exp.verificationStatus === 'CHANGES_REQUESTED' ? (
                        <span className="text-red-700">Changes Requested</span>
                      ) : (
                        <span className="text-amber-700">Pending Verification</span>
                      )}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatInr(exp.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* QR & Mobile UPI Payment Modal */}
      {qrPreviewItem && (
        <UpiPayModal
          payeeName={qrPreviewItem.receiverName}
          upiId={qrPreviewItem.receiverUpiId}
          qrCodeDataUrl={qrPreviewItem.receiverQrCodeDataUrl}
          amount={qrPreviewItem.amount}
          note={`SplitNest ${workspace.group?.groupName || ''}`}
          primaryActionLabel="Go to Mark Paid"
          onPrimaryAction={() => {
            setQrPreviewItem(null);
            onNavigate('settlements');
          }}
          onClose={() => setQrPreviewItem(null)}
        />
      )}
    </div>
  );
};
