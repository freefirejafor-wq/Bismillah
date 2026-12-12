import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Download,
  History,
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  Receipt,
  Trash2,
  TrendingDown,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CashMemo,
  Expense,
  ShopProfile,
  StaffAttendanceLog,
  StaffAttendanceStatus,
  StaffMember,
  StaffSalaryType,
  SupplierTransaction,
  Transaction,
} from '../types.ts';
import {
  computeDailyCashSummary,
  formatAmount,
  formatIsoDateDisplay,
  formatNumberText,
  getTodayDateLabel,
  getTodayIsoDate,
  parseFlexibleNumber,
  toEnDigits,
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
  supplierTransactions?: SupplierTransaction[];
  openingCash?: number;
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
  onEditExpense?: (
    expense: Expense,
    updates: {
      category: string;
      amount: number;
      dateStr: string;
      isoDate: string;
      note: string;
    }
  ) => Promise<void>;
  onDeleteExpense: (expense: Expense) => Promise<void>;
  onAddStaff?: (member: Omit<StaffMember, 'id'>) => void;
  onUpdateStaff?: (member: StaffMember) => void;
  onDeleteStaff?: (staffId: string) => void;
  onSaveStaffLog?: (log: Omit<StaffAttendanceLog, 'id'>) => void;
  onDeleteStaffLog?: (logId: string) => void;
}

