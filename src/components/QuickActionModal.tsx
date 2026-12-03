import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Plus,
  Receipt,
  Search,
  TrendingDown,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import {
  CONSTRUCTION_MATERIALS,
  getUnitOptionsForMaterial,
} from '../constants/materials.ts';
import type {
  ActiveTab,
  Customer,
  NumeralFormat,
  TransactionSubmitPayload,
} from '../types.ts';
import {
  formatAmount,
  formatNumberText,
  getRemainingBalance,
  getTodayDateLabel,
  getTodayIsoDate,
  parseFlexibleNumber,
  toEnDigits,
} from '../utils/bengali.ts';

type QuickMode = 'payment' | 'due' | 'expense' | 'shortcuts';

const EXPENSE_CATEGORIES = [
  'পরিবহন/ভাড়া',
  'লোডিং/লেবার',
  'দোকান ভাড়া',
  'বিদ্যুৎ/বিল',
  'আপ্যায়ন',
  'অন্যান্য',
] as const;

interface QuickActionModalProps {
  open: boolean;
  customers: Customer[];
  numeralFormat: NumeralFormat;
  materialRates?: Record<string, number>;
  materialUnits?: Record<string, string>;
  isClosed: boolean;
  onClose: () => void;
  onSubmitTransaction: (payload: TransactionSubmitPayload) => Promise<void>;
  onAddExpense: (payload: {
    category: string;
    amount: number;
    dateStr: string;
    isoDate: string;
    note: string;
  }) => Promise<void>;
  onOpenNewCustomer: () => void;
  onOpenScanner: () => void;
  onNavigate: (tab: ActiveTab) => void;
}

