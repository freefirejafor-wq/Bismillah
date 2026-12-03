import { useMemo, useState } from 'react';
import { Calendar, ChevronRight, Search } from 'lucide-react';
import type { NumeralFormat, Transaction, TransactionType } from '../types.ts';
import {
  formatAmount,
  formatNumberText,
  getAvatarTone,
  getBengaliInitial,
  isTodayDateStr,
} from '../utils/bengali.ts';

interface TransactionsViewProps {
  transactions: Transaction[];
  numeralFormat: NumeralFormat;
  onSelectCustomerId?: (customerId: string) => void;
}

export function TransactionsView({
  transactions,
  numeralFormat,
  onSelectCustomerId,
}: TransactionsViewProps) {
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [todayOnly, setTodayOnly] = useState(false);
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (todayOnly && !isTodayDateStr(t.dateStr)) return false;
      if (q) {
        const hit =
          t.customerName.toLowerCase().includes(q) ||
          t.note.toLowerCase().includes(q) ||
          (t.material ?? '').toLowerCase().includes(q) ||
          (t.siteName ?? '').toLowerCase().includes(q) ||
          t.dateStr.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [transactions, typeFilter, todayOnly, search]);

  const summary = useMemo(() => {
    return filtered.reduce(
      (acc, t) => {
        if (t.type === 'cash') acc.cash += t.amount;
        else if (t.type === 'bank') acc.bank += t.amount;
        else if (t.type === 'due_added') acc.dueAdded += t.amount;
        else if (t.type === 'return') acc.returns += t.amount;
        else if (t.type === 'discount') acc.discounts += t.amount;
        return acc;
      },
      { cash: 0, bank: 0, dueAdded: 0, returns: 0, discounts: 0 }
    );
  }, [filtered]);

  return (
    <div className="space-y-4">
      <div className="glass-card rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100/90 border border-slate-200/90 rounded-full text-xs font-bold">
              <button
                type="button"
                onClick={() => setTypeFilter('all')}
                className={`px-3 py-1.5 rounded-full cursor-pointer transition-all ${
                  typeFilter === 'all'
                    ? 'glass-btn-crimson text-white'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                সব ({formatNumberText(transactions.length, numeralFormat)})
              </button>
              <button
                type="button"
                onClick={() => setTypeFilter('cash')}
                className={`px-3 py-1.5 rounded-full cursor-pointer transition-all ${
                  typeFilter === 'cash'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-emerald-700 hover:bg-emerald-50'
                }`}
              >
                নগদ পেলাম
              </button>
              <button
                type="button"
                onClick={() => setTypeFilter('bank')}
                className={`px-3 py-1.5 rounded-full cursor-pointer transition-all ${
                  typeFilter === 'bank'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-sky-700 hover:bg-sky-50'
                }`}
              >
                ব্যাংক/বিকাশ
              </button>
              <button
                type="button"
                onClick={() => setTypeFilter('due_added')}
                className={`px-3 py-1.5 rounded-full cursor-pointer transition-all ${
                  typeFilter === 'due_added'
                    ? 'glass-btn-crimson text-white'
                    : 'text-[#B91C1C] hover:bg-rose-50'
                }`}
              >
                দিলাম / বাকি
              </button>
              <button
                type="button"
                onClick={() => setTypeFilter('return')}
                className={`px-3 py-1.5 rounded-full cursor-pointer transition-all ${
                  typeFilter === 'return'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-amber-700 hover:bg-amber-50'
                }`}
              >
                মাল ফেরত
              </button>
              <button
                type="button"
                onClick={() => setTypeFilter('discount')}
                className={`px-3 py-1.5 rounded-full cursor-pointer transition-all ${
                  typeFilter === 'discount'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'text-purple-700 hover:bg-purple-50'
                }`}
              >
                ছাড়/মওকুফ
              </button>
            </div>

            <button
              type="button"
              onClick={() => setTodayOnly((prev) => !prev)}
              className={`px-3.5 py-2 text-xs font-bold rounded-full border inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                todayOnly
                  ? 'bg-amber-50 text-amber-800 border-amber-300 shadow-xs'
                  : 'glass-btn-frosted text-slate-700 hover:text-slate-950'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>শুধু আজকের</span>
            </button>
          </div>

          <div className="relative min-w-[230px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="নাম, মালামাল, তারিখ বা নোট খুঁজুন..."
              className="w-full pl-10 pr-4 py-2 text-sm glass-input rounded-full placeholder:text-slate-400 focus:outline-none focus:border-[#B91C1C]"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm font-mono-num">
          <span className="text-slate-600 font-semibold">
            {formatNumberText(filtered.length, numeralFormat)}টি লেনদেন
          </span>
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <div>
              <span className="text-slate-500">নগদ পেলাম: </span>
              <span className="font-bold text-emerald-700">
                ৳ {formatAmount(summary.cash, numeralFormat)}
              </span>
            </div>
            <div>
              <span className="text-slate-500">ব্যাংক/বিকাশ: </span>
              <span className="font-bold text-sky-700">
                ৳ {formatAmount(summary.bank, numeralFormat)}
              </span>
            </div>
            <div>
              <span className="text-slate-500">দিলাম/বাকি: </span>
              <span className="font-bold text-[#B91C1C]">
                ৳ {formatAmount(summary.dueAdded, numeralFormat)}
              </span>
            </div>
            {(summary.returns > 0 || summary.discounts > 0) && (
              <div>
                <span className="text-slate-500">ফেরত/ছাড়: </span>
                <span className="font-bold text-amber-700">
                  ৳ {formatAmount(summary.returns + summary.discounts, numeralFormat)}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="glass-card rounded-3xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {todayOnly
              ? 'আজকের তারিখে এখনো কোনো লেনদেন রেকর্ড করা হয়নি।'
              : 'খোঁজা বা ফিল্টার অনুযায়ী কোনো লেনদেন পাওয়া যায়নি।'}
          </div>
        ) : (
          <div className="divide-y divide-slate-200/75">
            {filtered.map((tx) => {
              const initial = getBengaliInitial(tx.customerName);
              const avatarTone = getAvatarTone(tx.customerName);
              const isDue = tx.type === 'due_added';
              return (
                <div
                  key={tx.id}
                  className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-rose-50/40 transition-colors"
                >
                  <button
                    type="button"
                    disabled={!onSelectCustomerId}
                    onClick={() => onSelectCustomerId?.(tx.customerId)}
                    className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer group"
                  >
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ${avatarTone}`}
                    >
                      {initial}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-sm sm:text-base text-slate-900 group-hover:text-[#991B1B] truncate inline-flex items-center gap-1 transition-colors">
                        <span>{tx.customerName}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </p>
                      <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500 mt-0.5">
                        <span
                          className={`font-bold ${
                            tx.type === 'cash'
                              ? 'text-emerald-700'
                              : tx.type === 'bank'
                              ? 'text-sky-700'
                              : tx.type === 'return'
                              ? 'text-amber-700'
                              : tx.type === 'discount'
                              ? 'text-purple-700'
                              : 'text-[#B91C1C]'
                          }`}
                        >
                          {tx.type === 'cash'
                            ? 'নগদ পেলাম'
                            : tx.type === 'bank'
                            ? 'ব্যাংক/বিকাশ'
                            : tx.type === 'return'
                            ? tx.material
                              ? `মাল ফেরত (${tx.material})`
                              : 'মাল ফেরত'
                            : tx.type === 'discount'
                            ? 'ছাড় / মওকুফ'
                            : tx.material
                            ? `দিলাম (${tx.material})`
                            : 'দিলাম / বাকি'}
                        </span>
                        {tx.siteName && (
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                            {tx.siteName}
                          </span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">
                          {formatNumberText(tx.dateStr, numeralFormat)}
                        </span>
                        {tx.note && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[180px] sm:max-w-md text-slate-600">
                              {tx.note}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>

                  <span
                    className={`text-sm sm:text-base font-bold font-mono-num shrink-0 ${
                      isDue
                        ? 'text-[#B91C1C]'
                        : tx.type === 'return'
                        ? 'text-amber-700'
                        : tx.type === 'discount'
                        ? 'text-purple-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {isDue ? '+' : '−'} ৳ {formatAmount(tx.amount, numeralFormat)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
