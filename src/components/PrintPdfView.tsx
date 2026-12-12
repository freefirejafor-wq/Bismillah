import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  ExternalLink,
  FileText,
  Mail,
  MessageCircle,
  Pencil,
  Printer,
  RotateCcw,
  Share2,
  TrendingUp,
} from 'lucide-react';
import type {
  CashMemo,
  Customer,
  Expense,
  HalkhataSession,
  ShopProfile,
  StaffAttendanceLog,
  StockItem,
  SupplierTransaction,
  Transaction,
} from '../types.ts';
import {
  buildHalkhataInviteMessage,
  buildHalkhataInviteWaUrl,
  computeMonthlyProfitLossReport,
  formatAmount,
  formatIsoToShortDate,
  formatNumberText,
  formatSerial,
  getAdvanceBalance,
  getRemainingBalance,
  getTodayDateLabel,
  getTodayIsoDate,
} from '../utils/bengali.ts';
import type { GeneratedPdfResult, HalkhataLedgerPdfOverrides } from '../utils/pdfGenerator.ts';

interface PrintPdfViewProps {
  customers: Customer[];
  transactions?: Transaction[];
  cashMemos?: CashMemo[];
  expenses?: Expense[];
  supplierTransactions?: SupplierTransaction[];
  staffLogs?: StaffAttendanceLog[];
  stockItems?: StockItem[];
  stockCosts?: Record<string, number>;
  stockSellRates?: Record<string, number>;
  shop: ShopProfile;
  halkhata: HalkhataSession;
}

type ViewSection = 'sheet' | 'pnl' | 'invite';
type PrintMode = 'filled' | 'blank_deposit';
type RowFilter = 'all' | 'unpaid_only';

const ROWS_PER_PAGE = 18;

