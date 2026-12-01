import type { Customer, NumeralFormat } from '../types.ts';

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
  const message =
    `আসসালামু আলাইকুম ${customer.name},\n` +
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
  const message =
    `আসসালামু আলাইকুম ${customer.name}, ` +
    `${shopName} (${toBnDigits(dateLabel)}) হিসাব: ` +
    `মোট পাওনা ${formatAmount(customer.totalDue, 'bn')}৳, ` +
    `জমা ${formatAmount(paid, 'bn')}৳, ` +
    `অবশিষ্ট বাকি ${formatAmount(remaining, 'bn')}৳। ধন্যবাদ।`;
  return `sms:${digits}?body=${encodeURIComponent(message)}`;
}

export function isTodayDateStr(dateStr: string): boolean {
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

export async function hashPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}


