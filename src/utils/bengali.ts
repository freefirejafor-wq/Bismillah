import { findMatchingStockItem, isExtraChargeMaterial } from '../constants/materials.ts';
import type {
  CashMemo,
  Customer,
  Expense,
  NumeralFormat,
  StaffAttendanceLog,
  StockItem,
  SupplierTransaction,
  Transaction,
} from '../types.ts';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

export function toBnDigits(input: string | number): string {
  const str = String(input);
  return str.replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function toEnDigits(input: string): string {
  return input.replace(/[০-৯]/g, (ch) => {
    const idx = BN_DIGITS.indexOf(ch as (typeof BN_DIGITS)[number]);
    return idx >= 0 ? String(idx) : ch;
  });
}

export function parseFlexibleNumber(input: string | number): number {
  if (typeof input === 'number') {
    return Number.isFinite(input) ? Math.max(0, input) : 0;
  }
  const normalized = toEnDigits(input).replace(/[,/\-\s৳তকাবাকি=]/g, '').trim();
  const match = normalized.match(/\d+(\.\d+)?/);
  if (!match) return 0;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : 0;
}

/**
 * Formats integer amounts with South Asian Lakh/Crore comma grouping (e.g. 1,59,723 -> ১,৫৯,৭২৩)
 */
export function formatIndianComma(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  const sign = rounded < 0 ? '-' : '';
  const absStr = String(Math.abs(rounded));
  if (absStr.length <= 3) return `${sign}${absStr}`;
  const lastThree = absStr.slice(-3);
  const rest = absStr.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${sign}${groupedRest},${lastThree}`;
}

export function formatAmount(amount: number, format: NumeralFormat = 'bn'): string {
  const formatted = formatIndianComma(amount);
  return format === 'bn' ? toBnDigits(formatted) : formatted;
}

export function formatMaskedAmount(
  amount: number,
  format: NumeralFormat = 'bn',
  hideBalances = false
): string {
  if (hideBalances) return '•••••';
  return formatAmount(amount, format);
}

/**
 * Parses a Bengali/English DD.MM.YY or DD/MM/YYYY or YYYY-MM-DD date string into ISO YYYY-MM-DD.
 */
export function parseDateStrToIso(dateStr: string): string | null {
  if (!dateStr) return null;
  const en = toEnDigits(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(en)) return en;
  const m = en.match(/^(\d{1,2})[./\-](\d{1,2})[./\-](\d{2,4})$/);
  if (!m) return null;
  const dd = m[1].padStart(2, '0');
  const mm = m[2].padStart(2, '0');
  const yy = m[3].length === 2 ? `20${m[3]}` : m[3].padStart(4, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatNumberText(value: string | number, format: NumeralFormat = 'bn'): string {
  const str = String(value);
  return format === 'bn' ? toBnDigits(str) : toEnDigits(str);
}

export function formatSerial(serialNo: number, format: NumeralFormat = 'bn'): string {
  const padded = String(serialNo).padStart(2, '0');
  return format === 'bn' ? toBnDigits(padded) : padded;
}

export function getRemainingBalance(customer: Pick<Customer, 'totalDue' | 'cashPaid' | 'bankPaid'>): number {
  return Math.max(0, Math.round(customer.totalDue - customer.cashPaid - customer.bankPaid));
}

export function getAdvanceBalance(customer: Pick<Customer, 'totalDue' | 'cashPaid' | 'bankPaid'>): number {
  return Math.max(0, Math.round(customer.cashPaid + customer.bankPaid - customer.totalDue));
}

export function getCustomerStatus(customer: Pick<Customer, 'totalDue' | 'cashPaid' | 'bankPaid'>): 'paid' | 'partial' | 'unpaid' {
  const paid = customer.cashPaid + customer.bankPaid;
  const remaining = getRemainingBalance(customer);
  if (customer.totalDue === 0 || remaining === 0) return 'paid';
  if (paid > 0) return 'partial';
  return 'unpaid';
}

export function getTodayDateLabel(format: NumeralFormat = 'bn'): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yy = String(now.getFullYear()).slice(-2);
  const label = `${dd}.${mm}.${yy}`;
  return format === 'bn' ? toBnDigits(label) : label;
}

export function formatIsoToShortDate(isoDate: string, format: NumeralFormat = 'bn'): string {
  const m = toEnDigits(isoDate).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const label = `${m[3]}.${m[2]}.${m[1].slice(-2)}`;
  return format === 'bn' ? toBnDigits(label) : label;
}

export function getYesterdayIsoDate(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function buildWhatsAppReminderUrl(
  customer: Customer,
  shopName: string,
  dateLabel: string
): string | null {
  const digits = toEnDigits(customer.mobile).replace(/\D/g, '');
  if (digits.length < 10) return null;
  let phone = digits;
  if (phone.startsWith('01') && phone.length === 11) {
    phone = `88${phone}`;
  } else if (phone.length === 10 && phone.startsWith('1')) {
    phone = `880${phone}`;
  }
  const paid = customer.cashPaid + customer.bankPaid;
  const remaining = getRemainingBalance(customer);
  const advance = getAdvanceBalance(customer);
  const message =
    remaining === 0
      ? `আসসালামু আলাইকুম ${customer.name},\n` +
        `${shopName}-এর হালখাতা (${toBnDigits(dateLabel)}) অনুযায়ী আপনার সকল বকেয়া সম্পূর্ণ পরিশোধ হয়েছে ✓\n` +
        `• মোট পাওনা: ${formatAmount(customer.totalDue, 'bn')} টাকা\n` +
        `• মোট জমা: ${formatAmount(paid, 'bn')} টাকা\n` +
        `• অবশিষ্ট বাকি: ০ টাকা (পরিশোধিত)` +
        (advance > 0 ? `\n• অগ্রিম জমা: ${formatAmount(advance, 'bn')} টাকা` : '') +
        `\nধন্যবাদ, আবার আসবেন।`
      : `আসসালামু আলাইকুম ${customer.name},\n` +
        `${shopName}-এর হালখাতা (${toBnDigits(dateLabel)}) অনুযায়ী আপনার হিসাব:\n` +
        `• মোট পাওনা: ${formatAmount(customer.totalDue, 'bn')} টাকা\n` +
        `• মোট জমা: ${formatAmount(paid, 'bn')} টাকা\n` +
        `• অবশিষ্ট বাকি: ${formatAmount(remaining, 'bn')} টাকা\n` +
        `ধন্যবাদ।`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function buildSmsReminderUrl(
  customer: Customer,
  shopName: string,
  dateLabel: string
): string | null {
  const digits = toEnDigits(customer.mobile).replace(/\D/g, '');
  if (digits.length < 10) return null;
  const paid = customer.cashPaid + customer.bankPaid;
  const remaining = getRemainingBalance(customer);
  const advance = getAdvanceBalance(customer);
  const message =
    remaining === 0
      ? `আসসালামু আলাইকুম ${customer.name}, ` +
        `${shopName} (${toBnDigits(dateLabel)}): আপনার সকল বকেয়া পরিশোধিত ✓ ` +
        `(মোট পাওনা ${formatAmount(customer.totalDue, 'bn')}৳, ` +
        `জমা ${formatAmount(paid, 'bn')}৳, বাকি ০৳` +
        (advance > 0 ? `, অগ্রিম ${formatAmount(advance, 'bn')}৳` : '') +
        `)। ধন্যবাদ।`
      : `আসসালামু আলাইকুম ${customer.name}, ` +
        `${shopName} (${toBnDigits(dateLabel)}) হিসাব: ` +
        `মোট পাওনা ${formatAmount(customer.totalDue, 'bn')}৳, ` +
        `জমা ${formatAmount(paid, 'bn')}৳, ` +
        `অবশিষ্ট বাকি ${formatAmount(remaining, 'bn')}৳। ধন্যবাদ।`;
  return `sms:${digits}?body=${encodeURIComponent(message)}`;
}

export function isTodayDateStr(dateStr: string): boolean {
  if (!dateStr) return false;
  const iso = parseDateStrToIso(dateStr);
  if (iso) return iso === getTodayIsoDate();
  const normalized = toEnDigits(dateStr).replace(/[/\-]/g, '.').trim();
  const todayEn = getTodayDateLabel('en');
  return normalized === todayEn;
}

export function getTelHref(mobile: string): string | null {
  const digits = toEnDigits(mobile).replace(/\D/g, '');
  if (digits.length < 6) return null;
  return `tel:${digits}`;
}

export function getBengaliInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'ক';
  // Strip common honorifics like মোঃ / মো: so avatar shows meaningful first syllable
  const cleaned = trimmed.replace(/^(মোঃ|মো:|মো\.|হাজী|মাওঃ|ডাঃ|ইঞ্জিঃ)\s*/u, '').trim() || trimmed;
  // Capture first grapheme cluster (letter + optional vowel sign/kar)
  const chars = Array.from(cleaned);
  if (chars.length >= 2 && /[\u09BE-\u09CC\u09D7\u0981-\u0983]/u.test(chars[1])) {
    return chars[0] + chars[1];
  }
  return chars[0].toUpperCase();
}

const AVATAR_TONES = [
  'bg-emerald-100 text-emerald-800 border border-emerald-200',
  'bg-orange-100 text-orange-800 border border-orange-200',
  'bg-sky-100 text-sky-800 border border-sky-200',
  'bg-amber-100 text-amber-800 border border-amber-200',
  'bg-rose-100 text-rose-800 border border-rose-200',
  'bg-indigo-100 text-indigo-800 border border-indigo-200',
  'bg-teal-100 text-teal-800 border border-teal-200',
  'bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200',
] as const;

export function getAvatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

const BN_NUM_WORDS_0_99: readonly string[] = [
  'শূন্য', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়',
  'দশ', 'এগারো', 'বারো', 'তেরো', 'চৌদ্দ', 'পনেরো', 'ষোলো', 'সতেরো', 'আঠারো', 'উনিশ',
  'বিশ', 'একুশ', 'বাইশ', 'তেইশ', 'চব্বিশ', 'পঁচিশ', 'ছাব্বিশ', 'সাতাশ', 'আটাশ', 'ঊনত্রিশ',
  'ত্রিশ', 'একত্রিশ', 'বত্রিশ', 'তেত্রিশ', 'চৌত্রিশ', 'পঁয়ত্রিশ', 'ছত্রিশ', 'সাঁইত্রিশ', 'আটত্রিশ', 'ঊনচল্লিশ',
  'চল্লিশ', 'একচল্লিশ', 'বিয়াল্লিশ', 'তেতাল্লিশ', 'চুয়াল্লিশ', 'পঁয়তাল্লিশ', 'ছেচল্লিশ', 'সাতচল্লিশ', 'আটচল্লিশ', 'ঊনপঞ্চাশ',
  'পঞ্চাশ', 'একান্ন', 'বাহান্ন', 'তিপ্পান্ন', 'চুয়ান্ন', 'পঞ্চান্ন', 'ছাপ্পান্ন', 'সাতান্ন', 'আটান্ন', 'ঊনষাট',
  'ষাট', 'একষট্টি', 'বাষট্টি', 'তেষট্টি', 'চৌষট্টি', 'পঁয়ষট্টি', 'ছেষট্টি', 'সাতষট্টি', 'আটষট্টি', 'ঊনসত্তর',
  'সত্তর', 'একাত্তর', 'বাহাত্তর', 'তিয়াত্তর', 'চুয়াত্তর', 'পঁচাত্তর', 'ছিয়াত্তর', 'সাতাত্তর', 'আটাত্তর', 'ঊনআশি',
  'আশি', 'একাশি', 'বিরাশি', 'তিরাশি', 'চুরাশি', 'পঁচাশি', 'ছিয়াশি', 'সাতাশি', 'আটাশি', 'ঊননব্বই',
  'নব্বই', 'একানব্বই', 'বিরানব্বই', 'তিরানব্বই', 'চুরানব্বই', 'পঁচানব্বই', 'ছিয়ানব্বই', 'সাতানব্বই', 'আটানব্বই', 'নিরানব্বই',
];

function integerToBengaliWords(num: number): string {
  if (num === 0) return BN_NUM_WORDS_0_99[0];
  const parts: string[] = [];

  const crore = Math.floor(num / 10_000_000);
  if (crore > 0) {
    parts.push(`${integerToBengaliWords(crore)} কোটি`);
    num %= 10_000_000;
  }

  const lakh = Math.floor(num / 100_000);
  if (lakh > 0) {
    parts.push(`${BN_NUM_WORDS_0_99[lakh]} লক্ষ`);
    num %= 100_000;
  }

  const thousand = Math.floor(num / 1_000);
  if (thousand > 0) {
    parts.push(`${BN_NUM_WORDS_0_99[thousand]} হাজার`);
    num %= 1_000;
  }

  const hundred = Math.floor(num / 100);
  if (hundred > 0) {
    parts.push(`${BN_NUM_WORDS_0_99[hundred]} শত`);
    num %= 100;
  }

  if (num > 0) {
    parts.push(BN_NUM_WORDS_0_99[num]);
  }

  return parts.join(' ');
}

export function amountToBengaliWords(amount: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(amount) ? amount : 0));
  if (safe === 0) return 'শূন্য টাকা';
  return `${integerToBengaliWords(safe)} টাকা`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIsoDateDisplay(isoDate: string, format: NumeralFormat = 'bn'): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-');
  const formatted = `${d}.${m}.${y.slice(-2)}`;
  return format === 'bn' ? toBnDigits(formatted) : formatted;
}

export type PromiseStatus = 'overdue' | 'today' | 'upcoming' | null;

export function getPromiseDateStatus(
  promiseDate: string | undefined,
  remainingBalance: number
): PromiseStatus {
  if (!promiseDate || remainingBalance <= 0) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(promiseDate)) return null;
  const today = getTodayIsoDate();
  if (promiseDate < today) return 'overdue';
  if (promiseDate === today) return 'today';
  return 'upcoming';
}

export function getPromiseDateDiffDays(promiseDate: string): number {
  const today = new Date(`${getTodayIsoDate()}T00:00:00`);
  const target = new Date(`${promiseDate}T00:00:00`);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function generatePinSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function legacySha256Pin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

const PIN_PBKDF2_ITERATIONS = 100_000;

export async function hashPin(pin: string, salt: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.importKey === 'function') {
      const enc = new TextEncoder();
      const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, [
        'deriveBits',
      ]);
      const derived = await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: enc.encode(salt),
          iterations: PIN_PBKDF2_ITERATIONS,
          hash: 'SHA-256',
        },
        keyMaterial,
        256
      );
      const hex = Array.from(new Uint8Array(derived), (b) => b.toString(16).padStart(2, '0')).join('');
      return `pbkdf2$${PIN_PBKDF2_ITERATIONS}$${hex}`;
    }
  } catch {
    // Fallback to SHA-256 if PBKDF2 is unavailable
  }
  return legacySha256Pin(pin, salt);
}

export async function verifyPin(pin: string, salt: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;
  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$');
    const iterations = Number(parts[1]) || PIN_PBKDF2_ITERATIONS;
    const expectedHex = parts[2] ?? '';
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, [
      'deriveBits',
    ]);
    const derived = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: enc.encode(salt),
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    const actualHex = Array.from(new Uint8Array(derived), (b) => b.toString(16).padStart(2, '0')).join('');
    return actualHex === expectedHex;
  }
  const legacy = await legacySha256Pin(pin, salt);
  return legacy === storedHash;
}

/**
 * Computes next non-duplicate sequential code (e.g. CM-001 -> CM-002) using max existing suffix.
 */
export function getNextSeqNo(existingCodes: string[], prefix: string): string {
  let maxNum = 0;
  for (const code of existingCodes) {
    const clean = toEnDigits(code || '').trim();
    const match = clean.match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
}

export interface DailyCashSummary {
  custCashToday: number;
  custBankToday: number;
  custDueToday: number;
  custReturnToday: number;
  custDiscountToday: number;
  memoCashToday: number;
  memoBankToday: number;
  expenseToday: number;
  supplierCashToday: number;
  supplierBankToday: number;
  supplierPurchaseToday: number;
  totalCashIn: number;
  totalBankIn: number;
  totalCashOut: number;
  netCashInHand: number;
}

export function computeDailyCashSummary(params: {
  todayIso?: string;
  openingCash?: number;
  transactions: Transaction[];
  cashMemos: CashMemo[];
  expenses: Expense[];
  supplierTransactions: SupplierTransaction[];
}): DailyCashSummary {
  const todayIso = params.todayIso || getTodayIsoDate();
  const isTargetToday = todayIso === getTodayIsoDate();
  const matchesTargetDate = (isoCandidate: string | null | undefined, rawDateStr: string): boolean => {
    const iso = isoCandidate || parseDateStrToIso(rawDateStr);
    if (iso) return iso === todayIso;
    return isTargetToday && isTodayDateStr(rawDateStr);
  };
  const openingCash = Number.isFinite(params.openingCash) ? Number(params.openingCash) : 0;

  let custCashToday = 0;
  let custBankToday = 0;
  let custDueToday = 0;
  let custReturnToday = 0;
  let custDiscountToday = 0;

  for (const tx of params.transactions) {
    if (!matchesTargetDate(null, tx.dateStr)) continue;
    if (tx.type === 'cash') custCashToday += tx.amount;
    else if (tx.type === 'bank') custBankToday += tx.amount;
    else if (tx.type === 'due_added') custDueToday += tx.amount;
    else if (tx.type === 'return') custReturnToday += tx.amount;
    else if (tx.type === 'discount') custDiscountToday += tx.amount;
  }

  let memoCashToday = 0;
  let memoBankToday = 0;
  for (const m of params.cashMemos) {
    if (!matchesTargetDate(m.isoDate, m.dateStr)) continue;
    const paid =
      typeof m.paidAmount === 'number'
        ? m.paidAmount
        : m.paymentMethod === 'due'
        ? 0
        : m.totalAmount;
    if (m.paymentMethod === 'cash') {
      memoCashToday += paid;
    } else if (m.paymentMethod === 'bank') {
      memoBankToday += paid;
    } else if (m.paymentMethod === 'due' && paid > 0) {
      memoCashToday += paid;
    }
  }

  let expenseToday = 0;
  for (const ex of params.expenses) {
    if (matchesTargetDate(ex.isoDate, ex.dateStr)) {
      expenseToday += ex.amount;
    }
  }

  let supplierCashToday = 0;
  let supplierBankToday = 0;
  let supplierPurchaseToday = 0;
  for (const st of params.supplierTransactions) {
    if (!matchesTargetDate(null, st.dateStr)) continue;
    if (st.type === 'cash_paid') supplierCashToday += st.amount;
    else if (st.type === 'bank_paid') supplierBankToday += st.amount;
    else if (st.type === 'purchase') supplierPurchaseToday += st.amount;
  }

  const totalCashIn = custCashToday + memoCashToday;
  const totalBankIn = custBankToday + memoBankToday;
  const totalCashOut = expenseToday + supplierCashToday;
  const netCashInHand = openingCash + totalCashIn - totalCashOut;

  return {
    custCashToday,
    custBankToday,
    custDueToday,
    custReturnToday,
    custDiscountToday,
    memoCashToday,
    memoBankToday,
    expenseToday,
    supplierCashToday,
    supplierBankToday,
    supplierPurchaseToday,
    totalCashIn,
    totalBankIn,
    totalCashOut,
    netCashInHand,
  };
}

export interface CustomerAgingInfo {
  days: number;
  bucket: '30+' | '60+' | '90+' | null;
  label: string;
}

export function getCustomerAgingInfo(
  customer: Customer,
  transactions: Transaction[],
  format: NumeralFormat = 'bn'
): CustomerAgingInfo {
  const remaining = getRemainingBalance(customer);
  if (remaining <= 0) return { days: 0, bucket: null, label: '' };

  const custTxs = transactions.filter((t) => t.customerId === customer.id);
  const payDates = custTxs
    .filter((t) => t.type === 'cash' || t.type === 'bank')
    .map((t) => parseDateStrToIso(t.dateStr))
    .filter((d): d is string => Boolean(d))
    .sort();
  const dueDates = custTxs
    .filter((t) => t.type === 'due_added')
    .map((t) => parseDateStrToIso(t.dateStr))
    .filter((d): d is string => Boolean(d))
    .sort();

  let refIso: string | null = null;
  if (payDates.length > 0) {
    refIso = payDates[payDates.length - 1];
  } else if (dueDates.length > 0) {
    refIso = dueDates[0];
  } else if (customer.createdAt && typeof customer.createdAt === 'object' && 'seconds' in customer.createdAt) {
    const sec = Number((customer.createdAt as { seconds?: unknown }).seconds);
    if (Number.isFinite(sec) && sec > 0) {
      const d = new Date(sec * 1000);
      refIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  }

  if (!refIso) return { days: 0, bucket: null, label: '' };
  const todayMs = new Date(`${getTodayIsoDate()}T00:00:00`).getTime();
  const refMs = new Date(`${refIso}T00:00:00`).getTime();
  if (!Number.isFinite(refMs)) return { days: 0, bucket: null, label: '' };
  const days = Math.max(0, Math.round((todayMs - refMs) / 86400000));

  if (days >= 90) {
    return { days, bucket: '90+', label: `${formatNumberText(days, format)} দিন+` };
  }
  if (days >= 60) {
    return { days, bucket: '60+', label: `${formatNumberText(days, format)} দিন+` };
  }
  if (days >= 30) {
    return { days, bucket: '30+', label: `${formatNumberText(days, format)} দিন+` };
  }
  return { days, bucket: null, label: '' };
}

export function buildHalkhataInviteMessage(options: {
  customerName?: string;
  remaining?: number;
  shopName: string;
  shopAddress?: string;
  shopPhone?: string;
  eventDate: string;
  eventTime: string;
  venue: string;
  greetingNote?: string;
}): string {
  const greeting = options.customerName
    ? `আসসালামু আলাইকুম প্রিয় ${options.customerName},`
    : `আসসালামু আলাইকুম প্রিয় গ্রাহক,`;
  const lines = [
    greeting,
    ``,
    `সবিনয় নিবেদন, আগামী ${toBnDigits(options.eventDate)} (${toBnDigits(options.eventTime)}) ${options.shopName}-এর শুভ হালখাতা উৎসব অনুষ্ঠিত হতে যাচ্ছে।`,
    `• স্থান: ${options.venue || options.shopAddress || options.shopName}`,
    ...(options.remaining && options.remaining > 0
      ? [`• আপনার চলতি বকেয়া: ৳ ${formatAmount(options.remaining, 'bn')} টাকা`]
      : []),
    ...(options.greetingNote ? [``, options.greetingNote] : []),
    ``,
    `উক্ত শুভ অনুষ্ঠানে আপনার সপরিবারে ও সাদর উপস্থিতি একান্তভাবে কাম্য।`,
    `সৌজন্যে: ${options.shopName}${options.shopPhone ? ` (${toBnDigits(options.shopPhone)})` : ''}`,
  ];
  return lines.join('\n');
}

export function buildHalkhataInviteWaUrl(mobile: string, message: string): string | null {
  const digits = toEnDigits(mobile).replace(/\D/g, '');
  if (digits.length < 10) return null;
  let phone = digits;
  if (phone.startsWith('01') && phone.length === 11) {
    phone = `88${phone}`;
  } else if (phone.length === 10 && phone.startsWith('1')) {
    phone = `880${phone}`;
  }
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export interface MonthlyProfitLossReport {
  month: string;
  dueSales: number;
  memoSales: number;
  returnsTotal: number;
  discountsTotal: number;
  netRevenue: number;
  estimatedCogs: number;
  grossProfit: number;
  operatingExpenses: number;
  staffPayrollExtra: number;
  totalExpenses: number;
  netProfit: number;
  cashCollected: number;
  bankCollected: number;
  supplierPurchases: number;
  supplierPaid: number;
  expenseCategories: Array<{ category: string; amount: number }>;
  usedCostEstimate: boolean;
}

export function computeMonthlyProfitLossReport(params: {
  month?: string;
  transactions: Transaction[];
  cashMemos: CashMemo[];
  expenses: Expense[];
  supplierTransactions: SupplierTransaction[];
  staffLogs: StaffAttendanceLog[];
  stockItems: StockItem[];
  stockCosts: Record<string, number>;
}): MonthlyProfitLossReport {
  const month = params.month || getTodayIsoDate().slice(0, 7);
  const linkedMemoTxIds = new Set(
    params.cashMemos.map((m) => m.linkedTxId).filter((id): id is string => Boolean(id))
  );

  let dueSales = 0;
  let memoSales = 0;
  let returnsTotal = 0;
  let discountsTotal = 0;
  let cashCollected = 0;
  let bankCollected = 0;
  let estimatedCogs = 0;
  let returnedCogs = 0;
  let usedCostEstimate = false;

  const resolveUnitCost = (material?: string, stockItemId?: string): number => {
    const matched = findMatchingStockItem(params.stockItems, material, stockItemId);
    if (matched) {
      for (const key of [matched.id, matched.materialId, matched.label]) {
        if (key && typeof params.stockCosts[key] === 'number' && params.stockCosts[key] > 0) {
          return params.stockCosts[key];
        }
      }
    }
    if (material && typeof params.stockCosts[material] === 'number' && params.stockCosts[material] > 0) {
      return params.stockCosts[material];
    }
    return 0;
  };

  const computeCogsForLine = (
    amount: number,
    material?: string,
    quantity?: string,
    stockItemId?: string
  ): number => {
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    if (isExtraChargeMaterial(material)) return 0;
    const unitCost = resolveUnitCost(material, stockItemId);
    const qtyMatch = toEnDigits(quantity || '')
      .replace(/,/g, '')
      .match(/\d+(\.\d+)?/);
    const qty = qtyMatch ? Number(qtyMatch[0]) : 0;
    if (unitCost > 0 && qty > 0) {
      return Math.round(unitCost * qty);
    }
    usedCostEstimate = true;
    return Math.round(amount * 0.85);
  };

  for (const tx of params.transactions) {
    const iso = parseDateStrToIso(tx.dateStr) || '';
    if (!iso.startsWith(month)) continue;
    if (tx.type === 'due_added') {
      dueSales += tx.amount;
      if (!linkedMemoTxIds.has(tx.id)) {
        estimatedCogs += computeCogsForLine(tx.amount, tx.material, tx.quantity, tx.stockItemId);
      }
    } else if (tx.type === 'cash') {
      cashCollected += tx.amount;
    } else if (tx.type === 'bank') {
      bankCollected += tx.amount;
    } else if (tx.type === 'return') {
      returnsTotal += tx.amount;
      returnedCogs += computeCogsForLine(tx.amount, tx.material, tx.quantity, tx.stockItemId);
    } else if (tx.type === 'discount') {
      discountsTotal += tx.amount;
    }
  }

  for (const m of params.cashMemos) {
    const iso = m.isoDate || parseDateStrToIso(m.dateStr) || '';
    if (!iso.startsWith(month)) continue;
    const paidRaw =
      typeof m.paidAmount === 'number' ? m.paidAmount : m.paymentMethod === 'due' ? 0 : m.totalAmount;
    const paid = Math.min(m.totalAmount, Math.max(0, paidRaw));
    if (m.linkedTxId) {
      memoSales += paid;
    } else {
      memoSales += m.totalAmount;
    }
    if (paid > 0) {
      if (m.paymentMethod === 'bank') bankCollected += paid;
      else cashCollected += paid;
    }
    for (const item of m.items) {
      estimatedCogs += computeCogsForLine(item.amount, item.material, item.quantity, item.stockItemId);
    }
  }

  const netRevenue = Math.max(0, Math.round(dueSales + memoSales - returnsTotal - discountsTotal));
  const finalCogs = Math.max(0, Math.round(estimatedCogs - returnedCogs));
  const grossProfit = Math.round(netRevenue - finalCogs);

  const catMap = new Map<string, number>();
  let operatingExpenses = 0;
  for (const ex of params.expenses) {
    const iso = ex.isoDate || parseDateStrToIso(ex.dateStr) || '';
    if (!iso.startsWith(month)) continue;
    operatingExpenses += ex.amount;
    const cat = (ex.category || 'অন্যান্য').trim();
    catMap.set(cat, (catMap.get(cat) || 0) + ex.amount);
  }

  let staffPayrollExtra = 0;
  for (const l of params.staffLogs) {
    if (!l.isoDate || !l.isoDate.startsWith(month) || l.syncedToExpense) continue;
    staffPayrollExtra += l.advancePaid > 0 ? l.advancePaid : l.wageAmount;
  }

  const totalExpenses = Math.round(operatingExpenses + staffPayrollExtra);
  const netProfit = Math.round(grossProfit - totalExpenses);

  let supplierPurchases = 0;
  let supplierPaid = 0;
  for (const st of params.supplierTransactions) {
    const iso = parseDateStrToIso(st.dateStr) || '';
    if (!iso.startsWith(month)) continue;
    if (st.type === 'purchase') supplierPurchases += st.amount;
    else if (st.type === 'cash_paid' || st.type === 'bank_paid') supplierPaid += st.amount;
  }

  const expenseCategories = Array.from(catMap.entries())
    .map(([category, amount]) => ({ category, amount: Math.round(amount) }))
    .sort((a, b) => b.amount - a.amount);

  return {
    month,
    dueSales: Math.round(dueSales),
    memoSales: Math.round(memoSales),
    returnsTotal: Math.round(returnsTotal),
    discountsTotal: Math.round(discountsTotal),
    netRevenue,
    estimatedCogs: finalCogs,
    grossProfit,
    operatingExpenses: Math.round(operatingExpenses),
    staffPayrollExtra: Math.round(staffPayrollExtra),
    totalExpenses,
    netProfit,
    cashCollected: Math.round(cashCollected),
    bankCollected: Math.round(bankCollected),
    supplierPurchases: Math.round(supplierPurchases),
    supplierPaid: Math.round(supplierPaid),
    expenseCategories,
    usedCostEstimate,
  };
}

