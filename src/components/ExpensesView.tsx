import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  Plus,
  Printer,
  Receipt,
  Trash2,
  TrendingDown,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  CashMemo,
  Expense,
  ShopProfile,
  StaffAttendanceLog,
  StaffAttendanceStatus,
  StaffMember,
  Transaction,
} from '../types.ts';
import {
  formatAmount,
  formatIsoDateDisplay,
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
  staffMembers?: StaffMember[];
  staffLogs?: StaffAttendanceLog[];
  onAddExpense: (payload: {
    category: string;
    amount: number;
    dateStr: string;
    isoDate: string;
    note: string;
  }) => Promise<void>;
  onDeleteExpense: (expense: Expense) => Promise<void>;
  onAddStaff?: (member: Omit<StaffMember, 'id'>) => void;
  onDeleteStaff?: (staffId: string) => void;
  onSaveStaffLog?: (log: Omit<StaffAttendanceLog, 'id'>) => void;
}

export function ExpensesView({
  expenses,
  transactions,
  cashMemos,
  shop,
  staffMembers = [],
  staffLogs = [],
  onAddExpense,
  onDeleteExpense,
  onAddStaff,
  onDeleteStaff,
  onSaveStaffLog,
}: ExpensesViewProps) {
  const fmt = shop.numeralFormat;
  const todayIso = getTodayIsoDate();
  const todayLabel = getTodayDateLabel(fmt);

  const [viewTab, setViewTab] = useState<'expenses' | 'staff'>('expenses');

  // Expense Form State
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [isoDate, setIsoDate] = useState(todayIso);
  const [filterMode, setFilterMode] = useState<'today' | 'month' | 'custom' | 'all'>('today');
  const [fromDate, setFromDate] = useState(todayIso.slice(0, 8) + '01');
  const [toDate, setToDate] = useState(todayIso);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Staff State
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState('লেবার / হেল্পার');
  const [staffMobile, setStaffMobile] = useState('');
  const [staffWage, setStaffWage] = useState('500');
  const [staffDate, setStaffDate] = useState(todayIso);
  const [khorakiMap, setKhorakiMap] = useState<Record<string, string>>({});
  const [syncingStaffId, setSyncingStaffId] = useState<string | null>(null);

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
      if (filterMode === 'custom') {
        if (fromDate && e.isoDate < fromDate) return false;
        if (toDate && e.isoDate > toDate) return false;
        return true;
      }
      return true;
    });
  }, [expenses, filterMode, todayIso, monthPrefix, fromDate, toDate]);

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

  const handleExportExpensesCsv = () => {
    const headers = ['তারিখ', 'খাত', 'টাকা', 'নোট'];
    const rows = filteredExpenses.map((e) => [e.dateStr, e.category, String(e.amount), e.note || '']);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${shop.shopName}_খরচ_${todayIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddStaffMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffName.trim() || !onAddStaff) return;
    onAddStaff({
      name: staffName.trim().slice(0, 80),
      role: staffRole.trim().slice(0, 50) || 'স্টাফ',
      mobile: staffMobile.trim().slice(0, 25),
      dailyWage: parseFlexibleNumber(staffWage),
    });
    setStaffName('');
    setStaffMobile('');
  };

  const handleMarkAttendance = async (
    member: StaffMember,
    status: StaffAttendanceStatus,
    syncExpense = false
  ) => {
    if (!onSaveStaffLog) return;
    const wageAmount =
      status === 'present'
        ? member.dailyWage
        : status === 'half'
        ? Math.round(member.dailyWage / 2)
        : 0;
    const advancePaid = parseFlexibleNumber(khorakiMap[member.id] ?? '');
    const payout = advancePaid > 0 ? advancePaid : wageAmount;

    onSaveStaffLog({
      staffId: member.id,
      staffName: member.name,
      isoDate: staffDate,
      status,
      wageAmount,
      advancePaid,
      note: status === 'present' ? 'পূর্ণ হাজিরা' : status === 'half' ? 'অর্ধেক দিন' : 'অনুপস্থিত',
      syncedToExpense: syncExpense,
    });

    if (syncExpense && payout > 0) {
      setSyncingStaffId(member.id);
      try {
        await onAddExpense({
          category: 'লেবার মজুরি',
          amount: payout,
          dateStr: formatIsoDateDisplay(staffDate, fmt) || todayLabel,
          isoDate: staffDate,
          note: `${member.name} (${member.role}) - ${
            advancePaid > 0 ? 'খোরাকি/অগ্রিম' : 'দৈনিক হাজিরা'
          }`,
        });
      } finally {
        setSyncingStaffId(null);
      }
    }
  };

  const staffLogsForDate = useMemo(() => {
    const map = new Map<string, StaffAttendanceLog>();
    staffLogs.forEach((l) => {
      if (l.isoDate === staffDate) map.set(l.staffId, l);
    });
    return map;
  }, [staffLogs, staffDate]);

  return (
    <div className="space-y-4">
      {/* Net Cash-in-Hand Hero Card */}
      <section className="no-print glass-panel rounded-[28px] overflow-hidden">
        <div className="px-5 py-4 pro-brand-gradient text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-white/15 border border-white/25 flex items-center justify-center">
              <Wallet className="w-4 h-4 text-[#FCE89C]" />
            </div>
            <div>
              <h2 className="font-display-bn text-base sm:text-lg font-bold">
                দৈনিক খরচ, স্টাফ হাজিরা ও ক্যাশবক্স
              </h2>
              <p className="text-[11px] text-white/85 font-mono-num">
                আজকের তারিখ: {todayLabel}
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-white/90 font-semibold">আজ হাতে আসল ক্যাশ</p>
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

        {/* Sub-tab Switcher */}
        <div className="px-4 py-2.5 bg-slate-50/90 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-full text-xs font-bold">
            <button
              type="button"
              onClick={() => setViewTab('expenses')}
              className={`px-3.5 py-1.5 rounded-full cursor-pointer transition-all inline-flex items-center gap-1.5 ${
                viewTab === 'expenses' ? 'glass-btn-crimson text-white' : 'text-slate-700'
              }`}
            >
              <TrendingDown className="w-3.5 h-3.5" />
              <span>দোকানের খরচ</span>
            </button>
            <button
              type="button"
              onClick={() => setViewTab('staff')}
              className={`px-3.5 py-1.5 rounded-full cursor-pointer transition-all inline-flex items-center gap-1.5 ${
                viewTab === 'staff' ? 'glass-btn-crimson text-white' : 'text-slate-700'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>স্টাফ ও লেবার হাজিরা ({formatNumberText(staffMembers.length, fmt)})</span>
            </button>
          </div>

          {viewTab === 'expenses' && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleExportExpensesCsv}
                className="px-3 py-1.5 rounded-full glass-btn-frosted text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-full glass-btn-frosted text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>প্রিন্ট / PDF</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {viewTab === 'staff' ? (
        <div className="no-print space-y-4">
          {/* Add Staff Form */}
          <form onSubmit={handleAddStaffMember} className="glass-card rounded-[28px] p-5 space-y-3">
            <h3 className="font-display-bn text-base font-bold text-slate-900 inline-flex items-center gap-2">
              <UserPlus className="w-4 h-4 accent-text" />
              <span>নতুন স্টাফ / লেবার / ড্রাইভার যোগ করুন</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="text"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="নাম *"
                required
                className="px-3 py-2 text-sm glass-input rounded-xl"
              />
              <input
                type="text"
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value)}
                placeholder="পদবি (লেবার/ড্রাইভার/ম্যানেজার)"
                className="px-3 py-2 text-sm glass-input rounded-xl"
              />
              <input
                type="text"
                value={staffMobile}
                onChange={(e) => setStaffMobile(e.target.value)}
                placeholder="মোবাইল"
                className="px-3 py-2 text-sm glass-input rounded-xl font-mono-num"
              />
              <input
                type="text"
                inputMode="numeric"
                value={staffWage}
                onChange={(e) => setStaffWage(e.target.value)}
                placeholder="দৈনিক মজুরি (৳)"
                className="px-3 py-2 text-sm glass-input rounded-xl font-mono-num"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2 rounded-full glass-btn-crimson text-white text-xs font-bold cursor-pointer"
            >
              স্টাফ যোগ করুন
            </button>
          </form>

          {/* Daily Attendance Register */}
          <section className="glass-card rounded-[28px] overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50/90 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display-bn text-base font-bold text-slate-900">
                দৈনিক হাজিরা ও খোরাকি খাতা
              </h3>
              <input
                type="date"
                value={staffDate}
                onChange={(e) => setStaffDate(e.target.value)}
                className="px-3 py-1.5 text-xs font-bold glass-input rounded-xl font-mono-num"
              />
            </div>

            {staffMembers.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                এখনো কোনো স্টাফ বা লেবার যোগ করা হয়নি।
              </div>
            ) : (
              <div className="divide-y divide-slate-200/75">
                {staffMembers.map((m) => {
                  const log = staffLogsForDate.get(m.id);
                  return (
                    <div key={m.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-slate-900">
                          {m.name}{' '}
                          <span className="text-xs font-normal text-slate-500">({m.role})</span>
                        </p>
                        <p className="text-xs text-slate-500 font-mono-num">
                          দৈনিক মজুরি: ৳ {formatAmount(m.dailyWage, fmt)}
                          {log && (
                            <span className="ml-2 font-bold text-emerald-700">
                              · {log.note} (৳ {formatAmount(log.wageAmount, fmt)})
                              {log.syncedToExpense ? ' ✓ খরচে যুক্ত' : ''}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={khorakiMap[m.id] ?? ''}
                          onChange={(e) =>
                            setKhorakiMap((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          placeholder="খোরাকি ৳"
                          className="w-24 px-2.5 py-1.5 text-xs glass-input rounded-xl font-mono-num"
                        />
                        <button
                          type="button"
                          onClick={() => void handleMarkAttendance(m, 'present', false)}
                          className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold cursor-pointer ${
                            log?.status === 'present'
                              ? 'bg-emerald-600 text-white'
                              : 'glass-btn-frosted text-emerald-700'
                          }`}
                        >
                          হাজির
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleMarkAttendance(m, 'half', false)}
                          className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold cursor-pointer ${
                            log?.status === 'half'
                              ? 'bg-amber-600 text-white'
                              : 'glass-btn-frosted text-amber-700'
                          }`}
                        >
                          অর্ধেক
                        </button>
                        <button
                          type="button"
                          disabled={syncingStaffId === m.id}
                          onClick={() => void handleMarkAttendance(m, 'present', true)}
                          className="px-3 py-1.5 rounded-full glass-btn-crimson text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          {syncingStaffId === m.id ? '...' : 'খরচে দিন'}
                        </button>
                        {onDeleteStaff && (
                          <button
                            type="button"
                            onClick={() => onDeleteStaff(m.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="মুছে ফেলুন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <>
          {/* Add Expense Form */}
          <section className="no-print glass-card rounded-[28px] p-5 space-y-4">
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
          <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-4">
            <section className="lg:col-span-5 glass-card rounded-[28px] p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display-bn text-base font-bold text-slate-900">খাতভিত্তিক খরচ</h3>
                <span className="text-sm font-bold text-[#B91C1C] font-mono-num">
                  ৳ {formatAmount(filteredTotal, fmt)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-2xl text-xs font-bold">
                {(
                  [
                    ['today', 'আজকে'],
                    ['month', 'এই মাস'],
                    ['custom', 'তারিখ রেঞ্জ'],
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

              {filterMode === 'custom' && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="px-2.5 py-1.5 text-xs glass-input rounded-xl font-mono-num"
                  />
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="px-2.5 py-1.5 text-xs glass-input rounded-xl font-mono-num"
                  />
                </div>
              )}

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

          {/* Printable Expense A4 Sheet */}
          <div className="hidden print-only print-sheet bg-white text-black p-6 space-y-4">
            <div className="border-b-2 border-red-800 pb-3 flex items-start justify-between">
              <div>
                <h1 className="text-2xl font-extrabold text-red-800">{shop.shopName}</h1>
                <p className="text-xs">{shop.shopAddress} · {shop.shopPhone}</p>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold">দোকান খরচের রিপোর্ট</p>
                <p className="text-xs font-mono-num">প্রিন্ট তারিখ: {todayLabel}</p>
              </div>
            </div>
            <table className="w-full border-collapse border border-slate-400 text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 p-2 text-center">নং</th>
                  <th className="border border-slate-400 p-2 text-left">তারিখ</th>
                  <th className="border border-slate-400 p-2 text-left">খরচের খাত</th>
                  <th className="border border-slate-400 p-2 text-left">বিবরণ</th>
                  <th className="border border-slate-400 p-2 text-right">টাকা (৳)</th>
                </tr>
              </thead>
              <tbody>
                {filteredExpenses.map((exp, idx) => (
                  <tr key={exp.id}>
                    <td className="border border-slate-400 p-2 text-center font-mono-num">
                      {formatNumberText(idx + 1, fmt)}
                    </td>
                    <td className="border border-slate-400 p-2 font-mono-num">{exp.dateStr}</td>
                    <td className="border border-slate-400 p-2 font-bold">{exp.category}</td>
                    <td className="border border-slate-400 p-2">{exp.note || '—'}</td>
                    <td className="border border-slate-400 p-2 text-right font-bold font-mono-num">
                      {formatAmount(exp.amount, fmt)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold">
                  <td colSpan={4} className="border border-slate-400 p-2 text-right">মোট খরচ:</td>
                  <td className="border border-slate-400 p-2 text-right font-mono-num">
                    ৳ {formatAmount(filteredTotal, fmt)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
