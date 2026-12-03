import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Boxes,
  Building2,
  ChevronRight,
  Download,
  FileText,
  Landmark,
  MapPin,
  MessageCircle,
  MessageSquare,
  Package,
  Phone,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { CONSTRUCTION_MATERIALS } from '../constants/materials.ts';
import { CashFlowBarChart, CollectionDonutChart } from './ProCharts.tsx';
import type {
  ActiveTab,
  CashMemo,
  Customer,
  Expense,
  HalkhataSession,
  ShopProfile,
  StaffAttendanceLog,
  StockItem,
  Supplier,
  SupplierTransaction,
  Transaction,
} from '../types.ts';
import {
  buildSmsReminderUrl,
  buildWhatsAppReminderUrl,
  computeDailyCashSummary,
  computeMonthlyProfitLossReport,
  formatAmount,
  formatMaskedAmount,
  formatNumberText,
  getAvatarTone,
  getBengaliInitial,
  getCustomerStatus,
  getRemainingBalance,
  getTelHref,
  getTodayDateLabel,
  getTodayIsoDate,
  parseDateStrToIso,
} from '../utils/bengali.ts';

interface InsightsViewProps {
  customers: Customer[];
  transactions: Transaction[];
  expenses?: Expense[];
  suppliers?: Supplier[];
  supplierTransactions?: SupplierTransaction[];
  cashMemos?: CashMemo[];
  stockItems?: StockItem[];
  stockCosts?: Record<string, number>;
  stockSellRates?: Record<string, number>;
  staffLogs?: StaffAttendanceLog[];
  openingCash?: number;
  shop: ShopProfile;
  halkhata: HalkhataSession;
  isClosed: boolean;
  onSelectCustomer: (customer: Customer) => void;
  onQuickPay: (customer: Customer) => void;
  onFilterByArea: (area: string) => void;
  onGoToPdf: () => void;
  onGoToTransactions: () => void;
  onNavigate?: (tab: ActiveTab) => void;
  hideBalances?: boolean;
}

