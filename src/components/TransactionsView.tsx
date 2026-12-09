import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronRight,
  Download,
  ExternalLink,
  MessageCircle,
  Save,
  Search,
  Share2,
  Wallet,
} from 'lucide-react';
import type {
  CashMemo,
  Expense,
  NumeralFormat,
  ShopProfile,
  SupplierTransaction,
  Transaction,
  TransactionType,
} from '../types.ts';
import {
  formatAmount,
  formatIsoDateDisplay,
  formatNumberText,
  getAvatarTone,
  getBengaliInitial,
  getTodayIsoDate,
  isTodayDateStr,
  parseDateStrToIso,
  parseFlexibleNumber,
} from '../utils/bengali.ts';
import {
  generateDailyDaybookPdf,
  type DailyDaybookSummary,
  type GeneratedPdfResult,
} from '../utils/pdfGenerator.ts';

interface TransactionsViewProps {
  transactions: Transaction[];
  numeralFormat: NumeralFormat;
  expenses?: Expense[];
  cashMemos?: CashMemo[];
  supplierTransactions?: SupplierTransaction[];
  cashRegisterMap?: Record<string, number>;
  shop?: ShopProfile;
  onSaveOpeningCash?: (amount: number, targetIsoDate?: string) => void;
  onSelectCustomerId?: (customerId: string) => void;
}

