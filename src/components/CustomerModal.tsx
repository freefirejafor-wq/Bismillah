import React, { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, Hash, MapPin, Phone, StickyNote, User } from 'lucide-react';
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
    totalDue: number;
    cashPaid: number;
    bankPaid: number;
    notes: string;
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
  const [totalDue, setTotalDue] = useState('');
  const [cashPaid, setCashPaid] = useState('');
  const [bankPaid, setBankPaid] = useState('');
  const [notes, setNotes] = useState('');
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
      setTotalDue(String(customer.totalDue));
      setCashPaid(String(customer.cashPaid));
      setBankPaid(String(customer.bankPaid));
      setNotes(customer.notes);
    } else {
      setSerialNo(String(nextSerialNo));
      setPageNo('');
      setName('');
      setAddress('');
      setMobile('');
      setTotalDue('');
      setCashPaid('0');
      setBankPaid('0');
      setNotes('');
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
    const parsedSerial = Math.max(1, parseFlexibleNumber(serialNo) || nextSerialNo);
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
        totalDue: parsedDue,
        cashPaid: parsedCash,
        bankPaid: parsedBank,
        notes: notes.trim().slice(0, 300),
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
      className="fixed inset-0 z-50 bg-zinc-950/55 flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-zinc-200 rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[94vh] flex flex-col overflow-hidden">
        {/* Clean TallyKhata-style Top Header (Screenshot 2) */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-zinc-200 shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 -ml-1 text-zinc-700 hover:text-zinc-950 rounded-full hover:bg-zinc-100 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h2 className="text-lg font-bold text-zinc-900">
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
              <div className="flex items-center gap-2 px-3 py-2 border border-zinc-300 rounded-xl bg-white focus-within:border-[#B91C1C]">
                <Hash className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <input
                  type="text"
                  value={serialNo}
                  onChange={(e) => setSerialNo(e.target.value)}
                  placeholder={`নং ${numeralFormat === 'bn' ? toBnDigits(nextSerialNo) : nextSerialNo}`}
                  className="w-full text-sm font-semibold text-zinc-900 placeholder:text-zinc-400 focus:outline-none font-mono-num"
                />
              </div>
              <div className="flex items-center gap-2 px-3 py-2 border border-zinc-300 rounded-xl bg-white focus-within:border-[#B91C1C]">
                <BookOpen className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <input
                  type="text"
                  value={pageNo}
                  onChange={(e) => setPageNo(e.target.value)}
                  placeholder="পৃষ্ঠা নং"
                  maxLength={30}
                  className="w-full text-sm font-semibold text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          {/* Icon-prefixed Outlined Inputs (Screenshot 2) */}
          <div className="flex items-center gap-3 px-4 py-3 border border-zinc-300 rounded-2xl focus-within:border-[#B91C1C] focus-within:ring-1 focus-within:ring-[#B91C1C] bg-white">
            <User className="w-4 h-4 text-zinc-500 shrink-0" />
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="কাস্টমারের নাম *"
              maxLength={120}
              required
              className="w-full text-sm sm:text-base text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3 px-4 py-3 border border-zinc-300 rounded-2xl focus-within:border-[#B91C1C] focus-within:ring-1 focus-within:ring-[#B91C1C] bg-white">
            <Phone className="w-4 h-4 text-zinc-500 shrink-0" />
            <input
              type="text"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="মোবাইল নম্বর (যেমন: 017XXXXXXXX)"
              maxLength={30}
              className="w-full text-sm sm:text-base text-zinc-900 placeholder:text-zinc-400 focus:outline-none font-mono-num"
            />
          </div>

          <div className="flex items-center gap-3 px-4 py-3 border border-zinc-300 rounded-2xl focus-within:border-[#B91C1C] focus-within:ring-1 focus-within:ring-[#B91C1C] bg-white">
            <MapPin className="w-4 h-4 text-zinc-500 shrink-0" />
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="ঠিকানা / পাড়া / গ্রাম (যেমন: শিকারপুর)"
              maxLength={120}
              className="w-full text-sm sm:text-base text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
            />
          </div>

          {/* Financial Opening Amounts */}
          {customer && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-[11px] text-amber-900 leading-relaxed">
              <strong>টিপস:</strong> নতুন মাল বাকি বা নতুন জমা আগের টাকার সাথে অটো যোগ করতে কাস্টমারের কার্ডে ঢুকে{' '}
              <strong>+ নতুন বাকি</strong> বা <strong>+ টাকা জমা</strong> ঘর ব্যবহার করুন। এখানে শুধু মোবাইল নম্বর যোগ বা ভুল সংশোধন করুন।
            </div>
          )}
          <div className="grid grid-cols-3 gap-2.5 pt-1">
            <div>
              <label className="block text-[11px] font-bold text-[#B91C1C] mb-1">
                মোট পাওনা (৳)
              </label>
              <input
                type="text"
                value={totalDue}
                onChange={(e) => setTotalDue(e.target.value)}
                placeholder="০"
                className="w-full px-3 py-2.5 text-sm font-bold border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#B91C1C] font-mono-num"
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
                className="w-full px-3 py-2.5 text-sm font-bold border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600 font-mono-num"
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
                className="w-full px-3 py-2.5 text-sm font-bold border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600 font-mono-num"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 px-4 py-3 border border-zinc-300 rounded-2xl focus-within:border-[#B91C1C] bg-white">
            <StickyNote className="w-4 h-4 text-zinc-500 shrink-0" />
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="নোট / মন্তব্য (ঐচ্ছিক)"
              maxLength={300}
              className="w-full text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="w-full py-3.5 text-sm sm:text-base font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-45 rounded-full transition-colors cursor-pointer"
            >
              {saving ? 'সংরক্ষণ হচ্ছে...' : 'নিশ্চিত করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
