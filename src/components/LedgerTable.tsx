import { useRef, useState } from 'react';
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  MessageCircle,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Trash2,
  Wallet,
} from 'lucide-react';
import type {
  Customer,
  FilterStatus,
  HalkhataSession,
  NumeralFormat,
  ShopProfile,
  Transaction,
} from '../types.ts';
import {
  buildSmsReminderUrl,
  buildWhatsAppReminderUrl,
  formatIsoDateDisplay,
  formatMaskedAmount,
  formatNumberText,
  formatSerial,
  getAdvanceBalance,
  getAvatarTone,
  getBengaliInitial,
  getCustomerAgingInfo,
  getCustomerStatus,
  getPromiseDateStatus,
  getRemainingBalance,
  getTelHref,
} from '../utils/bengali.ts';

interface LedgerTableProps {
  customers: Customer[];
  transactions?: Transaction[];
  totalCustomersCount: number;
  shop: ShopProfile;
  halkhata: HalkhataSession;
  viewMode: 'tally' | 'table';
  statusFilter?: FilterStatus;
  isClosed: boolean;
  hideBalances?: boolean;
  seeding?: boolean;
  onAddFirst: () => void;
  onSeedInitial?: () => Promise<void>;
  onQuickPay: (customer: Customer) => void;
  onSelectCustomer: (customer: Customer) => void;
  onEditCustomer: (customer: Customer) => void;
  onDeleteCustomer: (customer: Customer) => void;
  onShowReceipt: (customer: Customer) => void;
}