export function PrintPdfView({
  customers,
  transactions = [],
  cashMemos = [],
  expenses = [],
  supplierTransactions = [],
  staffLogs = [],
  stockItems = [],
  stockCosts = {},
  shop,
  halkhata,
}: PrintPdfViewProps) {
  const [viewSection, setViewSection] = useState<ViewSection>('sheet');
  const [printMode, setPrintMode] = useState<PrintMode>('filled');
  const [rowFilter, setRowFilter] = useState<RowFilter>('all');
  const [areaFilter, setAreaFilter] = useState<string>('all');
  const [showRemainingCol, setShowRemainingCol] = useState<boolean>(true);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [lastPdf, setLastPdf] = useState<GeneratedPdfResult | null>(null);

  // Interactive Sheet PDF Editor state
  const [showSheetEditor, setShowSheetEditor] = useState(false);
  const [editShopName, setEditShopName] = useState(shop.shopName);
  const [editShopTagline, setEditShopTagline] = useState(shop.shopTagline || '');
  const [editShopProprietor, setEditShopProprietor] = useState(shop.shopProprietor || '');
  const [editShopPhone, setEditShopPhone] = useState(shop.shopPhone || '');
  const [editShopAddress, setEditShopAddress] = useState(shop.shopAddress || '');
  const [editSheetTitle, setEditSheetTitle] = useState(halkhata.title);
  const [editSheetDate, setEditSheetDate] = useState(halkhata.dateLabel);
  const [editSheetDateIso, setEditSheetDateIso] = useState(getTodayIsoDate());
  const [editFooterNote, setEditFooterNote] = useState('');
  const [excludedCustomerIds, setExcludedCustomerIds] = useState<Record<string, boolean>>({});

  // Monthly P&L state
  const [pnlMonth, setPnlMonth] = useState<string>(() => getTodayIsoDate().slice(0, 7));

  // Halkhata Invite Card state
  const [eventDate, setEventDate] = useState<string>(() => halkhata.dateLabel || '');
  const [eventTime, setEventTime] = useState<string>('সকাল ১০টা থেকে রাত ৯টা');
  const [venue, setVenue] = useState<string>(() => shop.shopAddress || '');
  const [greetingNote, setGreetingNote] = useState<string>(
    'আপনার সপরিবারে সদয় উপস্থিতি ও মিষ্টিমুখের সাদর আমন্ত্রণ রইলো।'
  );
  const [inviteCustomerId, setInviteCustomerId] = useState<string>('all');
  const [inviteSearch, setInviteSearch] = useState<string>('');

  const fmt = shop.numeralFormat;

  const resetSheetEditor = () => {
    setEditShopName(shop.shopName);
    setEditShopTagline(shop.shopTagline || '');
    setEditShopProprietor(shop.shopProprietor || '');
    setEditShopPhone(shop.shopPhone || '');
    setEditShopAddress(shop.shopAddress || '');
    setEditSheetTitle(halkhata.title);
    setEditSheetDate(halkhata.dateLabel);
    setEditSheetDateIso(getTodayIsoDate());
    setEditFooterNote('');
    setExcludedCustomerIds({});
    setLastPdf(null);
  };

  useEffect(() => {
    return () => {
      if (lastPdf?.url) {
        URL.revokeObjectURL(lastPdf.url);
      }
    };
  }, [lastPdf]);

  const uniqueAreas = useMemo(() => {
    const set = new Set<string>();
    customers.forEach((c) => {
      if (c.address.trim()) set.add(c.address.trim());
    });
    return Array.from(set);
  }, [customers]);

  const baseFilteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (rowFilter === 'unpaid_only' && getRemainingBalance(c) <= 0) return false;
      if (areaFilter !== 'all' && c.address.trim() !== areaFilter) return false;
      return true;
    });
  }, [customers, rowFilter, areaFilter]);

  const filteredCustomers = useMemo(
    () => baseFilteredCustomers.filter((c) => !excludedCustomerIds[c.id]),
    [baseFilteredCustomers, excludedCustomerIds]
  );

  const effShopName = editShopName.trim() || shop.shopName;
  const effShopTagline = editShopTagline;
  const effShopProprietor = editShopProprietor;
  const effShopPhone = editShopPhone;
  const effShopAddress = editShopAddress;
  const effSheetTitle = editSheetTitle.trim() || halkhata.title;
  const effSheetDate = editSheetDate.trim() || halkhata.dateLabel;
  const effFooterNote = editFooterNote.trim();

  const sheetPdfOverrides: HalkhataLedgerPdfOverrides = {
    shopName: effShopName,
    shopTagline: effShopTagline,
    shopProprietor: effShopProprietor,
    shopPhone: effShopPhone,
    shopAddress: effShopAddress,
    title: effSheetTitle,
    dateLabel: effSheetDate,
    footerNote: effFooterNote,
  };

  const pages = useMemo(() => {
    const chunks: Customer[][] = [];
    for (let i = 0; i < filteredCustomers.length; i += ROWS_PER_PAGE) {
      chunks.push(filteredCustomers.slice(i, i + ROWS_PER_PAGE));
    }
    return chunks.length > 0 ? chunks : [[]];
  }, [filteredCustomers]);

  const grandTotals = useMemo(() => {
    return filteredCustomers.reduce(
      (acc, c) => {
        acc.totalDue += c.totalDue;
        acc.cashPaid += c.cashPaid;
        acc.bankPaid += c.bankPaid;
        acc.remaining += getRemainingBalance(c);
        return acc;
      },
      { totalDue: 0, cashPaid: 0, bankPaid: 0, remaining: 0 }
    );
  }, [filteredCustomers]);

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

  const selectedInviteCustomer = useMemo(
    () =>
      inviteCustomerId === 'all'
        ? null
        : customers.find((c) => c.id === inviteCustomerId) || null,
    [customers, inviteCustomerId]
  );

  const invitePreviewMessage = useMemo(
    () =>
      buildHalkhataInviteMessage({
        customerName: selectedInviteCustomer?.name,
        remaining: selectedInviteCustomer ? getRemainingBalance(selectedInviteCustomer) : undefined,
        shopName: shop.shopName,
        shopAddress: shop.shopAddress,
        shopPhone: shop.shopPhone,
        eventDate: eventDate || halkhata.dateLabel,
        eventTime,
        venue: venue || shop.shopAddress,
        greetingNote,
      }),
    [selectedInviteCustomer, shop, eventDate, halkhata.dateLabel, eventTime, venue, greetingNote]
  );

  const directInviteWaUrl = useMemo(() => {
    if (selectedInviteCustomer) {
      return buildHalkhataInviteWaUrl(selectedInviteCustomer.mobile, invitePreviewMessage);
    }
    return `https://wa.me/?text=${encodeURIComponent(invitePreviewMessage)}`;
  }, [selectedInviteCustomer, invitePreviewMessage]);

  const inviteEligibleCustomers = useMemo(() => {
    const q = inviteSearch.trim().toLowerCase();
    return customers.filter((c) => {
      if (!c.mobile.trim()) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q)
      );
    });
  }, [customers, inviteSearch]);

  const handleDownloadPdf = async (onlyPageIndex?: number) => {
    const key = typeof onlyPageIndex === 'number' ? `page_${onlyPageIndex}` : 'all';
    setExportingKey(key);
    setPdfError(null);
    try {
      if (lastPdf?.url) {
        URL.revokeObjectURL(lastPdf.url);
      }
      const { generateHalkhataLedgerPdf } = await import('../utils/pdfGenerator.ts');
      const result = await generateHalkhataLedgerPdf({
        customers: filteredCustomers,
        shop,
        halkhata,
        printMode,
        showRemainingCol,
        onlyPageIndex,
        overrides: sheetPdfOverrides,
      });
      setLastPdf(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF তৈরি করতে সমস্যা হয়েছে।';
      setPdfError(msg);
    } finally {
      setExportingKey(null);
    }
  };

  const handleDownloadPnlPdf = async () => {
    setExportingKey('pnl');
    setPdfError(null);
    try {
      if (lastPdf?.url) {
        URL.revokeObjectURL(lastPdf.url);
      }
      const { generateMonthlyProfitLossPdf } = await import('../utils/pdfGenerator.ts');
      const result = await generateMonthlyProfitLossPdf({ shop, report: pnlReport });
      setLastPdf(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'লাভ-ক্ষতি PDF তৈরি করতে সমস্যা হয়েছে।';
      setPdfError(msg);
    } finally {
      setExportingKey(null);
    }
  };

  const handleDownloadInvitePdf = async (targetCustomer?: Customer | null) => {
    const cust = targetCustomer === undefined ? selectedInviteCustomer : targetCustomer;
    setExportingKey('invite');
    setPdfError(null);
    try {
      if (lastPdf?.url) {
        URL.revokeObjectURL(lastPdf.url);
      }
      const { generateHalkhataInvitePdf } = await import('../utils/pdfGenerator.ts');
      const result = await generateHalkhataInvitePdf({
        shop,
        halkhata,
        eventDate: eventDate || halkhata.dateLabel,
        eventTime,
        venue: venue || shop.shopAddress,
        greetingNote,
        customer: cust,
      });
      setLastPdf(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'দাওয়াত কার্ড PDF তৈরি করতে সমস্যা হয়েছে।';
      setPdfError(msg);
    } finally {
      setExportingKey(null);
    }
  };

  const handleSharePdf = async () => {
    if (!lastPdf) return;
    try {
      const file = new File([lastPdf.blob], lastPdf.fileName, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${shop.shopName} — PDF`,
        });
      }
    } catch {
      // User cancelled share sheet
    }
  };

  const canShareFiles =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div className="space-y-6">
      {/* Top Toolbar + Mode Switcher */}
      <div className="no-print glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display-bn text-lg sm:text-xl font-bold text-slate-900">
              {viewSection === 'sheet'
                ? 'A4 হালখাতা শিট ও PDF প্রিন্ট'
                : viewSection === 'pnl'
                ? 'মাসিক নিট লাভ-ক্ষতি (P&L) রিপোর্ট'
                : 'শুভ হালখাতা দাওয়াত কার্ড'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {viewSection === 'sheet'
                ? 'হুবহু আপনার কাগজের শিটের ফরম্যাটে পরিষ্কার A4 PDF ডাউনলোড বা সরাসরি প্রিন্ট করুন।'
                : viewSection === 'pnl'
                ? 'মাসিক বাকি ও নগদ বিক্রি, ক্রয়মূল্য এবং দোকান খরচ বাদ দিয়ে নিট লাভ-ক্ষতি দেখুন ও PDF নিন।'
                : 'কাস্টমারদের জন্য সুন্দর হালখাতা দাওয়াত কার্ড তৈরি করে A4 PDF বা WhatsApp-এ পাঠান।'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100/90 border border-slate-200/90 rounded-full">
            <button
              type="button"
              onClick={() => setViewSection('sheet')}
              className={`px-3.5 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                viewSection === 'sheet'
                  ? 'glass-btn-crimson text-white'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>হালখাতা শিট</span>
            </button>
            <button
              type="button"
              onClick={() => setViewSection('pnl')}
              className={`px-3.5 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                viewSection === 'pnl'
                  ? 'glass-btn-crimson text-white'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>লাভ-ক্ষতি রিপোর্ট (P&amp;L)</span>
            </button>
            <button
              type="button"
              onClick={() => setViewSection('invite')}
              className={`px-3.5 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                viewSection === 'invite'
                  ? 'glass-btn-crimson text-white'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>হালখাতা দাওয়াত কার্ড</span>
            </button>
          </div>
        </div>

        {pdfError && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold text-rose-800">
            {pdfError}
          </div>
        )}

        {lastPdf && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-emerald-900 font-semibold">
              PDF প্রস্তুত হয়েছে ({lastPdf.fileName}) — মোবাইলে স্বয়ংক্রিয়ভাবে সেভ না হলে পাশের বাটনে চাপ দিন:
            </span>
            <div className="flex items-center gap-2">
              <a
                href={lastPdf.url}
                download={lastPdf.fileName}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-full font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>সেভ করুন</span>
              </a>
              <a
                href={lastPdf.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 glass-btn-frosted text-slate-800 rounded-full font-bold inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>খুলুন</span>
              </a>
              {canShareFiles && (
                <button
                  type="button"
                  onClick={handleSharePdf}
                  className="px-3 py-1.5 glass-btn-frosted text-slate-800 rounded-full font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>শেয়ার / WhatsApp</span>
                </button>
              )}
            </div>
          </div>
        )}

        {viewSection === 'sheet' && (
          <>
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => handleDownloadPdf()}
                disabled={exportingKey !== null}
                className="px-4 py-2.5 text-sm font-bold text-white glass-btn-crimson disabled:opacity-60 rounded-full inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-all"
              >
                <Download className="w-4 h-4" />
                <span>
                  {exportingKey === 'all'
                    ? 'PDF তৈরি হচ্ছে...'
                    : pages.length > 1
                    ? `সব পাতা একসাথে PDF (${formatNumberText(pages.length, fmt)} পাতা)`
                    : 'সব পাতা একসাথে PDF ডাউনলোড'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowSheetEditor((prev) => !prev)}
                className={`px-4 py-2.5 text-sm font-bold rounded-full inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-all ${
                  showSheetEditor
                    ? 'bg-indigo-700 text-white shadow-sm'
                    : 'bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100'
                }`}
              >
                <Pencil className="w-4 h-4" />
                <span>{showSheetEditor ? 'PDF এডিটর বন্ধ' : 'PDF এডিট করুন'}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2.5 text-sm font-bold text-slate-800 glass-btn-frosted rounded-full inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-all"
              >
                <Printer className="w-4 h-4 text-[#991B1B]" />
                <span>প্রিন্ট করুন</span>
              </button>
            </div>

            {showSheetEditor && (
              <div className="p-4 rounded-2xl bg-indigo-50/50 border border-indigo-200/90 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-indigo-950 flex items-center gap-1.5">
                    <Pencil className="w-3.5 h-3.5 text-indigo-700" />
                    <span>হালখাতা শিট PDF কাস্টম এডিটর</span>
                  </span>
                  <button
                    type="button"
                    onClick={resetSheetEditor}
                    className="px-2.5 py-1 rounded-full font-bold bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>রিসেট</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">দোকানের নাম</label>
                    <input
                      type="text"
                      value={editShopName}
                      onChange={(e) => {
                        setEditShopName(e.target.value);
                        setLastPdf(null);
                      }}
                      className="w-full px-3 py-1.5 glass-input rounded-xl font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">হালখাতা শিরোনাম</label>
                    <input
                      type="text"
                      value={editSheetTitle}
                      onChange={(e) => {
                        setEditSheetTitle(e.target.value);
                        setLastPdf(null);
                      }}
                      className="w-full px-3 py-1.5 glass-input rounded-xl font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">শিটের তারিখ</label>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={editSheetDate}
                        onChange={(e) => {
                          setEditSheetDate(e.target.value);
                          setLastPdf(null);
                        }}
                        className="flex-1 min-w-0 px-3 py-1.5 glass-input rounded-xl font-semibold font-mono-num"
                      />
                      <label
                        title="ক্যালেন্ডার থেকে তারিখ বাছুন"
                        className="relative p-1.5 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl cursor-pointer shrink-0"
                      >
                        <Calendar className="w-4 h-4 text-slate-700" />
                        <input
                          type="date"
                          value={editSheetDateIso}
                          onChange={(e) => {
                            const iso = e.target.value;
                            if (!iso) return;
                            setEditSheetDateIso(iso);
                            setEditSheetDate(formatIsoToShortDate(iso, fmt));
                            setLastPdf(null);
                          }}
                          className="absolute inset-0 opacity-0 cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">প্রোপ্রাইটর</label>
                    <input
                      type="text"
                      value={editShopProprietor}
                      onChange={(e) => {
                        setEditShopProprietor(e.target.value);
                        setLastPdf(null);
                      }}
                      className="w-full px-3 py-1.5 glass-input rounded-xl font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">দোকানের মোবাইল</label>
                    <input
                      type="text"
                      value={editShopPhone}
                      onChange={(e) => {
                        setEditShopPhone(e.target.value);
                        setLastPdf(null);
                      }}
                      className="w-full px-3 py-1.5 glass-input rounded-xl font-semibold font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">দোকানের ঠিকানা</label>
                    <input
                      type="text"
                      value={editShopAddress}
                      onChange={(e) => {
                        setEditShopAddress(e.target.value);
                        setLastPdf(null);
                      }}
                      className="w-full px-3 py-1.5 glass-input rounded-xl font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">ট্যাগলাইন</label>
                    <input
                      type="text"
                      value={editShopTagline}
                      onChange={(e) => {
                        setEditShopTagline(e.target.value);
                        setLastPdf(null);
                      }}
                      className="w-full px-3 py-1.5 glass-input rounded-xl font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">নিচের নোট (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      value={editFooterNote}
                      onChange={(e) => {
                        setEditFooterNote(e.target.value);
                        setLastPdf(null);
                      }}
                      placeholder="যেমন: হিসাব যাচাই করে স্বাক্ষর করুন"
                      className="w-full px-3 py-1.5 glass-input rounded-xl font-semibold"
                    />
                  </div>
                </div>

                {baseFilteredCustomers.length > 0 && (
                  <details className="bg-white/90 border border-indigo-100 rounded-xl p-2.5">
                    <summary className="font-bold text-indigo-950 cursor-pointer select-none">
                      PDF-এ কোন কাস্টমার থাকবে নির্বাচন করুন ({formatNumberText(filteredCustomers.length, fmt)}/
                      {formatNumberText(baseFilteredCustomers.length, fmt)} জন নির্বাচিত)
                    </summary>
                    <div className="flex flex-wrap gap-1.5 mt-2 max-h-36 overflow-y-auto">
                      {baseFilteredCustomers.map((c) => {
                        const included = !excludedCustomerIds[c.id];
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setExcludedCustomerIds((prev) => ({
                                ...prev,
                                [c.id]: !prev[c.id],
                              }));
                              setLastPdf(null);
                            }}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-all ${
                              included
                                ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                : 'bg-slate-100 text-slate-400 line-through border border-slate-200'
                            }`}
                          >
                            #{formatSerial(c.serialNo, fmt)} {c.name}
                          </button>
                        );
                      })}
                    </div>
                  </details>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-3.5 border-t border-slate-200/80 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-700">প্রিন্ট ধরন:</span>
                <div className="flex items-center gap-1 p-1 bg-slate-100/90 border border-slate-200/90 rounded-full">
                  <button
                    type="button"
                    onClick={() => setPrintMode('filled')}
                    className={`px-3 py-1.5 rounded-full font-bold cursor-pointer transition-all ${
                      printMode === 'filled' ? 'glass-btn-crimson text-white' : 'text-slate-700 hover:text-slate-950'
                    }`}
                  >
                    পূর্ণ হিসাব (জমা ও বাকিসহ)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintMode('blank_deposit')}
                    className={`px-3 py-1.5 rounded-full font-bold cursor-pointer transition-all ${
                      printMode === 'blank_deposit'
                        ? 'glass-btn-crimson text-white'
                        : 'text-slate-700 hover:text-slate-950'
                    }`}
                  >
                    খালি জমার ঘর (কলমে লেখার জন্য)
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-700">কাস্টমার:</span>
                <select
                  value={rowFilter}
                  onChange={(e) => setRowFilter(e.target.value as RowFilter)}
                  className="px-3 py-1.5 glass-input rounded-xl font-semibold focus:outline-none focus:border-[#B91C1C]"
                >
                  <option value="all">সকল কাস্টমার</option>
                  <option value="unpaid_only">শুধু যাদের বাকি আছে</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-700">এলাকা/ঠিকানা:</span>
                <select
                  value={areaFilter}
                  onChange={(e) => setAreaFilter(e.target.value)}
                  className="px-3 py-1.5 glass-input rounded-xl font-semibold focus:outline-none focus:border-[#B91C1C]"
                >
                  <option value="all">সকল এলাকা</option>
                  {uniqueAreas.map((area) => (
                    <option key={area} value={area}>
                      {area}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 text-slate-700 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={showRemainingCol}
                  onChange={(e) => setShowRemainingCol(e.target.checked)}
                  className="rounded border-slate-300 accent-[#991B1B]"
                />
                <span>&quot;অবশিষ্ট বাকি&quot; কলাম দেখান</span>
              </label>
            </div>
          </>
        )}

        {viewSection === 'pnl' && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/80">
            <div className="flex items-center gap-2.5 text-xs">
              <span className="font-bold text-slate-700 inline-flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[#991B1B]" />
                <span>মাস নির্বাচন:</span>
              </span>
              <input
                type="month"
                value={pnlMonth}
                onChange={(e) => {
                  if (e.target.value) setPnlMonth(e.target.value);
                }}
                className="px-3.5 py-2 glass-input rounded-xl font-bold font-mono-num"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPnlPdf}
                disabled={exportingKey !== null}
                className="px-4 py-2.5 text-sm font-bold text-white glass-btn-crimson disabled:opacity-60 rounded-full inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>
                  {exportingKey === 'pnl' ? 'PDF তৈরি হচ্ছে...' : 'A4 লাভ-ক্ষতি PDF ডাউনলোড'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2.5 text-sm font-bold text-slate-800 glass-btn-frosted rounded-full inline-flex items-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-[#991B1B]" />
                <span>প্রিন্ট করুন</span>
              </button>
            </div>
          </div>
        )}

        {viewSection === 'invite' && (
          <div className="space-y-4 pt-2 border-t border-slate-200/80">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">হালখাতার তারিখ</label>
                <input
                  type="text"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  placeholder="যেমন: ১৫ বৈশাখ / ২৯ এপ্রিল"
                  className="w-full px-3 py-2 glass-input rounded-xl font-semibold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">অনুষ্ঠানের সময়</label>
                <input
                  type="text"
                  value={eventTime}
                  onChange={(e) => setEventTime(e.target.value)}
                  placeholder="সকাল ১০টা থেকে রাত ৯টা"
                  className="w-full px-3 py-2 glass-input rounded-xl font-semibold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">অনুষ্ঠানের স্থান</label>
                <input
                  type="text"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  placeholder={shop.shopAddress}
                  className="w-full px-3 py-2 glass-input rounded-xl font-semibold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">নির্দিষ্ট কাস্টমার (ঐচ্ছিক)</label>
                <select
                  value={inviteCustomerId}
                  onChange={(e) => setInviteCustomerId(e.target.value)}
                  className="w-full px-3 py-2 glass-input rounded-xl font-semibold"
                >
                  <option value="all">সকল কাস্টমারের জন্য (সাধারণ কার্ড)</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{formatSerial(c.serialNo, fmt)} {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">শুভেচ্ছা বার্তা</label>
              <input
                type="text"
                value={greetingNote}
                onChange={(e) => setGreetingNote(e.target.value)}
                className="w-full px-3.5 py-2 glass-input rounded-xl text-xs font-semibold"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleDownloadInvitePdf()}
                disabled={exportingKey !== null}
                className="px-4 py-2.5 text-sm font-bold text-white glass-btn-crimson disabled:opacity-60 rounded-full inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>
                  {exportingKey === 'invite' ? 'কার্ড PDF তৈরি হচ্ছে...' : 'দাওয়াত কার্ড A4 PDF ডাউনলোড'}
                </span>
              </button>
              {directInviteWaUrl && (
                <a
                  href={directInviteWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-full inline-flex items-center gap-2 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>
                    {selectedInviteCustomer
                      ? `${selectedInviteCustomer.name}-কে WhatsApp করুন`
                      : 'WhatsApp-এ দাওয়াত শেয়ার'}
                  </span>
                </a>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2.5 text-sm font-bold text-slate-800 glass-btn-frosted rounded-full inline-flex items-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-[#991B1B]" />
                <span>প্রিন্ট করুন</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* SECTION 1: LEDGER SHEET PREVIEW */}
      {viewSection === 'sheet' && (
        <div className="space-y-8 flex flex-col items-center">
          {pages.map((pageRows, pageIndex) => {
            const isLastPage = pageIndex === pages.length - 1;
            const isDownloadingThis = exportingKey === `page_${pageIndex}`;
            return (
              <div key={pageIndex} className="w-full max-w-[210mm] space-y-2.5">
                <div className="no-print flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 glass-card rounded-2xl text-xs">
                  <span className="font-bold text-slate-800 font-mono-num">
                    পাতা {formatNumberText(pageIndex + 1, fmt)} / {formatNumberText(pages.length, fmt)} ·{' '}
                    {formatNumberText(pageRows.length, fmt)} জন কাস্টমার
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(pageIndex)}
                    disabled={exportingKey !== null}
                    className="px-3.5 py-1.5 glass-btn-frosted disabled:opacity-60 text-slate-800 font-bold rounded-full inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all"
                  >
                    <Download className="w-3.5 h-3.5 text-[#991B1B]" />
                    <span>
                      {isDownloadingThis
                        ? 'তৈরি হচ্ছে...'
                        : `শুধু পাতা ${formatNumberText(pageIndex + 1, fmt)} PDF ডাউনলোড`}
                    </span>
                  </button>
                </div>
                <div className="print-sheet bg-white border border-slate-200 rounded-2xl print:rounded-none shadow-lg w-full p-5 sm:p-7 text-black overflow-x-auto">
                  <div className="relative text-center bg-emerald-50 border-2 border-emerald-900 border-t-[6px] p-4 mb-4">
                    <h1 className="font-display-bn text-2xl sm:text-3xl font-bold tracking-tight text-emerald-950">
                      {effShopName}
                    </h1>
                    {effShopTagline && (
                      <p className="text-xs font-semibold text-slate-800 mt-0.5">
                        {effShopTagline}
                      </p>
                    )}
                    {(effShopProprietor || effShopPhone) && (
                      <p className="text-xs font-bold text-emerald-800 font-mono-num mt-0.5">
                        {[
                          effShopProprietor,
                          effShopPhone ? `মোবাইল: ${formatNumberText(effShopPhone, fmt)}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                    <p className="text-xs sm:text-sm font-semibold text-slate-900 mt-0.5">
                      {effShopAddress}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs font-bold font-mono-num">
                      <span className="text-emerald-900">
                        {formatNumberText(effSheetTitle, fmt)}
                        {pages.length > 1 && (
                          <span className="ml-1.5">
                            (পাতা {formatNumberText(pageIndex + 1, fmt)}/{formatNumberText(pages.length, fmt)})
                          </span>
                        )}
                      </span>
                      <span className="text-rose-800">
                        তারিখ: {formatNumberText(effSheetDate, fmt)}
                      </span>
                    </div>
                  </div>

                  <table className="w-full border-collapse border border-slate-700 text-sm">
                    <thead>
                      <tr className="text-white font-bold">
                        <th className="border border-slate-700 bg-emerald-900 py-2 px-1.5 text-center w-10">নং</th>
                        <th className="border border-slate-700 bg-emerald-900 py-2 px-1.5 text-center w-14">পৃষ্ঠা</th>
                        <th className="border border-slate-700 bg-emerald-900 py-2 px-2 text-left">নাম</th>
                        <th className="border border-slate-700 bg-emerald-900 py-2 px-2 text-left w-24">ঠিকানা</th>
                        <th className="border border-slate-700 bg-emerald-900 py-2 px-2 text-left w-36">মোবাইল</th>
                        <th className="border border-slate-700 bg-indigo-900 py-2 px-2 text-right w-24">টাকা</th>
                        <th className="border border-slate-700 bg-emerald-700 py-2 px-2 text-right w-24">জমা নগদ</th>
                        <th className="border border-slate-700 bg-sky-800 py-2 px-2 text-right w-24">জমা ব্যাংক</th>
                        {showRemainingCol && (
                          <th className="border border-slate-700 bg-rose-800 py-2 px-2 text-right w-28">বাকি</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={showRemainingCol ? 9 : 8}
                            className="border border-slate-700 py-8 text-center text-slate-500"
                          >
                            কোনো কাস্টমার তথ্য নেই
                          </td>
                        </tr>
                      ) : (
                        pageRows.map((c) => {
                          const remaining = getRemainingBalance(c);
                          return (
                            <tr key={c.id} className="h-9 odd:bg-white even:bg-slate-50">
                              <td className="border border-slate-400 px-1.5 py-1 text-center font-bold text-emerald-900 font-mono-num">
                                {formatSerial(c.serialNo, fmt)}
                              </td>
                              <td className="border border-slate-400 px-1.5 py-1 text-center font-semibold text-slate-700 font-mono-num">
                                {c.pageNo ? formatNumberText(c.pageNo, fmt) : '—'}
                              </td>
                              <td className="border border-slate-400 px-2 py-1 font-bold text-slate-900">{c.name}</td>
                              <td className="border border-slate-400 px-2 py-1 text-slate-800">{c.address}</td>
                              <td className="border border-slate-400 px-2 py-1 font-bold text-slate-900 font-mono-num whitespace-nowrap">
                                {c.mobile ? formatNumberText(c.mobile, fmt) : '—'}
                              </td>
                              <td className="border border-slate-400 px-2 py-1 text-right font-mono-num font-bold text-indigo-950 bg-indigo-50/70">
                                {formatAmount(c.totalDue, fmt)}
                              </td>
                              <td className="border border-slate-400 px-2 py-1 text-right font-mono-num font-bold text-emerald-800 bg-emerald-50/70">
                                {printMode === 'filled' && c.cashPaid > 0
                                  ? formatAmount(c.cashPaid, fmt)
                                  : ''}
                              </td>
                              <td className="border border-slate-400 px-2 py-1 text-right font-mono-num font-bold text-sky-800 bg-sky-50/70">
                                {printMode === 'filled' && c.bankPaid > 0
                                  ? formatAmount(c.bankPaid, fmt)
                                  : ''}
                              </td>
                              {showRemainingCol && (
                                <td
                                  className={`border border-slate-400 px-2 py-1 text-right font-mono-num font-bold bg-rose-50/70 ${
                                    remaining <= 0 ? 'text-emerald-700' : 'text-rose-700'
                                  }`}
                                >
                                  {printMode === 'filled' ? formatAmount(remaining, fmt) : ''}
                                </td>
                              )}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    {isLastPage && filteredCustomers.length > 0 && (
                      <tfoot>
                        <tr className="bg-slate-900 font-bold text-white">
                          <td colSpan={5} className="border border-slate-700 px-2 py-2 text-right">
                            সর্বমোট ({formatNumberText(filteredCustomers.length, fmt)} জন):
                          </td>
                          <td className="border border-slate-700 px-2 py-2 text-right font-mono-num text-indigo-200">
                            {formatAmount(grandTotals.totalDue, fmt)}
                          </td>
                          <td className="border border-slate-700 px-2 py-2 text-right font-mono-num text-emerald-300">
                            {printMode === 'filled'
                              ? formatAmount(grandTotals.cashPaid, fmt)
                              : ''}
                          </td>
                          <td className="border border-slate-700 px-2 py-2 text-right font-mono-num text-sky-300">
                            {printMode === 'filled'
                              ? formatAmount(grandTotals.bankPaid, fmt)
                              : ''}
                          </td>
                          {showRemainingCol && (
                            <td className="border border-slate-700 px-2 py-2 text-right font-mono-num text-amber-300">
                              {printMode === 'filled' ? formatAmount(grandTotals.remaining, fmt) : ''}
                            </td>
                          )}
                        </tr>
                      </tfoot>
                    )}
                  </table>

                  <div className="mt-4 flex items-end justify-between gap-4 text-[11px] font-medium text-emerald-900">
                    <div>
                      <p>{effFooterNote ? `${effShopName} — ${effFooterNote}` : effShopName}</p>
                      <p className="text-slate-600 text-[10px]">ডিজিটাল হালখাতা সিস্টেম</p>
                    </div>
                    <div className="flex flex-col items-center shrink-0">
                      <img
                        src="./assets/owner-signature.png"
                        alt="মালিকের স্বাক্ষর"
                        className="h-9 w-auto object-contain mb-0.5 select-none pointer-events-none"
                      />
                      <span className="border-t border-slate-500 px-3 pt-0.5 text-[11px] font-bold text-slate-700">
                        মালিকের স্বাক্ষর
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SECTION 2: MONTHLY P&L PREVIEW */}
      {viewSection === 'pnl' && (
        <div className="flex justify-center">
          <div className="print-sheet w-full max-w-[210mm] bg-white border border-slate-200 rounded-3xl print:rounded-none shadow-lg p-6 sm:p-8 text-slate-900 space-y-6">
            <div className="text-center bg-rose-50/80 border-2 border-[#991B1B] border-t-[6px] rounded-2xl p-5">
              <h1 className="font-display-bn text-2xl sm:text-3xl font-extrabold text-[#991B1B]">
                {shop.shopName}
              </h1>
              <p className="text-xs font-semibold text-slate-600 mt-1">
                {[shop.shopAddress, shop.shopPhone ? `মোবাইল: ${formatNumberText(shop.shopPhone, fmt)}` : '']
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <span className="mt-3 inline-block px-4 py-1 rounded-full bg-[#991B1B] text-white text-xs font-bold font-mono-num">
                মাসিক নিট লাভ-ক্ষতি রিপোর্ট · {formatNumberText(pnlReport.month, fmt)}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-num">
              <div className="rounded-2xl bg-sky-50 border border-sky-200 p-3.5 text-center">
                <p className="text-[11px] font-bold text-sky-800">নিট বিক্রি (রাজস্ব)</p>
                <p className="mt-1 text-lg font-extrabold text-sky-950">
                  ৳ {formatAmount(pnlReport.netRevenue, fmt)}
                </p>
              </div>
              <div className="rounded-2xl bg-indigo-50 border border-indigo-200 p-3.5 text-center">
                <p className="text-[11px] font-bold text-indigo-800">আনুমানিক ক্রয়মূল্য</p>
                <p className="mt-1 text-lg font-extrabold text-indigo-950">
                  ৳ {formatAmount(pnlReport.estimatedCogs, fmt)}
                </p>
              </div>
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-center">
                <p className="text-[11px] font-bold text-amber-800">দোকান খরচ ও বেতন</p>
                <p className="mt-1 text-lg font-extrabold text-amber-950">
                  ৳ {formatAmount(pnlReport.totalExpenses, fmt)}
                </p>
              </div>
              <div
                className={`rounded-2xl border p-3.5 text-center ${
                  pnlReport.netProfit >= 0
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-rose-50 border-rose-200'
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
                  className={`mt-1 text-lg font-extrabold ${
                    pnlReport.netProfit >= 0 ? 'text-emerald-900' : 'text-[#B91C1C]'
                  }`}
                >
                  ৳ {formatAmount(Math.abs(pnlReport.netProfit), fmt)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono-num text-sm">
              <div className="border border-slate-300 rounded-2xl overflow-hidden">
                <div className="bg-indigo-900 text-white font-bold px-4 py-2.5 text-xs">
                  ১. বিক্রি ও গ্রস লাভের বিবরণ
                </div>
                <div className="divide-y divide-slate-200">
                  <div className="px-4 py-2.5 flex justify-between">
                    <span className="text-slate-600">বাকিতে বিক্রি (হালখাতা)</span>
                    <span className="font-bold">+ ৳ {formatAmount(pnlReport.dueSales, fmt)}</span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between">
                    <span className="text-slate-600">নগদ ক্যাশ মেমো ও চালান</span>
                    <span className="font-bold">+ ৳ {formatAmount(pnlReport.memoSales, fmt)}</span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between text-[#B91C1C]">
                    <span>বাদ: মাল ফেরত</span>
                    <span className="font-bold">− ৳ {formatAmount(pnlReport.returnsTotal, fmt)}</span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between text-[#B91C1C]">
                    <span>বাদ: ছাড় / মওকুফ</span>
                    <span className="font-bold">− ৳ {formatAmount(pnlReport.discountsTotal, fmt)}</span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between bg-slate-50 font-bold text-sky-900">
                    <span>মোট নিট বিক্রি</span>
                    <span>৳ {formatAmount(pnlReport.netRevenue, fmt)}</span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between text-indigo-800">
                    <span>বাদ: ক্রয়মূল্য (COGS)</span>
                    <span className="font-bold">− ৳ {formatAmount(pnlReport.estimatedCogs, fmt)}</span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between bg-emerald-50 font-extrabold text-emerald-800">
                    <span>গ্রস লাভ</span>
                    <span>৳ {formatAmount(pnlReport.grossProfit, fmt)}</span>
                  </div>
                </div>
              </div>

              <div className="border border-slate-300 rounded-2xl overflow-hidden">
                <div className="bg-[#991B1B] text-white font-bold px-4 py-2.5 text-xs">
                  ২. খাতভিত্তিক দোকান খরচ, বেতন ও নিট লাভ
                </div>
                <div className="divide-y divide-slate-200">
                  {pnlReport.expenseCategories.length === 0 && pnlReport.staffPayrollExtra === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500">
                      এই মাসে কোনো দোকান খরচ বা অসংযুক্ত বেতন নেই
                    </div>
                  ) : (
                    <>
                      {pnlReport.expenseCategories.map((cat) => (
                        <div key={cat.category} className="px-4 py-2.5 flex justify-between">
                          <span className="text-slate-600">{cat.category}</span>
                          <span className="font-bold text-slate-800">
                            − ৳ {formatAmount(cat.amount, fmt)}
                          </span>
                        </div>
                      ))}
                      {pnlReport.staffPayrollExtra > 0 && (
                        <div className="px-4 py-2.5 flex justify-between text-amber-800">
                          <span>স্টাফ বেতন/হাজিরা (অসংযুক্ত)</span>
                          <span className="font-bold">
                            − ৳ {formatAmount(pnlReport.staffPayrollExtra, fmt)}
                          </span>
                        </div>
                      )}
                    </>
                  )}
                  <div className="px-4 py-2.5 flex justify-between bg-slate-50 font-bold text-[#B91C1C]">
                    <span>মোট খরচ ও বেতন</span>
                    <span>− ৳ {formatAmount(pnlReport.totalExpenses, fmt)}</span>
                  </div>
                  <div
                    className={`px-4 py-3 flex justify-between font-extrabold ${
                      pnlReport.netProfit >= 0
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-rose-50 text-[#B91C1C]'
                    }`}
                  >
                    <span>{pnlReport.netProfit >= 0 ? 'মাস শেষে নিট লাভ' : 'মাস শেষে নিট ক্ষতি'}</span>
                    <span>৳ {formatAmount(Math.abs(pnlReport.netProfit), fmt)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs font-mono-num flex flex-wrap items-center justify-between gap-2 text-slate-700">
              <span>
                মাসিক আদায় — নগদ: <strong className="text-emerald-800">৳ {formatAmount(pnlReport.cashCollected, fmt)}</strong> · ব্যাংক/বিকাশ:{' '}
                <strong className="text-sky-800">৳ {formatAmount(pnlReport.bankCollected, fmt)}</strong>
              </span>
              <span>
                মহাজন ক্রয়: <strong>৳ {formatAmount(pnlReport.supplierPurchases, fmt)}</strong> · পরিশোধ:{' '}
                <strong>৳ {formatAmount(pnlReport.supplierPaid, fmt)}</strong>
              </span>
            </div>

            {pnlReport.usedCostEstimate && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2">
                নোট: স্টকে যেসব পণ্যের ক্রয়দর সেট করা নেই, সেগুলোর বিক্রিমূল্যের আনুমানিক ৮৫% ক্রয়মূল্য ধরা হয়েছে।
              </p>
            )}

            <div className="pt-2 flex items-end justify-between gap-4 border-t border-slate-200">
              <div className="text-xs text-slate-600">
                <p className="font-bold text-emerald-900">{shop.shopName}</p>
                <p className="font-mono-num text-[11px]">প্রিন্ট তারিখ: {getTodayDateLabel(fmt)}</p>
              </div>
              <div className="flex flex-col items-center shrink-0">
                <img
                  src="./assets/owner-signature.png"
                  alt="মালিকের স্বাক্ষর"
                  className="h-10 w-auto object-contain mb-0.5 select-none pointer-events-none"
                />
                <span className="border-t border-slate-500 px-4 pt-1 text-xs font-bold text-slate-700">
                  মালিকের স্বাক্ষর ({shop.shopProprietor || shop.shopName})
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: HALKHATA INVITE CARD PREVIEW & 1-TAP CUSTOMER SENDER */}
      {viewSection === 'invite' && (
        <div className="space-y-6">
          <div className="flex justify-center">
            <div className="print-sheet w-full max-w-[180mm] bg-[#fffdf7] border-[5px] border-[#991B1B] rounded-3xl print:rounded-none shadow-lg p-3 sm:p-4 text-slate-900">
              <div className="border-2 border-amber-500 rounded-2xl p-6 sm:p-8 text-center space-y-5">
                <p className="text-sm font-bold text-emerald-800">বিসমিল্লাহির রাহমানির রাহিম</p>
                <div className="inline-block px-6 py-2 rounded-full bg-[#991B1B] text-amber-200 font-display-bn text-base sm:text-lg font-extrabold tracking-wide">
                  শুভ হালখাতা দাওয়াত কার্ড
                </div>

                <div>
                  <h1 className="font-display-bn text-2xl sm:text-4xl font-extrabold text-[#991B1B]">
                    {shop.shopName}
                  </h1>
                  {shop.shopTagline && (
                    <p className="text-xs sm:text-sm font-semibold text-slate-700 mt-1">
                      {shop.shopTagline}
                    </p>
                  )}
                  <p className="text-xs sm:text-sm font-bold text-slate-800 mt-1">
                    {venue || shop.shopAddress}
                  </p>
                </div>

                <div className="rounded-2xl bg-rose-50/90 border border-[#991B1B]/40 p-4">
                  <p className="text-xs font-bold text-[#991B1B]">
                    {selectedInviteCustomer ? 'পরম শ্রদ্ধেয় / প্রিয়,' : 'প্রিয় সম্মানিত ক্রেতা ও শুভানুধ্যায়ী,'}
                  </p>
                  <p className="mt-1 font-display-bn text-lg sm:text-2xl font-extrabold text-slate-900">
                    {selectedInviteCustomer
                      ? `${selectedInviteCustomer.name}${
                          selectedInviteCustomer.address ? ` (${selectedInviteCustomer.address})` : ''
                        }`
                      : `${formatNumberText(halkhata.title, fmt)} উপলক্ষে আন্তরিক শুভেচ্ছা`}
                  </p>
                </div>

                <p className="text-xs sm:text-sm leading-relaxed text-slate-800 font-medium max-w-lg mx-auto">
                  আসসালামু আলাইকুম। আনন্দের সাথে জানানো যাচ্ছে যে,{' '}
                  <strong>{shop.shopName}</strong>-এর{' '}
                  <strong>{formatNumberText(halkhata.title, fmt)}</strong> উপলক্ষে শুভ হালখাতা ও মিষ্টিমুখ অনুষ্ঠানের আয়োজন করা হয়েছে। আপনার সদয় উপস্থিতি ও পুরাতন হিসাব নবায়নের জন্য সবিনয় সাদর আমন্ত্রণ রইলো।
                </p>

                <div className="rounded-2xl bg-amber-50 border-2 border-amber-400 p-4 text-left space-y-1.5 max-w-md mx-auto text-xs sm:text-sm">
                  <p className="font-bold text-[#991B1B] font-mono-num">
                    তারিখ: {formatNumberText(eventDate || halkhata.dateLabel, fmt)}
                  </p>
                  <p className="font-bold text-emerald-800 font-mono-num">
                    সময়: {formatNumberText(eventTime || 'সকাল ১০টা থেকে রাত ৯টা', fmt)}
                  </p>
                  <p className="font-bold text-slate-900">
                    স্থান: {venue || shop.shopAddress}
                  </p>
                </div>

                {selectedInviteCustomer && (
                  <div className="rounded-2xl bg-slate-50 border border-slate-300 p-3.5 max-w-md mx-auto font-mono-num text-xs">
                    {getRemainingBalance(selectedInviteCustomer) > 0 ? (
                      <p className="font-bold text-[#B91C1C]">
                        চলতি বকেয়া: ৳ {formatAmount(getRemainingBalance(selectedInviteCustomer), fmt)} · মোট পাওনা: ৳{' '}
                        {formatAmount(selectedInviteCustomer.totalDue, fmt)}
                      </p>
                    ) : getAdvanceBalance(selectedInviteCustomer) > 0 ? (
                      <p className="font-bold text-emerald-700">
                        বকেয়া পরিশোধিত · অগ্রিম জমা: ৳{' '}
                        {formatAmount(getAdvanceBalance(selectedInviteCustomer), fmt)}
                      </p>
                    ) : (
                      <p className="font-bold text-emerald-700">
                        সকল হিসাব সম্পূর্ণ পরিশোধিত (ধন্যবাদ ✓)
                      </p>
                    )}
                  </div>
                )}

                {greetingNote.trim() && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-800 max-w-md mx-auto">
                    {greetingNote}
                  </div>
                )}

                <div className="pt-3 border-t border-amber-300/70 flex flex-col items-center">
                  <p className="text-xs font-bold text-[#991B1B]">বিনীত নিবেদক / সৌজন্যে,</p>
                  <img
                    src="./assets/owner-signature.png"
                    alt="মালিকের স্বাক্ষর"
                    className="h-11 sm:h-12 w-auto object-contain my-1 select-none pointer-events-none"
                  />
                  <p className="font-display-bn text-lg font-extrabold text-slate-900">
                    {shop.shopProprietor || shop.shopName}
                  </p>
                  {shop.shopPhone && (
                    <p className="text-xs font-bold text-emerald-800 font-mono-num">
                      যোগাযোগ: {formatNumberText(shop.shopPhone, fmt)}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Quick 1-Tap Customer Invite Sender List */}
          <div className="no-print glass-card rounded-3xl overflow-hidden max-w-4xl mx-auto">
            <div className="px-5 py-4 border-b border-slate-200/80 bg-slate-50/75 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display-bn text-base font-bold text-slate-900">
                  কাস্টমারদের এক ট্যাপে দাওয়াত পাঠান
                </h3>
                <p className="text-xs text-slate-500">
                  ফোন নম্বরযুক্ত {formatNumberText(inviteEligibleCustomers.length, fmt)} জন কাস্টমার — ব্যক্তিগত হিসাবসহ WhatsApp বা PDF নিন।
                </p>
              </div>
              <input
                type="text"
                value={inviteSearch}
                onChange={(e) => setInviteSearch(e.target.value)}
                placeholder="নাম, এলাকা বা ফোন খুঁজুন..."
                className="px-3.5 py-2 glass-input rounded-full text-xs w-56"
              />
            </div>

            {inviteEligibleCustomers.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                মোবাইল নম্বরসহ কোনো কাস্টমার পাওয়া যায়নি।
              </div>
            ) : (
              <div className="divide-y divide-slate-200/75 max-h-96 overflow-y-auto">
                {inviteEligibleCustomers.map((c) => {
                  const rem = getRemainingBalance(c);
                  const msg = buildHalkhataInviteMessage({
                    customerName: c.name,
                    remaining: rem,
                    shopName: shop.shopName,
                    shopAddress: shop.shopAddress,
                    shopPhone: shop.shopPhone,
                    eventDate: eventDate || halkhata.dateLabel,
                    eventTime,
                    venue: venue || shop.shopAddress,
                    greetingNote,
                  });
                  const waUrl = buildHalkhataInviteWaUrl(c.mobile, msg);
                  return (
                    <div
                      key={c.id}
                      className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 hover:bg-rose-50/30"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          #{formatSerial(c.serialNo, fmt)} {c.name}
                        </p>
                        <p className="text-xs text-slate-500 font-mono-num truncate">
                          {c.address || 'ঠিকানা নেই'} · {formatNumberText(c.mobile, fmt)}
                          {rem > 0 ? ` · বাকি ৳ ${formatAmount(rem, fmt)}` : ' · পরিশোধিত'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setInviteCustomerId(c.id);
                            void handleDownloadInvitePdf(c);
                          }}
                          disabled={exportingKey !== null}
                          className="px-3 py-1.5 glass-btn-frosted rounded-full text-xs font-bold text-slate-800 inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          <Download className="w-3.5 h-3.5 text-[#991B1B]" />
                          <span>কার্ড PDF</span>
                        </button>
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-full text-xs font-bold inline-flex items-center gap-1 transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
