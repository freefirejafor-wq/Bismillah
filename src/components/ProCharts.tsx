import { useMemo, useState } from 'react';
import type { CashMemo, Expense, NumeralFormat, Transaction } from '../types.ts';
import {
  formatMaskedAmount,
  formatNumberText,
  parseDateStrToIso,
  toBnDigits,
} from '../utils/bengali.ts';

interface CashFlowBarChartProps {
  transactions: Transaction[];
  cashMemos: CashMemo[];
  expenses: Expense[];
  numeralFormat: NumeralFormat;
  hideBalances?: boolean;
}

function getLastNDays(days: number): Array<{ iso: string; shortLabel: string }> {
  const result: Array<{ iso: string; shortLabel: string }> = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    result.push({
      iso: `${y}-${m}-${day}`,
      shortLabel: `${day}/${m}`,
    });
  }
  return result;
}

export function CashFlowBarChart({
  transactions,
  cashMemos,
  expenses,
  numeralFormat,
  hideBalances = false,
}: CashFlowBarChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const dailyData = useMemo(() => {
    const days = getLastNDays(7);
    const map = new Map<string, { cashIn: number; dueAdded: number; expense: number }>();
    days.forEach((d) => map.set(d.iso, { cashIn: 0, dueAdded: 0, expense: 0 }));

    transactions.forEach((tx) => {
      const iso = parseDateStrToIso(tx.dateStr);
      if (!iso) return;
      const bucket = map.get(iso);
      if (!bucket) return;
      if (tx.type === 'cash' || tx.type === 'bank') {
        bucket.cashIn += tx.amount;
      } else if (tx.type === 'due_added') {
        bucket.dueAdded += tx.amount;
      }
    });

    cashMemos.forEach((m) => {
      const iso = m.isoDate || parseDateStrToIso(m.dateStr);
      if (!iso) return;
      const bucket = map.get(iso);
      if (!bucket) return;
      const paid = typeof m.paidAmount === 'number' ? m.paidAmount : m.totalAmount;
      if (m.paymentMethod === 'cash' || m.paymentMethod === 'bank') {
        bucket.cashIn += paid;
      } else if (m.paymentMethod === 'due' && paid > 0) {
        bucket.cashIn += paid;
      }
    });

    expenses.forEach((ex) => {
      const iso = ex.isoDate || parseDateStrToIso(ex.dateStr);
      if (!iso) return;
      const bucket = map.get(iso);
      if (!bucket) return;
      bucket.expense += ex.amount;
    });

    return days.map((d) => ({
      ...d,
      ...(map.get(d.iso) ?? { cashIn: 0, dueAdded: 0, expense: 0 }),
    }));
  }, [transactions, cashMemos, expenses]);

  const maxVal = useMemo(() => {
    let m = 1000;
    dailyData.forEach((d) => {
      m = Math.max(m, d.cashIn, d.dueAdded, d.expense);
    });
    return m;
  }, [dailyData]);

  const activeDay = hoveredIdx !== null ? dailyData[hoveredIdx] : dailyData[dailyData.length - 1];

  return (
    <div className="glass-card rounded-3xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display-bn text-sm sm:text-base font-bold text-slate-900">
            গত ৭ দিনের ক্যাশ ফ্লো ও বাকি বিক্রি
          </h3>
          <p className="text-[11px] text-slate-500">
            যেকোনো দিনের বার ট্যাপ/হোভার করে বিস্তারিত দেখুন
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1.5 text-emerald-700">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            আদায় ও নগদ
          </span>
          <span className="inline-flex items-center gap-1.5 text-rose-700">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
            বাকি বিক্রি
          </span>
          <span className="inline-flex items-center gap-1.5 text-amber-700">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            দোকান খরচ
          </span>
        </div>
      </div>

      {/* Active Day Pill */}
      {activeDay && (
        <div className="px-3.5 py-2 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num">
          <span className="font-bold text-slate-800">
            তারিখ: {formatNumberText(activeDay.shortLabel, numeralFormat)}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-emerald-700 font-bold">
              আদায়: ৳ {formatMaskedAmount(activeDay.cashIn, numeralFormat, hideBalances)}
            </span>
            <span className="text-rose-700 font-bold">
              বাকি: ৳ {formatMaskedAmount(activeDay.dueAdded, numeralFormat, hideBalances)}
            </span>
            <span className="text-amber-700 font-bold">
              খরচ: ৳ {formatMaskedAmount(activeDay.expense, numeralFormat, hideBalances)}
            </span>
          </div>
        </div>
      )}

      {/* Responsive SVG Grouped Bar Chart */}
      <div className="w-full overflow-hidden">
        <svg viewBox="0 0 420 155" className="w-full h-40 select-none" role="img" aria-label="৭ দিনের ক্যাশ ফ্লো চার্ট">
          {/* Subtle Horizontal Grid Lines */}
          {[0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = 122 - ratio * 102;
            return (
              <line
                key={ratio}
                x1="12"
                y1={y}
                x2="408"
                y2={y}
                stroke="currentColor"
                strokeOpacity="0.08"
                strokeDasharray="3 3"
              />
            );
          })}
          <line x1="12" y1="122" x2="408" y2="122" stroke="currentColor" strokeOpacity="0.18" />

          {dailyData.map((d, idx) => {
            const groupX = 18 + idx * 56;
            const hCash = Math.max(d.cashIn > 0 ? 4 : 0, Math.round((d.cashIn / maxVal) * 100));
            const hDue = Math.max(d.dueAdded > 0 ? 4 : 0, Math.round((d.dueAdded / maxVal) * 100));
            const hExp = Math.max(d.expense > 0 ? 4 : 0, Math.round((d.expense / maxVal) * 100));
            const isActive = hoveredIdx === idx;

            return (
              <g
                key={d.iso}
                onMouseEnter={() => setHoveredIdx(idx)}
                onClick={() => setHoveredIdx(idx)}
                className="cursor-pointer"
              >
                <rect
                  x={groupX - 4}
                  y="14"
                  width="46"
                  height="130"
                  rx="8"
                  fill="currentColor"
                  fillOpacity={isActive ? 0.06 : 0}
                />
                {/* Bar 1: Cash In */}
                <rect
                  x={groupX}
                  y={122 - hCash}
                  width="11"
                  height={hCash}
                  rx="3.5"
                  fill="#10b981"
                  opacity={isActive || hoveredIdx === null ? 0.95 : 0.65}
                />
                {/* Bar 2: Due Added */}
                <rect
                  x={groupX + 13}
                  y={122 - hDue}
                  width="11"
                  height={hDue}
                  rx="3.5"
                  fill="#e11d48"
                  opacity={isActive || hoveredIdx === null ? 0.92 : 0.65}
                />
                {/* Bar 3: Expense */}
                <rect
                  x={groupX + 26}
                  y={122 - hExp}
                  width="11"
                  height={hExp}
                  rx="3.5"
                  fill="#f59e0b"
                  opacity={isActive || hoveredIdx === null ? 0.92 : 0.65}
                />
                <text
                  x={groupX + 18.5}
                  y="141"
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight={isActive ? '700' : '500'}
                  fill="currentColor"
                  fillOpacity={isActive ? 0.95 : 0.62}
                >
                  {numeralFormat === 'bn' ? toBnDigits(d.shortLabel) : d.shortLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

interface CollectionDonutChartProps {
  totalDue: number;
  cashPaid: number;
  bankPaid: number;
  remaining: number;
  numeralFormat: NumeralFormat;
  hideBalances?: boolean;
}

export function CollectionDonutChart({
  totalDue,
  cashPaid,
  bankPaid,
  remaining,
  numeralFormat,
  hideBalances = false,
}: CollectionDonutChartProps) {
  const denom = Math.max(1, cashPaid + bankPaid + remaining, totalDue);
  const cashPct = Math.round((cashPaid / denom) * 100);
  const bankPct = Math.round((bankPaid / denom) * 100);
  const collectedPct = Math.min(100, cashPct + bankPct);
  const remPct = Math.max(0, 100 - collectedPct);

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const cashDash = (cashPct / 100) * circumference;
  const bankDash = (bankPct / 100) * circumference;
  const remDash = Math.max(0, circumference - cashDash - bankDash);

  return (
    <div className="glass-card rounded-3xl p-4 sm:p-5 flex flex-col justify-between gap-4">
      <div>
        <h3 className="font-display-bn text-sm sm:text-base font-bold text-slate-900">
          আদায় ও বকেয়ার অনুপাত
        </h3>
        <p className="text-[11px] text-slate-500">নগদ বনাম ব্যাংক/বিকাশ বনাম অবশিষ্ট বাকি</p>
      </div>

      <div className="flex items-center justify-around gap-4">
        <div className="relative w-32 h-32 shrink-0">
          <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
            <circle
              cx="55"
              cy="55"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.08"
              strokeWidth="12"
            />
            {remaining > 0 && (
              <circle
                cx="55"
                cy="55"
                r={radius}
                fill="none"
                stroke="#e11d48"
                strokeWidth="12"
                strokeDasharray={`${remDash} ${circumference}`}
                strokeDashoffset={-(cashDash + bankDash)}
              />
            )}
            {bankPaid > 0 && (
              <circle
                cx="55"
                cy="55"
                r={radius}
                fill="none"
                stroke="#0ea5e9"
                strokeWidth="12"
                strokeDasharray={`${bankDash} ${circumference}`}
                strokeDashoffset={-cashDash}
              />
            )}
            {cashPaid > 0 && (
              <circle
                cx="55"
                cy="55"
                r={radius}
                fill="none"
                stroke="#10b981"
                strokeWidth="12"
                strokeDasharray={`${cashDash} ${circumference}`}
                strokeDashoffset={0}
              />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-display-bn text-xl font-extrabold text-slate-900 font-mono-num leading-none">
              {formatNumberText(collectedPct, numeralFormat)}%
            </span>
            <span className="text-[10px] font-semibold text-slate-500 mt-0.5">আদায়</span>
          </div>
        </div>

        <div className="space-y-2.5 flex-1 min-w-0 text-xs font-mono-num">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 truncate">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
              নগদ ({formatNumberText(cashPct, numeralFormat)}%)
            </span>
            <span className="font-bold text-emerald-700 shrink-0">
              ৳ {formatMaskedAmount(cashPaid, numeralFormat, hideBalances)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 truncate">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-500 shrink-0" />
              ব্যাংক ({formatNumberText(bankPct, numeralFormat)}%)
            </span>
            <span className="font-bold text-sky-700 shrink-0">
              ৳ {formatMaskedAmount(bankPaid, numeralFormat, hideBalances)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 truncate">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
              বাকি ({formatNumberText(remPct, numeralFormat)}%)
            </span>
            <span className="font-bold text-rose-700 shrink-0">
              ৳ {formatMaskedAmount(remaining, numeralFormat, hideBalances)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