export function LedgerTable({
  customers,
  transactions = [],
  totalCustomersCount,
  shop,
  halkhata,
  viewMode,
  statusFilter = 'all',
  isClosed,
  hideBalances = false,
  seeding,
  onAddFirst,
  onSeedInitial,
  onQuickPay,
  onSelectCustomer,
  onEditCustomer,
  onDeleteCustomer,
  onShowReceipt,
}: LedgerTableProps) {
  const fmt: NumeralFormat = shop.numeralFormat;
  const [showSettledSection, setShowSettledSection] = useState(true);

  // Long-press (~550ms) to open Delete confirmation dialog on customer name
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const pressStartRef = useRef<{ x: number; y: number } | null>(null);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pressStartRef.current = null;
  };

  const getLongPressProps = (customer: Customer) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (isClosed) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      clearLongPress();
      longPressTriggeredRef.current = false;
      pressStartRef.current = { x: e.clientX, y: e.clientY };
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTriggeredRef.current = true;
        longPressTimerRef.current = null;
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(25);
          }
        } catch {
          // Ignore unsupported vibrate
        }
        onDeleteCustomer(customer);
      }, 550);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!pressStartRef.current || longPressTimerRef.current === null) return;
      const dx = Math.abs(e.clientX - pressStartRef.current.x);
      const dy = Math.abs(e.clientY - pressStartRef.current.y);
      if (dx > 10 || dy > 10) {
        clearLongPress();
      }
    },
    onPointerUp: () => {
      clearLongPress();
    },
    onPointerCancel: () => {
      clearLongPress();
    },
    onPointerLeave: () => {
      clearLongPress();
    },
    onContextMenu: (e: React.MouseEvent) => {
      if (isClosed) return;
      e.preventDefault();
      clearLongPress();
      onDeleteCustomer(customer);
    },
    onClick: () => {
      if (longPressTriggeredRef.current) {
        longPressTriggeredRef.current = false;
        return;
      }
      onSelectCustomer(customer);
    },
  });

  const totals = customers.reduce(
    (acc, c) => {
      acc.totalDue += c.totalDue;
      acc.cashPaid += c.cashPaid;
      acc.bankPaid += c.bankPaid;
      acc.remaining += getRemainingBalance(c);
      return acc;
    },
    { totalDue: 0, cashPaid: 0, bankPaid: 0, remaining: 0 }
  );

  const maxSerialNo = customers.reduce((max, c) => Math.max(max, c.serialNo), 0);

  if (customers.length === 0) {
    return (
      <div className="glass-card rounded-[28px] p-8 sm:p-12 text-center space-y-4">
        <p className="font-display-bn text-lg sm:text-xl font-bold text-slate-900">
          {totalCustomersCount === 0
            ? 'এই হালখাতায় এখনো কোনো কাস্টমার যোগ করা হয়নি'
            : 'খোঁজা বা ফিল্টার অনুযায়ী কোনো কাস্টমার পাওয়া যায়নি'}
        </p>
        <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
          {totalCustomersCount === 0
            ? onSeedInitial
              ? 'নতুন কাস্টমার যোগ করুন, অথবা আপনার পাঠানো ছবির ২২ জন কাস্টমারের হিসাব এক ক্লিকে লোড করে নিন।'
              : 'নিচের "+" বাটনে ট্যাপ করে আপনার প্রথম কাস্টমারের হিসাব শুরু করুন।'
            : 'অন্য নাম, পৃষ্ঠা নম্বর বা ফিল্টার দিয়ে আবার চেষ্টা করুন।'}
        </p>
        {!isClosed && (
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {totalCustomersCount === 0 && onSeedInitial && (
              <button
                type="button"
                onClick={onSeedInitial}
                disabled={seeding}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold accent-text glass-btn-frosted disabled:opacity-60 rounded-full cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>
                  {seeding
                    ? 'লোড হচ্ছে...'
                    : 'ছবির ২২ জন কাস্টমার লোড করুন (১৪.১২.২৬)'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onAddFirst}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white glass-btn-crimson rounded-full cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>নতুন কাস্টমার যোগ করুন</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  // Light Frosted Liquid Glass Smart Tally List View
  if (viewMode === 'tally') {
    const activeCustomers = customers.filter((c) => getCustomerStatus(c) !== 'paid');
    const paidCustomers = customers.filter((c) => getCustomerStatus(c) === 'paid');
    const shouldGroupSettled =
      statusFilter === 'all' && activeCustomers.length > 0 && paidCustomers.length > 0;

    const renderTallyRow = (c: Customer) => {
      const remaining = getRemainingBalance(c);
      const advance = getAdvanceBalance(c);
      const totalPaid = c.cashPaid + c.bankPaid;
      const status = getCustomerStatus(c);
      const isPaid = status === 'paid';
      const promiseStatus = getPromiseDateStatus(c.promiseDate, remaining);
      const aging = getCustomerAgingInfo(c, transactions, fmt);
      const initial = getBengaliInitial(c.name);
      const avatarTone = getAvatarTone(c.name);
      const telHref = getTelHref(c.mobile);
      const smsHref = buildSmsReminderUrl(c, shop.shopName, halkhata.dateLabel);
      const waHref = buildWhatsAppReminderUrl(c, shop.shopName, halkhata.dateLabel);

      return (
        <div
          key={c.id}
          className={`px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 transition-colors ${
            isPaid
              ? 'bg-emerald-50/35 hover:bg-emerald-50/65 active:bg-emerald-50/85'
              : 'hover:bg-rose-50/45 active:bg-rose-50/80'
          }`}
        >
          {/* Main Clickable Customer Row (Long-press to Delete) */}
          <button
            type="button"
            {...getLongPressProps(c)}
            className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer group focus:outline-none select-none active:scale-[0.99] transition-transform"
          >
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center font-bold text-sm sm:text-base shrink-0 relative ${avatarTone}`}
            >
              {initial}
              {isPaid && (
                <span
                  title="সম্পূর্ণ পরিশোধিত"
                  className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center ring-2 ring-white"
                >
                  <CheckCircle2 className="w-3 h-3" />
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`font-display-bn font-bold text-sm sm:text-base truncate transition-colors ${
                    isPaid
                      ? 'text-slate-800 group-hover:text-emerald-800'
                      : 'text-slate-900 group-hover:accent-text'
                  }`}
                >
                  {c.name}
                </span>
                {isPaid && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      advance > 0
                        ? 'bg-sky-100 text-sky-800 border border-sky-200'
                        : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    }`}
                  >
                    <CheckCircle2 className="w-2.5 h-2.5" />
                    <span>{advance > 0 ? 'অগ্রিম জমা' : 'পরিশোধিত'}</span>
                  </span>
                )}
                {promiseStatus && c.promiseDate && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold font-mono-num shrink-0 ${
                      promiseStatus === 'overdue'
                        ? 'bg-rose-100 accent-text border border-rose-200'
                        : promiseStatus === 'today'
                        ? 'bg-amber-100 text-amber-800 border border-amber-200'
                        : 'bg-sky-50 text-sky-700 border border-sky-200'
                    }`}
                  >
                    <CalendarClock className="w-2.5 h-2.5" />
                    <span>
                      {promiseStatus === 'overdue'
                        ? `তারিখ পার (${formatIsoDateDisplay(c.promiseDate, fmt)})`
                        : promiseStatus === 'today'
                        ? 'আজ তাগাদা'
                        : formatIsoDateDisplay(c.promiseDate, fmt)}
                    </span>
                  </span>
                )}
                {remaining > 0 && aging.bucket && (
                  <span
                    title={`সর্বশেষ লেনদেন থেকে ${aging.label} বাকি`}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold font-mono-num shrink-0 ${
                      aging.bucket === '90+'
                        ? 'bg-rose-100 accent-text border border-rose-200'
                        : aging.bucket === '60+'
                        ? 'bg-orange-100 text-orange-800 border border-orange-200'
                        : 'bg-amber-100 text-amber-800 border border-amber-200'
                    }`}
                  >
                    <Clock className="w-2.5 h-2.5" />
                    <span>{aging.label}</span>
                  </span>
                )}
                {c.siteName && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 shrink-0 max-w-[160px] truncate">
                    <Building2 className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">{c.siteName}</span>
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] sm:text-xs text-slate-500 font-mono-num mt-0.5">
                <span>নং {formatSerial(c.serialNo, fmt)}</span>
                {c.pageNo && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>পৃষ্ঠা {formatNumberText(c.pageNo, fmt)}</span>
                  </>
                )}
                {c.address && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate max-w-[140px] sm:max-w-none">{c.address}</span>
                  </>
                )}
                {isPaid && totalPaid > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700 font-semibold">
                      জমা {formatMaskedAmount(totalPaid, fmt, hideBalances)} ৳
                    </span>
                  </>
                )}
              </div>
              {c.mobile ? (
                <div className="flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-emerald-700 font-mono-num mt-0.5">
                  <Phone className="w-3 h-3 shrink-0" />
                  <span className="truncate">{formatNumberText(c.mobile, fmt)}</span>
                </div>
              ) : (
                <div className="flex items-center gap-1 text-[11px] text-slate-400 mt-0.5">
                  <Phone className="w-3 h-3 shrink-0 opacity-70" />
                  <span>মোবাইল নম্বর নেই</span>
                </div>
              )}
              {c.notes && (
                <p className="text-[11px] text-amber-700 font-medium truncate mt-0.5">{c.notes}</p>
              )}
            </div>
          </button>

          {/* Desktop Quick Actions */}
          <div className="hidden md:flex items-center gap-1 shrink-0">
            {telHref && (
              <a
                href={telHref}
                title="কল করুন"
                className="p-2 text-emerald-700 hover:bg-emerald-50 rounded-full transition-colors"
              >
                <Phone className="w-4 h-4" />
              </a>
            )}
            {smsHref && (
              <a
                href={smsHref}
                title={isPaid ? 'পরিশোধ ধন্যবাদ SMS' : 'SMS পাঠান'}
                className="p-2 text-amber-700 hover:bg-amber-50 rounded-full transition-colors"
              >
                <MessageSquare className="w-4 h-4" />
              </a>
            )}
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                title={isPaid ? 'পরিশোধ কনফার্মেশন WhatsApp' : 'WhatsApp মেসেজ'}
                className="p-2 text-green-700 hover:bg-green-50 rounded-full transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
              </a>
            )}
            <button
              type="button"
              onClick={() => onShowReceipt(c)}
              title="রসিদ ও PDF"
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-full cursor-pointer transition-colors"
            >
              <FileText className="w-4 h-4" />
            </button>
            {!isClosed && (
              <>
                <button
                  type="button"
                  onClick={() => onEditCustomer(c)}
                  title="এডিট করুন"
                  className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-full cursor-pointer transition-colors"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteCustomer(c)}
                  title="মুছে ফেলুন"
                  className="p-2 text-rose-600 hover:bg-rose-50 rounded-full cursor-pointer transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          {/* Mobile 1-Tap Frosted Call Button */}
          {telHref && (
            <a
              href={telHref}
              aria-label="কল করুন"
              title="কল করুন"
              className="md:hidden p-2.5 text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 active:scale-95 rounded-full shrink-0 transition-all"
            >
              <Phone className="w-4 h-4" />
            </a>
          )}

          {/* Right Balance + Chevron */}
          <button
            type="button"
            onClick={() => onSelectCustomer(c)}
            className="flex items-center gap-1.5 text-right shrink-0 cursor-pointer pl-1"
          >
            <div>
              <div
                className={`text-sm sm:text-base font-bold font-mono-num ${
                  advance > 0 ? 'text-sky-700' : isPaid ? 'text-emerald-700' : 'accent-text'
                }`}
              >
                {advance > 0
                  ? formatMaskedAmount(advance, fmt, hideBalances)
                  : formatMaskedAmount(remaining, fmt, hideBalances)}
              </div>
              <div
                className={`text-[10px] font-bold ${
                  advance > 0
                    ? 'text-sky-700'
                    : isPaid
                    ? 'text-emerald-700'
                    : status === 'partial'
                    ? 'text-amber-700'
                    : 'text-rose-700'
                }`}
              >
                {advance > 0
                  ? 'অগ্রিম'
                  : isPaid
                  ? '✓ পরিশোধ'
                  : status === 'partial'
                  ? 'আংশিক'
                  : 'পাবো'}
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      );
    };

    return (
      <div className="glass-card rounded-[28px] overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200/80 flex items-center justify-between gap-2 text-xs font-bold text-slate-700 bg-slate-50/85">
          <div className="flex flex-wrap items-center gap-x-1.5 min-w-0">
            <span>কাস্টমার {formatNumberText(customers.length, fmt)} জন</span>
            {maxSerialNo > customers.length && (
              <span className="text-[11px] font-medium text-slate-500">
                (সর্বোচ্চ নং {formatNumberText(maxSerialNo, fmt)})
              </span>
            )}
            {!isClosed && (
              <span className="text-[10px] font-medium text-slate-400 hidden sm:inline">
                · নামে চেপে ধরলে ডিলিট
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="accent-text">পাবো</span>
            <span className="text-slate-400">/</span>
            <span className="text-emerald-700">পরিশোধ</span>
          </div>
        </div>

        <div className="divide-y divide-slate-200/75">
          {shouldGroupSettled ? (
            <>
              {activeCustomers.map(renderTallyRow)}
              <div className="px-4 sm:px-5 py-2.5 bg-emerald-50/85 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                  <span>
                    সম্পূর্ণ পরিশোধিত ({formatNumberText(paidCustomers.length, fmt)} জন)
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowSettledSection((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold text-emerald-800 bg-white/90 border border-emerald-200 hover:bg-white cursor-pointer transition-colors"
                >
                  <span>{showSettledSection ? 'লুকান' : 'দেখুন'}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      showSettledSection ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>
              {showSettledSection && paidCustomers.map(renderTallyRow)}
            </>
          ) : (
            customers.map(renderTallyRow)
          )}
        </div>

        {/* Clean Frosted Totals Footer */}
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50/90 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num">
          <span className="font-semibold text-slate-600">
            মোট পাওনা: <strong className="text-slate-900">{formatMaskedAmount(totals.totalDue, fmt, hideBalances)} ৳</strong> · আদায়:{' '}
            <strong className="text-emerald-700">
              {formatMaskedAmount(totals.cashPaid + totals.bankPaid, fmt, hideBalances)} ৳
            </strong>
          </span>
          <span className="font-bold accent-text text-sm">
            মোট পাবো: ৳ {formatMaskedAmount(totals.remaining, fmt, hideBalances)}
          </span>
        </div>
      </div>
    );
  }

  // Classic Horizontal-Scrollable Multi-Column Spreadsheet Table Mode (Light Frosted Glass)
  return (
    <div className="glass-card rounded-[28px] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="text-white text-xs sm:text-[13px] font-bold">
              <th className="py-3 px-2.5 text-center w-12 bg-[var(--accent-800)] border-r border-white/15 whitespace-nowrap">
                নং
              </th>
              <th className="py-3 px-2.5 text-center w-16 bg-[var(--accent-800)] border-r border-white/15 whitespace-nowrap">
                পৃষ্ঠা
              </th>
              <th className="py-3 px-3 text-left min-w-[220px] bg-[var(--accent-800)] border-r border-white/15 whitespace-nowrap">
                নাম (ক্লিক করে বিস্তারিত)
              </th>
              <th className="py-3 px-3 text-left min-w-[130px] bg-[var(--accent-800)] border-r border-white/15 whitespace-nowrap">
                ঠিকানা
              </th>
              <th className="py-3 px-3 text-left min-w-[120px] bg-[var(--accent-800)] border-r border-white/15 whitespace-nowrap">
                মোবাইল
              </th>
              <th className="py-3 px-3 text-right min-w-[105px] bg-indigo-900 border-r border-white/15 whitespace-nowrap">
                টাকা (পাওনা)
              </th>
              <th className="py-3 px-3 text-right min-w-[95px] bg-emerald-800 border-r border-white/15 whitespace-nowrap">
                জমা নগদ
              </th>
              <th className="py-3 px-3 text-right min-w-[95px] bg-sky-800 border-r border-white/15 whitespace-nowrap">
                জমা ব্যাংক
              </th>
              <th className="py-3 px-3 text-right min-w-[115px] bg-rose-800 border-r border-white/15 whitespace-nowrap">
                অবশিষ্ট বাকি
              </th>
              <th className="py-3 px-3 text-right min-w-[205px] bg-slate-800 whitespace-nowrap">
                কার্যক্রম
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200/80">
            {customers.map((c) => {
              const remaining = getRemainingBalance(c);
              const advance = getAdvanceBalance(c);
              const status = getCustomerStatus(c);
              const isPaid = status === 'paid';
              const aging = getCustomerAgingInfo(c, transactions, fmt);
              const telHref = getTelHref(c.mobile);
              const smsHref = buildSmsReminderUrl(c, shop.shopName, halkhata.dateLabel);
              const waHref = buildWhatsAppReminderUrl(c, shop.shopName, halkhata.dateLabel);

              return (
                <tr
                  key={c.id}
                  className={
                    isPaid
                      ? 'bg-emerald-50/40 hover:bg-emerald-50/75 transition-colors'
                      : 'odd:bg-white/75 even:bg-slate-50/75 hover:bg-rose-50/60 transition-colors'
                  }
                >
                  <td className="py-2.5 px-2.5 text-center font-bold accent-text font-mono-num border-r border-slate-200/80 whitespace-nowrap">
                    {formatSerial(c.serialNo, fmt)}
                  </td>
                  <td className="py-2.5 px-2.5 text-center font-medium text-slate-600 font-mono-num border-r border-slate-200/80 whitespace-nowrap">
                    {c.pageNo ? formatNumberText(c.pageNo, fmt) : '—'}
                  </td>
                  <td className="py-2.5 px-3 border-r border-slate-200/80">
                    <button
                      type="button"
                      {...getLongPressProps(c)}
                      title="ক্লিক করলে বিস্তারিত · চেপে ধরলে ডিলিট"
                      className="group text-left w-full cursor-pointer focus:outline-none focus-visible:underline select-none active:scale-[0.99] transition-transform"
                    >
                      <div className="font-display-bn font-bold text-slate-900 group-hover:accent-text group-hover:underline leading-snug inline-flex flex-wrap items-center gap-1.5">
                        <span>{c.name}</span>
                        {isPaid && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 no-underline">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            <span>{advance > 0 ? 'অগ্রিম' : 'পরিশোধ'}</span>
                          </span>
                        )}
                        {remaining > 0 && aging.bucket && (
                          <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold font-mono-num no-underline ${
                              aging.bucket === '90+'
                                ? 'bg-rose-100 accent-text'
                                : aging.bucket === '60+'
                                ? 'bg-orange-100 text-orange-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {aging.label}
                          </span>
                        )}
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                      </div>
                      {c.siteName && (
                        <div className="text-[10px] font-bold text-indigo-700 mt-0.5">
                          সাইট: {c.siteName}
                        </div>
                      )}
                      {c.promiseDate && remaining > 0 && (
                        <div
                          className={`text-[10px] font-bold font-mono-num mt-0.5 ${
                            getPromiseDateStatus(c.promiseDate, remaining) === 'overdue'
                              ? 'accent-text'
                              : getPromiseDateStatus(c.promiseDate, remaining) === 'today'
                              ? 'text-amber-700'
                              : 'text-sky-700'
                          }`}
                        >
                          তাগাদা: {formatIsoDateDisplay(c.promiseDate, fmt)}
                        </div>
                      )}
                      {c.notes && (
                        <div className="text-[11px] text-amber-700 font-medium mt-0.5">
                          {c.notes}
                        </div>
                      )}
                    </button>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 font-medium border-r border-slate-200/80 leading-snug">
                    {c.address || '—'}
                  </td>
                  <td className="py-2.5 px-3 text-slate-700 font-medium font-mono-num border-r border-slate-200/80 whitespace-nowrap">
                    {c.mobile && telHref ? (
                      <a
                        href={telHref}
                        className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-semibold"
                      >
                        <Phone className="w-3 h-3 shrink-0" />
                        <span>{formatNumberText(c.mobile, fmt)}</span>
                      </a>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-indigo-950 bg-indigo-50/50 font-mono-num border-r border-slate-200/80 whitespace-nowrap">
                    {formatMaskedAmount(c.totalDue, fmt, hideBalances)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-emerald-700 bg-emerald-50/50 font-mono-num border-r border-slate-200/80 whitespace-nowrap">
                    {c.cashPaid > 0 ? formatMaskedAmount(c.cashPaid, fmt, hideBalances) : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-sky-700 bg-sky-50/50 font-mono-num border-r border-slate-200/80 whitespace-nowrap">
                    {c.bankPaid > 0 ? formatMaskedAmount(c.bankPaid, fmt, hideBalances) : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right bg-rose-50/50 border-r border-slate-200/80 whitespace-nowrap">
                    <div
                      className={`font-bold font-mono-num ${
                        advance > 0
                          ? 'text-sky-700'
                          : isPaid
                          ? 'text-emerald-700'
                          : status === 'partial'
                          ? 'text-amber-700'
                          : 'accent-text'
                      }`}
                    >
                      {advance > 0
                        ? formatMaskedAmount(advance, fmt, hideBalances)
                        : formatMaskedAmount(remaining, fmt, hideBalances)}
                    </div>
                    <div
                      className={`text-[11px] font-bold ${
                        advance > 0
                          ? 'text-sky-700'
                          : isPaid
                          ? 'text-emerald-700'
                          : status === 'partial'
                          ? 'text-amber-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {advance > 0
                        ? 'অগ্রিম জমা'
                        : isPaid
                        ? '✓ পরিশোধ'
                        : status === 'partial'
                        ? 'আংশিক'
                        : 'পাবো'}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1">
                      {!isClosed && (
                        <button
                          type="button"
                          onClick={() => onQuickPay(c)}
                          title="টাকা জমা / নতুন বাকি"
                          className="px-2.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          <span>জমা</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onShowReceipt(c)}
                        title="রসিদ দেখুন ও PDF"
                        className="p-1.5 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                      >
                        <FileText className="w-4 h-4" />
                      </button>
                      {telHref && (
                        <a
                          href={telHref}
                          title="কল করুন"
                          className="p-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg"
                        >
                          <Phone className="w-4 h-4" />
                        </a>
                      )}
                      {smsHref && (
                        <a
                          href={smsHref}
                          title="ফোন থেকে সাধারণ SMS পাঠান"
                          className="p-1.5 text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-lg"
                        >
                          <MessageSquare className="w-4 h-4" />
                        </a>
                      )}
                      {waHref && (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="WhatsApp-এ হিসাব পাঠান"
                          className="p-1.5 text-green-700 bg-green-50 hover:bg-green-100 rounded-lg"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </a>
                      )}
                      {!isClosed && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEditCustomer(c)}
                            title="তথ্য এডিট করুন"
                            className="p-1.5 text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-lg cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCustomer(c)}
                            title="মুছে ফেলুন"
                            className="p-1.5 text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>

          <tfoot>
            <tr className="bg-slate-900 text-white font-bold border-t border-slate-700">
              <td
                colSpan={5}
                className="py-3 px-3 text-right border-r border-white/10 whitespace-nowrap"
              >
                মোট ({formatNumberText(customers.length, fmt)} জন কাস্টমার):
              </td>
              <td className="py-3 px-3 text-right font-mono-num text-indigo-200 border-r border-white/10 whitespace-nowrap">
                {formatMaskedAmount(totals.totalDue, fmt, hideBalances)}
              </td>
              <td className="py-3 px-3 text-right font-mono-num text-emerald-300 border-r border-white/10 whitespace-nowrap">
                {formatMaskedAmount(totals.cashPaid, fmt, hideBalances)}
              </td>
              <td className="py-3 px-3 text-right font-mono-num text-sky-300 border-r border-white/10 whitespace-nowrap">
                {formatMaskedAmount(totals.bankPaid, fmt, hideBalances)}
              </td>
              <td className="py-3 px-3 text-right font-mono-num text-amber-300 border-r border-white/10 whitespace-nowrap">
                {formatMaskedAmount(totals.remaining, fmt, hideBalances)}
              </td>
              <td className="py-3 px-3" />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
