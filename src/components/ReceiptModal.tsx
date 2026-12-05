import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  MessageCircle,
  Phone,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import {
  CONSTRUCTION_MATERIALS,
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
  formatNumberText,
  formatSerial,
  getAdvanceBalance,
  getRemainingBalance,
  getTodayDateLabel,
  toEnDigits,
} from '../utils/bengali.ts';
import type { GeneratedPdfResult } from '../utils/pdfGenerator.ts';

interface ReceiptModalProps {
  customer: Customer | null;
  transactions: Transaction[];
  shop: ShopProfile;
  halkhata: HalkhataSession;
  paymentAccounts?: ShopPaymentAccounts;
  onClose: () => void;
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

  useEffect(() => {
    setPdfError(null);
    setLastPdf(null);
  }, [customer?.id]);

  useEffect(() => {
    return () => {
      if (lastPdf?.url) {
        URL.revokeObjectURL(lastPdf.url);
      }
    };
  }, [lastPdf]);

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

  const materialBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { label: string; count: number; totalAmount: number; quantities: string[] }
    >();
    customerTransactions.forEach((tx) => {
      if (tx.type !== 'due_added' || !tx.material) return;
      const key = tx.material.trim();
      if (!key) return;
      const existing = map.get(key) ?? { label: key, count: 0, totalAmount: 0, quantities: [] };
      existing.count += 1;
      existing.totalAmount += tx.amount;
      if (tx.quantity) {
        existing.quantities.push(tx.unit ? `${tx.quantity} ${tx.unit}` : tx.quantity);
      }
      map.set(key, existing);
    });
    const orderIndex = new Map<string, number>(
      CONSTRUCTION_MATERIALS.map((m, idx) => [m.id, idx])
    );
    return Array.from(map.values()).sort((a, b) => {
      const idxA = orderIndex.get(a.label) ?? 999;
      const idxB = orderIndex.get(b.label) ?? 999;
      if (idxA !== idxB) return idxA - idxB;
      return a.label.localeCompare(b.label, 'bn');
    });
  }, [customerTransactions]);

  if (!customer) return null;

  const remaining = getRemainingBalance(customer);
  const advance = getAdvanceBalance(customer);
  const totalPaid = customer.cashPaid + customer.bankPaid;
  const fmt = shop.numeralFormat;

  const loggedDueTotal = dueTransactions.reduce((sum, t) => sum + t.amount, 0);
  const returnTotal = orderedTransactions
    .filter((t) => t.type === 'return')
    .reduce((sum, t) => sum + t.amount, 0);
  const discountTotal = orderedTransactions
    .filter((t) => t.type === 'discount')
    .reduce((sum, t) => sum + t.amount, 0);
  const extraChargeTotal = dueTransactions
    .filter((t) => isExtraChargeMaterial(t.material))
    .reduce((sum, t) => sum + t.amount, 0);
  const materialsOnlyTotal = Math.max(0, loggedDueTotal - extraChargeTotal);
  const netLoggedDue = loggedDueTotal - returnTotal - discountTotal;
  const openingDue = Math.max(0, customer.totalDue - netLoggedDue);

  const shopPhones = (shop.shopPhone || '')
    .split(/[,/]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  interface MemoLineItem {
    key: string;
    description: string;
    dateStr: string;
    isExtra: boolean;
    quantity: string;
    rate: string;
    amount: number;
  }

  const memoRows: MemoLineItem[] = dueTransactions.map((tx) => ({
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

  const amountWordsText =
    remaining > 0
      ? totalPaid > 0
        ? `বাকি ${amountToBengaliWords(remaining)} মাত্র।`
        : `${amountToBengaliWords(remaining)} মাত্র।`
      : customer.totalDue > 0
      ? `সম্পূর্ণ পরিশোধিত (মোট ${amountToBengaliWords(customer.totalDue)} মাত্র)।`
      : 'শূন্য টাকা মাত্র।';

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
          title: `${customer.name} — ক্যাশ মেমো`,
        });
      }
    } catch {
      // Cancelled
    }
  };

  const buildWhatsAppStatementUrl = (): string | null => {
    const rawDigits = toEnDigits(customer.mobile || '').replace(/[^\d]/g, '');
    let intl = '';
    if (rawDigits.length >= 10) {
      intl = rawDigits.startsWith('88')
        ? rawDigits
        : rawDigits.startsWith('0')
        ? `88${rawDigits}`
        : `880${rawDigits}`;
    }

    const lines: string[] = [
      `*${shop.shopName}* — ক্যাশ মেমো`,
      ...(shop.shopProprietor ? [shop.shopProprietor] : []),
      ...(shop.shopPhone ? [`মোবাইল: ${formatNumberText(shop.shopPhone, 'bn')}`] : []),
      ...(shop.shopAddress ? [shop.shopAddress] : []),
      `----------------`,
      `ক্রেতার নাম: *${customer.name}*`,
      ...(customer.address ? [`ঠিকানা: ${customer.address}`] : []),
      `তারিখ: ${getTodayDateLabel('bn')}`,
      `----------------`,
    ];

    if (materialBreakdown.length > 0) {
      lines.push(`*মালামালের বিবরণ:*`);
      materialBreakdown.forEach((m, idx) => {
        const qtyStr =
          m.quantities.length > 0 ? ` (${formatNumberText(m.quantities.join(', '), 'bn')})` : '';
        lines.push(
          `${formatNumberText(idx + 1, 'bn')}. ${m.label}${qtyStr} = ${formatAmount(
            m.totalAmount,
            'bn'
          )} ৳`
        );
      });
      lines.push(`----------------`);
    }

    if (orderedTransactions.length > 0) {
      lines.push(`*লেনদেন (${formatNumberText(orderedTransactions.length, 'bn')}টি):*`);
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
    lines.push(`সর্বমোট: ${formatAmount(customer.totalDue, 'bn')} ৳`);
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
    if (paymentAccounts && (paymentAccounts.bkash || paymentAccounts.nagad || paymentAccounts.rocket)) {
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

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-modal sm:rounded-3xl rounded-t-3xl w-full max-w-2xl h-[94vh] sm:h-auto sm:max-h-[92vh] flex flex-col overflow-hidden animate-modal-rise">
        {/* Top Action Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-white/95 border-b border-slate-200/80 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display-bn text-sm sm:text-base font-bold text-slate-900 truncate">
              {customer.name} — ক্যাশ মেমো
            </h2>
            <p className="text-[11px] text-slate-500">
              সিঙ্গেল কাস্টমার ক্যাশ মেমো PDF (আপনার দোকানের প্যাড স্টাইল)
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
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
            <div className="mx-5 mt-4 p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold accent-text">
              {pdfError}
            </div>
          )}

          {lastPdf && (
            <div className="no-print mx-5 mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-emerald-800 font-bold">
                {customer.name}-এর ক্যাশ মেমো PDF তৈরি হয়েছে:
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

          {/* Authentic Printed Cash Memo Pad Preview or 58/80mm Thermal POS Slip */}
          {receiptFormat === 'thermal' ? (
            <div className="p-4 flex justify-center">
              <div className="print-sheet receipt-paper w-[300px] bg-white border border-dashed border-slate-400 p-4 text-slate-900 font-mono-num text-xs space-y-2 shadow-lg">
                <div className="text-center border-b border-dashed border-slate-400 pb-2">
                  <h3 className="font-display-bn text-base font-extrabold">{shop.shopName}</h3>
                  {shop.shopAddress && <p className="text-[10px]">{shop.shopAddress}</p>}
                  {shop.shopPhone && <p className="text-[10px]">মোবাইল: {formatNumberText(shop.shopPhone, fmt)}</p>}
                </div>
                <div className="text-[11px] border-b border-dashed border-slate-400 pb-2 space-y-0.5">
                  <p><strong>ক্রেতা:</strong> {customer.name}</p>
                  {customer.mobile && <p>মোবাইল: {formatNumberText(customer.mobile, fmt)}</p>}
                  <p>তারিখ: {getTodayDateLabel(fmt)} · নং: {formatSerial(customer.serialNo, fmt)}</p>
                </div>
                <div className="border-b border-dashed border-slate-400 pb-2 space-y-1 text-[11px]">
                  {orderedTransactions.slice(-8).map((tx) => (
                    <div key={tx.id} className="flex justify-between gap-1">
                      <span className="truncate">
                        {tx.type === 'due_added'
                          ? tx.material || 'বাকি'
                          : tx.type === 'cash'
                          ? 'নগদ জমা'
                          : tx.type === 'bank'
                          ? 'ব্যাংক জমা'
                          : tx.type === 'return'
                          ? 'মাল ফেরত'
                          : 'ছাড়/মওকুফ'}
                      </span>
                      <span className="font-bold shrink-0">
                        {tx.type === 'due_added' ? '+' : '−'}৳{formatAmount(tx.amount, fmt)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="space-y-0.5 text-[11px] border-b border-dashed border-slate-400 pb-2">
                  <div className="flex justify-between"><span>মোট পাওনা:</span><span>৳ {formatAmount(customer.totalDue, fmt)}</span></div>
                  <div className="flex justify-between"><span>মোট জমা:</span><span>৳ {formatAmount(totalPaid, fmt)}</span></div>
                  <div className="flex justify-between text-sm font-extrabold pt-1">
                    <span>{advance > 0 ? 'অগ্রিম জমা:' : 'অবশিষ্ট বাকি:'}</span>
                    <span>
                      ৳ {formatAmount(advance > 0 ? advance : remaining, fmt)}
                      {remaining === 0 && advance === 0 ? ' (✓ পরিশোধ)' : ''}
                    </span>
                  </div>
                </div>
                {paymentAccounts && (paymentAccounts.bkash || paymentAccounts.nagad || paymentAccounts.rocket) && (
                  <div className="text-[10px] text-center border-b border-dashed border-slate-400 pb-2">
                    {paymentAccounts.bkash && <div>বিকাশ: {paymentAccounts.bkash}</div>}
                    {paymentAccounts.nagad && <div>নগদ: {paymentAccounts.nagad}</div>}
                    {paymentAccounts.rocket && <div>রকেট: {paymentAccounts.rocket}</div>}
                  </div>
                )}
                <p className="text-center text-[10px] pt-1">ধন্যবাদ, আবার আসবেন।</p>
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
                    {shop.shopName}
                  </h3>
                  {shop.shopTagline && (
                    <p className="text-[10px] sm:text-[11px] font-semibold text-slate-800 mt-1 leading-snug">
                      {shop.shopTagline}
                    </p>
                  )}
                  {shop.shopAddress && (
                    <div className="mt-1.5 inline-block bg-[#075985] text-white text-[10px] sm:text-[11px] font-semibold px-3 py-0.5 rounded-full">
                      {shop.shopAddress}
                    </div>
                  )}
                </div>

                {/* Right: Royal Crimson ক্যাশ মেমো Badge, Emerald Proprietor, Stacked Phones */}
                <div className="col-span-4 pl-1 flex flex-col items-center justify-between text-center">
                  <div className="flex flex-col items-center gap-1">
                    <div className="bg-[var(--accent-800)] text-white text-[11px] sm:text-xs font-bold px-3.5 py-0.5 rounded-md tracking-wide">
                      ক্যাশ মেমো
                    </div>
                    {remaining === 0 && (
                      <div className="inline-flex items-center gap-1 bg-[#047857] text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{advance > 0 ? 'অগ্রিমসহ পরিশোধ' : 'সম্পূর্ণ পরিশোধিত'}</span>
                      </div>
                    )}
                  </div>
                  {shop.shopProprietor && (
                    <p className="text-[11px] sm:text-xs font-bold text-[#065F46] leading-tight mt-1">
                      {shop.shopProprietor}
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
                    {formatSerial(customer.serialNo, fmt)}
                  </span>
                </div>

                <CashMemoMaterialsSvg className="w-32 sm:w-44 h-8 sm:h-10 shrink-0" />

                <div className="text-xs sm:text-[13px] font-semibold text-slate-700 whitespace-nowrap flex items-baseline gap-1">
                  <span>তারিখ :</span>
                  <span className="font-mono-num font-bold text-slate-950 border-b border-dotted border-[var(--accent-600)] px-2">
                    {getTodayDateLabel(fmt)}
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
                      {customer.name}
                    </span>
                    {customer.mobile && (
                      <span className="text-[11px] font-mono-num font-bold text-[#047857] shrink-0">
                        মোবাইল: {formatNumberText(customer.mobile, fmt)}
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
                      {customer.address || '—'}
                    </span>
                    {customer.pageNo && (
                      <span className="text-[11px] font-mono-num font-bold text-[#075985] shrink-0">
                        খাতার পৃষ্ঠা: {formatNumberText(customer.pageNo, fmt)}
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
                        {shop.shopName}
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
                            {formatNumberText(rIdx + 1, fmt)}. {row.description}
                          </span>
                          {row.dateStr && (
                            <span className="text-[10px] font-mono-num text-slate-500 shrink-0">
                              {row.dateStr}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Deposit & Charge Footnote inside bottom of বিবরণ box */}
                    {(extraChargeTotal > 0 ||
                      returnTotal > 0 ||
                      discountTotal > 0 ||
                      totalPaid > 0 ||
                      paymentTransactions.length > 0 ||
                      customer.notes) && (
                      <div className="relative z-10 mt-auto border-t border-dashed border-slate-300 bg-slate-50/85 px-2.5 py-2 text-[10px] sm:text-[11px] text-slate-700 space-y-1">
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
                        {totalPaid > 0 && (
                          <div className="font-bold text-[#047857] font-mono-num">
                            জমা হিসাব:{' '}
                            {customer.cashPaid > 0
                              ? `নগদ ৳${formatAmount(customer.cashPaid, fmt)}`
                              : ''}
                            {customer.cashPaid > 0 && customer.bankPaid > 0 ? ' · ' : ''}
                            {customer.bankPaid > 0
                              ? `ব্যাংক/বিকাশ ৳${formatAmount(customer.bankPaid, fmt)}`
                              : ''}
                          </div>
                        )}
                        {paymentTransactions.length > 0 && (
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
                        {customer.notes && (
                          <div className="text-[10px] text-amber-800 italic">
                            মন্তব্য: {customer.notes}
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
                        {row.quantity}
                      </div>
                    ))}
                  </div>

                  {/* Column 3 Box: দর + Colored Pill Labels (বর্তমান বিল / সাবেক / সর্বমোট / জমা / বাকি) */}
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
                          {row.rate}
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
                        {formatAmount(customer.totalDue, fmt)}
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

              {paymentAccounts &&
                (paymentAccounts.bkash ||
                  paymentAccounts.nagad ||
                  paymentAccounts.rocket ||
                  paymentAccounts.bankDetails) && (
                  <div className="px-3 py-1.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[10px] sm:text-[11px] font-mono-num text-emerald-950 flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5">
                    {paymentAccounts.bkash && <span><strong>বিকাশ:</strong> {paymentAccounts.bkash}</span>}
                    {paymentAccounts.nagad && <span><strong>নগদ:</strong> {paymentAccounts.nagad}</span>}
                    {paymentAccounts.rocket && <span><strong>রকেট:</strong> {paymentAccounts.rocket}</span>}
                    {paymentAccounts.bankDetails && <span><strong>ব্যাংক:</strong> {paymentAccounts.bankDetails}</span>}
                  </div>
                )}

              {/* 6. 3-Column Signature Footer Bar */}
              <div className="pt-8 pb-1 grid grid-cols-3 items-end text-center text-xs sm:text-[13px] font-bold text-slate-700">
                <div className="flex flex-col items-center">
                  <div className="w-24 sm:w-28 border-t border-slate-500 pt-1">
                    ক্রেতার স্বাক্ষর
                  </div>
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-[#047857] pb-0.5">
                  “নামায কায়েম করুন”
                </div>
                <div className="flex flex-col items-center">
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
