import React, { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, Building2, CalendarClock, Hash, MapPin, Phone, StickyNote, User } from 'lucide-react';
import type { Customer, NumeralFormat } from '../types.ts';
import {
  getAvatarTone,
  getBengaliInitial,
  parseFlexibleNumber,
  toBnDigits,
} from '../utils/bengali.ts';

interface CustomerModalProps {
  open: boolean;
  customer: Customer | null;
  nextSerialNo: number;
  numeralFormat: NumeralFormat;
  onClose: () => void;
  onSave: (data: {
    serialNo: number;
    pageNo: string;
    name: string;
    address: string;
    mobile: string;
    siteName?: string;
    totalDue: number;
    cashPaid: number;
    bankPaid: number;
    notes: string;
    promiseDate?: string;
  }) => Promise<void>;
}

export function CustomerModal({
  open,
  customer,
  nextSerialNo,
  numeralFormat,
  onClose,
  onSave,
}: CustomerModalProps) {
  const [serialNo, setSerialNo] = useState('');
  const [pageNo, setPageNo] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [mobile, setMobile] = useState('');
  const [siteName, setSiteName] = useState('');
  const [totalDue, setTotalDue] = useState('');
  const [cashPaid, setCashPaid] = useState('');
  const [bankPaid, setBankPaid] = useState('');
  const [notes, setNotes] = useState('');
  const [promiseDate, setPromiseDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (customer) {
      setSerialNo(String(customer.serialNo));
      setPageNo(customer.pageNo);
      setName(customer.name);
      setAddress(customer.address);
      setMobile(customer.mobile);
      setSiteName(customer.siteName ?? '');
      setTotalDue(String(customer.totalDue));
      setCashPaid(String(customer.cashPaid));
      setBankPaid(String(customer.bankPaid));
      setNotes(customer.notes);
      setPromiseDate(customer.promiseDate ?? '');
    } else {
      setSerialNo(String(nextSerialNo));
      setPageNo('');
      setName('');
      setAddress('');
      setMobile('');
      setSiteName('');
      setTotalDue('');
      setCashPaid('0');
      setBankPaid('0');
      setNotes('');
      setPromiseDate('');
    }
  }, [open, customer, nextSerialNo]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('কাস্টমারের নাম অবশ্যই লিখতে হবে।');
      return;
    }
    const parsedSerial = Math.max(1, Math.round(parseFlexibleNumber(serialNo) || nextSerialNo));
    const parsedDue = parseFlexibleNumber(totalDue);
    const parsedCash = parseFlexibleNumber(cashPaid);
    const parsedBank = parseFlexibleNumber(bankPaid);

    setSaving(true);
    setError(null);
    try {
      await onSave({
        serialNo: parsedSerial,
        pageNo: pageNo.trim().slice(0, 30),
        name: cleanName.slice(0, 120),
        address: address.trim().slice(0, 120),
        mobile: mobile.trim().slice(0, 30),
        siteName: siteName.trim().slice(0, 80),
        totalDue: parsedDue,
        cashPaid: parsedCash,
        bankPaid: parsedBank,
        notes: notes.trim().slice(0, 300),
        promiseDate: promiseDate.trim().slice(0, 20),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const previewInitial = getBengaliInitial(name || 'নতুন');
  const previewTone = getAvatarTone(name || 'নতুন');

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-modal rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[94vh] flex flex-col overflow-hidden animate-modal-rise">
        {/* Top Glass Header */}
        <div className="flex items-center gap-3 px-5 py-4 bg-white/95 border-b border-slate-200/80 shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 -ml-1 text-slate-600 hover:text-slate-900 rounded-full hover:bg-slate-100 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h2 className="font-display-bn text-lg font-bold text-slate-900">
            {customer ? 'কাস্টমারের তথ্য সংশোধন' : 'নতুন কাস্টমার যোগ'}
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
          {/* Live Avatar + Serial/Page Badge Row */}
          <div className="flex items-center gap-4 pb-1">
            <div
              className={`w-14 h-14 rounded-full flex items-center justify-center text-xl font-bold shrink-0 ${previewTone}`}
            >
              {previewInitial}
            </div>
            <div className="grid grid-cols-2 gap-2.5 flex-1">
              <div className="flex items-center gap-2 px-3 py-2 glass-input rounded-xl focus-within:border-[var(--accent-600)]">
                <Hash className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={serialNo}
                  onChange={(e) => setSerialNo(e.target.value)}
                  placeholder={`নং ${numeralFormat === 'bn' ? toBnDigits(nextSerialNo) : nextSerialNo}`}
                  className="w-full text-sm font-semibold text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none font-mono-num"
                />
              </div>
              <div className="flex items-center gap-2 px-3 py-2 glass-input rounded-xl focus-within:border-[var(--accent-600)]">
                <BookOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={pageNo}
                  onChange={(e) => setPageNo(e.target.value)}
                  placeholder="পৃষ্ঠা নং"
                  maxLength={30}
                  className="w-full text-sm font-semibold text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
                />
              </div>
            </div>
          </div>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold accent-text">
              {error}
            </div>
          )}

          {/* Icon-prefixed Glass Inputs */}
          <div className="flex items-center gap-3 px-4 py-3 glass-input rounded-2xl focus-within:border-[var(--accent-600)]">
            <User className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="কাস্টমারের নাম *"
              maxLength={120}
              required
              className="w-full text-sm sm:text-base text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3 px-4 py-3 glass-input rounded-2xl focus-within:border-[var(--accent-600)]">
            <Phone className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="মোবাইল নম্বর (যেমন: 017XXXXXXXX)"
              maxLength={30}
              className="w-full text-sm sm:text-base text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none font-mono-num"
            />
          </div>

          <div className="flex items-center gap-3 px-4 py-3 glass-input rounded-2xl focus-within:border-[var(--accent-600)]">
            <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="ঠিকানা / পাড়া / গ্রাম (যেমন: শিকারপুর)"
              maxLength={120}
              className="w-full text-sm sm:text-base text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3 px-4 py-3 glass-input rounded-2xl focus-within:border-[var(--accent-600)]">
            <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              placeholder="প্রজেক্ট / সাইট / রাজমিস্ত্রির নাম (ঐচ্ছিক)"
              maxLength={80}
              className="w-full text-sm sm:text-base text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
            />
          </div>

          {/* Financial Opening Amounts */}
          {customer && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-[11px] text-amber-900 leading-relaxed">
              <strong className="text-amber-950">টিপস:</strong> নতুন মাল বাকি বা নতুন জমা আগের টাকার সাথে অটো যোগ করতে কাস্টমারের কার্ডে ঢুকে{' '}
              <strong className="accent-text">+ নতুন বাকি</strong> বা <strong className="text-emerald-800">+ টাকা জমা</strong> ঘর ব্যবহার করুন। এখানে শুধু মোবাইল নম্বর যোগ বা ভুল সংশোধন করুন।
            </div>
          )}
          <div className="grid grid-cols-3 gap-2.5 pt-1">
            <div>
              <label className="block text-[11px] font-bold accent-text mb-1">
                মোট পাওনা (৳)
              </label>
              <input
                type="text"
                value={totalDue}
                onChange={(e) => setTotalDue(e.target.value)}
                placeholder="০"
                className="w-full px-3 py-2.5 text-sm font-bold glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)] font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-emerald-700 mb-1">
                নগদ জমা (৳)
              </label>
              <input
                type="text"
                value={cashPaid}
                onChange={(e) => setCashPaid(e.target.value)}
                placeholder="০"
                className="w-full px-3 py-2.5 text-sm font-bold glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-sky-700 mb-1">
                ব্যাংক/বিকাশ (৳)
              </label>
              <input
                type="text"
                value={bankPaid}
                onChange={(e) => setBankPaid(e.target.value)}
                placeholder="০"
                className="w-full px-3 py-2.5 text-sm font-bold glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-sky-600 font-mono-num"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 px-4 py-3 glass-input rounded-2xl focus-within:border-[var(--accent-600)]">
            <StickyNote className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="নোট / মন্তব্য (ঐচ্ছিক)"
              maxLength={300}
              className="w-full text-sm text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-slate-600 pl-1">
              তাগাদার / টাকা দেওয়ার সম্ভাব্য তারিখ (ঐচ্ছিক)
            </label>
            <div className="flex items-center gap-3 px-4 py-2.5 glass-input rounded-2xl focus-within:border-[var(--accent-600)]">
              <CalendarClock className="w-4 h-4 accent-text shrink-0" />
              <input
                type="date"
                value={promiseDate}
                onChange={(e) => setPromiseDate(e.target.value)}
                className="w-full text-sm font-semibold text-slate-900 bg-transparent focus:outline-none font-mono-num"
              />
              {promiseDate && (
                <button
                  type="button"
                  onClick={() => setPromiseDate('')}
                  className="text-[11px] font-bold text-slate-500 hover:accent-text cursor-pointer shrink-0"
                >
                  মুছুন
                </button>
              )}
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="w-full py-3.5 text-sm sm:text-base font-bold text-white glass-btn-crimson disabled:opacity-45 rounded-full transition-all cursor-pointer"
            >
              {saving ? 'সংরক্ষণ হচ্ছে...' : 'নিশ্চিত করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
