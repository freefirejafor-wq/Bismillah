import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Building2,
  Calculator,
  CalendarClock,
  Camera,
  Check,
  ClipboardList,
  Edit3,
  FileText,
  Landmark,
  MessageCircle,
  Phone,
  Receipt,
  Tag,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import type {
  ActiveTab,
  CashMemo,
  Customer,
  Expense,
  HalkhataSession,
  ShopProfile,
  StockItem,
  Supplier,
  SupplierTransaction,
  Transaction,
} from '../types.ts';
import {
  buildWhatsAppReminderUrl,
  formatIsoDateDisplay,
  formatMaskedAmount,
  formatNumberText,
  getAvatarTone,
  getBengaliInitial,
  getPromiseDateStatus,
  getRemainingBalance,
  getTelHref,
  getTodayDateLabel,
  getTodayIsoDate,
  isTodayDateStr,
  parseFlexibleNumber,
} from '../utils/bengali.ts';
import { CashFlowBarChart, CollectionDonutChart } from './ProCharts.tsx';

interface OverviewViewProps {
  customers: Customer[];
  transactions: Transaction[];
  expenses: Expense[];
  suppliers: Supplier[];
  supplierTransactions: SupplierTransaction[];
  cashMemos: CashMemo[];
  stockItems: StockItem[];
  shop: ShopProfile;
  halkhata: HalkhataSession;
  isClosed: boolean;
  hideBalances: boolean;
  openingCash: number;
  onSaveOpeningCash: (amount: number) => void;
  onNavigate: (tab: ActiveTab) => void;
  onSelectCustomer: (customer: Customer) => void;
  onQuickPay: (customer: Customer) => void;
  onOpenScanner: () => void;
  onOpenMarketRates: () => void;
}