function getYesterdayIsoDate(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function TransactionsView({
  transactions,
  numeralFormat,
  expenses = [],
  cashMemos = [],
  supplierTransactions = [],
  cashRegisterMap = {},
  shop,
  onSaveOpeningCash,
  onSelectCustomerId,
}: TransactionsViewProps) {
  const todayIso = getTodayIsoDate();
  const yesterdayIso = getYesterdayIsoDate();

  const [selectedIsoDate, setSelectedIsoDate] = useState(todayIso);
  const [openingCashText, setOpeningCashText] = useState(() =>
    String(cashRegisterMap[todayIso] ?? 0)
  );
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfResult, setPdfResult] = useState<GeneratedPdfResult | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [dateFilterOnly, setDateFilterOnly] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    const val = cashRegisterMap[selectedIsoDate] ?? 0;
    setOpeningCashText(val > 0 ? String(val) : '');
  }, [selectedIsoDate, cashRegisterMap]);

  const matchesSelectedDate = (isoCandidate?: string | null, dateStr?: string) => {
    const iso = isoCandidate || (dateStr ? parseDateStrToIso(dateStr) : null);
    if (iso === selectedIsoDate) return true;
    if (selectedIsoDate === todayIso && dateStr && isTodayDateStr(dateStr)) return true;
    return false;
  };

  const dayData = useMemo(() => {
    const dayTxs = transactions.filter((t) => matchesSelectedDate(null, t.dateStr));
    const dayMemos = cashMemos.filter((m) => matchesSelectedDate(m.isoDate, m.dateStr));
    const dayExpenses = expenses.filter((e) => matchesSelectedDate(e.isoDate, e.dateStr));
    const daySupTxs = supplierTransactions.filter((s) =>
      matchesSelectedDate(null, s.dateStr)
    );

    const openingCash = cashRegisterMap[selectedIsoDate] ?? 0;
    let cashCollected = 0;
    let bankCollected = 0;
    let dueAdded = 0;

    dayTxs.forEach((t) => {
      if (t.type === 'cash') cashCollected += t.amount;
      else if (t.type === 'bank') bankCollected += t.amount;
      else if (t.type === 'due_added') dueAdded += t.amount;
    });

    let cashMemoCash = 0;
    let cashMemoBank = 0;
    dayMemos.forEach((m) => {
      const paid =
        typeof m.paidAmount === 'number'
          ? m.paidAmount
          : m.paymentMethod === 'due'
          ? 0
          : m.totalAmount;
      if (m.paymentMethod === 'cash') cashMemoCash += paid;
      else if (m.paymentMethod === 'bank') cashMemoBank += paid;
      else if (m.paymentMethod === 'due' && paid > 0) cashMemoCash += paid;
    });

    const expensesTotal = dayExpenses.reduce((sum, e) => sum + e.amount, 0);
    const supplierPaidTotal = daySupTxs
      .filter((s) => s.type === 'cash_paid')
      .reduce((sum, s) => sum + s.amount, 0);

    const netCashInHand =
      openingCash + cashCollected + cashMemoCash - expensesTotal - supplierPaidTotal;

    const summary: DailyDaybookSummary = {
      openingCash,
      cashCollected,
      bankCollected,
      cashMemoCash,
      cashMemoBank,
      dueAdded,
      expensesTotal,
      supplierPaidTotal,
      netCashInHand,
    };

    return { dayTxs, dayMemos, dayExpenses, daySupTxs, summary };
  }, [transactions, cashMemos, expenses, supplierTransactions, cashRegisterMap, selectedIsoDate, todayIso]);

  const selectedDateLabel = formatIsoDateDisplay(selectedIsoDate, numeralFormat);
  const totalCashIn = dayData.summary.cashCollected + dayData.summary.cashMemoCash;
  const totalBankIn = dayData.summary.bankCollected + dayData.summary.cashMemoBank;
  const totalCashOut = dayData.summary.expensesTotal + dayData.summary.supplierPaidTotal;

  const whatsappSummaryUrl = useMemo(() => {
    const shopName = shop?.shopName || 'আমার দোকান';
    const lines = [
      `📊 *${shopName} — দৈনিক হিসাব ক্লোজিং*`,
      `📅 তারিখ: ${selectedDateLabel}`,
      `────────────────────`,
      `🌅 সকালের ক্যাশ: ৳ ${formatAmount(dayData.summary.openingCash, numeralFormat)}`,
      `💵 নগদ আদায় + মেমো: + ৳ ${formatAmount(totalCashIn, numeralFormat)}`,
      `🏦 ব্যাংক / বিকাশ আয়: ৳ ${formatAmount(totalBankIn, numeralFormat)}`,
      `📝 আজকের বাকি বিক্রি: ৳ ${formatAmount(dayData.summary.dueAdded, numeralFormat)}`,
      `🧾 দোকান খরচ: − ৳ ${formatAmount(dayData.summary.expensesTotal, numeralFormat)}`,
      `🏭 মহাজন পরিশোধ: − ৳ ${formatAmount(dayData.summary.supplierPaidTotal, numeralFormat)}`,
      `────────────────────`,
      `✅ *হাতে নিট ক্যাশ: ৳ ${formatAmount(dayData.summary.netCashInHand, numeralFormat)}*`,
    ];
    return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
  }, [shop?.shopName, selectedDateLabel, dayData.summary, totalCashIn, totalBankIn, numeralFormat]);

  const handleSaveOpening = () => {
    if (!onSaveOpeningCash) return;
    const val = Math.max(0, Math.round(parseFlexibleNumber(openingCashText)));
    onSaveOpeningCash(val, selectedIsoDate);
  };

  const handleDownloadDaybookPdf = async () => {
    if (!shop) return;
    setExportingPdf(true);
    setPdfError(null);
    try {
      const res = await generateDailyDaybookPdf({
        isoDate: selectedIsoDate,
        dateLabel: selectedDateLabel,
        shop,
        summary: dayData.summary,
        transactions: dayData.dayTxs,
        cashMemos: dayData.dayMemos,
        expenses: dayData.dayExpenses,
        supplierTransactions: dayData.daySupTxs,
      });
      setPdfResult(res);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Daybook PDF তৈরি করা যায়নি।');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleSharePdf = async () => {
    if (!pdfResult || typeof navigator === 'undefined' || !navigator.share) return;
    try {
      const file = new File([pdfResult.blob], pdfResult.fileName, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `দৈনিক ক্যাশবুক (${selectedDateLabel})`,
        });
      }
    } catch {
      // User cancelled share sheet
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (dateFilterOnly && !matchesSelectedDate(null, t.dateStr)) return false;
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
  }, [transactions, typeFilter, dateFilterOnly, search, selectedIsoDate, todayIso]);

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
      {/* Daily Closing & Daybook Summary Card */}
      {shop && (
        <section className="glass-panel rounded-[28px] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center accent-text shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display-bn text-base sm:text-lg font-extrabold text-slate-900">
                  দৈনিক ক্যাশবুক ও খাতা ক্লোজিং
                </h2>
                <p className="text-xs text-slate-500 font-mono-num">
                  তারিখ: {selectedDateLabel} · দুই ফোনেই অটো সিংক
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedIsoDate(todayIso)}
                className={`px-3 py-1.5 text-xs font-bold rounded-full cursor-pointer transition-all ${
                  selectedIsoDate === todayIso
                    ? 'glass-btn-crimson text-white'
                    : 'glass-btn-frosted text-slate-700'
                }`}
              >
                আজ
              </button>
              <button
                type="button"
                onClick={() => setSelectedIsoDate(yesterdayIso)}
                className={`px-3 py-1.5 text-xs font-bold rounded-full cursor-pointer transition-all ${
                  selectedIsoDate === yesterdayIso
                    ? 'glass-btn-crimson text-white'
                    : 'glass-btn-frosted text-slate-700'
                }`}
              >
                গতকাল
              </button>
              <input
                type="date"
                value={selectedIsoDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedIsoDate(e.target.value);
                }}
                aria-label="তারিখ বাছুন"
                className="px-3 py-1.5 text-xs font-bold glass-input rounded-full font-mono-num"
              />
            </div>
          </div>

          {/* KPI Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="p-3 rounded-2xl bg-slate-50/90 border border-slate-200/80">
              <p className="text-[11px] font-bold text-slate-500">সকালের ক্যাশ</p>
              <p className="text-sm sm:text-base font-extrabold text-slate-900 font-mono-num mt-0.5">
                ৳ {formatAmount(dayData.summary.openingCash, numeralFormat)}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50/90 border border-emerald-200/80">
              <p className="text-[11px] font-bold text-emerald-700">+ নগদ আয়</p>
              <p className="text-sm sm:text-base font-extrabold text-emerald-800 font-mono-num mt-0.5">
                ৳ {formatAmount(totalCashIn, numeralFormat)}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-sky-50/90 border border-sky-200/80">
              <p className="text-[11px] font-bold text-sky-700">ব্যাংক / বিকাশ</p>
              <p className="text-sm sm:text-base font-extrabold text-sky-800 font-mono-num mt-0.5">
                ৳ {formatAmount(totalBankIn, numeralFormat)}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-amber-50/90 border border-amber-200/80">
              <p className="text-[11px] font-bold text-amber-700">বাকি বিক্রি</p>
              <p className="text-sm sm:text-base font-extrabold text-amber-800 font-mono-num mt-0.5">
                ৳ {formatAmount(dayData.summary.dueAdded, numeralFormat)}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-rose-50/90 border border-rose-200/80">
              <p className="text-[11px] font-bold accent-text">− খরচ ও মহাজন</p>
              <p className="text-sm sm:text-base font-extrabold accent-text font-mono-num mt-0.5">
                ৳ {formatAmount(totalCashOut, numeralFormat)}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-indigo-50/95 border border-indigo-200/90">
              <p className="text-[11px] font-bold text-indigo-700">হাতে নিট ক্যাশ</p>
              <p className="text-sm sm:text-base font-extrabold text-indigo-900 font-mono-num mt-0.5">
                ৳ {formatAmount(dayData.summary.netCashInHand, numeralFormat)}
              </p>
            </div>
          </div>

          {/* Opening Cash Editor + Daybook PDF + WhatsApp Summary */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/80">
            {onSaveOpeningCash && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-600">সকালের ক্যাশ (৳):</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={openingCashText}
                  onChange={(e) => setOpeningCashText(e.target.value)}
                  placeholder="০"
                  className="w-28 px-3 py-1.5 text-xs sm:text-sm font-bold glass-input rounded-full font-mono-num"
                />
                <button
                  type="button"
                  onClick={handleSaveOpening}
                  className="px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-full inline-flex items-center gap-1 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>সেভ</span>
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => void handleDownloadDaybookPdf()}
                className="px-4 py-2 text-xs font-bold text-white glass-btn-crimson disabled:opacity-50 rounded-full inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exportingPdf ? 'তৈরি হচ্ছে...' : 'Daybook A4 PDF'}</span>
              </button>
              <a
                href={whatsappSummaryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 text-xs font-bold text-green-800 bg-green-50 hover:bg-green-100 border border-green-200 rounded-full inline-flex items-center gap-1.5 transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp সামারি</span>
              </a>
            </div>
          </div>

          {pdfError && (
            <p className="text-xs font-semibold accent-text bg-rose-50 border border-rose-200 rounded-2xl px-3.5 py-2">
              {pdfError}
            </p>
          )}

          {pdfResult && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs">
              <span className="font-bold text-emerald-900">
                ✓ {pdfResult.fileName} তৈরি হয়েছে!
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={pdfResult.url}
                  download={pdfResult.fileName}
                  className="px-3 py-1 font-bold text-white bg-emerald-700 rounded-full inline-flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  <span>সেভ</span>
                </a>
                <a
                  href={pdfResult.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1 font-bold text-emerald-800 bg-white border border-emerald-300 rounded-full inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>খুলুন</span>
                </a>
                {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                  <button
                    type="button"
                    onClick={() => void handleSharePdf()}
                    className="px-3 py-1 font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-full inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Share2 className="w-3 h-3" />
                    <span>শেয়ার</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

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
                    : 'accent-text hover:bg-rose-50'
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
              onClick={() => setDateFilterOnly((prev) => !prev)}
              className={`px-3.5 py-2 text-xs font-bold rounded-full border inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                dateFilterOnly
                  ? 'bg-amber-50 text-amber-800 border-amber-300 shadow-xs'
                  : 'glass-btn-frosted text-slate-700 hover:text-slate-950'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>
                {selectedIsoDate === todayIso
                  ? 'শুধু আজকের'
                  : `শুধু ${selectedDateLabel}`}
              </span>
            </button>
          </div>

          <div className="relative min-w-[230px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="নাম, মালামাল, তারিখ বা নোট খুঁজুন..."
              className="w-full pl-10 pr-4 py-2 text-sm glass-input rounded-full placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)]"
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
              <span className="font-bold accent-text">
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
            {dateFilterOnly
              ? `${selectedDateLabel} তারিখে কোনো লেনদেন রেকর্ড করা হয়নি।`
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
                      <p className="font-bold text-sm sm:text-base text-slate-900 group-hover:accent-text truncate inline-flex items-center gap-1 transition-colors">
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
                              : 'accent-text'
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
                        ? 'accent-text'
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
