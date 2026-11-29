import { useEffect, useMemo, useState } from 'react';
import { Download, ExternalLink, MessageCircle, Printer, Share2, X } from 'lucide-react';
import { CONSTRUCTION_MATERIALS, formatMaterialSummary } from '../constants/materials.ts';
import type { Customer, HalkhataSession, ShopProfile, Transaction } from '../types.ts';
import {
  formatAmount,
  formatNumberText,
  formatSerial,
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
  onClose: () => void;
}

export function ReceiptModal({
  customer,
  transactions,
  shop,
  halkhata,
  onClose,
}: ReceiptModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [lastPdf, setLastPdf] = useState<GeneratedPdfResult | null>(null);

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

  const orderedTransactions = useMemo(
    () => [...customerTransactions].reverse(),
    [customerTransactions]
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
  const totalPaid = customer.cashPaid + customer.bankPaid;
  const fmt = shop.numeralFormat;

  const loggedDueTotal = customerTransactions
    .filter((t) => t.type === 'due_added')
    .reduce((sum, t) => sum + t.amount, 0);
  const openingDue = Math.max(0, customer.totalDue - loggedDueTotal);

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
      });
      setLastPdf(result);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'স্টেটমেন্ট PDF তৈরি করা যায়নি।');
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
          title: `${customer.name} — বিস্তারিত হিসাব স্টেটমেন্ট`,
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
      `*${shop.shopName}*`,
      ...(shop.shopProprietor ? [shop.shopProprietor] : []),
      ...(shop.shopPhone ? [`মোবাইল: ${formatNumberText(shop.shopPhone, 'bn')}`] : []),
      ...(shop.shopAddress ? [shop.shopAddress] : []),
      `----------------`,
      `কাস্টমার স্টেটমেন্ট: *${customer.name}*`,
      `তারিখ: ${getTodayDateLabel('bn')}`,
      `----------------`,
    ];

    if (materialBreakdown.length > 0) {
      lines.push(`*মালামালের হিসাব:*`);
      materialBreakdown.forEach((m, idx) => {
        const qtyStr = m.quantities.length > 0 ? ` (${formatNumberText(m.quantities.join(', '), 'bn')})` : '';
        lines.push(`${formatNumberText(idx + 1, 'bn')}. ${m.label}${qtyStr} = ${formatAmount(m.totalAmount, 'bn')} ৳`);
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
          : 'ব্যাংক/বিকাশ জমা';
        lines.push(
          `• ${formatNumberText(tx.dateStr, 'bn')} — ${label}: ${isDue ? '+' : '−'}${formatAmount(
            tx.amount,
            'bn'
          )} ৳`
        );
      });
      lines.push(`----------------`);
    }

    lines.push(`মোট পাওনা: ${formatAmount(customer.totalDue, 'bn')} ৳`);
    lines.push(`মোট জমা: ${formatAmount(totalPaid, 'bn')} ৳`);
    lines.push(`*অবশিষ্ট বাকি: ${formatAmount(remaining, 'bn')} ৳*`);

    const text = encodeURIComponent(lines.join('\n'));
    return intl ? `https://wa.me/${intl}?text=${text}` : `https://wa.me/?text=${text}`;
  };

  const waStatementHref = buildWhatsAppStatementUrl();

  const canShareFiles =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/55 flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-zinc-200 sm:rounded-3xl rounded-t-3xl w-full max-w-2xl h-[94vh] sm:h-auto sm:max-h-[92vh] flex flex-col overflow-hidden">
        {/* Top Action Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-zinc-200 bg-white shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-zinc-900 truncate">
              {customer.name} — বিস্তারিত স্টেটমেন্ট
            </h2>
            <p className="text-[11px] text-zinc-500">
              শুধুমাত্র এই কাস্টমারের মালামাল ও জমার সম্পূর্ণ হিসাব
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloading}
              className="px-3 py-1.5 text-xs font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-full flex items-center gap-1.5 cursor-pointer"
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
                className="px-2.5 py-1.5 text-xs font-bold text-green-800 bg-green-50 border border-green-200 hover:bg-green-100 rounded-full flex items-center gap-1"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">WhatsApp</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              title="প্রিন্ট করুন"
              className="p-2 text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-full cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="p-2 text-zinc-500 hover:text-zinc-900 rounded-full hover:bg-zinc-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1 bg-[#F4F5F7]">
          {pdfError && (
            <div className="mx-5 mt-4 p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold text-rose-800">
              {pdfError}
            </div>
          )}

          {lastPdf && (
            <div className="no-print mx-5 mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-emerald-900 font-bold">
                {customer.name}-এর স্টেটমেন্ট PDF তৈরি হয়েছে:
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={lastPdf.url}
                  download={lastPdf.fileName}
                  className="px-3 py-1 bg-emerald-700 text-white rounded-full font-bold inline-flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  <span>সেভ</span>
                </a>
                <a
                  href={lastPdf.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1 bg-white border border-emerald-300 text-emerald-900 rounded-full font-bold inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>খুলুন</span>
                </a>
                {canShareFiles && (
                  <button
                    type="button"
                    onClick={handleSharePdf}
                    className="px-3 py-1 bg-white border border-emerald-300 text-emerald-900 rounded-full font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Share2 className="w-3 h-3" />
                    <span>শেয়ার</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Printable Individual Statement Sheet */}
          <div className="p-4 sm:p-5 flex justify-center">
            <div className="print-sheet w-full bg-white border border-zinc-300 rounded-2xl sm:rounded-none p-5 sm:p-6 space-y-5 text-zinc-900">
              {/* Shop Masthead */}
              <div className="text-center border-b-2 border-[#991B1B] pb-4 space-y-1">
                <h3 className="font-display-bn text-2xl font-bold text-[#991B1B]">
                  {shop.shopName}
                </h3>
                {shop.shopTagline && (
                  <p className="text-[11px] font-semibold text-zinc-800">
                    {shop.shopTagline}
                  </p>
                )}
                {(shop.shopProprietor || shop.shopPhone) && (
                  <p className="text-xs font-bold text-emerald-800 font-mono-num">
                    {[
                      shop.shopProprietor,
                      shop.shopPhone ? `মোবাইল: ${formatNumberText(shop.shopPhone, fmt)}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                <p className="text-xs font-semibold text-sky-900">{shop.shopAddress}</p>
                <div className="pt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] font-semibold text-zinc-600">
                  <span>
                    কাস্টমার স্টেটমেন্ট · {formatNumberText(halkhata.title, fmt)}
                  </span>
                  <span className="font-mono-num">তারিখ: {getTodayDateLabel(fmt)}</span>
                </div>
              </div>

              {/* Customer Info Box */}
              <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3.5 grid grid-cols-2 gap-y-1.5 text-xs">
                <div className="col-span-2 flex items-baseline justify-between gap-2">
                  <div>
                    <span className="text-zinc-500">কাস্টমার: </span>
                    <span className="font-bold text-sm sm:text-base text-zinc-950">
                      {customer.name}
                    </span>
                  </div>
                  <span className="text-zinc-600 font-mono-num shrink-0">
                    নং {formatSerial(customer.serialNo, fmt)}
                    {customer.pageNo ? ` · পৃষ্ঠা ${formatNumberText(customer.pageNo, fmt)}` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500">ঠিকানা: </span>
                  <span className="font-medium">{customer.address || '—'}</span>
                </div>
                <div className="text-right">
                  <span className="text-zinc-500">মোবাইল: </span>
                  <span className="font-semibold font-mono-num">
                    {customer.mobile ? formatNumberText(customer.mobile, fmt) : '—'}
                  </span>
                </div>
              </div>

              {/* 4-Card Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-2.5">
                  <p className="text-[11px] font-semibold text-zinc-600">মোট পাওনা</p>
                  <p className="text-sm font-bold text-indigo-950 font-mono-num mt-0.5">
                    ৳ {formatAmount(customer.totalDue, fmt)}
                  </p>
                </div>
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-2.5">
                  <p className="text-[11px] font-semibold text-zinc-600">জমা (নগদ)</p>
                  <p className="text-sm font-bold text-emerald-800 font-mono-num mt-0.5">
                    ৳ {formatAmount(customer.cashPaid, fmt)}
                  </p>
                </div>
                <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-2.5">
                  <p className="text-[11px] font-semibold text-zinc-600">ব্যাংক / বিকাশ</p>
                  <p className="text-sm font-bold text-sky-800 font-mono-num mt-0.5">
                    ৳ {formatAmount(customer.bankPaid, fmt)}
                  </p>
                </div>
                <div
                  className={`rounded-xl p-2.5 border ${
                    remaining <= 0
                      ? 'bg-emerald-50 border-emerald-300'
                      : 'bg-red-50 border-red-200'
                  }`}
                >
                  <p className="text-[11px] font-semibold text-zinc-600">
                    {remaining <= 0 ? 'পরিশোধ' : 'অবশিষ্ট বাকি'}
                  </p>
                  <p
                    className={`text-sm font-bold font-mono-num mt-0.5 ${
                      remaining <= 0 ? 'text-emerald-700' : 'text-[#B91C1C]'
                    }`}
                  >
                    ৳ {formatAmount(remaining, fmt)}
                  </p>
                </div>
              </div>

              {/* Section A: Serial Material Summary */}
              {materialBreakdown.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-bold text-[#991B1B]">
                    মালামাল অনুযায়ী মোট হিসাব (সিরিয়াল)
                  </h4>
                  <table className="w-full border-collapse border border-zinc-300 text-xs">
                    <thead>
                      <tr className="bg-[#991B1B] text-white">
                        <th className="border border-zinc-300 px-2 py-1.5 text-center w-10">নং</th>
                        <th className="border border-zinc-300 px-2.5 py-1.5 text-left">মালামাল</th>
                        <th className="border border-zinc-300 px-2.5 py-1.5 text-left">মোট পরিমাণ</th>
                        <th className="border border-zinc-300 px-2.5 py-1.5 text-right">মোট টাকা</th>
                      </tr>
                    </thead>
                    <tbody>
                      {materialBreakdown.map((item, idx) => (
                        <tr key={item.label} className={idx % 2 === 1 ? 'bg-zinc-50' : 'bg-white'}>
                          <td className="border border-zinc-300 px-2 py-1.5 text-center font-mono-num text-zinc-500">
                            {formatNumberText(idx + 1, fmt)}
                          </td>
                          <td className="border border-zinc-300 px-2.5 py-1.5 font-bold text-zinc-900">
                            {item.label}
                          </td>
                          <td className="border border-zinc-300 px-2.5 py-1.5 text-zinc-700 font-mono-num">
                            {item.quantities.length > 0
                              ? formatNumberText(item.quantities.join(', '), fmt)
                              : `${formatNumberText(item.count, fmt)} বার`}
                          </td>
                          <td className="border border-zinc-300 px-2.5 py-1.5 text-right font-bold text-[#B91C1C] font-mono-num whitespace-nowrap">
                            ৳ {formatAmount(item.totalAmount, fmt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Section B: Full Dated Transaction List */}
              <div className="space-y-1.5">
                <h4 className="text-xs font-bold text-zinc-900">
                  তারিখসহ বিস্তারিত মালামাল ও জমার তালিকা (
                  {formatNumberText(customerTransactions.length, fmt)}টি)
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse border border-zinc-300 text-xs">
                    <thead>
                      <tr className="bg-zinc-900 text-white">
                        <th className="border border-zinc-400 px-2 py-1.5 text-center whitespace-nowrap">
                          তারিখ
                        </th>
                        <th className="border border-zinc-400 px-2.5 py-1.5 text-left">
                          মালামাল / বিবরণ
                        </th>
                        <th className="border border-zinc-400 px-2 py-1.5 text-right bg-[#991B1B] whitespace-nowrap">
                          দিলাম (৳)
                        </th>
                        <th className="border border-zinc-400 px-2 py-1.5 text-right bg-emerald-800 whitespace-nowrap">
                          পেলাম (৳)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {openingDue > 0 && (
                        <tr className="bg-amber-50/70">
                          <td className="border border-zinc-300 px-2 py-1.5 text-center font-mono-num text-zinc-600 whitespace-nowrap">
                            {formatNumberText(halkhata.dateLabel, fmt)}
                          </td>
                          <td className="border border-zinc-300 px-2.5 py-1.5 text-amber-900 font-medium">
                            পূর্বের খাতার জের / প্রাথমিক পাওনা
                          </td>
                          <td className="border border-zinc-300 px-2 py-1.5 text-right font-bold text-amber-900 font-mono-num whitespace-nowrap">
                            ৳ {formatAmount(openingDue, fmt)}
                          </td>
                          <td className="border border-zinc-300 px-2 py-1.5 text-right text-zinc-400">
                            —
                          </td>
                        </tr>
                      )}

                      {orderedTransactions.length === 0 && openingDue === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="border border-zinc-300 px-3 py-5 text-center text-zinc-500"
                          >
                            এখনো কোনো বিস্তারিত লেনদেন এন্ট্রি করা হয়নি
                          </td>
                        </tr>
                      ) : (
                        orderedTransactions.map((tx, idx) => {
                          const isDue = tx.type === 'due_added';
                          const typeLabel =
                            tx.type === 'cash'
                              ? 'নগদ জমা'
                              : tx.type === 'bank'
                              ? 'ব্যাংক / বিকাশ জমা'
                              : tx.material
                              ? `মালামাল: ${tx.material}`
                              : 'বাকি যোগ';
                          const matSummary = formatMaterialSummary(tx);
                          const desc = tx.note
                            ? tx.note.includes(tx.material || '___')
                              ? tx.note
                              : `${typeLabel} — ${tx.note}`
                            : matSummary || typeLabel;

                          return (
                            <tr
                              key={tx.id}
                              className={idx % 2 === 1 ? 'bg-zinc-50/70' : 'bg-white'}
                            >
                              <td className="border border-zinc-300 px-2 py-1.5 text-center font-mono-num text-zinc-600 whitespace-nowrap">
                                {formatNumberText(tx.dateStr, fmt)}
                              </td>
                              <td className="border border-zinc-300 px-2.5 py-1.5 text-zinc-800">
                                {formatNumberText(desc, fmt)}
                              </td>
                              <td className="border border-zinc-300 px-2 py-1.5 text-right font-bold text-[#B91C1C] bg-red-50/35 font-mono-num whitespace-nowrap">
                                {isDue ? `৳ ${formatAmount(tx.amount, fmt)}` : ''}
                              </td>
                              <td className="border border-zinc-300 px-2 py-1.5 text-right font-bold text-emerald-700 bg-emerald-50/35 font-mono-num whitespace-nowrap">
                                {!isDue ? `৳ ${formatAmount(tx.amount, fmt)}` : ''}
                              </td>
                            </tr>
                          );
                        })
                      )}

                      <tr className="bg-zinc-900 text-white font-bold">
                        <td
                          colSpan={2}
                          className="border border-zinc-700 px-2.5 py-2 text-right"
                        >
                          সর্বমোট হিসাব:
                        </td>
                        <td className="border border-zinc-700 px-2 py-2 text-right text-rose-200 font-mono-num whitespace-nowrap">
                          ৳ {formatAmount(customer.totalDue, fmt)}
                        </td>
                        <td className="border border-zinc-700 px-2 py-2 text-right text-emerald-200 font-mono-num whitespace-nowrap">
                          ৳ {formatAmount(totalPaid, fmt)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {customer.notes && (
                <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  মন্তব্য: {customer.notes}
                </p>
              )}

              <div className="pt-8 flex items-center justify-between text-xs text-zinc-600">
                <div className="border-t border-zinc-400 pt-1 px-4">কাস্টমারের স্বাক্ষর</div>
                <div className="border-t border-zinc-400 pt-1 px-4">দোকানদারের স্বাক্ষর</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