export function OverviewView({
  customers,
  transactions,
  expenses,
  suppliers,
  supplierTransactions,
  cashMemos,
  stockItems,
  shop,
  halkhata,
  isClosed,
  hideBalances,
  openingCash,
  onSaveOpeningCash,
  onNavigate,
  onSelectCustomer,
  onQuickPay,
  onOpenScanner,
  onOpenMarketRates,
}: OverviewViewProps) {
  const fmt = shop.numeralFormat;
  const todayIso = getTodayIsoDate();
  const todayLabel = getTodayDateLabel(fmt);

  const [editingOpening, setEditingOpening] = useState(false);
  const [openingInput, setOpeningInput] = useState(String(openingCash || ''));

  const ledgerStats = useMemo(() => {
    let totalDue = 0;
    let cashPaid = 0;
    let bankPaid = 0;
    let remaining = 0;
    customers.forEach((c) => {
      totalDue += c.totalDue;
      cashPaid += c.cashPaid;
      bankPaid += c.bankPaid;
      remaining += getRemainingBalance(c);
    });
    const collected = cashPaid + bankPaid;
    const pct = totalDue > 0 ? Math.min(100, Math.round((collected / totalDue) * 100)) : 0;
    return { totalDue, cashPaid, bankPaid, remaining, collected, pct };
  }, [customers]);

  const dailyRegister = useMemo(() => {
    let custCashToday = 0;
    let custBankToday = 0;
    let dueAddedToday = 0;
    transactions.forEach((tx) => {
      if (!isTodayDateStr(tx.dateStr)) return;
      if (tx.type === 'cash') custCashToday += tx.amount;
      else if (tx.type === 'bank') custBankToday += tx.amount;
      else dueAddedToday += tx.amount;
    });

    let memoCashToday = 0;
    let memoBankToday = 0;
    cashMemos.forEach((m) => {
      if (m.isoDate !== todayIso && !isTodayDateStr(m.dateStr)) return;
      if (m.paymentMethod === 'cash') memoCashToday += m.paidAmount || m.totalAmount;
      else if (m.paymentMethod === 'bank') memoBankToday += m.paidAmount || m.totalAmount;
    });

    const expenseToday = expenses.reduce((sum, ex) => {
      return ex.isoDate === todayIso || isTodayDateStr(ex.dateStr) ? sum + ex.amount : sum;
    }, 0);

    const supplierCashToday = supplierTransactions.reduce((sum, st) => {
      if (st.type === 'cash_paid' && isTodayDateStr(st.dateStr)) {
        return sum + st.amount;
      }
      return sum;
    }, 0);

    const totalCashIn = custCashToday + memoCashToday;
    const totalCashOut = expenseToday + supplierCashToday;
    const closingCash = openingCash + totalCashIn - totalCashOut;
    const totalBankIn = custBankToday + memoBankToday;

    return {
      custCashToday,
      memoCashToday,
      dueAddedToday,
      expenseToday,
      supplierCashToday,
      totalCashIn,
      totalCashOut,
      closingCash,
      totalBankIn,
    };
  }, [transactions, cashMemos, expenses, supplierTransactions, todayIso, openingCash]);

  const supplierPayableTotal = useMemo(
    () => suppliers.reduce((sum, s) => sum + Math.max(0, s.totalPayable - s.totalPaid), 0),
    [suppliers]
  );

  const lowStockItems = useMemo(
    () => stockItems.filter((item) => item.quantity <= item.minThreshold),
    [stockItems]
  );

  const dueReminders = useMemo(() => {
    return customers
      .filter((c) => {
        const st = getPromiseDateStatus(c.promiseDate, getRemainingBalance(c));
        return st === 'overdue' || st === 'today';
      })
      .sort((a, b) => (a.promiseDate || '').localeCompare(b.promiseDate || ''))
      .slice(0, 5);
  }, [customers]);

  const topUnpaid = useMemo(() => {
    return [...customers]
      .filter((c) => getRemainingBalance(c) > 0)
      .sort((a, b) => getRemainingBalance(b) - getRemainingBalance(a))
      .slice(0, 5);
  }, [customers]);

  const handleSaveOpening = () => {
    const val = parseFlexibleNumber(openingInput);
    onSaveOpeningCash(val);
    setEditingOpening(false);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1-Tap Simple Shop Shortcut Bar */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <button
          type="button"
          onClick={() => onNavigate('ledger')}
          className="glass-card rounded-2xl p-3.5 text-left hover:border-rose-300 transition-all cursor-pointer flex items-center gap-3"
        >
          <span className="w-10 h-10 rounded-xl bg-rose-100 text-[#991B1B] flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="font-display-bn text-sm font-bold text-slate-900 truncate">বাকি ও জমা খাতা</p>
            <p className="text-[11px] text-slate-500 truncate">মাল বিক্রি / তাগাদা</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('cashmemo')}
          className="glass-card rounded-2xl p-3.5 text-left hover:border-emerald-300 transition-all cursor-pointer flex items-center gap-3"
        >
          <span className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
            <Receipt className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="font-display-bn text-sm font-bold text-slate-900 truncate">ক্যাশ মেমো ও চালান</p>
            <p className="text-[11px] text-slate-500 truncate">ভাড়া-লেবার ও PDF</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('stock')}
          className="glass-card rounded-2xl p-3.5 text-left hover:border-sky-300 transition-all cursor-pointer flex items-center gap-3"
        >
          <span className="w-10 h-10 rounded-xl bg-sky-100 text-sky-800 flex items-center justify-center shrink-0">
            <Boxes className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="font-display-bn text-sm font-bold text-slate-900 truncate">সিমেন্ট ও স্টক</p>
            <p className="text-[11px] text-slate-500 truncate">কোম্পানি অনুযায়ী মজুদ</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('expenses')}
          className="glass-card rounded-2xl p-3.5 text-left hover:border-amber-300 transition-all cursor-pointer flex items-center gap-3"
        >
          <span className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
            <TrendingDown className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="font-display-bn text-sm font-bold text-slate-900 truncate">খরচ ও স্টাফ হাজিরা</p>
            <p className="text-[11px] text-slate-500 truncate">দৈনিক খরচ ও বেতন</p>
          </div>
        </button>
      </section>

      {/* Executive Daily Cashbox / গল্লা রেজিস্টার Card */}
      <section className="glass-panel rounded-[28px] overflow-hidden">
        <div className="pro-brand-gradient px-5 py-4 text-white flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-white/80 uppercase tracking-wider">
              দৈনিক গল্লা ও ক্যাশ রেজিস্টার · {todayLabel}
            </p>
            <h2 className="font-display-bn text-lg sm:text-xl font-extrabold mt-0.5">
              {shop.shopName} — আজকের ব্যবসার সারসংক্ষেপ
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setOpeningInput(String(openingCash || ''));
                setEditingOpening((v) => !v);
              }}
              className="px-3.5 py-2 rounded-full glass-btn-header text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>সকালের ক্যাশ সেট করুন</span>
            </button>
          </div>
        </div>

        {editingOpening && (
          <div className="px-5 py-3.5 bg-amber-50/90 border-b border-amber-200 flex flex-wrap items-center justify-between gap-3">
            <label className="text-xs font-bold text-amber-950">
              আজ সকালে দোকানের ড্রয়ারে হাতে নগদ ছিল (৳):
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                value={openingInput}
                onChange={(e) => setOpeningInput(e.target.value)}
                placeholder="যেমন: ৫০০০"
                className="w-36 px-3 py-1.5 text-sm font-bold glass-input rounded-xl font-mono-num focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSaveOpening}
                className="px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl inline-flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>সেভ</span>
              </button>
            </div>
          </div>
        )}

        <div className="p-4 sm:p-5 grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="rounded-2xl bg-slate-50/90 border border-slate-200/80 p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">সকালের নগদ</p>
            <p className="font-display-bn text-lg sm:text-xl font-extrabold text-slate-900 font-mono-num mt-1">
              ৳ {formatMaskedAmount(openingCash, fmt, hideBalances)}
            </p>
          </div>

          <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200/80 p-3.5">
            <p className="text-[11px] font-semibold text-emerald-800">+ আজ নগদ আদায় ও বিক্রি</p>
            <p className="font-display-bn text-lg sm:text-xl font-extrabold text-emerald-700 font-mono-num mt-1">
              ৳ {formatMaskedAmount(dailyRegister.totalCashIn, fmt, hideBalances)}
            </p>
            <p className="text-[10px] text-emerald-700/80 font-mono-num mt-0.5">
              বাকি আদায় {formatMaskedAmount(dailyRegister.custCashToday, fmt, hideBalances)} · মেমো{' '}
              {formatMaskedAmount(dailyRegister.memoCashToday, fmt, hideBalances)}
            </p>
          </div>

          <div className="rounded-2xl bg-amber-50/80 border border-amber-200/80 p-3.5">
            <p className="text-[11px] font-semibold text-amber-800">− আজ খরচ ও মহাজন</p>
            <p className="font-display-bn text-lg sm:text-xl font-extrabold text-amber-700 font-mono-num mt-1">
              ৳ {formatMaskedAmount(dailyRegister.totalCashOut, fmt, hideBalances)}
            </p>
            <p className="text-[10px] text-amber-700/80 font-mono-num mt-0.5">
              খরচ {formatMaskedAmount(dailyRegister.expenseToday, fmt, hideBalances)} · মহাজন{' '}
              {formatMaskedAmount(dailyRegister.supplierCashToday, fmt, hideBalances)}
            </p>
          </div>

          <div className="rounded-2xl bg-sky-50/80 border border-sky-200/80 p-3.5">
            <p className="text-[11px] font-semibold text-sky-800">আজ ব্যাংক / বিকাশ</p>
            <p className="font-display-bn text-lg sm:text-xl font-extrabold text-sky-700 font-mono-num mt-1">
              ৳ {formatMaskedAmount(dailyRegister.totalBankIn, fmt, hideBalances)}
            </p>
            <p className="text-[10px] text-sky-700/80 font-mono-num mt-0.5">
              বাকি বিক্রি: ৳ {formatMaskedAmount(dailyRegister.dueAddedToday, fmt, hideBalances)}
            </p>
          </div>

          <div className="col-span-2 lg:col-span-1 rounded-2xl pro-brand-gradient text-white p-3.5 shadow-sm">
            <p className="text-[11px] font-semibold text-white/85">এখন গল্লায় নিট নগদ</p>
            <p className="font-display-bn text-xl sm:text-2xl font-extrabold font-mono-num mt-1">
              ৳ {formatMaskedAmount(dailyRegister.closingCash, fmt, hideBalances)}
            </p>
            <p className="text-[10px] text-white/80 mt-0.5">হিসাবকৃত হাতে নগদ</p>
          </div>
        </div>
      </section>

      {/* 4 Executive Business KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('ledger')}
          className="glass-card rounded-3xl p-4 text-left hover:-translate-y-0.5 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">মোট পাবো (কাস্টমার)</span>
            <span className="w-8 h-8 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <p className="font-display-bn text-xl sm:text-2xl font-extrabold text-rose-700 font-mono-num mt-2">
            ৳ {formatMaskedAmount(ledgerStats.remaining, fmt, hideBalances)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono-num">
            {formatNumberText(customers.length, fmt)} জন কাস্টমার
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('insights')}
          className="glass-card rounded-3xl p-4 text-left hover:-translate-y-0.5 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">মোট আদায় হার</span>
            <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Landmark className="w-4 h-4" />
            </span>
          </div>
          <p className="font-display-bn text-xl sm:text-2xl font-extrabold text-emerald-700 font-mono-num mt-2">
            ৳ {formatMaskedAmount(ledgerStats.collected, fmt, hideBalances)}
          </p>
          <p className="text-[11px] text-emerald-700 font-bold mt-1 font-mono-num">
            {formatNumberText(ledgerStats.pct, fmt)}% আদায় সম্পন্ন
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('suppliers')}
          className="glass-card rounded-3xl p-4 text-left hover:-translate-y-0.5 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">মহাজন দেনা (দিতে হবে)</span>
            <span className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </span>
          </div>
          <p className="font-display-bn text-xl sm:text-2xl font-extrabold text-indigo-700 font-mono-num mt-2">
            ৳ {formatMaskedAmount(supplierPayableTotal, fmt, hideBalances)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono-num">
            {formatNumberText(suppliers.length, fmt)} জন মহাজন
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('stock')}
          className="glass-card rounded-3xl p-4 text-left hover:-translate-y-0.5 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">গোডাউন স্টক অবস্থা</span>
            <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
              <Boxes className="w-4 h-4" />
            </span>
          </div>
          <p className="font-display-bn text-xl sm:text-2xl font-extrabold text-slate-900 font-mono-num mt-2">
            {formatNumberText(stockItems.length, fmt)} আইটেম
          </p>
          <p
            className={`text-[11px] font-bold mt-1 font-mono-num ${
              lowStockItems.length > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {lowStockItems.length > 0
              ? `${formatNumberText(lowStockItems.length, fmt)}টির স্টক কম!`
              : 'সব স্টক পর্যাপ্ত'}
          </p>
        </button>
      </section>

      {/* Quick Tools Launchpad */}
      <section className="glass-card rounded-3xl p-4">
        <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 text-center">
          {[
            { label: 'টালি খাতা', icon: Wallet, tone: 'bg-rose-50 text-rose-700 border-rose-200', onClick: () => onNavigate('ledger') },
            { label: 'মালের অর্ডার', icon: ClipboardList, tone: 'bg-amber-50 text-amber-700 border-amber-200', onClick: () => onNavigate('orders') },
            { label: 'মেমো/চালান', icon: Receipt, tone: 'bg-sky-50 text-sky-700 border-sky-200', onClick: () => onNavigate('cashmemo') },
            { label: 'ক্যালকুলেটর', icon: Calculator, tone: 'bg-violet-50 text-violet-700 border-violet-200', onClick: () => onNavigate('calculator') },
            { label: 'মহাজন খাতা', icon: Building2, tone: 'bg-indigo-50 text-indigo-700 border-indigo-200', onClick: () => onNavigate('suppliers') },
            { label: 'খরচ ও স্টাফ', icon: TrendingDown, tone: 'bg-orange-50 text-orange-700 border-orange-200', onClick: () => onNavigate('expenses') },
            { label: 'গোডাউন স্টক', icon: Boxes, tone: 'bg-emerald-50 text-emerald-700 border-emerald-200', onClick: () => onNavigate('stock') },
            { label: 'AI স্ক্যান', icon: Camera, tone: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200', onClick: onOpenScanner, disabled: isClosed },
            { label: 'বাজার দর', icon: Tag, tone: 'bg-yellow-50 text-yellow-700 border-yellow-200', onClick: onOpenMarketRates },
            { label: 'A4 PDF', icon: FileText, tone: 'bg-teal-50 text-teal-700 border-teal-200', onClick: () => onNavigate('pdf') },
          ].map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.label}
                type="button"
                disabled={tool.disabled}
                onClick={tool.onClick}
                className="flex flex-col items-center gap-1.5 p-2 rounded-2xl hover:bg-slate-100/70 transition cursor-pointer disabled:opacity-45"
              >
                <div className={`w-10 h-10 rounded-2xl border flex items-center justify-center ${tool.tone}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-semibold text-slate-700 leading-tight">{tool.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Pro Visual Analytics Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <CashFlowBarChart
            transactions={transactions}
            cashMemos={cashMemos}
            expenses={expenses}
            numeralFormat={fmt}
            hideBalances={hideBalances}
          />
        </div>
        <div>
          <CollectionDonutChart
            totalDue={ledgerStats.totalDue}
            cashPaid={ledgerStats.cashPaid}
            bankPaid={ledgerStats.bankPaid}
            remaining={ledgerStats.remaining}
            numeralFormat={fmt}
            hideBalances={hideBalances}
          />
        </div>
      </section>

      {/* Action Center: Due Reminders + Top Unpaid + Low Stock */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Today's Collection Reminders */}
        <div className="glass-card rounded-3xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-rose-700" />
              <h3 className="font-display-bn text-sm sm:text-base font-bold text-slate-900">
                তাগাদা ও নির্ধারিত তারিখ ({formatNumberText(dueReminders.length, fmt)})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('ledger')}
              className="text-xs font-bold accent-text hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>সব দেখুন</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {dueReminders.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              আজ কোনো মেয়াদোত্তীর্ণ তাগাদা বাকি নেই।
            </div>
          ) : (
            <div className="divide-y divide-slate-200/75">
              {dueReminders.map((c) => {
                const rem = getRemainingBalance(c);
                const st = getPromiseDateStatus(c.promiseDate, rem);
                const telHref = getTelHref(c.mobile);
                const waHref = buildWhatsAppReminderUrl(c, shop.shopName, halkhata.dateLabel);
                return (
                  <div key={c.id} className="px-4 py-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectCustomer(c)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <p className="font-bold text-sm text-slate-900 truncate">{c.name}</p>
                      <p className="text-[11px] text-rose-700 font-bold font-mono-num">
                        বাকি ৳ {formatMaskedAmount(rem, fmt, hideBalances)} ·{' '}
                        {st === 'overdue'
                          ? `তারিখ পার (${formatIsoDateDisplay(c.promiseDate || '', fmt)})`
                          : 'আজ তাগাদা'}
                      </p>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {telHref && (
                        <a
                          href={telHref}
                          className="p-2 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200"
                          title="কল"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {waHref && (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 rounded-full bg-green-50 text-green-700 border border-green-200"
                          title="WhatsApp"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {!isClosed && (
                        <button
                          type="button"
                          onClick={() => onQuickPay(c)}
                          className="px-3 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                        >
                          জমা
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Top Unpaid + Low Stock Alert */}
        <div className="space-y-4">
          {lowStockItems.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="w-full rounded-2xl bg-amber-50/90 border border-amber-200 px-4 py-3 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span className="text-xs font-bold text-amber-950 truncate">
                  স্টক সতর্কতা: {lowStockItems.map((i) => i.label).join(', ')}
                </span>
              </div>
              <span className="text-[11px] font-bold text-amber-800 shrink-0">আপডেট →</span>
            </button>
          )}

          <div className="glass-card rounded-3xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between">
              <h3 className="font-display-bn text-sm sm:text-base font-bold text-slate-900">
                সর্বোচ্চ বকেয়া শীর্ষ ৫ কাস্টমার
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('insights')}
                className="text-xs font-bold accent-text hover:underline cursor-pointer"
              >
                বিস্তারিত →
              </button>
            </div>
            <div className="divide-y divide-slate-200/75">
              {topUnpaid.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">কোনো বকেয়া নেই।</div>
              ) : (
                topUnpaid.map((c) => {
                  const rem = getRemainingBalance(c);
                  return (
                    <div key={c.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onSelectCustomer(c)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${getAvatarTone(c.name)}`}
                        >
                          {getBengaliInitial(c.name)}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-slate-900 truncate">{c.name}</p>
                          <p className="text-[11px] text-slate-500 truncate">{c.address || 'ঠিকানা নেই'}</p>
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold text-sm text-rose-700 font-mono-num">
                          ৳ {formatMaskedAmount(rem, fmt, hideBalances)}
                        </span>
                        {!isClosed && (
                          <button
                            type="button"
                            onClick={() => onQuickPay(c)}
                            className="px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            জমা
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
