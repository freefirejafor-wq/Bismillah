import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Plus,
  Receipt,
  Trash2,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import type { CashMemo, Expense, ShopProfile, Transaction } from '../types.ts';
import {
  formatAmount,
  formatNumberText,
  getTodayDateLabel,
  getTodayIsoDate,
  isTodayDateStr,
  parseFlexibleNumber,
} from '../utils/bengali.ts';

const EXPENSE_CATEGORIES = [
  'লেবার মজুরি',
  'গাড়ি/ভ্যান ভাড়া',
  'দোকান/বিদ্যুৎ বিল',
  'নাস্তা/আপ্যায়ন',
  'মালামাল আনলোড',
  'অন্যান্য খরচ',
] as const;

interface ExpensesViewProps {
  expenses: Expense[];
  transactions: Transaction[];
  cashMemos: CashMemo[];
  shop: ShopProfile;
  onAddExpense: (payload: {
    category: string;
    amount: number;
    dateStr: string;
    isoDate: string;
    note: string;
  }) => Promise<void>;
  onDeleteExpense: (expense: Expense) => Promise<void>;
}

export function ExpensesView({
  expenses,
  transactions,
  cashMemos,
  shop,
  onAddExpense,
  onDeleteExpense,
}: ExpensesViewProps) {
  const fmt = shop.numeralFormat;
  const todayIso = getTodayIsoDate();
  const todayLabel = getTodayDateLabel(fmt);

  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [isoDate, setIsoDate] = useState(todayIso);
  const [filterMode, setFilterMode] = useState<'today' | 'month' | 'all'>('today');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const todayStats = useMemo(() => {
    const ledgerCashToday = transactions.reduce(
      (sum, tx) => (tx.type === 'cash' && isTodayDateStr(tx.dateStr) ? sum + tx.amount : sum),
      0
    );
    const memoCashToday = cashMemos.reduce(
      (sum, m) => (m.paymentMethod === 'cash' && m.isoDate === todayIso ? sum + m.paidAmount : sum),
      0
    );
    const expenseToday = expenses.reduce(
      (sum, e) => (e.isoDate === todayIso ? sum + e.amount : sum),
      0
    );
    const totalCashIn = ledgerCashToday + memoCashToday;
    const netCashInHand = totalCashIn - expenseToday;
    return { ledgerCashToday, memoCashToday, totalCashIn, expenseToday, netCashInHand };
  }, [transactions, cashMemos, expenses, todayIso]);

  const monthPrefix = todayIso.slice(0, 7);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (filterMode === 'today') return e.isoDate === todayIso;
      if (filterMode === 'month') return e.isoDate.startsWith(monthPrefix);
      return true;
    });
  }, [expenses, filterMode, todayIso, monthPrefix]);

  const filteredTotal = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses]
  );

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    filteredExpenses.forEach((e) => {
      map.set(e.category, (map.get(e.category) ?? 0) + e.amount);
    });
    return Array.from(map.entries())
      .map(([cat, total]) => ({ category: cat, total }))
      .sort((a, b) => b.total - a.total);
  }, [filteredExpenses]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFlexibleNumber(amountText);
    if (amount <= 0) {
      setError('সঠিক খরচের টাকার পরিমাণ লিখুন।');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const [y, m, d] = (isoDate || todayIso).split('-');
      const displayDate = d && m && y ? `${d}.${m}.${y.slice(-2)}` : todayLabel;
      await onAddExpense({
        category,
        amount,
        dateStr: formatNumberText(displayDate, fmt),
        isoDate: isoDate || todayIso,
        note: note.trim().slice(0, 200),
      });
      setAmountText('');
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'খরচ সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Net Cash-in-Hand Hero Card */}
      <section className="glass-panel rounded-[28px] overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-[#991B1B] to-[#7F1D1D] text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-white/15 border border-white/25 flex items-center justify-center">
              <Wallet className="w-4 h-4 text-[#FCE89C]" />
            </div>
            <div>
              <h2 className="font-display-bn text-base sm:text-lg font-bold">
                দৈনিক খরচ ও আসল ক্যাশবক্স
              </h2>
              <p className="text-[11px] text-rose-100/85 font-mono-num">
                আজকের তারিখ: {todayLabel}
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-rose-100/90 font-semibold">আজ হাতে আসল ক্যাশ</p>
            <p className="font-display-bn text-2xl sm:text-3xl font-extrabold font-mono-num text-[#FCE89C]">
              ৳ {formatAmount(todayStats.netCashInHand, fmt)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 divide-x divide-slate-200/80 py-4 px-3 text-center bg-white/85">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">আজ নগদ আদায় + মেমো</p>
            <p className="mt-1 text-base sm:text-lg font-bold text-emerald-700 font-mono-num">
              + ৳ {formatAmount(todayStats.totalCashIn, fmt)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500">আজকের মোট খরচ</p>
            <p className="mt-1 text-base sm:text-lg font-bold text-[#B91C1C] font-mono-num">
              − ৳ {formatAmount(todayStats.expenseToday, fmt)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500">নিট ক্যাশব্যালেন্স</p>
            <p
              className={`mt-1 text-base sm:text-lg font-bold font-mono-num ${
                todayStats.netCashInHand >= 0 ? 'text-slate-900' : 'text-[#B91C1C]'
              }`}
            >
              ৳ {formatAmount(todayStats.netCashInHand, fmt)}
            </p>
          </div>
        </div>
      </section>

      {/* Add Expense Form */}
      <section className="glass-card rounded-[28px] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display-bn text-base font-bold text-slate-900 inline-flex items-center gap-2">
            <TrendingDown className="w-4 h-4 text-[#B91C1C]" />
            <span>নতুন খরচ যোগ করুন</span>
          </h3>
        </div>

        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold text-[#991B1B]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Category Selector */}
          <div className="flex flex-wrap gap-1.5">
            {EXPENSE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 text-xs font-bold rounded-full cursor-pointer transition-all ${
                  category === cat
                    ? 'glass-btn-crimson text-white'
                    : 'glass-btn-frosted text-slate-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">টাকার পরিমাণ (৳)</label>
              <input
                type="text"
                inputMode="decimal"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                placeholder="যেমন: ৫০০"
                className="w-full px-3.5 py-2.5 text-base font-bold glass-input rounded-xl focus:outline-none focus:border-[#B91C1C] font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">তারিখ</label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="date"
                  value={isoDate}
                  onChange={(e) => setIsoDate(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 text-sm font-semibold glass-input rounded-xl focus:outline-none focus:border-[#B91C1C] font-mono-num"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">বিবরণ / নোট</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="যেমন: ইট আনলোড ৪ জন লেবার"
                maxLength={200}
                className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[#B91C1C]"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 text-sm font-bold text-white glass-btn-crimson disabled:opacity-50 rounded-full inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{saving ? 'সেভ হচ্ছে...' : 'খরচ সংরক্ষণ করুন'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Filter + Category Breakdown + History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-5 glass-card rounded-[28px] p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display-bn text-base font-bold text-slate-900">খাতভিত্তিক খরচ</h3>
            <span className="text-sm font-bold text-[#B91C1C] font-mono-num">
              ৳ {formatAmount(filteredTotal, fmt)}
            </span>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-full text-xs font-bold">
            {(
              [
                ['today', 'আজকে'],
                ['month', 'এই মাস'],
                ['all', 'সব সময়'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterMode(key)}
                className={`px-3 py-1 rounded-full cursor-pointer transition-all ${
                  filterMode === key ? 'glass-btn-crimson text-white' : 'text-slate-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {categoryBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">এই সময়ে কোনো খরচ রেকর্ড হয়নি।</p>
          ) : (
            <div className="space-y-2.5 pt-1">
              {categoryBreakdown.map((row) => {
                const pct = filteredTotal > 0 ? Math.max(6, Math.round((row.total / filteredTotal) * 100)) : 0;
                return (
                  <div key={row.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-slate-800">{row.category}</span>
                      <span className="text-[#B91C1C] font-mono-num">
                        ৳ {formatAmount(row.total, fmt)}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-200/80 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#B91C1C] to-amber-500 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-7 glass-card rounded-[28px] overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between">
            <h3 className="font-display-bn text-base font-bold text-slate-900 inline-flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#991B1B]" />
              <span>খরচের তালিকা ({formatNumberText(filteredExpenses.length, fmt)})</span>
            </h3>
          </div>

          {filteredExpenses.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              কোনো খরচের এন্ট্রি পাওয়া যায়নি। উপরের ফর্ম থেকে আজকের খরচ যোগ করুন।
            </div>
          ) : (
            <div className="divide-y divide-slate-200/75 max-h-[420px] overflow-y-auto">
              {filteredExpenses.map((exp) => (
                <div
                  key={exp.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-rose-50/35 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-900">{exp.category}</span>
                      <span className="text-[11px] font-semibold text-slate-500 font-mono-num">
                        · {formatNumberText(exp.dateStr, fmt)}
                      </span>
                    </div>
                    {exp.note && (
                      <p className="text-xs text-slate-600 truncate mt-0.5">{exp.note}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="text-sm sm:text-base font-bold text-[#B91C1C] font-mono-num">
                      − ৳ {formatAmount(exp.amount, fmt)}
                    </span>
                    <button
                      type="button"
                      disabled={deletingId === exp.id}
                      onClick={async () => {
                        setDeletingId(exp.id);
                        try {
                          await onDeleteExpense(exp);
                        } finally {
                          setDeletingId(null);
                        }
                      }}
                      title="খরচ মুছে ফেলুন"
                      className="p-1.5 text-slate-400 hover:text-[#B91C1C] hover:bg-rose-50 rounded-full cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
