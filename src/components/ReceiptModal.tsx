import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  Layers,
  ListOrdered,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildMaterialBreakdownGroups,
  getCashMemoItemDescription,
  isExtraChargeMaterial,
} from '../constants/materials.ts';
import type {
  Customer,
  HalkhataSession,
  ShopPaymentAccounts,
  ShopProfile,
  Transaction,
} from '../types.ts';
import {
  amountToBengaliWords,
  formatAmount,
  formatIsoToShortDate,
  formatNumberText,
  formatSerial,
  getAdvanceBalance,
  getRemainingBalance,
  getTodayDateLabel,
  getTodayIsoDate,
  parseFlexibleNumber,
  toEnDigits,
} from '../utils/bengali.ts';
import type {
  CustomerReceiptPdfOverrides,
  CustomerReceiptPdfRow,
  GeneratedPdfResult,
} from '../utils/pdfGenerator.ts';

interface ReceiptModalProps {
  customer: Customer | null;
  transactions: Transaction[];
  shop: ShopProfile;
  halkhata: HalkhataSession;
  paymentAccounts?: ShopPaymentAccounts;
  onClose: () => void;
}

interface EditableMemoRow extends CustomerReceiptPdfRow {
  key: string;
}

function extractLeadingNumeric(text: string): number {
  const en = toEnDigits(text || '').replace(/,/g, '');
  const m = en.match(/\d+(\.\d+)?/);
  if (!m) return 0;
  const n = Number(m[0]);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Compact 0-KB inline SVG emblem depicting brick, sand mound, cement bag, and ribbed steel rods
 * matching the shop's printed Cash Memo pad.
 */
function CashMemoMaterialsSvg({ className = 'w-44 h-10' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 240 58"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Terracotta Brick (vertical + flat base) */}
      <g stroke="#7C2D12" strokeWidth="1.2">
        <polygon points="10,44 38,44 44,50 16,50" fill="#EA580C" />
        <rect x="10" y="44" width="28" height="7" rx="1" fill="#C2410C" />
        <rect x="18" y="16" width="14" height="28" rx="1.5" fill="#DC2626" />
        <polygon points="32,16 36,19 36,44 32,44" fill="#991B1B" />
      </g>
      {/* Golden Sand Mound */}
      <path
        d="M52 50 C60 22, 82 14, 96 24 C106 32, 112 42, 116 50 Z"
        fill="#F59E0B"
        stroke="#B45309"
        strokeWidth="1.2"
      />
      <path
        d="M66 50 C74 34, 86 24, 98 30 C105 35, 110 43, 114 50 Z"
        fill="#D97706"
        opacity="0.55"
      />
      {/* Stacked Cement Bags + Upright Bag */}
      <g>
        <rect x="122" y="25" width="22" height="8" rx="3" fill="#CBD5E1" stroke="#475569" strokeWidth="1.1" />
        <rect x="122" y="33" width="22" height="8" rx="3" fill="#E2E8F0" stroke="#475569" strokeWidth="1.1" />
        <rect x="122" y="41" width="22" height="9" rx="3" fill="#CBD5E1" stroke="#475569" strokeWidth="1.1" />
        <rect x="142" y="9" width="32" height="41" rx="3" fill="#F8FAFC" stroke="#065F46" strokeWidth="1.4" />
        <rect x="146" y="19" width="24" height="11" rx="1.5" fill="#047857" />
        <text
          x="158"
          y="27"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="5.8"
          fontWeight="700"
          fontFamily="sans-serif"
        >
          CEMENT
        </text>
        <line x1="147" y1="36" x2="169" y2="36" stroke="#991B1B" strokeWidth="1.3" />
        <line x1="150" y1="41" x2="166" y2="41" stroke="#64748B" strokeWidth="1.1" />
      </g>
      {/* Steel Rods */}
      <g stroke="#1E293B" strokeWidth="1.2" strokeLinecap="round">
        <line x1="182" y1="15" x2="232" y2="28" stroke="#334155" strokeWidth="4.2" />
        <line x1="180" y1="22" x2="226" y2="39" stroke="#475569" strokeWidth="4.4" />
        <line x1="178" y1="30" x2="216" y2="48" stroke="#1E3A8A" strokeWidth="4.4" />
        <line x1="178" y1="39" x2="200" y2="51" stroke="#64748B" strokeWidth="4.2" />
        <circle cx="232" cy="28" r="2.2" fill="#E2E8F0" />
        <circle cx="226" cy="39" r="2.3" fill="#E2E8F0" />
        <circle cx="216" cy="48" r="2.3" fill="#E2E8F0" />
        <circle cx="200" cy="51" r="2.2" fill="#E2E8F0" />
      </g>
    </svg>
  );
}

const BADGE_PRESETS = ['ক্যাশ মেমো', 'বকেয়া বিল', 'হিসাব স্টেটমেন্ট', 'বিল কপি'];

export function ReceiptModal({
  customer,
  transactions,
  shop,
  halkhata,
  paymentAccounts,
  onClose,
}: ReceiptModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [lastPdf, setLastPdf] = useState<GeneratedPdfResult | null>(null);
  const [receiptFormat, setReceiptFormat] = useState<'a4' | 'thermal'>('a4');

  // Interactive PDF Editor State
  const [showEditor, setShowEditor] = useState(false);
  const [rowMode, setRowMode] = useState<'itemized' | 'grouped'>('itemized');
  const [hasCustomized, setHasCustomized] = useState(false);

  const [editShopName, setEditShopName] = useState(shop.shopName);
  const [editShopTagline, setEditShopTagline] = useState(shop.shopTagline || '');
  const [editShopAddress, setEditShopAddress] = useState(shop.shopAddress || '');
  const [editShopProprietor, setEditShopProprietor] = useState(shop.shopProprietor || '');
  const [editShopPhone, setEditShopPhone] = useState(shop.shopPhone || '');
  const [editBadgeTitle, setEditBadgeTitle] = useState('ক্যাশ মেমো');
  const [editSerialNo, setEditSerialNo] = useState('');
  const [editDateLabel, setEditDateLabel] = useState('');
  const [editDateIso, setEditDateIso] = useState(getTodayIsoDate());

  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerMobile, setEditCustomerMobile] = useState('');
  const [editCustomerAddress, setEditCustomerAddress] = useState('');
  const [editCustomerPageNo, setEditCustomerPageNo] = useState('');

  const [editRows, setEditRows] = useState<EditableMemoRow[]>([]);
  const [editOpeningDue, setEditOpeningDue] = useState('');
  const [editTotalPaid, setEditTotalPaid] = useState('');
  const [editReturnTotal, setEditReturnTotal] = useState('');
  const [editDiscountTotal, setEditDiscountTotal] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editFooterMotto, setEditFooterMotto] = useState('“নামায কায়েম করুন”');

  const [showMaterialSummary, setShowMaterialSummary] = useState(true);
  const [showPaymentHistory, setShowPaymentHistory] = useState(true);
  const [showPaymentAccounts, setShowPaymentAccounts] = useState(true);

  const fmt = shop.numeralFormat;

  const customerTransactions = useMemo(() => {
    if (!customer) return [];
    return transactions.filter((t) => t.customerId === customer.id);
  }, [transactions, customer]);

  // Chronological oldest-first order for a printed Cash Memo
  const orderedTransactions = useMemo(
    () => [...customerTransactions].reverse(),
    [customerTransactions]
  );

  const dueTransactions = useMemo(
    () => orderedTransactions.filter((t) => t.type === 'due_added'),
    [orderedTransactions]
  );

  const paymentTransactions = useMemo(
    () => orderedTransactions.filter((t) => t.type === 'cash' || t.type === 'bank'),
    [orderedTransactions]
  );

  const materialBreakdown = useMemo(
    () =>
      buildMaterialBreakdownGroups(orderedTransactions, (val) => formatNumberText(val, fmt)),
    [orderedTransactions, fmt]
  );

  const baseFinancials = useMemo(() => {
    if (!customer) {
      return {
        loggedDueTotal: 0,
        returnTotal: 0,
        discountTotal: 0,
        openingDue: 0,
        totalPaid: 0,
      };
    }
    const loggedDueTotal = dueTransactions.reduce((sum, t) => sum + t.amount, 0);
    const returnTotal = orderedTransactions
      .filter((t) => t.type === 'return')
      .reduce((sum, t) => sum + t.amount, 0);
    const discountTotal = orderedTransactions
      .filter((t) => t.type === 'discount')
      .reduce((sum, t) => sum + t.amount, 0);
    const netLoggedDue = Math.max(0, loggedDueTotal - returnTotal - discountTotal);
    const openingDue = Math.max(0, customer.totalDue - netLoggedDue);
    const totalPaid = customer.cashPaid + customer.bankPaid;
    return { loggedDueTotal, returnTotal, discountTotal, openingDue, totalPaid };
  }, [customer, dueTransactions, orderedTransactions]);

  const buildItemizedRows = (): EditableMemoRow[] =>
    dueTransactions.map((tx) => ({
      key: tx.id,
      description: formatNumberText(getCashMemoItemDescription(tx), fmt),
      dateStr: tx.dateStr ? formatNumberText(tx.dateStr, fmt) : '',
      isExtra: isExtraChargeMaterial(tx.material),
      quantity: tx.quantity
        ? formatNumberText(tx.unit ? `${tx.quantity} ${tx.unit}` : tx.quantity, fmt)
        : '—',
      rate: tx.unitPrice ? formatAmount(tx.unitPrice, fmt) : '—',
      amount: tx.amount,
    }));

  const buildGroupedRows = (): EditableMemoRow[] =>
    materialBreakdown.map((g, idx) => ({
      key: `grp_${idx}_${g.material}`,
      description: `${g.material} (${formatNumberText(g.count, fmt)} বার)`,
      dateStr: '',
      isExtra: isExtraChargeMaterial(g.material),
      quantity: g.quantitySummary || '—',
      rate: '—',
      amount: g.totalAmount,
    }));

  const resetEditorToSource = (mode: 'itemized' | 'grouped' = 'itemized') => {
    if (!customer) return;
    setRowMode(mode);
    setEditShopName(shop.shopName);
    setEditShopTagline(shop.shopTagline || '');
    setEditShopAddress(shop.shopAddress || '');
    setEditShopProprietor(shop.shopProprietor || '');
    setEditShopPhone(shop.shopPhone || '');
    setEditBadgeTitle('ক্যাশ মেমো');
    setEditSerialNo(formatSerial(customer.serialNo, fmt));
    const todayIso = getTodayIsoDate();
    setEditDateIso(todayIso);
    setEditDateLabel(getTodayDateLabel(fmt));
    setEditCustomerName(customer.name);
    setEditCustomerMobile(customer.mobile || '');
    setEditCustomerAddress(customer.address || '');
    setEditCustomerPageNo(customer.pageNo || '');
    setEditRows(mode === 'grouped' ? buildGroupedRows() : buildItemizedRows());
    setEditOpeningDue(String(baseFinancials.openingDue));
    setEditTotalPaid(String(baseFinancials.totalPaid));
    setEditReturnTotal(String(baseFinancials.returnTotal));
    setEditDiscountTotal(String(baseFinancials.discountTotal));
    setEditNote(customer.notes || '');
    setEditFooterMotto('“নামায কায়েম করুন”');
    setShowMaterialSummary(materialBreakdown.length >= 2);
    setShowPaymentHistory(true);
    setShowPaymentAccounts(true);
    setHasCustomized(mode === 'grouped');
    setLastPdf(null);
  };

  useEffect(() => {
    setPdfError(null);
    setLastPdf(null);
    setShowEditor(false);
    if (customer) {
      resetEditorToSource('itemized');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer?.id]);

  useEffect(() => {
    return () => {
      if (lastPdf?.url) {
        URL.revokeObjectURL(lastPdf.url);
      }
    };
  }, [lastPdf]);

  if (!customer) return null;

  const markEdited = () => {
    setHasCustomized(true);
    if (lastPdf) setLastPdf(null);
  };

  const handleSwitchRowMode = (nextMode: 'itemized' | 'grouped') => {
    setRowMode(nextMode);
    setEditRows(nextMode === 'grouped' ? buildGroupedRows() : buildItemizedRows());
    setHasCustomized(true);
    if (lastPdf) setLastPdf(null);
  };

  const handleRowFieldChange = (
    rowKey: string,
    field: 'description' | 'dateStr' | 'quantity' | 'rate' | 'amount',
    value: string
  ) => {
    setEditRows((prev) =>
      prev.map((row) => {
        if (row.key !== rowKey) return row;
        if (field === 'amount') {
          return { ...row, amount: Math.max(0, parseFlexibleNumber(value)) };
        }
        const nextRow = { ...row, [field]: value };
        if (field === 'quantity' || field === 'rate') {
          const qtyNum = extractLeadingNumeric(field === 'quantity' ? value : row.quantity);
          const rateNum = parseFlexibleNumber(field === 'rate' ? value : row.rate);
          if (qtyNum > 0 && rateNum > 0) {
            nextRow.amount = Math.round(qtyNum * rateNum);
          }
        }
        return nextRow;
      })
    );
    markEdited();
  };

  const handleAddCustomRow = () => {
    setEditRows((prev) => [
      ...prev,
      {
        key: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        description: '',
        dateStr: editDateLabel,
        isExtra: false,
        quantity: '',
        rate: '',
        amount: 0,
      },
    ]);
    markEdited();
  };

  const handleRemoveRow = (rowKey: string) => {
    setEditRows((prev) => prev.filter((r) => r.key !== rowKey));
    markEdited();
  };

  // Effective displayed & exported values
  const effShopName = editShopName.trim() || shop.shopName;
  const effShopTagline = editShopTagline;
  const effShopAddress = editShopAddress;
  const effShopProprietor = editShopProprietor;
  const effShopPhone = editShopPhone;
  const effBadgeTitle = editBadgeTitle.trim() || 'ক্যাশ মেমো';
  const effSerialNo = editSerialNo.trim() || formatSerial(customer.serialNo, fmt);
  const effDateLabel = editDateLabel.trim() || getTodayDateLabel(fmt);
  const effCustomerName = editCustomerName.trim() || customer.name;
  const effCustomerMobile = editCustomerMobile;
  const effCustomerAddress = editCustomerAddress;
  const effCustomerPageNo = editCustomerPageNo;
  const effNote = editNote;
  const effFooterMotto = editFooterMotto;

  const memoRows = editRows;
  const loggedDueTotal = memoRows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const extraChargeTotal = memoRows
    .filter((r) => r.isExtra)
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const materialsOnlyTotal = Math.max(0, loggedDueTotal - extraChargeTotal);

  const openingDue = Math.max(0, parseFlexibleNumber(editOpeningDue));
  const returnTotal = Math.max(0, parseFlexibleNumber(editReturnTotal));
  const discountTotal = Math.max(0, parseFlexibleNumber(editDiscountTotal));
  const totalPaid = Math.max(0, parseFlexibleNumber(editTotalPaid));

  const effTotalDue = hasCustomized
    ? Math.max(0, openingDue + loggedDueTotal - returnTotal - discountTotal)
    : customer.totalDue;
  const remaining = hasCustomized
    ? Math.max(0, effTotalDue - totalPaid)
    : getRemainingBalance(customer);
  const advance = hasCustomized
    ? Math.max(0, totalPaid - effTotalDue)
    : getAdvanceBalance(customer);

  const shopPhones = (effShopPhone || '')
    .split(/[,/]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const amountWordsText =
    remaining > 0
      ? totalPaid > 0
        ? `বাকি ${amountToBengaliWords(remaining)} মাত্র।`
        : `${amountToBengaliWords(remaining)} মাত্র।`
      : effTotalDue > 0
      ? `সম্পূর্ণ পরিশোধিত (মোট ${amountToBengaliWords(effTotalDue)} মাত্র)।`
      : 'শূন্য টাকা মাত্র।';

  const materialSummaryLines = useMemo(
    () =>
      materialBreakdown.map((g) => ({
        material: g.material,
        quantitySummary: g.quantitySummary,
        totalAmount: g.totalAmount,
      })),
    [materialBreakdown]
  );

  const buildPdfOverrides = (): CustomerReceiptPdfOverrides => ({
    shopName: effShopName,
    shopTagline: effShopTagline,
    shopAddress: effShopAddress,
    shopProprietor: effShopProprietor,
    shopPhone: effShopPhone,
    badgeTitle: effBadgeTitle,
    serialNoText: effSerialNo,
    dateLabel: effDateLabel,
    customerName: effCustomerName,
    customerMobile: effCustomerMobile,
    customerAddress: effCustomerAddress,
    customerPageNo: effCustomerPageNo,
    customRows: memoRows.map((r) => ({
      description: r.description || 'মালামাল',
      dateStr: r.dateStr,
      isExtra: r.isExtra,
      quantity: r.quantity || '—',
      rate: r.rate || '—',
      amount: Math.max(0, Number(r.amount) || 0),
    })),
    openingDueOverride: openingDue,
    totalPaidOverride: totalPaid,
    returnTotalOverride: returnTotal,
    discountTotalOverride: discountTotal,
    footerMotto: effFooterMotto,
    customNote: effNote,
    showMaterialSummary: showMaterialSummary && rowMode === 'itemized' && materialSummaryLines.length > 0,
    materialSummaryLines,
    showPaymentHistory,
    showPaymentAccounts,
  });

  const handleDownloadPdf = async () => {
    setDownloading(true);
    setPdfError(null);
    try {
      if (lastPdf?.url) {
        URL.revokeObjectURL(lastPdf.url);
      }
      const { generateCustomerReceiptPdf } = await import('../utils/pdfGenerator.ts');
      const result = await generateCustomerReceiptPdf({
        customer,
        shop,
        halkhata,
        transactions: customerTransactions,
        paymentAccounts,
        overrides: buildPdfOverrides(),
      });
      setLastPdf(result);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'ক্যাশ মেমো PDF তৈরি করা যায়নি।');
    } finally {
      setDownloading(false);
    }
  };

  const handleSharePdf = async () => {
    if (!lastPdf) return;
    try {
      const file = new File([lastPdf.blob], lastPdf.fileName, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${effCustomerName} — ${effBadgeTitle}`,
        });
      }
    } catch {
      // Cancelled
    }
  };

  const buildWhatsAppStatementUrl = (): string | null => {
    const rawDigits = toEnDigits(effCustomerMobile || '').replace(/[^\d]/g, '');
    let intl = '';
    if (rawDigits.length >= 10) {
      intl = rawDigits.startsWith('88')
        ? rawDigits
        : rawDigits.startsWith('0')
        ? `88${rawDigits}`
        : `880${rawDigits}`;
    }

    const lines: string[] = [
      `*${effShopName}* — ${effBadgeTitle}`,
      ...(effShopProprietor ? [effShopProprietor] : []),
      ...(effShopPhone ? [`মোবাইল: ${formatNumberText(effShopPhone, 'bn')}`] : []),
      ...(effShopAddress ? [effShopAddress] : []),
      `----------------`,
      `ক্রেতার নাম: *${effCustomerName}*`,
      ...(effCustomerAddress ? [`ঠিকানা: ${effCustomerAddress}`] : []),
      `তারিখ: ${formatNumberText(effDateLabel, 'bn')}`,
      `----------------`,
    ];

    if (materialBreakdown.length > 0) {
      lines.push(`*মালামালের আলাদা হিসাব:*`);
      materialBreakdown.forEach((m, idx) => {
        const qtyStr = m.quantitySummary
          ? ` (${formatNumberText(m.quantitySummary, 'bn')})`
          : '';
        lines.push(
          `${formatNumberText(idx + 1, 'bn')}. ${m.material}${qtyStr} = ${formatAmount(
            m.totalAmount,
            'bn'
          )} ৳`
        );
      });
      lines.push(`----------------`);
    }

    if (orderedTransactions.length > 0) {
      lines.push(`*সাম্প্রতিক লেনদেন (${formatNumberText(orderedTransactions.length, 'bn')}টি):*`);
      orderedTransactions.slice(-10).forEach((tx) => {
        const isDue = tx.type === 'due_added';
        const label = isDue
          ? tx.material || 'বাকি'
          : tx.type === 'cash'
          ? 'নগদ জমা'
          : tx.type === 'bank'
          ? 'ব্যাংক/বিকাশ জমা'
          : tx.type === 'return'
          ? tx.material
            ? `মাল ফেরত (${tx.material})`
            : 'মাল ফেরত'
          : 'ছাড় / মওকুফ';
        lines.push(
          `• ${formatNumberText(tx.dateStr, 'bn')} — ${label}: ${isDue ? '+' : '−'}${formatAmount(
            tx.amount,
            'bn'
          )} ৳`
        );
      });
      lines.push(`----------------`);
    }

    if (loggedDueTotal > 0 && openingDue > 0) {
      lines.push(`বর্তমান বিল: ${formatAmount(loggedDueTotal, 'bn')} ৳`);
    }
    if (returnTotal > 0) {
      lines.push(`মাল ফেরত সমন্বয়: −${formatAmount(returnTotal, 'bn')} ৳`);
    }
    if (discountTotal > 0) {
      lines.push(`ছাড় / মওকুফ: −${formatAmount(discountTotal, 'bn')} ৳`);
    }
    if (openingDue > 0) {
      lines.push(`সাবেক: ${formatAmount(openingDue, 'bn')} ৳`);
    }
    lines.push(`সর্বমোট: ${formatAmount(effTotalDue, 'bn')} ৳`);
    lines.push(`জমা / অগ্রিম: ${formatAmount(totalPaid, 'bn')} ৳`);
    if (remaining === 0) {
      lines.push(`*অবশিষ্ট বাকি: ০ ৳ (✓ সম্পূর্ণ পরিশোধিত)*`);
      if (advance > 0) {
        lines.push(`*অগ্রিম জমা: ${formatAmount(advance, 'bn')} ৳*`);
      }
    } else {
      lines.push(`*বাকি: ${formatAmount(remaining, 'bn')} ৳*`);
    }
    lines.push(`কথায়: ${amountWordsText}`);
    if (
      showPaymentAccounts &&
      paymentAccounts &&
      (paymentAccounts.bkash || paymentAccounts.nagad || paymentAccounts.rocket)
    ) {
      const payParts: string[] = [];
      if (paymentAccounts.bkash) payParts.push(`বিকাশ: ${paymentAccounts.bkash}`);
      if (paymentAccounts.nagad) payParts.push(`নগদ: ${paymentAccounts.nagad}`);
      if (paymentAccounts.rocket) payParts.push(`রকেট: ${paymentAccounts.rocket}`);
      lines.push(`----------------`);
      lines.push(`পেমেন্ট নম্বর: ${payParts.join(' | ')}`);
    }

    const text = encodeURIComponent(lines.join('\n'));
    return intl ? `https://wa.me/${intl}?text=${text}` : `https://wa.me/?text=${text}`;
  };

  const waStatementHref = buildWhatsAppStatementUrl();

  const canShareFiles =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const hasVisiblePayAccounts =
    showPaymentAccounts &&
    Boolean(
      paymentAccounts &&
        (paymentAccounts.bkash ||
          paymentAccounts.nagad ||
          paymentAccounts.rocket ||
          paymentAccounts.bankDetails)
    );

  const shouldRenderMatSummaryInPreview =
    showMaterialSummary && rowMode === 'itemized' && materialSummaryLines.length > 0;

  return (
    <div
      className="fixed inset-0 z-[65] bg-slate-900/45 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-modal sm:rounded-3xl rounded-t-3xl w-full max-w-3xl h-[95vh] sm:h-auto sm:max-h-[93vh] flex flex-col overflow-hidden animate-modal-rise">
        {/* Top Action Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 bg-white/95 border-b border-slate-200/80 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display-bn text-sm sm:text-base font-bold text-slate-900 truncate">
              {effCustomerName} — {effBadgeTitle}
            </h2>
            <p className="text-[11px] text-slate-500">
              {hasCustomized
                ? 'কাস্টম এডিট চালু আছে — প্রিভিউ ও PDF একসাথে আপডেট হয়েছে'
                : 'সিঙ্গেল কাস্টমার ক্যাশ মেমো PDF (আপনার দোকানের প্যাড স্টাইল)'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-full text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setReceiptFormat('a4')}
                className={`px-2.5 py-1 rounded-full cursor-pointer ${
                  receiptFormat === 'a4' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                A4 মেমো
              </button>
              <button
                type="button"
                onClick={() => setReceiptFormat('thermal')}
                className={`px-2.5 py-1 rounded-full cursor-pointer ${
                  receiptFormat === 'thermal' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                POS স্লিপ
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowEditor((prev) => !prev)}
              className={`px-3 py-1.5 text-xs font-bold rounded-full flex items-center gap-1.5 cursor-pointer transition-all ${
                showEditor
                  ? 'bg-indigo-700 text-white shadow-sm'
                  : 'bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{showEditor ? 'এডিটর বন্ধ' : 'PDF এডিট করুন'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloading}
              className="px-3 py-1.5 text-xs font-bold text-white glass-btn-crimson disabled:opacity-60 rounded-full flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloading ? 'তৈরি হচ্ছে...' : 'PDF ডাউনলোড'}</span>
            </button>
            {waStatementHref && (
              <a
                href={waStatementHref}
                target="_blank"
                rel="noopener noreferrer"
                title="WhatsApp-এ পাঠান"
                className="px-2.5 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-full flex items-center gap-1 transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">WhatsApp</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              title="প্রিন্ট করুন"
              className="p-2 text-slate-700 glass-btn-frosted rounded-full cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="p-2 text-slate-500 hover:text-slate-900 rounded-full hover:bg-slate-100 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1 bg-slate-100/85">
          {pdfError && (
            <div className="mx-4 sm:mx-5 mt-3 p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold accent-text">
              {pdfError}
            </div>
          )}

          {lastPdf && (
            <div className="no-print mx-4 sm:mx-5 mt-3 p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-emerald-800 font-bold">
                {effCustomerName}-এর {effBadgeTitle} PDF তৈরি হয়েছে:
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={lastPdf.url}
                  download={lastPdf.fileName}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-full font-bold inline-flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  <span>সেভ</span>
                </a>
                <a
                  href={lastPdf.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1 glass-btn-frosted text-slate-800 rounded-full font-bold inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>খুলুন</span>
                </a>
                {canShareFiles && (
                  <button
                    type="button"
                    onClick={handleSharePdf}
                    className="px-3 py-1 glass-btn-frosted text-slate-800 rounded-full font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Share2 className="w-3 h-3" />
                    <span>শেয়ার</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Collapsible Interactive PDF Editor Panel */}
          {showEditor && (
            <div className="no-print mx-3 sm:mx-5 mt-3 bg-white border border-indigo-200 rounded-2xl p-4 shadow-md space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-extrabold text-indigo-950 flex items-center gap-1.5">
                    <Pencil className="w-4 h-4 text-indigo-600" />
                    <span>PDF কাস্টম এডিটর</span>
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    এখানে যা পরিবর্তন করবেন তা নিচের প্রিভিউ এবং ডাউনলোড করা PDF-এ সাথে সাথে দেখাবে (মূল খাতার ডাটা পরিবর্তন হবে না)।
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => resetEditorToSource('itemized')}
                  className="px-3 py-1.5 rounded-full text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>আসল তথ্য ফিরিয়ে আনুন</span>
                </button>
              </div>

              {/* Row Display Mode */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-indigo-50/60 border border-indigo-100 rounded-xl p-2.5">
                <span className="text-xs font-bold text-indigo-950">মালের তালিকা ধরন:</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSwitchRowMode('itemized')}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                      rowMode === 'itemized'
                        ? 'bg-indigo-700 text-white shadow-xs'
                        : 'bg-white text-slate-700 border border-slate-200 hover:border-indigo-300'
                    }`}
                  >
                    <ListOrdered className="w-3.5 h-3.5" />
                    <span>সব লেনদেন আলাদা</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchRowMode('grouped')}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                      rowMode === 'grouped'
                        ? 'bg-indigo-700 text-white shadow-xs'
                        : 'bg-white text-slate-700 border border-slate-200 hover:border-indigo-300'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>মালামাল অনুযায়ী আলাদা মোট (ইট, সিমেন্ট...)</span>
                  </button>
                </div>
              </div>

              {/* Memo Header & Date */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">মেমো ব্যাজ শিরোনাম</label>
                  <input
                    type="text"
                    value={editBadgeTitle}
                    onChange={(e) => {
                      setEditBadgeTitle(e.target.value);
                      markEdited();
                    }}
                    className="w-full px-3 py-2 glass-input rounded-xl font-semibold"
                    placeholder="ক্যাশ মেমো"
                  />
                  <div className="flex flex-wrap gap-1 mt-1">
                    {BADGE_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setEditBadgeTitle(preset);
                          markEdited();
                        }}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer ${
                          editBadgeTitle === preset
                            ? 'bg-rose-700 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">তারিখ (ক্যালেন্ডার / লিখুন)</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={editDateLabel}
                      onChange={(e) => {
                        setEditDateLabel(e.target.value);
                        markEdited();
                      }}
                      className="flex-1 min-w-0 px-3 py-2 glass-input rounded-xl font-semibold font-mono-num"
                    />
                    <label
                      title="তারিখ বাছুন"
                      className="relative p-2 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer shrink-0"
                    >
                      <Calendar className="w-4 h-4 text-slate-700" />
                      <input
                        type="date"
                        value={editDateIso}
                        onChange={(e) => {
                          const iso = e.target.value;
                          if (!iso) return;
                          setEditDateIso(iso);
                          setEditDateLabel(formatIsoToShortDate(iso, fmt));
                          markEdited();
                        }}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ক্রমিক নং</label>
                  <input
                    type="text"
                    value={editSerialNo}
                    onChange={(e) => {
                      setEditSerialNo(e.target.value);
                      markEdited();
                    }}
                    className="w-full px-3 py-2 glass-input rounded-xl font-semibold font-mono-num"
                  />
                </div>
              </div>

              {/* Shop & Customer Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs pt-2 border-t border-slate-100">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ক্রেতার নাম</label>
                  <input
                    type="text"
                    value={editCustomerName}
                    onChange={(e) => {
                      setEditCustomerName(e.target.value);
                      markEdited();
                    }}
                    className="w-full px-3 py-1.5 glass-input rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ক্রেতার মোবাইল</label>
                  <input
                    type="text"
                    value={editCustomerMobile}
                    onChange={(e) => {
                      setEditCustomerMobile(e.target.value);
                      markEdited();
                    }}
                    className="w-full px-3 py-1.5 glass-input rounded-xl font-semibold font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ক্রেতার ঠিকানা</label>
                  <input
                    type="text"
                    value={editCustomerAddress}
                    onChange={(e) => {
                      setEditCustomerAddress(e.target.value);
                      markEdited();
                    }}
                    className="w-full px-3 py-1.5 glass-input rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">খাতার পৃষ্ঠা নং</label>
                  <input
                    type="text"
                    value={editCustomerPageNo}
                    onChange={(e) => {
                      setEditCustomerPageNo(e.target.value);
                      markEdited();
                    }}
                    className="w-full px-3 py-1.5 glass-input rounded-xl font-semibold font-mono-num"
                  />
                </div>
              </div>

              <details className="text-xs bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
                <summary className="font-bold text-slate-700 cursor-pointer select-none">
                  দোকানের হেডার ও ঠিকানা এডিট করুন (ঐচ্ছিক)
                </summary>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 mt-2.5">
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">দোকানের নাম</label>
                    <input
                      type="text"
                      value={editShopName}
                      onChange={(e) => {
                        setEditShopName(e.target.value);
                        markEdited();
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">প্রোপ্রাইটর</label>
                    <input
                      type="text"
                      value={editShopProprietor}
                      onChange={(e) => {
                        setEditShopProprietor(e.target.value);
                        markEdited();
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">দোকানের মোবাইল</label>
                    <input
                      type="text"
                      value={editShopPhone}
                      onChange={(e) => {
                        setEditShopPhone(e.target.value);
                        markEdited();
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-semibold font-mono-num"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-600 mb-1">দোকানের ঠিকানা</label>
                    <input
                      type="text"
                      value={editShopAddress}
                      onChange={(e) => {
                        setEditShopAddress(e.target.value);
                        markEdited();
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">দোকানের ট্যাগলাইন</label>
                    <input
                      type="text"
                      value={editShopTagline}
                      onChange={(e) => {
                        setEditShopTagline(e.target.value);
                        markEdited();
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-semibold"
                    />
                  </div>
                </div>
              </details>

              {/* Editable Item Rows Table */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800">
                    মালের তালিকা সারি ({formatNumberText(memoRows.length, fmt)}টি)
                  </span>
                  <button
                    type="button"
                    onClick={handleAddCustomRow}
                    className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>নতুন সারি যোগ করুন</span>
                  </button>
                </div>

                {memoRows.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-3 text-center">
                    কোনো মালের সারি নেই — &quot;নতুন সারি যোগ করুন&quot; বাটনে চাপ দিয়ে যোগ করতে পারেন।
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {memoRows.map((row, idx) => (
                      <div
                        key={row.key}
                        className="grid grid-cols-12 gap-1.5 items-center bg-slate-50 border border-slate-200/80 rounded-xl p-1.5 text-xs"
                      >
                        <input
                          type="text"
                          value={row.description}
                          onChange={(e) => handleRowFieldChange(row.key, 'description', e.target.value)}
                          placeholder={`${idx + 1}. মালের বিবরণ (যেমন: ইট ১নং)`}
                          className="col-span-12 sm:col-span-4 px-2 py-1.5 bg-white border border-slate-200 rounded-lg font-semibold"
                        />
                        <input
                          type="text"
                          value={row.dateStr}
                          onChange={(e) => handleRowFieldChange(row.key, 'dateStr', e.target.value)}
                          placeholder="তারিখ"
                          className="col-span-4 sm:col-span-2 px-2 py-1.5 bg-white border border-slate-200 rounded-lg font-mono-num"
                        />
                        <input
                          type="text"
                          value={row.quantity}
                          onChange={(e) => handleRowFieldChange(row.key, 'quantity', e.target.value)}
                          placeholder="পরিমাণ"
                          className="col-span-3 sm:col-span-2 px-2 py-1.5 bg-white border border-slate-200 rounded-lg font-mono-num"
                        />
                        <input
                          type="text"
                          value={row.rate}
                          onChange={(e) => handleRowFieldChange(row.key, 'rate', e.target.value)}
                          placeholder="দর"
                          className="col-span-2 sm:col-span-1 px-2 py-1.5 bg-white border border-slate-200 rounded-lg font-mono-num"
                        />
                        <input
                          type="text"
                          inputMode="numeric"
                          value={row.amount > 0 ? String(row.amount) : ''}
                          onChange={(e) => handleRowFieldChange(row.key, 'amount', e.target.value)}
                          placeholder="টাকা"
                          className="col-span-2 sm:col-span-2 px-2 py-1.5 bg-white border border-slate-200 rounded-lg font-mono-num font-bold text-right"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(row.key)}
                          title="সারি মুছুন"
                          className="col-span-1 p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Financial Adjustments + Note + Footer Motto */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs pt-2 border-t border-slate-100">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">সাবেক (৳)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editOpeningDue}
                    onChange={(e) => {
                      setEditOpeningDue(e.target.value);
                      markEdited();
                    }}
                    className="w-full px-2.5 py-1.5 glass-input rounded-xl font-mono-num font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-emerald-700 mb-1">জমা / অগ্রিম (৳)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editTotalPaid}
                    onChange={(e) => {
                      setEditTotalPaid(e.target.value);
                      markEdited();
                    }}
                    className="w-full px-2.5 py-1.5 glass-input rounded-xl font-mono-num font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-rose-700 mb-1">মাল ফেরত (৳)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editReturnTotal}
                    onChange={(e) => {
                      setEditReturnTotal(e.target.value);
                      markEdited();
                    }}
                    className="w-full px-2.5 py-1.5 glass-input rounded-xl font-mono-num font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-amber-700 mb-1">ছাড় / মওকুফ (৳)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editDiscountTotal}
                    onChange={(e) => {
                      setEditDiscountTotal(e.target.value);
                      markEdited();
                    }}
                    className="w-full px-2.5 py-1.5 glass-input rounded-xl font-mono-num font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">মন্তব্য / নোট (মেমোর নিচে দেখাবে)</label>
                  <input
                    type="text"
                    value={editNote}
                    onChange={(e) => {
                      setEditNote(e.target.value);
                      markEdited();
                    }}
                    placeholder="যেমন: আগামী শুক্রবার বাকি পরিশোধ করবেন..."
                    className="w-full px-3 py-1.5 glass-input rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">নিচের বাণী / ফুটার লেখা</label>
                  <input
                    type="text"
                    value={editFooterMotto}
                    onChange={(e) => {
                      setEditFooterMotto(e.target.value);
                      markEdited();
                    }}
                    placeholder="“নামায কায়েম করুন”"
                    className="w-full px-3 py-1.5 glass-input rounded-xl font-semibold"
                  />
                </div>
              </div>

              {/* Visibility Toggles */}
              <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100 text-xs font-semibold text-slate-700">
                {rowMode === 'itemized' && materialSummaryLines.length > 0 && (
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showMaterialSummary}
                      onChange={(e) => {
                        setShowMaterialSummary(e.target.checked);
                        markEdited();
                      }}
                      className="rounded accent-indigo-700"
                    />
                    <span>মালামাল অনুযায়ী আলাদা মোট সারসংক্ষেপ দেখান</span>
                  </label>
                )}
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showPaymentHistory}
                    onChange={(e) => {
                      setShowPaymentHistory(e.target.checked);
                      markEdited();
                    }}
                    className="rounded accent-indigo-700"
                  />
                  <span>জমার ইতিহাস দেখান</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showPaymentAccounts}
                    onChange={(e) => {
                      setShowPaymentAccounts(e.target.checked);
                      markEdited();
                    }}
                    className="rounded accent-indigo-700"
                  />
                  <span>বিকাশ/নগদ/ব্যাংক নম্বর দেখান</span>
                </label>
              </div>
            </div>
          )}

          {/* Authentic Printed Cash Memo Pad Preview or 58/80mm Thermal POS Slip */}
          {receiptFormat === 'thermal' ? (
            <div className="p-4 flex justify-center">
              <div className="print-sheet receipt-paper w-[300px] bg-white border border-dashed border-slate-400 p-4 text-slate-900 font-mono-num text-xs space-y-2 shadow-lg">
                <div className="text-center border-b border-dashed border-slate-400 pb-2">
                  <h3 className="font-display-bn text-base font-extrabold">{effShopName}</h3>
                  {effShopAddress && <p className="text-[10px]">{effShopAddress}</p>}
                  {effShopPhone && (
                    <p className="text-[10px]">মোবাইল: {formatNumberText(effShopPhone, fmt)}</p>
                  )}
                </div>
                <div className="text-[11px] border-b border-dashed border-slate-400 pb-2 space-y-0.5">
                  <p>
                    <strong>ক্রেতা:</strong> {effCustomerName}
                  </p>
                  {effCustomerMobile && (
                    <p>মোবাইল: {formatNumberText(effCustomerMobile, fmt)}</p>
                  )}
                  <p>
                    তারিখ: {formatNumberText(effDateLabel, fmt)} · নং:{' '}
                    {formatNumberText(effSerialNo, fmt)}
                  </p>
                </div>
                <div className="border-b border-dashed border-slate-400 pb-2 space-y-1 text-[11px]">
                  {memoRows.slice(-10).map((row) => (
                    <div key={row.key} className="flex justify-between gap-1">
                      <span className="truncate">
                        {row.description}
                        {row.quantity && row.quantity !== '—' ? ` (${row.quantity})` : ''}
                      </span>
                      <span className="font-bold shrink-0">
                        ৳{formatAmount(row.amount, fmt)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="space-y-0.5 text-[11px] border-b border-dashed border-slate-400 pb-2">
                  <div className="flex justify-between">
                    <span>মোট পাওনা:</span>
                    <span>৳ {formatAmount(effTotalDue, fmt)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>মোট জমা:</span>
                    <span>৳ {formatAmount(totalPaid, fmt)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-extrabold pt-1">
                    <span>{advance > 0 ? 'অগ্রিম জমা:' : 'অবশিষ্ট বাকি:'}</span>
                    <span>
                      ৳ {formatAmount(advance > 0 ? advance : remaining, fmt)}
                      {remaining === 0 && advance === 0 ? ' (✓ পরিশোধ)' : ''}
                    </span>
                  </div>
                </div>
                {hasVisiblePayAccounts && paymentAccounts && (
                  <div className="text-[10px] text-center border-b border-dashed border-slate-400 pb-2">
                    {paymentAccounts.bkash && <div>বিকাশ: {paymentAccounts.bkash}</div>}
                    {paymentAccounts.nagad && <div>নগদ: {paymentAccounts.nagad}</div>}
                    {paymentAccounts.rocket && <div>রকেট: {paymentAccounts.rocket}</div>}
                  </div>
                )}
                <p className="text-center text-[10px] pt-1">
                  {effFooterMotto || 'ধন্যবাদ, আবার আসবেন।'}
                </p>
              </div>
            </div>
          ) : (
            <div className="p-3 sm:p-5 flex justify-center">
              <div className="print-sheet receipt-paper w-full bg-white border border-rose-200 rounded-2xl sm:rounded-xl shadow-2xl p-4 sm:p-6 text-slate-900 space-y-3">
                {/* 1. Split 2-Column Masthead */}
                <div className="grid grid-cols-12 gap-2 items-stretch pb-1">
                  {/* Left: Royal Crimson Shop Name, Tagline, Sky Pill Address */}
                  <div className="col-span-8 pr-2 sm:pr-3 border-r-2 border-[var(--accent-700)] flex flex-col items-center justify-center text-center">
                    <h3 className="font-display-bn text-xl sm:text-[26px] leading-tight font-extrabold accent-text tracking-tight">
                      {effShopName}
                    </h3>
                    {effShopTagline && (
                      <p className="text-[10px] sm:text-[11px] font-semibold text-slate-800 mt-1 leading-snug">
                        {effShopTagline}
                      </p>
                    )}
                    {effShopAddress && (
                      <div className="mt-1.5 inline-block bg-[#075985] text-white text-[10px] sm:text-[11px] font-semibold px-3 py-0.5 rounded-full">
                        {effShopAddress}
                      </div>
                    )}
                  </div>

                  {/* Right: Royal Crimson Badge, Emerald Proprietor, Stacked Phones */}
                  <div className="col-span-4 pl-1 flex flex-col items-center justify-between text-center">
                    <div className="flex flex-col items-center gap-1">
                      <div className="bg-[var(--accent-800)] text-white text-[11px] sm:text-xs font-bold px-3.5 py-0.5 rounded-md tracking-wide">
                        {effBadgeTitle}
                      </div>
                      {remaining === 0 && (
                        <div className="inline-flex items-center gap-1 bg-[#047857] text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{advance > 0 ? 'অগ্রিমসহ পরিশোধ' : 'সম্পূর্ণ পরিশোধিত'}</span>
                        </div>
                      )}
                    </div>
                    {effShopProprietor && (
                      <p className="text-[11px] sm:text-xs font-bold text-[#065F46] leading-tight mt-1">
                        {effShopProprietor}
                      </p>
                    )}
                    {shopPhones.length > 0 && (
                      <div className="mt-1 flex items-center justify-center gap-1.5">
                        <span className="w-4 h-4 rounded-full bg-[#047857] text-white inline-flex items-center justify-center shrink-0">
                          <Phone className="w-2.5 h-2.5" />
                        </span>
                        <div className="text-[10px] sm:text-[11px] font-bold font-mono-num text-slate-900 leading-tight text-left">
                          {shopPhones.map((ph, idx) => (
                            <div key={idx}>{formatNumberText(ph, fmt)}</div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. Meta Row: Serial No + Materials Emblem + Dotted Date */}
                <div className="flex items-end justify-between gap-2 pt-0.5">
                  <div className="text-xs sm:text-[13px] font-semibold text-slate-700 whitespace-nowrap">
                    <span>ক্রমিক নং: </span>
                    <span className="font-mono-num font-extrabold accent-text text-sm sm:text-base ml-1">
                      {formatNumberText(effSerialNo, fmt)}
                    </span>
                  </div>

                  <CashMemoMaterialsSvg className="w-32 sm:w-44 h-8 sm:h-10 shrink-0" />

                  <div className="text-xs sm:text-[13px] font-semibold text-slate-700 whitespace-nowrap flex items-baseline gap-1">
                    <span>তারিখ :</span>
                    <span className="font-mono-num font-bold text-slate-950 border-b border-dotted border-[var(--accent-600)] px-2">
                      {formatNumberText(effDateLabel, fmt)}
                    </span>
                  </div>
                </div>

                {/* 3. Two Rounded Pill-Tagged Buyer Bars (Pure White + Royal Crimson) */}
                <div className="space-y-1.5">
                  <div className="flex items-center border-[1.5px] border-[var(--accent-700)] rounded-full overflow-hidden bg-white">
                    <span className="bg-[var(--accent-800)] text-white text-[11px] sm:text-xs font-bold px-3 py-1 rounded-full shrink-0">
                      ক্রেতার নাম :
                    </span>
                    <div className="flex-1 px-3 py-1 flex items-center justify-between gap-2 min-w-0">
                      <span className="font-display-bn font-bold text-xs sm:text-sm text-slate-950 truncate">
                        {effCustomerName}
                      </span>
                      {effCustomerMobile && (
                        <span className="text-[11px] font-mono-num font-bold text-[#047857] shrink-0">
                          মোবাইল: {formatNumberText(effCustomerMobile, fmt)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center border-[1.5px] border-[var(--accent-700)] rounded-full overflow-hidden bg-white">
                    <span className="bg-[var(--accent-800)] text-white text-[11px] sm:text-xs font-bold px-3 py-1 rounded-full shrink-0">
                      ঠিকানা :
                    </span>
                    <div className="flex-1 px-3 py-1 flex items-center justify-between gap-2 min-w-0">
                      <span className="font-semibold text-xs sm:text-[13px] text-slate-900 truncate">
                        {effCustomerAddress || '—'}
                      </span>
                      {effCustomerPageNo && (
                        <span className="text-[11px] font-mono-num font-bold text-[#075985] shrink-0">
                          খাতার পৃষ্ঠা: {formatNumberText(effCustomerPageNo, fmt)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* 4. Iconic 4-Column Rounded Cash Memo Table (Pure White + Colorful Headers) */}
                <div className="space-y-1">
                  {/* Separate Rounded Pill Headers */}
                  <div className="grid grid-cols-12 gap-1 text-[11px] sm:text-xs font-bold text-white text-center">
                    <div className="col-span-6 bg-[var(--accent-800)] border border-[var(--accent-700)] rounded-full py-1">
                      বিবরণ
                    </div>
                    <div className="col-span-2 bg-[#047857] border border-[#047857] rounded-full py-1">
                      পরিমাণ
                    </div>
                    <div className="col-span-2 bg-[#075985] border border-[#075985] rounded-full py-1">
                      দর
                    </div>
                    <div className="col-span-2 bg-[#312E81] border border-[#312E81] rounded-full py-1">
                      টাকা
                    </div>
                  </div>

                  {/* Tall Pure-White Rounded Column Body Container */}
                  <div className="relative grid grid-cols-12 gap-1 min-h-[300px] sm:min-h-[350px]">
                    {/* Column 1 Box: বিবরণ */}
                    <div className="col-span-6 relative border-[1.5px] border-[var(--accent-700)] rounded-xl bg-white overflow-hidden flex flex-col justify-between">
                      {/* Subtle Center Watermark */}
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center opacity-[0.06] select-none px-3 text-center">
                        <CashMemoMaterialsSvg className="w-40 h-12" />
                        <span className="font-display-bn text-lg font-black accent-text mt-1">
                          {effShopName}
                        </span>
                      </div>

                      <div className="relative z-10">
                        {memoRows.map((row, rIdx) => (
                          <div
                            key={row.key}
                            className={`px-2.5 text-[11px] sm:text-xs leading-snug h-[34px] flex items-center justify-between gap-2 border-b border-slate-200 ${
                              row.isExtra
                                ? 'bg-sky-50/75'
                                : rIdx % 2 === 1
                                ? 'bg-slate-50/70'
                                : ''
                            }`}
                          >
                            <span
                              className={`font-semibold truncate ${
                                row.isExtra ? 'text-sky-900' : 'text-slate-900'
                              }`}
                            >
                              {formatNumberText(rIdx + 1, fmt)}. {row.description || 'মালামাল'}
                            </span>
                            {row.dateStr && (
                              <span className="text-[10px] font-mono-num text-slate-500 shrink-0">
                                {formatNumberText(row.dateStr, fmt)}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>

                      {/* Deposit, Material Summary & Charge Footnote inside bottom of বিবরণ box */}
                      {(shouldRenderMatSummaryInPreview ||
                        extraChargeTotal > 0 ||
                        returnTotal > 0 ||
                        discountTotal > 0 ||
                        (showPaymentHistory && (totalPaid > 0 || paymentTransactions.length > 0)) ||
                        effNote.trim()) && (
                        <div className="relative z-10 mt-auto border-t border-dashed border-slate-300 bg-slate-50/85 px-2.5 py-2 text-[10px] sm:text-[11px] text-slate-700 space-y-1">
                          {shouldRenderMatSummaryInPreview && (
                            <div className="font-bold text-indigo-900 font-mono-num leading-snug">
                              মালামাল মোট:{' '}
                              {materialSummaryLines
                                .map((m) =>
                                  m.quantitySummary
                                    ? `${m.material} (${formatNumberText(m.quantitySummary, fmt)}) ৳${formatAmount(m.totalAmount, fmt)}`
                                    : `${m.material} ৳${formatAmount(m.totalAmount, fmt)}`
                                )
                                .join(' · ')}
                            </div>
                          )}
                          {extraChargeTotal > 0 && materialsOnlyTotal > 0 && (
                            <div className="font-bold text-sky-900 font-mono-num">
                              মাল: ৳{formatAmount(materialsOnlyTotal, fmt)} + ভাড়া/লেবার: ৳
                              {formatAmount(extraChargeTotal, fmt)} = ৳{formatAmount(loggedDueTotal, fmt)}
                            </div>
                          )}
                          {(returnTotal > 0 || discountTotal > 0) && (
                            <div className="font-bold text-amber-800 font-mono-num">
                              {returnTotal > 0 ? `মাল ফেরত: −৳${formatAmount(returnTotal, fmt)}` : ''}
                              {returnTotal > 0 && discountTotal > 0 ? ' · ' : ''}
                              {discountTotal > 0 ? `ছাড়/মওকুফ: −৳${formatAmount(discountTotal, fmt)}` : ''}
                            </div>
                          )}
                          {showPaymentHistory && totalPaid > 0 && (
                            <div className="font-bold text-[#047857] font-mono-num">
                              {hasCustomized ? (
                                <>মোট জমা / অগ্রিম: ৳{formatAmount(totalPaid, fmt)}</>
                              ) : (
                                <>
                                  জমা হিসাব:{' '}
                                  {customer.cashPaid > 0
                                    ? `নগদ ৳${formatAmount(customer.cashPaid, fmt)}`
                                    : ''}
                                  {customer.cashPaid > 0 && customer.bankPaid > 0 ? ' · ' : ''}
                                  {customer.bankPaid > 0
                                    ? `ব্যাংক/বিকাশ ৳${formatAmount(customer.bankPaid, fmt)}`
                                    : ''}
                                </>
                              )}
                            </div>
                          )}
                          {showPaymentHistory && paymentTransactions.length > 0 && (
                            <div className="space-y-0.5 text-[10px] text-slate-600">
                              {paymentTransactions.slice(-4).map((p) => (
                                <div key={p.id} className="font-mono-num flex justify-between gap-2">
                                  <span className="truncate">
                                    • {formatNumberText(p.dateStr, fmt)} (
                                    {p.type === 'cash' ? 'নগদ' : 'ব্যাংক'})
                                    {p.note ? ` — ${p.note}` : ''}
                                  </span>
                                  <span className="font-bold text-[#047857] shrink-0">
                                    ৳{formatAmount(p.amount, fmt)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                          {effNote.trim() && (
                            <div className="text-[10px] text-amber-800 italic">
                              মন্তব্য: {effNote.trim()}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Column 2 Box: পরিমাণ */}
                    <div className="col-span-2 border-[1.5px] border-[#047857] rounded-xl bg-white overflow-hidden">
                      {memoRows.map((row, rIdx) => (
                        <div
                          key={row.key}
                          className={`px-1.5 text-[11px] sm:text-xs font-mono-num font-bold text-[#065F46] text-center h-[34px] flex items-center justify-center border-b border-slate-200 ${
                            row.isExtra
                              ? 'bg-sky-50/75'
                              : rIdx % 2 === 1
                              ? 'bg-slate-50/70'
                              : ''
                          }`}
                        >
                          {row.quantity ? formatNumberText(row.quantity, fmt) : '—'}
                        </div>
                      ))}
                    </div>

                    {/* Column 3 Box: দর + Colored Pill Labels */}
                    <div className="col-span-2 border-[1.5px] border-[#075985] rounded-xl bg-white flex flex-col justify-between overflow-hidden">
                      <div>
                        {memoRows.map((row, rIdx) => (
                          <div
                            key={row.key}
                            className={`px-1.5 text-[11px] sm:text-xs font-mono-num font-bold text-[#075985] text-center h-[34px] flex items-center justify-center border-b border-slate-200 ${
                              row.isExtra
                                ? 'bg-sky-50/75'
                                : rIdx % 2 === 1
                                ? 'bg-slate-50/70'
                                : ''
                            }`}
                          >
                            {row.rate ? formatNumberText(row.rate, fmt) : '—'}
                          </div>
                        ))}
                      </div>

                      <div className="p-0.5 space-y-0.5 mt-auto pt-2 bg-white">
                        {loggedDueTotal > 0 && openingDue > 0 && (
                          <div className="bg-slate-600 text-white text-[10px] font-bold text-center py-1 rounded-full">
                            বর্তমান বিল
                          </div>
                        )}
                        {openingDue > 0 && (
                          <div className="bg-[#075985] text-white text-[10px] sm:text-xs font-bold text-center py-1 rounded-full">
                            সাবেক
                          </div>
                        )}
                        <div className="bg-[#312E81] text-white text-[10px] sm:text-xs font-bold text-center py-1 rounded-full">
                          সর্বমোট
                        </div>
                        <div className="bg-[#047857] text-white text-[9px] sm:text-[11px] font-bold text-center py-1 rounded-full">
                          জমা / অগ্রিম
                        </div>
                        <div
                          className={`${
                            remaining > 0 ? 'bg-[var(--accent-800)]' : 'bg-[#047857]'
                          } text-white text-[10px] sm:text-xs font-bold text-center py-1 rounded-full`}
                        >
                          বাকি
                        </div>
                      </div>
                    </div>

                    {/* Column 4 Box: টাকা + Rounded Total Value Boxes */}
                    <div className="col-span-2 border-[1.5px] border-[#312E81] rounded-xl bg-white flex flex-col justify-between overflow-hidden">
                      <div>
                        {memoRows.map((row, rIdx) => (
                          <div
                            key={row.key}
                            className={`px-1.5 sm:px-2 text-[11px] sm:text-xs font-mono-num font-bold text-[#1E1B4B] text-right h-[34px] flex items-center justify-end border-b border-slate-200 ${
                              row.isExtra
                                ? 'bg-sky-50/75'
                                : rIdx % 2 === 1
                                ? 'bg-slate-50/70'
                                : ''
                            }`}
                          >
                            {formatAmount(row.amount, fmt)}
                          </div>
                        ))}
                      </div>

                      <div className="p-0.5 space-y-0.5 mt-auto pt-2 bg-white">
                        {loggedDueTotal > 0 && openingDue > 0 && (
                          <div className="bg-slate-50 border border-slate-500 text-slate-900 text-[10px] sm:text-xs font-bold font-mono-num text-right px-1.5 sm:px-2 py-1 rounded-full whitespace-nowrap">
                            {formatAmount(loggedDueTotal, fmt)}
                          </div>
                        )}
                        {openingDue > 0 && (
                          <div className="bg-sky-50 border border-[#075985] text-[#075985] text-[10px] sm:text-xs font-bold font-mono-num text-right px-1.5 sm:px-2 py-1 rounded-full whitespace-nowrap">
                            {formatAmount(openingDue, fmt)}
                          </div>
                        )}
                        <div className="bg-indigo-50 border border-[#312E81] text-[#1E1B4B] text-[10px] sm:text-xs font-bold font-mono-num text-right px-1.5 sm:px-2 py-1 rounded-full whitespace-nowrap">
                          {formatAmount(effTotalDue, fmt)}
                        </div>
                        <div className="bg-emerald-50 border border-[#047857] text-[#065F46] text-[10px] sm:text-xs font-bold font-mono-num text-right px-1.5 sm:px-2 py-1 rounded-full whitespace-nowrap">
                          {formatAmount(totalPaid, fmt)}
                        </div>
                        <div
                          className={`border text-[10px] sm:text-xs font-bold font-mono-num text-right px-1.5 sm:px-2 py-1 rounded-full whitespace-nowrap ${
                            remaining > 0
                              ? 'bg-rose-50 border-[var(--accent-700)] accent-text'
                              : 'bg-emerald-50 border-[#047857] text-[#065F46]'
                          }`}
                        >
                          {formatAmount(remaining, fmt)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 5. Full-Width Rounded কথায় : Bar */}
                <div className="border-[1.5px] border-[var(--accent-700)] rounded-full bg-rose-50/60 px-3.5 py-1.5 text-xs sm:text-[13px] flex items-baseline gap-1.5">
                  <span className="font-bold accent-text shrink-0">কথায় :</span>
                  <span className="font-semibold text-slate-900">{amountWordsText}</span>
                </div>

                {hasVisiblePayAccounts && paymentAccounts && (
                  <div className="px-3 py-1.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[10px] sm:text-[11px] font-mono-num text-emerald-950 flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5">
                    {paymentAccounts.bkash && (
                      <span>
                        <strong>বিকাশ:</strong> {paymentAccounts.bkash}
                      </span>
                    )}
                    {paymentAccounts.nagad && (
                      <span>
                        <strong>নগদ:</strong> {paymentAccounts.nagad}
                      </span>
                    )}
                    {paymentAccounts.rocket && (
                      <span>
                        <strong>রকেট:</strong> {paymentAccounts.rocket}
                      </span>
                    )}
                    {paymentAccounts.bankDetails && (
                      <span>
                        <strong>ব্যাংক:</strong> {paymentAccounts.bankDetails}
                      </span>
                    )}
                  </div>
                )}

                {/* 6. 3-Column Signature Footer Bar */}
                <div className="pt-4 pb-1 grid grid-cols-3 items-end text-center text-xs sm:text-[13px] font-bold text-slate-700">
                  <div className="flex flex-col items-center">
                    <div className="w-24 sm:w-28 border-t border-slate-500 pt-1">
                      ক্রেতার স্বাক্ষর
                    </div>
                  </div>
                  <div className="text-xs sm:text-sm font-extrabold text-[#047857] pb-0.5">
                    {effFooterMotto}
                  </div>
                  <div className="flex flex-col items-center">
                    <img
                      src="./assets/owner-signature.png"
                      alt="বিক্রেতার স্বাক্ষর"
                      className="h-9 sm:h-11 w-auto object-contain mb-0.5 select-none pointer-events-none"
                    />
                    <div className="w-24 sm:w-28 border-t border-slate-500 pt-1">
                      বিক্রেতার স্বাক্ষর
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
