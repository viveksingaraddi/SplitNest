import React from 'react';
import { formatInr, formatMonthLabel } from '../utils/format';

interface MonthlyTrendChartProps {
  data: Array<{ month: string; expenses: number; contributions: number }>;
}

export const MonthlyTrendChart: React.FC<MonthlyTrendChartProps> = ({ data }) => {
  if (data.length === 0) {
    return (
      <div className="h-52 flex items-center justify-center text-sm text-slate-400">
        No monthly expenditure records yet.
      </div>
    );
  }

  const maxValue = Math.max(...data.flatMap((d) => [d.expenses, d.contributions]), 1000);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-5 text-xs text-slate-600">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-900 inline-block" />
          <span>Household Expenses</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
          <span>Fund Contributions</span>
        </div>
      </div>

      <div className="grid gap-4 items-end h-48 pt-4 border-b border-slate-200" style={{ gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))` }}>
        {data.map((item) => {
          const expHeight = Math.max(4, Math.round((item.expenses / maxValue) * 144));
          const contribHeight = Math.max(4, Math.round((item.contributions / maxValue) * 144));
          return (
            <div key={item.month} className="flex flex-col items-center justify-end h-full group">
              <div className="flex items-end gap-1.5 h-36">
                <div
                  title={`Expenses: ${formatInr(item.expenses)}`}
                  style={{ height: `${expHeight}px` }}
                  className="w-6 sm:w-8 bg-slate-900 rounded-t transition-opacity group-hover:opacity-90"
                />
                <div
                  title={`Contributions: ${formatInr(item.contributions)}`}
                  style={{ height: `${contribHeight}px` }}
                  className="w-6 sm:w-8 bg-emerald-600 rounded-t transition-opacity group-hover:opacity-90"
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))` }}>
        {data.map((item) => (
          <div key={item.month} className="text-center">
            <div className="text-xs font-medium text-slate-700">{formatMonthLabel(item.month)}</div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
              {formatInr(item.expenses)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

interface CategoryBarChartProps {
  categories: Array<{ name: string; amount: number; isGrocery: boolean }>;
}

export const CategoryBarChart: React.FC<CategoryBarChartProps> = ({ categories }) => {
  if (categories.length === 0) {
    return (
      <div className="h-52 flex items-center justify-center text-sm text-slate-400">
        No category expenditure logged for this month.
      </div>
    );
  }

  const sorted = [...categories].sort((a, b) => b.amount - a.amount);
  const total = sorted.reduce((acc, c) => acc + c.amount, 0) || 1;

  return (
    <div className="space-y-3">
      {sorted.map((cat) => {
        const pct = Math.round((cat.amount / total) * 100);
        return (
          <div key={cat.name} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">
                {cat.name}
                {cat.isGrocery ? ' · Grocery' : ''}
              </span>
              <span className="font-mono tabular-nums text-slate-900 font-medium">
                {formatInr(cat.amount)} <span className="text-slate-400">({pct}%)</span>
              </span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                style={{ width: `${Math.max(2, pct)}%` }}
                className={`h-full rounded-full ${cat.isGrocery ? 'bg-emerald-600' : 'bg-slate-800'}`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