export function InsightsView({
  customers,
  transactions,
  expenses = [],
  suppliers = [],
  supplierTransactions = [],
  cashMemos = [],
  stockItems = [],
  stockCosts = {},
  stockSellRates = {},
  staffLogs = [],
  openingCash = 0,
  shop,
  halkhata,
  isClosed,
  onSelectCustomer,
  onQuickPay,
  onFilterByArea,
  onGoToPdf,
  onGoToTransactions,
  onNavigate,
  hideBalances = false,
}: InsightsViewProps) {
  const fmt = shop.numeralFormat;
  const todayLabel = getTodayDateLabel(fmt);
  const todayIso = getTodayIsoDate();
  const [pnlMonth, setPnlMonth] = useState<string>(() => todayIso.slice(0, 7));
  const [exportingPnl, setExportingPnl] = useState(false);
  const [pnlPdfError, setPnlPdfError] = useState<string | null>(null);

  const dailyCash = useMemo(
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

  const pnlReport = useMemo(
    () =>
      computeMonthlyProfitLossReport({
        month: pnlMonth,
        transactions,
        cashMemos,
        expenses,
        supplierTransactions,
        staffLogs,
        stockItems,
        stockCosts,
      }),
    [pnlMonth, transactions, cashMemos, expenses, supplierTransactions, staffLogs, stockItems, stockCosts]
  );

  const handleDownloadPnlPdf = async () => {
    setExportingPnl(true);
    setPnlPdfError(null);
    try {
      const { generateMonthlyProfitLossPdf } = await import('../utils/pdfGenerator.ts');
      await generateMonthlyProfitLossPdf({ shop, report: pnlReport });
    } catch (err) {
      setPnlPdfError(err instanceof Error ? err.message : 'লাভ-ক্ষতি PDF তৈরি করা যায়নি।');
    } finally {
      setExportingPnl(false);
    }
  };

  const collectionStats = useMemo(() => {
    let totalDue = 0;
    let cashPaid = 0;
    let bankPaid = 0;
    let totalRemaining = 0;
    let paidCount = 0;
    let partialCount = 0;
    let unpaidCount = 0;

    customers.forEach((c) => {
      totalDue += c.totalDue;
      cashPaid += c.cashPaid;
      bankPaid += c.bankPaid;
      totalRemaining += getRemainingBalance(c);
      const st = getCustomerStatus(c);
      if (st === 'paid') paidCount += 1;
      else if (st === 'partial') partialCount += 1;
      else unpaidCount += 1;
    });

    const totalCollected = cashPaid + bankPaid;
    const pct = totalDue > 0 ? Math.min(100, Math.round((totalCollected / totalDue) * 100)) : 0;
    return {
      totalDue,
      cashPaid,
      bankPaid,
      totalCollected,
      totalRemaining,
      paidCount,
      partialCount,
      unpaidCount,
      pct,
    };
  }, [customers]);

  const materialStats = useMemo(() => {
    const map = new Map<
      string,
      { label: string; amount: number; count: number; customerIds: Set<string> }
    >();

    transactions.forEach((tx) => {
      if (tx.type !== 'due_added' || !tx.material) return;
      const key = tx.material.trim();
      if (!key) return;
      const item = map.get(key) ?? {
        label: key,
        amount: 0,
        count: 0,
        customerIds: new Set<string>(),
      };
      item.amount += tx.amount;
      item.count += 1;
      item.customerIds.add(tx.customerId);
      map.set(key, item);
    });

    const knownOrder = CONSTRUCTION_MATERIALS.map((m) => m.id);
    const list = Array.from(map.values()).sort((a, b) => {
      if (b.amount !== a.amount) return b.amount - a.amount;
      return knownOrder.indexOf(a.label) - knownOrder.indexOf(b.label);
    });

    const grandTotal = list.reduce((sum, item) => sum + item.amount, 0);
    return { list, grandTotal };
  }, [transactions]);

  const areaStats = useMemo(() => {
    const map = new Map<
      string,
      { area: string; count: number; totalDue: number; collected: number; remaining: number }
    >();

    customers.forEach((c) => {
      const key = c.address.trim() || 'ঠিকানা উল্লেখ নেই';
      const item = map.get(key) ?? {
        area: key,
        count: 0,
        totalDue: 0,
        collected: 0,
        remaining: 0,
      };
      item.count += 1;
      item.totalDue += c.totalDue;
      item.collected += c.cashPaid + c.bankPaid;
      item.remaining += getRemainingBalance(c);
      map.set(key, item);
    });

    return Array.from(map.values()).sort((a, b) => b.remaining - a.remaining);
  }, [customers]);

  const topUnpaid = useMemo(() => {
    return [...customers]
      .filter((c) => getRemainingBalance(c) > 0)
      .sort((a, b) => getRemainingBalance(b) - getRemainingBalance(a))
      .slice(0, 8);
  }, [customers]);

  const dormantCustomers = useMemo(() => {
    const lastPayMap = new Map<string, string>();
    transactions.forEach((tx) => {
      if (tx.type !== 'cash' && tx.type !== 'bank') return;
      const iso = parseDateStrToIso(tx.dateStr);
      if (!iso) return;
      const prev = lastPayMap.get(tx.customerId);
      if (!prev || iso > prev) lastPayMap.set(tx.customerId, iso);
    });
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 30);
    const cutoffIso = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(cutoff.getDate()).padStart(2, '0')}`;

    return customers
      .filter((c) => {
        if (getRemainingBalance(c) <= 0) return false;
        const lastPay = lastPayMap.get(c.id);
        return !lastPay || lastPay <= cutoffIso;
      })
      .sort((a, b) => getRemainingBalance(b) - getRemainingBalance(a))
      .slice(0, 6);
  }, [customers, transactions]);

  const todayCollectedTotal = dailyCash.totalCashIn + dailyCash.totalBankIn;

  const extraStats = useMemo(() => {
    const totalSupplierPayable = suppliers.reduce(
      (sum, s) => sum + Math.max(0, s.totalPayable - s.totalPaid),
      0
    );
    const lowStockCount = stockItems.filter((item) => item.quantity <= item.minThreshold).length;
    const stockValuation = stockItems.reduce((sum, item) => {
      const rate = stockSellRates[item.id] ?? stockCosts[item.id] ?? 0;
      return sum + Math.max(0, item.quantity) * Math.max(0, rate);
    }, 0);
    return {
      totalSupplierPayable,
      lowStockCount,
      stockValuation: Math.round(stockValuation),
    };
  }, [suppliers, stockItems, stockSellRates, stockCosts]);

  return (
    <div className="space-y-4">
      {/* Cashbox-Style Top Split Light Liquid Glass Card */}
      <section className="glass-panel rounded-3xl overflow-hidden">
        {/* Top Two-Column Counter: আজকের মালামাল বাকি | আজকের মোট আদায় */}
        <div className="grid grid-cols-2 divide-x divide-slate-200/80 py-5 px-4 text-center">
          <div>
            <p className="text-xl sm:text-2xl font-bold text-slate-900 font-mono-num">
              {formatMaskedAmount(dailyCash.custDueToday, fmt, hideBalances)}
            </p>
            <p className="mt-1 text-xs font-medium text-slate-500">
              আজকের বেচা (বাকি) · {todayLabel}
            </p>
          </div>
          <div>
            <p className="text-xl sm:text-2xl font-bold text-emerald-700 font-mono-num">
              {formatMaskedAmount(todayCollectedTotal, fmt, hideBalances)}
            </p>
            <p className="mt-1 text-xs font-medium text-slate-500">আজকের মোট আদায় (খাতা + মেমো)</p>
          </div>
        </div>

        {/* Sub-Bar: আজ নগদ পেলাম | আজ ব্যাংক/বিকাশ */}
        <div className="grid grid-cols-2 divide-x divide-slate-200/80 bg-slate-50/85 py-3 px-4 text-center text-xs sm:text-sm border-y border-slate-200/80">
          <div className="font-semibold text-slate-600 font-mono-num">
            আজ নগদ{' '}
            <strong className="text-emerald-700">
              {formatMaskedAmount(dailyCash.totalCashIn, fmt, hideBalances)}
            </strong>
          </div>
          <div className="font-semibold text-slate-600 font-mono-num">
            আজ ব্যাংক/বিকাশ{' '}
            <strong className="text-sky-700">
              {formatMaskedAmount(dailyCash.totalBankIn, fmt, hideBalances)}
            </strong>
          </div>
        </div>

        {/* Action Row + Progress bar */}
        <div className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onGoToPdf}
              className="px-4 py-2 glass-btn-crimson text-white rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all"
            >
              <FileText className="w-4 h-4" />
              <span>রিপোর্ট / PDF</span>
            </button>

            <button
              type="button"
              onClick={onGoToTransactions}
              className="px-4 py-2 glass-btn-frosted text-slate-800 rounded-full text-xs sm:text-sm font-bold cursor-pointer transition-all"
            >
              সব লেনদেন ({formatNumberText(transactions.length, fmt)})
            </button>
          </div>

          <div className="flex items-center gap-2.5 text-xs font-mono-num">
            <span className="font-bold text-slate-700">
              মোট আদায় {formatNumberText(collectionStats.pct, fmt)}%
            </span>
            <div className="w-24 h-2 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-600 to-teal-500 rounded-full"
                style={{ width: `${collectionStats.pct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Pro Visual Analytics Charts */}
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
            totalDue={collectionStats.totalDue}
            cashPaid={collectionStats.cashPaid}
            bankPaid={collectionStats.bankPaid}
            remaining={collectionStats.totalRemaining}
            numeralFormat={fmt}
            hideBalances={hideBalances}
          />
        </div>
      </section>

      {/* Cashbox Circular-Icon Category Rows */}
      <section className="glass-card rounded-3xl overflow-hidden divide-y divide-slate-200/75">
        <button
          type="button"
          onClick={onGoToTransactions}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors cursor-pointer text-left"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <ArrowDownLeft className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm sm:text-base font-bold text-slate-900">মোট নগদ আদায়</p>
              <p className="text-xs text-slate-500">
                পরিশোধ {formatNumberText(collectionStats.paidCount, fmt)} জন · আংশিক{' '}
                {formatNumberText(collectionStats.partialCount, fmt)} জন
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 font-mono-num">
            <span className="text-sm sm:text-base font-bold text-emerald-700">
              ৳ {formatAmount(collectionStats.cashPaid, fmt)}
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </div>
        </button>

        <button
          type="button"
          onClick={onGoToTransactions}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors cursor-pointer text-left"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm sm:text-base font-bold text-slate-900">ব্যাংক / বিকাশ আদায়</p>
              <p className="text-xs text-slate-500">ব্যাংক ও মোবাইল ব্যাংকিং জমা</p>
            </div>
          </div>
          <div className="flex items-center gap-2 font-mono-num">
            <span className="text-sm sm:text-base font-bold text-sky-700">
              ৳ {formatAmount(collectionStats.bankPaid, fmt)}
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </div>
        </button>

        <div className="px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
              <Banknote className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm sm:text-base font-bold text-slate-900">মোট পাওনা (খাতা)</p>
              <p className="text-xs text-slate-500">
                মোট {formatNumberText(customers.length, fmt)} জন কাস্টমার
              </p>
            </div>
          </div>
          <span className="text-sm sm:text-base font-bold text-slate-900 font-mono-num">
            ৳ {formatAmount(collectionStats.totalDue, fmt)}
          </span>
        </div>

        <div className="px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-rose-50 border border-rose-200 text-[#B91C1C] flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm sm:text-base font-bold text-slate-900">অবশিষ্ট বাকি (পাবো)</p>
              <p className="text-xs text-slate-500">
                বাকি আছে {formatNumberText(collectionStats.unpaidCount + collectionStats.partialCount, fmt)} জন
              </p>
            </div>
          </div>
          <span className="text-sm sm:text-base font-bold text-[#B91C1C] font-mono-num">
            ৳ {formatAmount(collectionStats.totalRemaining, fmt)}
          </span>
        </div>

        {/* Extended Business Summary Rows: Net Cash, Expenses, Suppliers, Stock */}
        <button
          type="button"
          onClick={() => onNavigate?.('expenses')}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors cursor-pointer text-left"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
              <TrendingDown className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm sm:text-base font-bold text-slate-900">
                আজকের খরচ ও নিট ক্যাশ (হাতে আছে)
              </p>
              <p className="text-xs text-slate-500 font-mono-num">
                আজ খরচ: ৳ {formatMaskedAmount(dailyCash.expenseToday, fmt, hideBalances)}
                {dailyCash.supplierCashToday > 0
                  ? ` · মহাজন নগদ: ৳ ${formatMaskedAmount(dailyCash.supplierCashToday, fmt, hideBalances)}`
                  : ''}
                {openingCash > 0
                  ? ` · শুরু: ৳ ${formatMaskedAmount(openingCash, fmt, hideBalances)}`
                  : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 font-mono-num">
            <span
              className={`text-sm sm:text-base font-bold ${
                dailyCash.netCashInHand >= 0 ? 'text-emerald-700' : 'text-[#B91C1C]'
              }`}
            >
              ৳ {formatMaskedAmount(dailyCash.netCashInHand, fmt, hideBalances)}
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.('suppliers')}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors cursor-pointer text-left"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm sm:text-base font-bold text-slate-900">
                মহাজন / সাপ্লায়ার দেনা (দিতে হবে)
              </p>
              <p className="text-xs text-slate-500 font-mono-num">
                মোট {formatNumberText(suppliers.length, fmt)} জন মহাজন
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 font-mono-num">
            <span className="text-sm sm:text-base font-bold text-indigo-800">
              ৳ {formatMaskedAmount(extraStats.totalSupplierPayable, fmt, hideBalances)}
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.('stock')}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors cursor-pointer text-left"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
              <Boxes className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm sm:text-base font-bold text-slate-900">গোডাউন স্টক অবস্থা</p>
              <p className="text-xs text-slate-500 font-mono-num">
                মোট {formatNumberText(stockItems.length, fmt)}টি মালামাল তালিকাভুক্ত
                {extraStats.stockValuation > 0
                  ? ` · আনুমানিক মূল্য ৳ ${formatMaskedAmount(extraStats.stockValuation, fmt, hideBalances)}`
                  : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 font-mono-num">
            <span
              className={`text-xs sm:text-sm font-bold ${
                extraStats.lowStockCount > 0 ? 'text-[#B91C1C]' : 'text-emerald-700'
              }`}
            >
              {extraStats.lowStockCount > 0
                ? `${formatNumberText(extraStats.lowStockCount, fmt)}টি লো-স্টক`
                : 'স্বাভাবিক'}
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </div>
        </button>
      </section>

      {/* Monthly Net Profit & Loss Statement */}
      <section className="glass-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>মাসিক হিসাব বিবরণী</span>
            </div>
            <h3 className="font-display-bn mt-0.5 text-base sm:text-lg font-bold text-slate-900">
              মাসিক নিট লাভ-ক্ষতি (P&amp;L)
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={pnlMonth}
              onChange={(e) => {
                if (e.target.value) setPnlMonth(e.target.value);
              }}
              aria-label="মাস নির্বাচন"
              className="px-3 py-1.5 glass-input rounded-full text-xs font-bold font-mono-num"
            />
            <button
              type="button"
              onClick={handleDownloadPnlPdf}
              disabled={exportingPnl}
              className="px-3.5 py-1.5 glass-btn-crimson text-white rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exportingPnl ? 'তৈরি হচ্ছে...' : 'লাভ-ক্ষতি A4 PDF'}</span>
            </button>
          </div>
        </div>

        {pnlPdfError && (
          <div className="p-2.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
            {pnlPdfError}
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-sky-50/90 border border-sky-200 p-3.5">
            <p className="text-[11px] font-bold text-sky-800">নিট বিক্রি (রাজস্ব)</p>
            <p className="mt-1 text-base sm:text-lg font-extrabold text-sky-950 font-mono-num">
              ৳ {formatMaskedAmount(pnlReport.netRevenue, fmt, hideBalances)}
            </p>
          </div>
          <div className="rounded-2xl bg-indigo-50/90 border border-indigo-200 p-3.5">
            <p className="text-[11px] font-bold text-indigo-800">আনুমানিক ক্রয়মূল্য</p>
            <p className="mt-1 text-base sm:text-lg font-extrabold text-indigo-950 font-mono-num">
              ৳ {formatMaskedAmount(pnlReport.estimatedCogs, fmt, hideBalances)}
            </p>
          </div>
          <div className="rounded-2xl bg-amber-50/90 border border-amber-200 p-3.5">
            <p className="text-[11px] font-bold text-amber-800">দোকান খরচ ও বেতন</p>
            <p className="mt-1 text-base sm:text-lg font-extrabold text-amber-950 font-mono-num">
              ৳ {formatMaskedAmount(pnlReport.totalExpenses, fmt, hideBalances)}
            </p>
          </div>
          <div
            className={`rounded-2xl border p-3.5 ${
              pnlReport.netProfit >= 0
                ? 'bg-emerald-50/90 border-emerald-200'
                : 'bg-rose-50/90 border-rose-200'
            }`}
          >
            <p
              className={`text-[11px] font-bold ${
                pnlReport.netProfit >= 0 ? 'text-emerald-800' : 'text-[#991B1B]'
              }`}
            >
              {pnlReport.netProfit >= 0 ? 'মাসিক নিট লাভ' : 'মাসিক নিট ক্ষতি'}
            </p>
            <p
              className={`mt-1 text-base sm:text-lg font-extrabold font-mono-num ${
                pnlReport.netProfit >= 0 ? 'text-emerald-900' : 'text-[#B91C1C]'
              }`}
            >
              ৳ {formatMaskedAmount(Math.abs(pnlReport.netProfit), fmt, hideBalances)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono-num">
          <div className="rounded-2xl bg-slate-50/85 border border-slate-200/80 p-3.5 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-600">বাকি + ক্যাশ মেমো বিক্রি</span>
              <span className="font-bold text-slate-900">
                ৳ {formatMaskedAmount(pnlReport.dueSales + pnlReport.memoSales, fmt, hideBalances)}
              </span>
            </div>
            {(pnlReport.returnsTotal > 0 || pnlReport.discountsTotal > 0) && (
              <div className="flex justify-between text-[#B91C1C]">
                <span>বাদ: মাল ফেরত ও ছাড়</span>
                <span className="font-bold">
                  − ৳{' '}
                  {formatMaskedAmount(
                    pnlReport.returnsTotal + pnlReport.discountsTotal,
                    fmt,
                    hideBalances
                  )}
                </span>
              </div>
            )}
            <div className="flex justify-between pt-1 border-t border-slate-200/80">
              <span className="font-bold text-emerald-800">মোট গ্রস লাভ</span>
              <span className="font-extrabold text-emerald-700">
                ৳ {formatMaskedAmount(pnlReport.grossProfit, fmt, hideBalances)}
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50/85 border border-slate-200/80 p-3.5 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-600">দোকান খরচ ({formatNumberText(pnlReport.expenseCategories.length, fmt)} খাত)</span>
              <span className="font-bold text-slate-900">
                ৳ {formatMaskedAmount(pnlReport.operatingExpenses, fmt, hideBalances)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">অসংযুক্ত স্টাফ বেতন/হাজিরা</span>
              <span className="font-bold text-slate-900">
                ৳ {formatMaskedAmount(pnlReport.staffPayrollExtra, fmt, hideBalances)}
              </span>
            </div>
            <div className="flex justify-between pt-1 border-t border-slate-200/80">
              <span className="text-slate-600">নগদ ও ব্যাংক আদায়</span>
              <span className="font-bold text-sky-800">
                ৳{' '}
                {formatMaskedAmount(
                  pnlReport.cashCollected + pnlReport.bankCollected,
                  fmt,
                  hideBalances
                )}
              </span>
            </div>
          </div>
        </div>

        {pnlReport.usedCostEstimate && (
          <p className="text-[11px] text-amber-800 bg-amber-50/80 border border-amber-200/80 rounded-xl px-3 py-2">
            যেসব পণ্যের স্টকে ক্রয়দর সেট করা নেই সেগুলোর আনুমানিক ৮৫% ক্রয়মূল্য ধরে হিসাব করা হয়েছে; স্টক পাতায় ক্রয়দর দিলে আরো নিখুঁত হিসাব পাওয়া যাবে।
          </p>
        )}
      </section>

      {/* Construction Materials Breakdown + Area Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Materials Breakdown */}
        <section className="lg:col-span-5 glass-card rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#991B1B]">
                <Package className="w-3.5 h-3.5" />
                <span>নির্মাণ সামগ্রী হিসাব</span>
              </div>
              <h3 className="font-display-bn mt-0.5 text-base font-bold text-slate-900">
                মালামাল অনুযায়ী বাকিতে বিক্রি
              </h3>
            </div>
            {materialStats.grandTotal > 0 && (
              <span className="text-xs font-bold text-[#B91C1C] font-mono-num">
                ৳ {formatAmount(materialStats.grandTotal, fmt)}
              </span>
            )}
          </div>

          {materialStats.list.length === 0 ? (
            <div className="border border-dashed border-slate-300 rounded-2xl p-6 text-center space-y-1.5 bg-slate-50/70">
              <p className="text-sm font-bold text-slate-800">
                এখনো মালামাল সিলেক্ট করে বাকি এন্ট্রি করা হয়নি
              </p>
              <p className="text-xs text-slate-500 leading-relaxed">
                যেকোনো কাস্টমারের নামের ওপর ট্যাপ করে <strong className="text-slate-800">দিলাম/বেচা</strong> থেকে ইট, বালু, রড, সিমেন্ট, কনক্রিট বা রিং যোগ করলেই এখানে আলাদা হিসাব দেখাবে।
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {materialStats.list.map((item) => {
                const pct =
                  materialStats.grandTotal > 0
                    ? Math.max(6, Math.round((item.amount / materialStats.grandTotal) * 100))
                    : 0;
                return (
                  <div key={item.label} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs sm:text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-bold text-slate-900">{item.label}</span>
                        <span className="text-[11px] text-slate-500 font-mono-num">
                          {formatNumberText(item.count, fmt)} চালান ·{' '}
                          {formatNumberText(item.customerIds.size, fmt)} জন
                        </span>
                      </div>
                      <span className="font-bold text-[#B91C1C] font-mono-num shrink-0">
                        ৳ {formatAmount(item.amount, fmt)}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-200/80 rounded-full overflow-hidden">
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

        {/* Area Breakdown */}
        <section className="lg:col-span-7 glass-card rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                <MapPin className="w-3.5 h-3.5" />
                <span>এলাকা ও পাড়া ভিত্তিক বাকি</span>
              </div>
              <h3 className="font-display-bn mt-0.5 text-base font-bold text-slate-900">
                কোন এলাকায় কত টাকা পাবো
              </h3>
            </div>
            <span className="text-xs text-slate-500 font-mono-num">
              {formatNumberText(areaStats.length, fmt)}টি এলাকা
            </span>
          </div>

          {areaStats.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">কোনো কাস্টমার পাওয়া যায়নি।</p>
          ) : (
            <div className="divide-y divide-slate-200/80 border border-slate-200/80 rounded-2xl overflow-hidden bg-white/70">
              {areaStats.map((row) => {
                const areaPct =
                  row.totalDue > 0
                    ? Math.min(100, Math.round((row.collected / row.totalDue) * 100))
                    : 100;
                const canJump = row.area !== 'ঠিকানা উল্লেখ নেই';
                return (
                  <div
                    key={row.area}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 hover:bg-rose-50/40 transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span className="text-sm font-bold text-slate-900">{row.area}</span>
                        <span className="text-xs text-slate-500 font-mono-num">
                          · {formatNumberText(row.count, fmt)} জন · আদায়{' '}
                          {formatNumberText(areaPct, fmt)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full max-w-xs bg-slate-200/80 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-emerald-600 to-teal-500 rounded-full"
                          style={{ width: `${areaPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span
                        className={`text-sm font-bold font-mono-num ${
                          row.remaining > 0 ? 'text-[#B91C1C]' : 'text-emerald-700'
                        }`}
                      >
                        ৳ {formatAmount(row.remaining, fmt)}
                      </span>
                      {canJump && (
                        <button
                          type="button"
                          onClick={() => onFilterByArea(row.area)}
                          className="px-3 py-1.5 text-xs font-bold text-[#991B1B] bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-full inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                        >
                          <span>খাতায় দেখুন</span>
                          <ArrowRight className="w-3.5 h-3.5" />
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

      {/* Group Tagada / Top Unpaid Customers */}
      <section className="glass-card rounded-3xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 bg-slate-50/75">
          <div>
            <h3 className="font-display-bn text-base font-bold text-slate-900">
              গ্রুপ তাগাদা · সর্বোচ্চ বাকি কাস্টমার
            </h3>
            <p className="text-xs text-slate-500">
              এক ট্যাপে কল, SMS বা WhatsApp-এ হিসাব পাঠান অথবা সরাসরি জমা নিন।
            </p>
          </div>
          <span className="text-xs font-bold text-slate-600 font-mono-num">
            শীর্ষ {formatNumberText(topUnpaid.length, fmt)} জন
          </span>
        </div>

        {topUnpaid.length === 0 ? (
          <div className="p-8 text-center text-sm font-bold text-emerald-700">
            অভিনন্দন! এই হালখাতায় কোনো বকেয়া বাকি নেই।
          </div>
        ) : (
          <div className="divide-y divide-slate-200/75">
            {topUnpaid.map((c) => {
              const remaining = getRemainingBalance(c);
              const telHref = getTelHref(c.mobile);
              const smsHref = buildSmsReminderUrl(c, shop.shopName, halkhata.dateLabel);
              const waHref = buildWhatsAppReminderUrl(c, shop.shopName, halkhata.dateLabel);
              const initial = getBengaliInitial(c.name);
              const avatarTone = getAvatarTone(c.name);
              return (
                <div
                  key={c.id}
                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-rose-50/40 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onSelectCustomer(c)}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
                  >
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ${avatarTone}`}
                    >
                      {initial}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-sm sm:text-base text-slate-900 group-hover:text-[#991B1B] truncate transition-colors">
                        {c.name}
                      </p>
                      <p className="text-xs text-slate-500 font-mono-num truncate">
                        {c.address || 'ঠিকানা নেই'}
                        {c.mobile ? ` · ${formatNumberText(c.mobile, fmt)}` : ''}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                    <span className="text-sm sm:text-base font-bold text-[#B91C1C] font-mono-num">
                      ৳ {formatAmount(remaining, fmt)}
                    </span>

                    <div className="inline-flex items-center gap-1.5">
                      {!isClosed && (
                        <button
                          type="button"
                          onClick={() => onQuickPay(c)}
                          className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-full inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          <span>জমা</span>
                        </button>
                      )}
                      {telHref && (
                        <a
                          href={telHref}
                          title="কল করুন"
                          className="p-2 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-full transition-colors"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {smsHref && (
                        <a
                          href={smsHref}
                          title="SMS পাঠান"
                          className="p-2 text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-full transition-colors"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {waHref && (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="WhatsApp মেসেজ পাঠান"
                          className="p-2 text-green-700 bg-green-50 hover:bg-green-100 border border-green-200 rounded-full transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Dormant / 30+ Days No Payment Customers */}
      {dormantCustomers.length > 0 && (
        <section className="glass-card rounded-3xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 bg-amber-50/75">
            <div>
              <h3 className="font-display-bn text-base font-bold text-amber-950">
                ৩০+ দিন আদায়হীন বকেয়া (জরুরি তাগাদা)
              </h3>
              <p className="text-xs text-amber-800">
                গত ৩০ দিনে কোনো জমা পাওয়া যায়নি — এমন শীর্ষ {formatNumberText(dormantCustomers.length, fmt)} জন কাস্টমার
              </p>
            </div>
          </div>
          <div className="divide-y divide-slate-200/75">
            {dormantCustomers.map((c) => {
              const rem = getRemainingBalance(c);
              const waHref = buildWhatsAppReminderUrl(c, shop.shopName, halkhata.dateLabel);
              return (
                <div key={c.id} className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectCustomer(c)}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <p className="font-bold text-sm text-slate-900 truncate">{c.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {c.address || 'ঠিকানা নেই'}
                      {c.mobile ? ` · ${formatNumberText(c.mobile, fmt)}` : ''}
                    </p>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold text-sm text-[#B91C1C] font-mono-num">
                      ৳ {formatAmount(rem, fmt)}
                    </span>
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2 rounded-full bg-green-50 text-green-700 border border-green-200"
                        title="WhatsApp তাগাদা"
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
        </section>
      )}
    </div>
  );
}