export function QuickActionModal({
  open,
  customers,
  numeralFormat,
  materialRates,
  materialUnits,
  isClosed,
  onClose,
  onSubmitTransaction,
  onAddExpense,
  onOpenNewCustomer,
  onOpenScanner,
  onNavigate,
}: QuickActionModalProps) {
  const [mode, setMode] = useState<QuickMode>(isClosed ? 'expense' : 'payment');
  const [custQuery, setCustQuery] = useState('');
  const [selectedCustId, setSelectedCustId] = useState('');

  // Payment / Due fields
  const [payChannel, setPayChannel] = useState<'cash' | 'bank' | 'return' | 'discount'>('cash');
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');

  // Due Material fields
  const [material, setMaterial] = useState<string>(CONSTRUCTION_MATERIALS[0].id);
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<string>(CONSTRUCTION_MATERIALS[0].defaultUnit);
  const [unitPriceText, setUnitPriceText] = useState('');

  // Expense fields
  const [expCategory, setExpCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [expAmountText, setExpAmountText] = useState('');
  const [expNote, setExpNote] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDoneMsg(null);
    setCustQuery('');
    setAmountText('');
    setNote('');
    setQuantity('');
    setExpAmountText('');
    setExpNote('');
    const defaultMat = CONSTRUCTION_MATERIALS[0];
    setMaterial(defaultMat.id);
    setUnit(materialUnits?.[defaultMat.id] || defaultMat.defaultUnit);
    const defaultRate = materialRates?.[defaultMat.id];
    setUnitPriceText(defaultRate ? String(defaultRate) : '');
    if (isClosed) setMode('expense');
  }, [open, isClosed, materialRates, materialUnits]);

  const matchingCustomers = useMemo(() => {
    const q = custQuery.trim().toLowerCase();
    const qEn = toEnDigits(q);
    const base =
      mode === 'payment'
        ? customers.filter((c) => getRemainingBalance(c) > 0)
        : customers;
    if (!q) return base.slice(0, 8);
    return base
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          toEnDigits(c.mobile).includes(qEn) ||
          String(c.serialNo).includes(qEn) ||
          c.address.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [customers, custQuery, mode]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustId) ?? null,
    [customers, selectedCustId]
  );

  if (!open) return null;

  const handleMaterialPick = (nextMatId: string) => {
    setMaterial(nextMatId);
    const preset = CONSTRUCTION_MATERIALS.find((m) => m.id === nextMatId);
    setUnit(materialUnits?.[nextMatId] || preset?.defaultUnit || 'পিস');
    const rate = materialRates?.[nextMatId];
    setUnitPriceText(rate ? String(rate) : '');
    if (rate && quantity) {
      const q = Number(toEnDigits(quantity).replace(/[^\d.]/g, ''));
      if (Number.isFinite(q) && q > 0) {
        setAmountText(String(Math.round(q * rate)));
      }
    }
  };

  const handleQtyOrPriceChange = (nextQty: string, nextPrice: string) => {
    setQuantity(nextQty);
    setUnitPriceText(nextPrice);
    const q = Number(toEnDigits(nextQty).replace(/[^\d.]/g, ''));
    const p = Number(toEnDigits(nextPrice).replace(/[^\d.]/g, ''));
    if (Number.isFinite(q) && q > 0 && Number.isFinite(p) && p > 0) {
      setAmountText(String(Math.round(q * p)));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDoneMsg(null);

    if (mode === 'expense') {
      const amt = parseFlexibleNumber(expAmountText);
      if (amt <= 0) {
        setError('সঠিক খরচের পরিমাণ লিখুন।');
        return;
      }
      setSaving(true);
      try {
        await onAddExpense({
          category: expCategory,
          amount: amt,
          dateStr: getTodayDateLabel(numeralFormat),
          isoDate: getTodayIsoDate(),
          note: expNote.trim().slice(0, 200),
        });
        setDoneMsg(`খরচ ৳ ${formatAmount(amt, numeralFormat)} সেভ হয়েছে!`);
        setExpAmountText('');
        setExpNote('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'খরচ সেভ করা যায়নি।');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!selectedCustomer) {
      setError('প্রথমে একটি কাস্টমার সিলেক্ট করুন।');
      return;
    }
    const amt = parseFlexibleNumber(amountText);
    if (amt <= 0) {
      setError('সঠিক টাকার পরিমাণ লিখুন।');
      return;
    }

    setSaving(true);
    try {
      const includeMaterialDetails =
        mode === 'due' || (mode === 'payment' && payChannel === 'return' && quantity.trim() !== '');
      await onSubmitTransaction({
        customer: selectedCustomer,
        type: mode === 'payment' ? payChannel : 'due_added',
        amount: amt,
        dateStr: getTodayDateLabel(numeralFormat),
        note:
          note.trim() ||
          (mode === 'payment'
            ? payChannel === 'cash'
              ? 'দ্রুত নগদ জমা'
              : payChannel === 'bank'
              ? 'দ্রুত ব্যাংক/বিকাশ জমা'
              : payChannel === 'return'
              ? `মাল ফেরত (${material}${quantity.trim() ? ` ${quantity.trim()} ${unit}` : ''})`
              : 'ছাড় / মওকুফ'
            : `${material} বাকি`),
        ...(includeMaterialDetails
          ? {
              material,
              quantity: quantity.trim(),
              unit: unit.trim(),
              unitPrice: parseFlexibleNumber(unitPriceText) || undefined,
            }
          : {}),
      });
      setDoneMsg(
        `${selectedCustomer.name}-এর হিসাবে ৳ ${formatAmount(amt, numeralFormat)} ${
          mode === 'payment'
            ? payChannel === 'return'
              ? 'মাল ফেরত সমন্বয় হয়েছে!'
              : payChannel === 'discount'
              ? 'ছাড় সমন্বয় হয়েছে!'
              : 'জমা হয়েছে!'
            : 'বাকি যোগ হয়েছে!'
        }`
      );
      setAmountText('');
      setNote('');
      setQuantity('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লেনদেন সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-modal w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl overflow-hidden max-h-[92vh] flex flex-col animate-modal-rise">
        {/* Header */}
        <div className="pro-brand-gradient px-5 py-4 text-white flex items-center justify-between">
          <div>
            <h3 className="font-display-bn text-base sm:text-lg font-bold">দ্রুত এন্ট্রি (POS)</h3>
            <p className="text-[11px] text-white/80">২ ট্যাপে জমা, বাকি, খরচ বা মেমো লিখুন</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 rounded-full hover:bg-white/15 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-4 pt-3 pb-2 border-b border-slate-200/80 grid grid-cols-4 gap-1.5 text-[11px] sm:text-xs font-bold">
          <button
            type="button"
            disabled={isClosed}
            onClick={() => {
              setMode('payment');
              setError(null);
              setDoneMsg(null);
            }}
            className={`py-2 px-2 rounded-xl cursor-pointer transition-all disabled:opacity-40 ${
              mode === 'payment' ? 'glass-btn-crimson text-white' : 'glass-btn-frosted text-slate-700'
            }`}
          >
            জমা নিন
          </button>
          <button
            type="button"
            disabled={isClosed}
            onClick={() => {
              setMode('due');
              setError(null);
              setDoneMsg(null);
            }}
            className={`py-2 px-2 rounded-xl cursor-pointer transition-all disabled:opacity-40 ${
              mode === 'due' ? 'glass-btn-crimson text-white' : 'glass-btn-frosted text-slate-700'
            }`}
          >
            বাকি লিখুন
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('expense');
              setError(null);
              setDoneMsg(null);
            }}
            className={`py-2 px-2 rounded-xl cursor-pointer transition-all ${
              mode === 'expense' ? 'glass-btn-crimson text-white' : 'glass-btn-frosted text-slate-700'
            }`}
          >
            দোকান খরচ
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('shortcuts');
              setError(null);
              setDoneMsg(null);
            }}
            className={`py-2 px-2 rounded-xl cursor-pointer transition-all ${
              mode === 'shortcuts' ? 'glass-btn-crimson text-white' : 'glass-btn-frosted text-slate-700'
            }`}
          >
            অন্যান্য
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {error && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
              {error}
            </div>
          )}
          {doneMsg && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{doneMsg}</span>
            </div>
          )}

          {mode === 'shortcuts' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={isClosed}
                onClick={() => {
                  onClose();
                  onOpenNewCustomer();
                }}
                className="p-4 rounded-2xl glass-card hover:bg-slate-50/80 flex items-center gap-3 text-left cursor-pointer disabled:opacity-45"
              >
                <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-bold text-sm text-slate-900">নতুন কাস্টমার</p>
                  <p className="text-[11px] text-slate-500">হালখাতায় নতুন নাম যোগ</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate('cashmemo');
                }}
                className="p-4 rounded-2xl glass-card hover:bg-slate-50/80 flex items-center gap-3 text-left cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-bold text-sm text-slate-900">ক্যাশ মেমো / চালান</p>
                  <p className="text-[11px] text-slate-500">নগদ বিক্রি বা গাড়ি চালান</p>
                </div>
              </button>

              <button
                type="button"
                disabled={isClosed}
                onClick={() => {
                  onClose();
                  onOpenScanner();
                }}
                className="p-4 rounded-2xl glass-card hover:bg-slate-50/80 flex items-center gap-3 text-left cursor-pointer disabled:opacity-45"
              >
                <div className="w-10 h-10 rounded-xl bg-fuchsia-50 text-fuchsia-700 flex items-center justify-center shrink-0">
                  <Camera className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-bold text-sm text-slate-900">AI খাতা স্ক্যান</p>
                  <p className="text-[11px] text-slate-500">কাগজের খাতার ছবি থেকে আমদানি</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate('suppliers');
                }}
                className="p-4 rounded-2xl glass-card hover:bg-slate-50/80 flex items-center gap-3 text-left cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-bold text-sm text-slate-900">মহাজন পেমেন্ট</p>
                  <p className="text-[11px] text-slate-500">মহাজন/সাপ্লায়ার খাতায় যান</p>
                </div>
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'expense' ? (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      খরচের খাত
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {EXPENSE_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setExpCategory(cat)}
                          className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer transition-all ${
                            expCategory === cat
                              ? 'glass-btn-crimson text-white'
                              : 'glass-btn-frosted text-slate-700'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      খরচের পরিমাণ (৳)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={expAmountText}
                      onChange={(e) => setExpAmountText(e.target.value)}
                      placeholder="যেমন: ৫০০"
                      className="w-full px-3.5 py-2.5 text-sm font-bold glass-input rounded-2xl font-mono-num focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      বিবরণ (ঐচ্ছিক)
                    </label>
                    <input
                      type="text"
                      value={expNote}
                      onChange={(e) => setExpNote(e.target.value)}
                      placeholder="যেমন: লেবার খরচ বা গাড়ি ভাড়া"
                      className="w-full px-3.5 py-2.5 text-sm glass-input rounded-2xl focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full py-3 rounded-full glass-btn-crimson text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <TrendingDown className="w-4 h-4" />
                    <span>{saving ? 'সেভ হচ্ছে...' : 'খরচ সেভ করুন'}</span>
                  </button>
                </>
              ) : (
                <>
                  {/* Customer Picker */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-700">
                      কাস্টমার নির্বাচন করুন
                    </label>
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={custQuery}
                        onChange={(e) => setCustQuery(e.target.value)}
                        placeholder="নাম, মোবাইল বা নং দিয়ে খুঁজুন..."
                        className="w-full pl-10 pr-3 py-2 text-sm glass-input rounded-2xl focus:outline-none"
                      />
                    </div>
                    <div className="max-h-36 overflow-y-auto rounded-2xl border border-slate-200/80 divide-y divide-slate-200/70">
                      {matchingCustomers.length === 0 ? (
                        <p className="p-3 text-xs text-slate-500 text-center">
                          কোনো কাস্টমার পাওয়া যায়নি
                        </p>
                      ) : (
                        matchingCustomers.map((c) => {
                          const rem = getRemainingBalance(c);
                          const active = c.id === selectedCustId;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => setSelectedCustId(c.id)}
                              className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                                active ? 'accent-pill-active font-bold' : 'hover:bg-slate-50/80'
                              }`}
                            >
                              <span className="truncate">
                                #{formatNumberText(c.serialNo, numeralFormat)} {c.name}
                              </span>
                              <span className="font-mono-num text-rose-700 font-bold shrink-0">
                                বাকি ৳ {formatAmount(rem, numeralFormat)}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {mode === 'payment' && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPayChannel('cash')}
                        className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${
                          payChannel === 'cash'
                            ? 'bg-emerald-600 text-white'
                            : 'glass-btn-frosted text-slate-700'
                        }`}
                      >
                        নগদ জমা
                      </button>
                      <button
                        type="button"
                        onClick={() => setPayChannel('bank')}
                        className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${
                          payChannel === 'bank'
                            ? 'bg-sky-600 text-white'
                            : 'glass-btn-frosted text-slate-700'
                        }`}
                      >
                        ব্যাংক / বিকাশ
                      </button>
                      <button
                        type="button"
                        onClick={() => setPayChannel('return')}
                        className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${
                          payChannel === 'return'
                            ? 'bg-amber-600 text-white'
                            : 'glass-btn-frosted text-amber-800'
                        }`}
                      >
                        মাল ফেরত
                      </button>
                      <button
                        type="button"
                        onClick={() => setPayChannel('discount')}
                        className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${
                          payChannel === 'discount'
                            ? 'bg-purple-600 text-white'
                            : 'glass-btn-frosted text-purple-800'
                        }`}
                      >
                        ছাড় / মওকুফ
                      </button>
                    </div>
                  )}

                  {(mode === 'due' || (mode === 'payment' && payChannel === 'return')) && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <select
                        value={material}
                        onChange={(e) => handleMaterialPick(e.target.value)}
                        className="px-2.5 py-2 text-xs font-bold glass-input rounded-xl focus:outline-none"
                      >
                        {CONSTRUCTION_MATERIALS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={unit}
                        onChange={(e) => setUnit(e.target.value)}
                        aria-label="একক"
                        className="px-2.5 py-2 text-xs font-semibold glass-input rounded-xl focus:outline-none"
                      >
                        {getUnitOptionsForMaterial(material, unit).map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={quantity}
                        onChange={(e) => handleQtyOrPriceChange(e.target.value, unitPriceText)}
                        placeholder={`পরিমাণ (${unit})`}
                        className="px-2.5 py-2 text-xs glass-input rounded-xl font-mono-num focus:outline-none"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={unitPriceText}
                        onChange={(e) => handleQtyOrPriceChange(quantity, e.target.value)}
                        placeholder="দর (৳)"
                        className="px-2.5 py-2 text-xs glass-input rounded-xl font-mono-num focus:outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-slate-700">
                        টাকার পরিমাণ (৳)
                      </label>
                      {mode === 'payment' && selectedCustomer && getRemainingBalance(selectedCustomer) > 0 && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setAmountText(String(Math.round(getRemainingBalance(selectedCustomer) / 2)))
                            }
                            className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold text-slate-700 cursor-pointer"
                          >
                            ৫০%
                          </button>
                          <button
                            type="button"
                            onClick={() => setAmountText(String(getRemainingBalance(selectedCustomer)))}
                            className="px-2 py-0.5 rounded-full bg-emerald-50 text-[10px] font-bold text-emerald-700 cursor-pointer"
                          >
                            সম্পূর্ণ
                          </button>
                        </div>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={amountText}
                      onChange={(e) => setAmountText(e.target.value)}
                      placeholder="টাকার অঙ্ক লিখুন"
                      className="w-full px-3.5 py-2.5 text-sm font-bold glass-input rounded-2xl font-mono-num focus:outline-none"
                    />
                  </div>

                  <div>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="মন্তব্য / রসিদ বা গাড়ি নম্বর (ঐচ্ছিক)"
                      className="w-full px-3.5 py-2 text-xs glass-input rounded-2xl focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full py-3 rounded-full glass-btn-crimson text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" />
                    <span>
                      {saving
                        ? 'সেভ হচ্ছে...'
                        : mode === 'payment'
                        ? payChannel === 'return'
                          ? 'মাল ফেরত নিশ্চিত করুন'
                          : payChannel === 'discount'
                          ? 'ছাড় / মওকুফ নিশ্চিত করুন'
                          : 'জমা নিশ্চিত করুন'
                        : 'বাকি যোগ করুন'}
                    </span>
                  </button>
                </>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