export function ExpensesView({
  expenses,
  transactions,
  cashMemos,
  supplierTransactions = [],
  openingCash = 0,
  shop,
  staffMembers = [],
  staffLogs = [],
  onAddExpense,
  onEditExpense,
  onDeleteExpense,
  onAddStaff,
  onUpdateStaff,
  onDeleteStaff,
  onSaveStaffLog,
  onDeleteStaffLog,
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

  // Inline Expense Edit State
  const [editingExpId, setEditingExpId] = useState<string | null>(null);
  const [editExpCat, setEditExpCat] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [editExpAmount, setEditExpAmount] = useState('');
  const [editExpIsoDate, setEditExpIsoDate] = useState(todayIso);
  const [editExpNote, setEditExpNote] = useState('');
  const [editExpSaving, setEditExpSaving] = useState(false);
  const [editExpErr, setEditExpErr] = useState<string | null>(null);

  // Staff State
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState('ড্রাইভার');
  const [staffMobile, setStaffMobile] = useState('');
  const [staffSalaryType, setStaffSalaryType] = useState<StaffSalaryType>('monthly');
  const [staffWage, setStaffWage] = useState('');
  const [staffDate, setStaffDate] = useState(todayIso);
  const [staffMonth, setStaffMonth] = useState(todayIso.slice(0, 7));
  const [khorakiMap, setKhorakiMap] = useState<Record<string, string>>({});
  const [payNoteMap, setPayNoteMap] = useState<Record<string, string>>({});
  const [syncingStaffId, setSyncingStaffId] = useState<string | null>(null);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [editSalType, setEditSalType] = useState<StaffSalaryType>('monthly');
  const [editSalAmt, setEditSalAmt] = useState('');
  const [detailStaffId, setDetailStaffId] = useState<string | null>(null);
  const [modalPayAmount, setModalPayAmount] = useState('');
  const [modalPayDate, setModalPayDate] = useState(todayIso);
  const [modalPayNote, setModalPayNote] = useState('খোরাকি / অগ্রিম');
  const [modalSyncExpense, setModalSyncExpense] = useState(false);
  const [attendanceSyncExpense, setAttendanceSyncExpense] = useState(false);
  const [confirmDeleteExpId, setConfirmDeleteExpId] = useState<string | null>(null);
  const [confirmDeleteStaffId, setConfirmDeleteStaffId] = useState<string | null>(null);
  const [confirmDeleteLogId, setConfirmDeleteLogId] = useState<string | null>(null);

  const todayStats = useMemo(
    () =>
      computeDailyCashSummary({
        todayIso,
        openingCash,
        transactions,
        cashMemos,
        expenses,
        supplierTransactions,
      }),
    [todayIso, openingCash, transactions, cashMemos, expenses, supplierTransactions]
  );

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
    const amt = parseFlexibleNumber(staffWage);
    onAddStaff({
      name: staffName.trim().slice(0, 80),
      role: staffRole.trim().slice(0, 50) || 'স্টাফ',
      mobile: staffMobile.trim().slice(0, 25),
      salaryType: staffSalaryType,
      monthlySalary: staffSalaryType === 'monthly' ? amt : 0,
      dailyWage: staffSalaryType === 'daily' ? amt : 0,
    });
    setStaffName('');
    setStaffMobile('');
    setStaffWage('');
  };

  const getStaffEffectiveType = (m: StaffMember): StaffSalaryType => {
    if (m.salaryType) return m.salaryType;
    if ((m.monthlySalary ?? 0) > 0) return 'monthly';
    return m.dailyWage > 0 ? 'daily' : 'monthly';
  };

  const getStaffBasePay = (m: StaffMember): number => {
    const sType = getStaffEffectiveType(m);
    return sType === 'monthly' ? m.monthlySalary ?? 0 : m.dailyWage;
  };

  const staffMonthlySummary = useMemo(() => {
    const map = new Map<
      string,
      {
        earned: number;
        taken: number;
        remaining: number;
        presentDays: number;
        halfDays: number;
        paymentLogs: StaffAttendanceLog[];
      }
    >();

    staffMembers.forEach((m) => {
      const sType = getStaffEffectiveType(m);
      const monthLogs = staffLogs.filter(
        (l) => l.staffId === m.id && l.isoDate.startsWith(staffMonth)
      );
      let presentDays = 0;
      let halfDays = 0;
      let dailyEarned = 0;
      let taken = 0;
      const paymentLogs: StaffAttendanceLog[] = [];

      monthLogs.forEach((l) => {
        if (l.entryType !== 'payment') {
          if (l.status === 'present') presentDays += 1;
          else if (l.status === 'half') halfDays += 1;
          dailyEarned += l.wageAmount || 0;
        }
        if ((l.advancePaid || 0) > 0) {
          taken += l.advancePaid;
          paymentLogs.push(l);
        }
      });

      paymentLogs.sort((a, b) => b.isoDate.localeCompare(a.isoDate));
      const earned = sType === 'monthly' ? m.monthlySalary ?? 0 : dailyEarned;
      map.set(m.id, {
        earned,
        taken,
        remaining: earned - taken,
        presentDays,
        halfDays,
        paymentLogs,
      });
    });

    let totalPayroll = 0;
    let totalTaken = 0;
    map.forEach((v) => {
      totalPayroll += v.earned;
      totalTaken += v.taken;
    });

    return { map, totalPayroll, totalTaken, totalRemaining: totalPayroll - totalTaken };
  }, [staffMembers, staffLogs, staffMonth]);

  const handleGiveStaffPayment = async (
    member: StaffMember,
    amount: number,
    dateIso: string,
    payNote: string,
    syncExpense: boolean
  ) => {
    if (!onSaveStaffLog || amount <= 0) return;
    setSyncingStaffId(member.id);
    try {
      onSaveStaffLog({
        staffId: member.id,
        staffName: member.name,
        isoDate: dateIso,
        status: 'present',
        wageAmount: 0,
        advancePaid: amount,
        note: payNote.trim() || 'খোরাকি / অগ্রিম',
        syncedToExpense: syncExpense,
        entryType: 'payment',
      });

      if (syncExpense) {
        await onAddExpense({
          category: 'লেবার মজুরি',
          amount,
          dateStr: formatIsoDateDisplay(dateIso, fmt) || todayLabel,
          isoDate: dateIso,
          note: `${member.name} (${member.role}) - ${payNote.trim() || 'খোরাকি/অগ্রিম'}`,
        });
      }
    } finally {
      setSyncingStaffId(null);
    }
  };

  const handleMarkAttendance = async (
    member: StaffMember,
    status: StaffAttendanceStatus,
    syncExpense = false
  ) => {
    if (!onSaveStaffLog) return;
    const sType = getStaffEffectiveType(member);
    const wageAmount =
      sType === 'daily'
        ? status === 'present'
          ? member.dailyWage
          : status === 'half'
          ? Math.round(member.dailyWage / 2)
          : 0
        : 0;
    const advancePaid = parseFlexibleNumber(khorakiMap[member.id] ?? '');

    onSaveStaffLog({
      staffId: member.id,
      staffName: member.name,
      isoDate: staffDate,
      status,
      wageAmount,
      advancePaid: 0,
      note: status === 'present' ? 'হাজির' : status === 'half' ? 'অর্ধেক দিন' : 'অনুপস্থিত',
      syncedToExpense: false,
      entryType: 'attendance',
    });

    if (advancePaid > 0) {
      await handleGiveStaffPayment(
        member,
        advancePaid,
        staffDate,
        payNoteMap[member.id] || 'খোরাকি / অগ্রিম',
        syncExpense
      );
      setKhorakiMap((prev) => ({ ...prev, [member.id]: '' }));
      setPayNoteMap((prev) => ({ ...prev, [member.id]: '' }));
    }
  };

  const staffLogsForDate = useMemo(() => {
    const map = new Map<string, StaffAttendanceLog>();
    staffLogs.forEach((l) => {
      if (l.isoDate === staffDate && l.entryType !== 'payment') map.set(l.staffId, l);
    });
    return map;
  }, [staffLogs, staffDate]);

  const detailStaff = useMemo(
    () => staffMembers.find((m) => m.id === detailStaffId) ?? null,
    [staffMembers, detailStaffId]
  );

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
            <p className="text-[11px] text-white/90 font-semibold">এখন গল্লায় নিট নগদ</p>
            <p className="font-display-bn text-2xl sm:text-3xl font-extrabold font-mono-num text-[#FCE89C]">
              ৳ {formatAmount(todayStats.netCashInHand, fmt)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 py-4 px-3 text-center bg-white/85">
          <div className="py-1 sm:py-0">
            <p className="text-[11px] font-semibold text-slate-500">সকালের ক্যাশ</p>
            <p className="mt-1 text-base sm:text-lg font-bold text-slate-800 font-mono-num">
              ৳ {formatAmount(openingCash, fmt)}
            </p>
          </div>
          <div className="py-1 sm:py-0">
            <p className="text-[11px] font-semibold text-slate-500">+ নগদ আদায় ও মেমো</p>
            <p className="mt-1 text-base sm:text-lg font-bold text-emerald-700 font-mono-num">
              + ৳ {formatAmount(todayStats.totalCashIn, fmt)}
            </p>
          </div>
          <div className="py-1 sm:py-0">
            <p className="text-[11px] font-semibold text-slate-500">− আজ খরচ ও মহাজন</p>
            <p className="mt-1 text-base sm:text-lg font-bold accent-text font-mono-num">
              − ৳ {formatAmount(todayStats.totalCashOut, fmt)}
            </p>
            {todayStats.supplierCashToday > 0 && (
              <p className="text-[10px] text-slate-500 font-mono-num">
                খরচ {formatAmount(todayStats.expenseToday, fmt)} + মহাজন {formatAmount(todayStats.supplierCashToday, fmt)}
              </p>
            )}
          </div>
          <div className="py-1 sm:py-0">
            <p className="text-[11px] font-semibold text-slate-500">নিট ক্যাশব্যালেন্স</p>
            <p
              className={`mt-1 text-base sm:text-lg font-bold font-mono-num ${
                todayStats.netCashInHand >= 0 ? 'text-slate-900' : 'accent-text'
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
          {/* Monthly Payroll Summary Banner */}
          <section className="glass-card rounded-[28px] overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50/90 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display-bn text-base font-bold text-slate-900">
                  মাসিক বেতন ও খোরাকি সারাংশ
                </h3>
                <p className="text-[11px] text-slate-500">
                  মাস ও তারিখ অনুযায়ী কে কবে কত টাকা নিল এবং শেষে কত পাবে
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="month"
                  value={staffMonth}
                  onChange={(e) => setStaffMonth(e.target.value)}
                  className="px-3 py-1.5 text-xs font-bold glass-input rounded-xl font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 divide-x divide-slate-200/80 py-3.5 px-3 text-center">
              <div>
                <p className="text-[11px] font-semibold text-slate-500">মোট নির্ধারিত বেতন</p>
                <p className="mt-0.5 text-base sm:text-lg font-extrabold text-slate-900 font-mono-num">
                  ৳ {formatAmount(staffMonthlySummary.totalPayroll, fmt)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500">এই মাসে নিয়েছে</p>
                <p className="mt-0.5 text-base sm:text-lg font-extrabold text-amber-700 font-mono-num">
                  ৳ {formatAmount(staffMonthlySummary.totalTaken, fmt)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500">বাকি বেতন পাবে</p>
                <p className="mt-0.5 text-base sm:text-lg font-extrabold accent-text font-mono-num">
                  ৳ {formatAmount(staffMonthlySummary.totalRemaining, fmt)}
                </p>
              </div>
            </div>
          </section>

          {/* Add Staff Form */}
          <form onSubmit={handleAddStaffMember} className="glass-card rounded-[28px] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display-bn text-base font-bold text-slate-900 inline-flex items-center gap-2">
                <UserPlus className="w-4 h-4 accent-text" />
                <span>নতুন স্টাফ / ড্রাইভার / লেবার যোগ করুন</span>
              </h3>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-full text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setStaffSalaryType('monthly')}
                  className={`px-3 py-1 rounded-full cursor-pointer ${
                    staffSalaryType === 'monthly' ? 'glass-btn-crimson text-white' : 'text-slate-600'
                  }`}
                >
                  মাসিক বেতন
                </button>
                <button
                  type="button"
                  onClick={() => setStaffSalaryType('daily')}
                  className={`px-3 py-1 rounded-full cursor-pointer ${
                    staffSalaryType === 'daily' ? 'glass-btn-crimson text-white' : 'text-slate-600'
                  }`}
                >
                  দৈনিক হাজিরা
                </button>
              </div>
            </div>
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
                placeholder="পদবি (ড্রাইভার/লেবার/ম্যানেজার)"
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
                placeholder={staffSalaryType === 'monthly' ? 'মাসিক বেতন (৳)' : 'দৈনিক মজুরি (৳)'}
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

          {/* Daily Cash Payout & Attendance Register */}
          <section className="glass-card rounded-[28px] overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50/90 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display-bn text-base font-bold text-slate-900">
                  স্টাফ তালিকা, দৈনিক টাকা প্রদান ও হাজিরা
                </h3>
                <p className="text-[11px] text-slate-500">
                  নামের ওপর ট্যাপ করলে কে কোন দিন কত টাকা নিল তার সম্পূর্ণ তালিকা খুলবে
                </p>
              </div>
              <input
                type="date"
                value={staffDate}
                onChange={(e) => {
                  setStaffDate(e.target.value);
                  if (e.target.value) setStaffMonth(e.target.value.slice(0, 7));
                }}
                className="px-3 py-1.5 text-xs font-bold glass-input rounded-xl font-mono-num"
              />
            </div>

            <div className="px-5 py-2.5 bg-amber-50/70 border-b border-amber-200/70 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={attendanceSyncExpense}
                  onChange={(e) => setAttendanceSyncExpense(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent-700)] rounded"
                />
                <span>হাজিরা বা খোরাকি দিলে অটো দোকানের দৈনিক খরচে যোগ করুন</span>
              </label>
              <span className="text-[10px] font-semibold text-amber-800">
                {attendanceSyncExpense ? 'অটো খরচ চালু' : 'শুধু স্টাফ হিসাবে থাকবে'}
              </span>
            </div>

            {staffMembers.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                এখনো কোনো স্টাফ বা লেবার যোগ করা হয়নি।
              </div>
            ) : (
              <div className="divide-y divide-slate-200/75">
                {staffMembers.map((m) => {
                  const attLog = staffLogsForDate.get(m.id);
                  const sType = getStaffEffectiveType(m);
                  const basePay = getStaffBasePay(m);
                  const mStats = staffMonthlySummary.map.get(m.id) ?? {
                    earned: 0,
                    taken: 0,
                    remaining: 0,
                    presentDays: 0,
                    halfDays: 0,
                    paymentLogs: [],
                  };

                  return (
                    <div key={m.id} className="p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setDetailStaffId(m.id);
                                setModalPayDate(staffDate);
                                setModalPayAmount('');
                              }}
                              className="font-display-bn font-bold text-base text-slate-900 hover:accent-text cursor-pointer text-left"
                            >
                              {m.name}
                            </button>
                            <span className="text-xs font-semibold text-slate-500">({m.role})</span>
                            {attLog && (
                              <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                আজ: {attLog.note}
                              </span>
                            )}
                          </div>

                          {/* Salary Edit or Display */}
                          {editingStaff?.id === m.id ? (
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <select
                                value={editSalType}
                                onChange={(e) => setEditSalType(e.target.value as StaffSalaryType)}
                                className="px-2 py-1 text-xs font-bold glass-input rounded-lg"
                              >
                                <option value="monthly">মাসিক বেতন</option>
                                <option value="daily">দৈনিক মজুরি</option>
                              </select>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={editSalAmt}
                                onChange={(e) => setEditSalAmt(e.target.value)}
                                placeholder="টাকার পরিমাণ"
                                className="w-28 px-2.5 py-1 text-xs font-bold glass-input rounded-lg font-mono-num"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const val = parseFlexibleNumber(editSalAmt);
                                  onUpdateStaff?.({
                                    ...m,
                                    salaryType: editSalType,
                                    monthlySalary: editSalType === 'monthly' ? val : 0,
                                    dailyWage: editSalType === 'daily' ? val : 0,
                                  });
                                  setEditingStaff(null);
                                }}
                                className="px-3 py-1 text-xs font-bold bg-emerald-600 text-white rounded-lg cursor-pointer"
                              >
                                সেভ
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingStaff(null)}
                                className="px-2 py-1 text-xs font-bold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
                              >
                                বাতিল
                              </button>
                            </div>
                          ) : (
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-mono-num">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingStaff(m);
                                  setEditSalType(sType);
                                  setEditSalAmt(basePay > 0 ? String(basePay) : '');
                                }}
                                className="inline-flex items-center gap-1 font-bold text-indigo-700 hover:underline cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>
                                  {basePay > 0
                                    ? `${sType === 'monthly' ? 'মাসিক বেতন' : 'দৈনিক মজুরি'}: ৳ ${formatAmount(basePay, fmt)}`
                                    : '+ বেতন সেট করুন'}
                                </span>
                              </button>
                              <span className="text-slate-300">·</span>
                              <span className="font-bold text-amber-700">
                                নিয়েছে: ৳ {formatAmount(mStats.taken, fmt)}
                              </span>
                              <span className="text-slate-300">·</span>
                              <span
                                className={`font-extrabold ${
                                  mStats.remaining >= 0 ? 'accent-text' : 'text-emerald-700'
                                }`}
                              >
                                {mStats.remaining >= 0
                                  ? `পাবে: ৳ ${formatAmount(mStats.remaining, fmt)}`
                                  : `অগ্রিম বেশি: ৳ ${formatAmount(Math.abs(mStats.remaining), fmt)}`}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setDetailStaffId(m.id);
                              setModalPayDate(staffDate);
                              setModalPayAmount('');
                            }}
                            className="px-3 py-1.5 rounded-full glass-btn-frosted text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5 accent-text" />
                            <span>হিসাব ({formatNumberText(mStats.paymentLogs.length, fmt)})</span>
                          </button>
                          {onDeleteStaff && (
                            confirmDeleteStaffId === m.id ? (
                              <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-full px-2 py-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteStaffId(null);
                                    onDeleteStaff(m.id);
                                  }}
                                  className="px-2 py-0.5 text-[10px] font-bold text-white bg-[var(--accent-700)] rounded-full cursor-pointer"
                                >
                                  মুছুন
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteStaffId(null)}
                                  className="px-1.5 py-0.5 text-[10px] font-bold text-slate-600 cursor-pointer"
                                >
                                  না
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteStaffId(m.id)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                                title="মুছে ফেলুন"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      {/* Quick Cash Advance / Attendance Controls */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={khorakiMap[m.id] ?? ''}
                          onChange={(e) =>
                            setKhorakiMap((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          placeholder="টাকা (খোরাকি/অগ্রিম)"
                          className="w-32 px-2.5 py-1.5 text-xs glass-input rounded-xl font-mono-num"
                        />
                        <input
                          type="text"
                          value={payNoteMap[m.id] ?? ''}
                          onChange={(e) =>
                            setPayNoteMap((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          placeholder="কারণ (ঐচ্ছিক)"
                          className="w-28 px-2.5 py-1.5 text-xs glass-input rounded-xl"
                        />
                        <button
                          type="button"
                          disabled={syncingStaffId === m.id || parseFlexibleNumber(khorakiMap[m.id] ?? '') <= 0}
                          onClick={async () => {
                            const amt = parseFlexibleNumber(khorakiMap[m.id] ?? '');
                            if (amt <= 0) return;
                            await handleGiveStaffPayment(
                              m,
                              amt,
                              staffDate,
                              payNoteMap[m.id] || 'খোরাকি / অগ্রিম',
                              attendanceSyncExpense
                            );
                            setKhorakiMap((prev) => ({ ...prev, [m.id]: '' }));
                            setPayNoteMap((prev) => ({ ...prev, [m.id]: '' }));
                          }}
                          className="px-3 py-1.5 rounded-full glass-btn-crimson text-white text-[11px] font-bold cursor-pointer disabled:opacity-40"
                        >
                          {syncingStaffId === m.id
                            ? '...'
                            : attendanceSyncExpense
                            ? 'খরচে ও হিসাবে দিন'
                            : 'বেতন/অগ্রিম দিন'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleMarkAttendance(m, 'present', attendanceSyncExpense)}
                          className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold cursor-pointer ${
                            attLog?.status === 'present'
                              ? 'bg-emerald-600 text-white'
                              : 'glass-btn-frosted text-emerald-700'
                          }`}
                        >
                          হাজির
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleMarkAttendance(m, 'half', attendanceSyncExpense)}
                          className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold cursor-pointer ${
                            attLog?.status === 'half'
                              ? 'bg-amber-600 text-white'
                              : 'glass-btn-frosted text-amber-700'
                          }`}
                        >
                          অর্ধেক
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Individual Staff Monthly Statement Modal ("কে কোন দিন কত নিল") */}
          {detailStaff && (() => {
            const sType = getStaffEffectiveType(detailStaff);
            const mStats = staffMonthlySummary.map.get(detailStaff.id) ?? {
              earned: 0,
              taken: 0,
              remaining: 0,
              presentDays: 0,
              halfDays: 0,
              paymentLogs: [],
            };
            const digits = toEnDigits(detailStaff.mobile).replace(/\D/g, '');
            const phone = digits.startsWith('01') && digits.length === 11 ? `88${digits}` : digits;
            const waText =
              `আসসালামু আলাইকুম ${detailStaff.name},\n` +
              `${shop.shopName} — মাসিক বেতন হিসাব (${formatNumberText(staffMonth, 'bn')}):\n` +
              `• নির্ধারিত বেতন: ${formatAmount(mStats.earned, 'bn')} টাকা\n` +
              `• মোট নেওয়া (খোরাকি/অগ্রিম): ${formatAmount(mStats.taken, 'bn')} টাকা\n` +
              `• অবশিষ্ট পাওনা: ${formatAmount(mStats.remaining, 'bn')} টাকা\n` +
              (mStats.paymentLogs.length > 0
                ? `\nলেনদেন:\n` +
                  mStats.paymentLogs
                    .map(
                      (l) =>
                        `- ${formatIsoDateDisplay(l.isoDate, 'bn')}: ${formatAmount(l.advancePaid, 'bn')}৳ (${l.note})`
                    )
                    .join('\n')
                : '');

            if (typeof document === 'undefined') return null;
            return createPortal(
              <div
                className="fixed inset-0 z-[65] bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
                onClick={(e) => {
                  if (e.target === e.currentTarget) setDetailStaffId(null);
                }}
              >
                <div className="glass-modal w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl overflow-hidden max-h-[90vh] flex flex-col animate-modal-rise">
                  <div className="pro-brand-gradient px-5 py-4 text-white flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display-bn text-base sm:text-lg font-bold truncate">
                        {detailStaff.name} ({detailStaff.role})
                      </h3>
                      <p className="text-[11px] text-white/80 font-mono-num">
                        মাসিক হিসাব: {formatNumberText(staffMonth, fmt)} ·{' '}
                        {sType === 'monthly'
                          ? `মাসিক বেতন ৳ ${formatAmount(mStats.earned, fmt)}`
                          : `হাজির ${formatNumberText(mStats.presentDays, fmt)} দিন`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailStaffId(null)}
                      className="p-2 rounded-full hover:bg-white/15 text-white cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Monthly Summary Strip */}
                  <div className="grid grid-cols-3 divide-x divide-slate-200/80 py-3 px-2 bg-slate-50/90 border-b border-slate-200/80 text-center font-mono-num">
                    <div>
                      <p className="text-[10px] font-bold text-slate-500">নির্ধারিত বেতন</p>
                      <p className="text-sm sm:text-base font-extrabold text-slate-900">
                        ৳ {formatAmount(mStats.earned, fmt)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-500">মোট নিয়েছে</p>
                      <p className="text-sm sm:text-base font-extrabold text-amber-700">
                        ৳ {formatAmount(mStats.taken, fmt)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-500">মাস শেষে পাবে</p>
                      <p className="text-sm sm:text-base font-extrabold accent-text">
                        ৳ {formatAmount(mStats.remaining, fmt)}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
                    {/* Add Payment on Any Date */}
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const amt = parseFlexibleNumber(modalPayAmount);
                        if (amt <= 0) return;
                        await handleGiveStaffPayment(
                          detailStaff,
                          amt,
                          modalPayDate,
                          modalPayNote,
                          modalSyncExpense
                        );
                        setModalPayAmount('');
                      }}
                      className="p-3.5 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-2.5"
                    >
                      <p className="text-xs font-bold text-slate-800">নতুন টাকা / খোরাকি / বেতন দিন</p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={modalPayAmount}
                          onChange={(e) => setModalPayAmount(e.target.value)}
                          placeholder="টাকা (৳) *"
                          required
                          className="px-3 py-2 text-xs font-bold glass-input rounded-xl font-mono-num"
                        />
                        <input
                          type="date"
                          value={modalPayDate}
                          onChange={(e) => setModalPayDate(e.target.value)}
                          className="px-2.5 py-2 text-xs glass-input rounded-xl font-mono-num"
                        />
                        <input
                          type="text"
                          value={modalPayNote}
                          onChange={(e) => setModalPayNote(e.target.value)}
                          placeholder="বিবরণ (খোরাকি/অগ্রিম)"
                          className="col-span-2 sm:col-span-1 px-3 py-2 text-xs glass-input rounded-xl"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={modalSyncExpense}
                            onChange={(e) => setModalSyncExpense(e.target.checked)}
                            className="accent-[var(--accent-700)]"
                          />
                          <span>দোকানের দৈনিক খরচেও যোগ করুন</span>
                        </label>
                        <button
                          type="submit"
                          disabled={syncingStaffId === detailStaff.id}
                          className="px-4 py-1.5 rounded-full glass-btn-crimson text-white text-xs font-bold cursor-pointer"
                        >
                          সেভ করুন
                        </button>
                      </div>
                    </form>

                    {/* Date-by-date Payment History */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-slate-700">
                          কোন দিন কত টাকা নিল ({formatNumberText(mStats.paymentLogs.length, fmt)}টি এন্ট্রি)
                        </h4>
                        {phone.length >= 10 && (
                          <a
                            href={`https://wa.me/${phone}?text=${encodeURIComponent(waText)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1 rounded-full bg-green-50 text-green-700 border border-green-200 text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>WhatsApp হিসাব</span>
                          </a>
                        )}
                      </div>

                      {mStats.paymentLogs.length === 0 ? (
                        <p className="p-4 text-center text-xs text-slate-500 rounded-2xl border border-slate-200/75">
                          এই মাসে এখনো কোনো টাকা নেওয়ার রেকর্ড নেই।
                        </p>
                      ) : (
                        <div className="rounded-2xl border border-slate-200/80 divide-y divide-slate-200/70">
                          {mStats.paymentLogs.map((log) => (
                            <div
                              key={log.id}
                              className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-slate-900 font-mono-num">
                                  {formatIsoDateDisplay(log.isoDate, fmt)} · {log.note}
                                </p>
                                {log.syncedToExpense && (
                                  <p className="text-[10px] text-emerald-700">✓ দোকানের খরচে যুক্ত</p>
                                )}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-extrabold accent-text font-mono-num">
                                  ৳ {formatAmount(log.advancePaid, fmt)}
                                </span>
                                {onDeleteStaffLog && (
                                  confirmDeleteLogId === log.id ? (
                                    <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-full px-2 py-0.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setConfirmDeleteLogId(null);
                                          onDeleteStaffLog(log.id);
                                        }}
                                        className="px-1.5 py-0.5 text-[10px] font-bold text-white bg-[var(--accent-700)] rounded-full cursor-pointer"
                                      >
                                        মুছুন
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteLogId(null)}
                                        className="px-1 py-0.5 text-[10px] font-bold text-slate-600 cursor-pointer"
                                      >
                                        না
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteLogId(log.id)}
                                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                      title="মুছে ফেলুন"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>,
              document.body
            );
          })()}
        </div>
      ) : (
        <>
          {/* Add Expense Form */}
          <section className="no-print glass-card rounded-[28px] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display-bn text-base font-bold text-slate-900 inline-flex items-center gap-2">
                <TrendingDown className="w-4 h-4 accent-text" />
                <span>নতুন খরচ যোগ করুন</span>
              </h3>
            </div>

            {error && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold accent-text">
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
                    className="w-full px-3.5 py-2.5 text-base font-bold glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)] font-mono-num"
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
                      className="w-full pl-9 pr-3 py-2.5 text-sm font-semibold glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)] font-mono-num"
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
                    className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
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
                <span className="text-sm font-bold accent-text font-mono-num">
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
                          <span className="accent-text font-mono-num">
                            ৳ {formatAmount(row.total, fmt)}
                          </span>
                        </div>
                        <div className="h-2 bg-slate-200/80 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-[var(--accent-700)] to-amber-500 rounded-full"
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
                  <Receipt className="w-4 h-4 accent-text" />
                  <span>খরচের তালিকা ({formatNumberText(filteredExpenses.length, fmt)})</span>
                </h3>
              </div>

              {filteredExpenses.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  কোনো খরচের এন্ট্রি পাওয়া যায়নি। উপরের ফর্ম থেকে আজকের খরচ যোগ করুন।
                </div>
              ) : (
                <div className="divide-y divide-slate-200/75 max-h-[460px] overflow-y-auto">
                  {filteredExpenses.map((exp) => {
                    const isEditing = editingExpId === exp.id;
                    if (isEditing) {
                      return (
                        <div key={exp.id} className="px-4 sm:px-5 py-3.5 bg-indigo-50/60 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-indigo-900">খরচ সম্পাদনা করুন</span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingExpId(null);
                                setEditExpErr(null);
                              }}
                              className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                              aria-label="বাতিল"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                          {editExpErr && (
                            <p className="text-xs font-semibold accent-text bg-rose-50 border border-rose-200 rounded-xl px-2.5 py-1.5">
                              {editExpErr}
                            </p>
                          )}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <select
                              value={editExpCat}
                              onChange={(e) => setEditExpCat(e.target.value)}
                              className="px-2.5 py-2 text-xs font-bold glass-input rounded-xl"
                            >
                              {EXPENSE_CATEGORIES.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                              {!EXPENSE_CATEGORIES.includes(editExpCat as (typeof EXPENSE_CATEGORIES)[number]) && (
                                <option value={editExpCat}>{editExpCat}</option>
                              )}
                            </select>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={editExpAmount}
                              onChange={(e) => setEditExpAmount(e.target.value)}
                              placeholder="টাকা"
                              className="px-2.5 py-2 text-xs font-bold glass-input rounded-xl font-mono-num"
                            />
                            <input
                              type="date"
                              value={editExpIsoDate}
                              onChange={(e) => setEditExpIsoDate(e.target.value)}
                              className="px-2.5 py-2 text-xs font-semibold glass-input rounded-xl font-mono-num"
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={editExpNote}
                              onChange={(e) => setEditExpNote(e.target.value)}
                              maxLength={300}
                              placeholder="বিবরণ / নোট"
                              className="flex-1 min-w-[160px] px-2.5 py-2 text-xs glass-input rounded-xl"
                            />
                            <button
                              type="button"
                              disabled={editExpSaving}
                              onClick={async () => {
                                if (!onEditExpense) return;
                                const amt = Math.round(parseFlexibleNumber(editExpAmount));
                                if (amt <= 0) {
                                  setEditExpErr('সঠিক টাকার পরিমাণ লিখুন।');
                                  return;
                                }
                                const safeIso = editExpIsoDate || todayIso;
                                setEditExpSaving(true);
                                setEditExpErr(null);
                                try {
                                  await onEditExpense(exp, {
                                    category: editExpCat,
                                    amount: amt,
                                    isoDate: safeIso,
                                    dateStr: formatIsoDateDisplay(safeIso, fmt),
                                    note: editExpNote.trim().slice(0, 300),
                                  });
                                  setEditingExpId(null);
                                } catch (err) {
                                  setEditExpErr(
                                    err instanceof Error ? err.message : 'খরচ আপডেট করা যায়নি।'
                                  );
                                } finally {
                                  setEditExpSaving(false);
                                }
                              }}
                              className="px-3.5 py-2 text-xs font-bold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 rounded-full cursor-pointer"
                            >
                              {editExpSaving ? 'সেভ হচ্ছে...' : 'আপডেট করুন'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingExpId(null);
                                setEditExpErr(null);
                              }}
                              className="px-3 py-2 text-xs font-bold text-slate-600 bg-white border border-slate-200 rounded-full cursor-pointer"
                            >
                              বাতিল
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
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
                        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                          <span className="text-sm sm:text-base font-bold accent-text font-mono-num">
                            − ৳ {formatAmount(exp.amount, fmt)}
                          </span>
                          {onEditExpense && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingExpId(exp.id);
                                setEditExpCat(exp.category);
                                setEditExpAmount(String(exp.amount));
                                setEditExpIsoDate(exp.isoDate || todayIso);
                                setEditExpNote(exp.note || '');
                                setEditExpErr(null);
                                setConfirmDeleteExpId(null);
                              }}
                              title="খরচ সম্পাদনা করুন"
                              className="p-1.5 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 rounded-full cursor-pointer transition-colors"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {confirmDeleteExpId === exp.id ? (
                            <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-full px-2 py-0.5">
                              <button
                                type="button"
                                disabled={deletingId === exp.id}
                                onClick={async () => {
                                  setDeletingId(exp.id);
                                  setConfirmDeleteExpId(null);
                                  try {
                                    await onDeleteExpense(exp);
                                  } finally {
                                    setDeletingId(null);
                                  }
                                }}
                                className="px-2 py-0.5 text-[11px] font-bold text-white bg-[var(--accent-700)] rounded-full cursor-pointer"
                              >
                                মুছুন
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteExpId(null)}
                                className="px-1.5 py-0.5 text-[11px] font-bold text-slate-600 cursor-pointer"
                              >
                                না
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={deletingId === exp.id}
                              onClick={() => setConfirmDeleteExpId(exp.id)}
                              title="খরচ মুছে ফেলুন"
                              className="p-1.5 text-slate-400 hover:accent-text hover:bg-rose-50 rounded-full cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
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
            <div className="pt-8 flex items-end justify-between text-xs text-slate-700">
              <span>{shop.shopName}</span>
              <div className="flex flex-col items-center">
                <img
                  src="./assets/owner-signature.png"
                  alt="মালিকের স্বাক্ষর"
                  className="h-10 w-auto object-contain mb-0.5 select-none pointer-events-none"
                />
                <span className="border-t border-slate-500 px-4 pt-1 font-bold">
                  মালিকের স্বাক্ষর ({shop.shopProprietor || shop.shopName})
                </span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
