import React, { useMemo, useState } from 'react';
import { X, Upload } from 'lucide-react';
import { apiFetch, formatInr } from '../utils/format';
import type { ExpenseCategory, GroupMemberView, SplitType, WorkspacePayload } from '../types/splitnest';

interface AddExpenseModalProps {
  token: string;
  currentUserId: number;
  categories: ExpenseCategory[];
  members: GroupMemberView[];
  onClose: () => void;
  onSaved: (workspace: WorkspacePayload) => void;
}

export const AddExpenseModal: React.FC<AddExpenseModalProps> = ({
  token,
  currentUserId,
  categories,
  members,
  onClose,
  onSaved,
}) => {
  const activeMembers = useMemo(() => members.filter((m) => m.active), [members]);

  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState<number>(categories[0]?.id || 1);
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [paidByUserId, setPaidByUserId] = useState<number>(currentUserId);
  const [splitType, setSplitType] = useState<SplitType>('EQUAL');
  const [description, setDescription] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | null>(null);
  const [receiptName, setReceiptName] = useState<string>('');

  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(activeMembers.map((m) => [String(m.userId), '0']))
  );
  const [percentages, setPercentages] = useState<Record<string, string>>(() => {
    const even = activeMembers.length > 0 ? (100 / activeMembers.length).toFixed(2) : '0';
    return Object.fromEntries(activeMembers.map((m) => [String(m.userId), even]));
  });
  const [excludedIds, setExcludedIds] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const numericAmount = Number(amount || 0);

  const livePreview = useMemo(() => {
    if (numericAmount <= 0 || activeMembers.length === 0) return [];
    if (splitType === 'EQUAL') {
      const share = numericAmount / activeMembers.length;
      return activeMembers.map((m) => ({ userId: m.userId, name: m.fullName, share, excluded: false }));
    }
    if (splitType === 'EXCLUDED') {
      const participants = activeMembers.filter((m) => !excludedIds.includes(m.userId));
      const share = participants.length > 0 ? numericAmount / participants.length : 0;
      return activeMembers.map((m) => ({
        userId: m.userId,
        name: m.fullName,
        share: excludedIds.includes(m.userId) ? 0 : share,
        excluded: excludedIds.includes(m.userId),
      }));
    }
    if (splitType === 'CUSTOM') {
      return activeMembers.map((m) => ({
        userId: m.userId,
        name: m.fullName,
        share: Number(customAmounts[String(m.userId)] || 0),
        excluded: Number(customAmounts[String(m.userId)] || 0) === 0,
      }));
    }
    return activeMembers.map((m) => {
      const pct = Number(percentages[String(m.userId)] || 0);
      return {
        userId: m.userId,
        name: m.fullName,
        share: (numericAmount * pct) / 100,
        excluded: pct === 0,
      };
    });
  }, [activeMembers, customAmounts, excludedIds, numericAmount, percentages, splitType]);

  const handleReceiptChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Receipt file size must be under 2 MB.');
      return;
    }
    setReceiptName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setReceiptDataUrl(typeof reader.result === 'string' ? reader.result : null);
    };
    reader.readAsDataURL(file);
  };

  const toggleExcluded = (uid: number) => {
    setExcludedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const ws = await apiFetch<WorkspacePayload>(
        '/api/expenses',
        {
          method: 'POST',
          body: JSON.stringify({
            title,
            amount: Number(amount),
            categoryId: Number(categoryId),
            expenseDate,
            paidByUserId: Number(paidByUserId),
            splitType,
            description,
            receiptDataUrl,
            customAmounts: Object.fromEntries(
              Object.entries(customAmounts).map(([k, v]) => [k, Number(v || 0)])
            ),
            percentages: Object.fromEntries(
              Object.entries(percentages).map(([k, v]) => [k, Number(v || 0)])
            ),
            excludedUserIds: excludedIds,
          }),
        },
        token
      );
      onSaved(ws);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl my-8 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Record Household Expense</h2>
            <p className="text-xs text-slate-500">Automatically calculates roommate shares and updates balances</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Expense Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Monthly Rice & Groceries"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Amount (INR)</label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="4000.00"
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Category</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Expense Date</label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Paid By</label>
              <select
                value={paidByUserId}
                onChange={(e) => setPaidByUserId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {activeMembers.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Splitting Method</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'EQUAL', label: 'Equal Split' },
                  { id: 'CUSTOM', label: 'Custom Amounts' },
                  { id: 'PERCENTAGE', label: 'Percentage (%)' },
                  { id: 'EXCLUDED', label: 'Exclude Members' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSplitType(opt.id)}
                  className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                    splitType === opt.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {splitType === 'CUSTOM' && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
              <div className="text-xs font-semibold text-slate-700">Enter Custom Share per Roommate</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeMembers.map((m) => (
                  <div key={m.userId} className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200">
                    <span className="text-xs font-medium text-slate-800 truncate">{m.fullName}</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={customAmounts[String(m.userId)] ?? '0'}
                      onChange={(e) =>
                        setCustomAmounts((prev) => ({ ...prev, [String(m.userId)]: e.target.value }))
                      }
                      className="w-24 px-2 py-1 text-xs font-mono tabular-nums text-right border border-slate-300 rounded"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {splitType === 'PERCENTAGE' && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
              <div className="text-xs font-semibold text-slate-700">Enter Share Percentage (%) — Must total 100%</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeMembers.map((m) => (
                  <div key={m.userId} className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200">
                    <span className="text-xs font-medium text-slate-800 truncate">{m.fullName}</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={percentages[String(m.userId)] ?? '0'}
                        onChange={(e) =>
                          setPercentages((prev) => ({ ...prev, [String(m.userId)]: e.target.value }))
                        }
                        className="w-20 px-2 py-1 text-xs font-mono tabular-nums text-right border border-slate-300 rounded"
                      />
                      <span className="text-xs text-slate-500">%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {splitType === 'EXCLUDED' && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
              <div className="text-xs font-semibold text-slate-700">Select Roommates to Exclude from This Bill</div>
              <div className="grid grid-cols-2 gap-2">
                {activeMembers.map((m) => {
                  const isExcluded = excludedIds.includes(m.userId);
                  return (
                    <label
                      key={m.userId}
                      className="flex items-center gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200 cursor-pointer text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={isExcluded}
                        onChange={() => toggleExcluded(m.userId)}
                        className="rounded border-slate-300"
                      />
                      <span className={isExcluded ? 'line-through text-slate-400' : 'text-slate-800 font-medium'}>
                        {m.fullName}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {numericAmount > 0 && (
            <div className="border-t border-slate-200 pt-3">
              <div className="text-xs font-semibold text-slate-600 mb-2">Live Share Breakdown</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {livePreview.map((item) => (
                  <div key={item.userId} className="px-3 py-2 bg-slate-50 rounded-lg border border-slate-200">
                    <div className="text-[11px] text-slate-500 truncate">{item.name}</div>
                    <div className={`text-xs font-mono tabular-nums font-semibold mt-0.5 ${item.excluded ? 'text-slate-400' : 'text-slate-900'}`}>
                      {item.excluded ? 'Excluded' : formatInr(item.share)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Notes / Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional bill notes"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Receipt Attachment (Optional)</label>
              <label className="flex items-center gap-2 px-3.5 py-2 text-xs text-slate-600 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{receiptName || 'Attach bill photo or image'}</span>
                <input type="file" accept="image/*" onChange={handleReceiptChange} className="hidden" />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg"
            >
              {submitting ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
