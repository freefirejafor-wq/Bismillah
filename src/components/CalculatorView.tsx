import React, { useMemo, useState } from 'react';
import {
  Calculator,
  FileText,
  Layers,
  MessageCircle,
  Plus,
  Printer,
  Ruler,
  Trash2,
} from 'lucide-react';
import { getUnitOptionsForMaterial } from '../constants/materials.ts';
import type {
  CashMemo,
  CashMemoItem,
  Customer,
  Quotation,
  ShopProfile,
} from '../types.ts';
import {
  formatAmount,
  formatNumberText,
  getNextSeqNo,
  getTodayDateLabel,
  getTodayIsoDate,
  parseFlexibleNumber,
  toEnDigits,
} from '../utils/bengali.ts';

const ROD_SIZES = [8, 10, 12, 16, 20, 22, 25] as const;

interface CalculatorViewProps {
  quotations: Quotation[];
  customers: Customer[];
  shop: ShopProfile;
  onAddQuotation: (quote: Omit<Quotation, 'id'>) => void;
  onDeleteQuotation: (quoteId: string) => void;
  onCreateCashMemo: (
    payload: Omit<CashMemo, 'id' | 'ownerId' | 'createdAt'>
  ) => Promise<CashMemo>;
}

function toNum(val: string): number {
  const n = Number(toEnDigits(val).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function CalculatorView({
  quotations,
  customers,
  shop,
  onAddQuotation,
  onDeleteQuotation,
  onCreateCashMemo,
}: CalculatorViewProps) {
  const fmt = shop.numeralFormat;
  const todayIso = getTodayIsoDate();

  const [calcTab, setCalcTab] = useState<'cft' | 'rod' | 'brick' | 'quote'>('cft');

  // 1. Sand / Stone CFT Calculator
  const [cftMaterial, setCftMaterial] = useState('বালু');
  const [cftLen, setCftLen] = useState('12');
  const [cftWid, setCftWid] = useState('7');
  const [cftHgt, setCftHgt] = useState('3.5');
  const [cftRate, setCftRate] = useState(String(shop.materialRates?.['বালু'] || 45));

  const cftResult = useMemo(() => {
    const vol = Math.round(toNum(cftLen) * toNum(cftWid) * toNum(cftHgt) * 100) / 100;
    const price = Math.round(vol * toNum(cftRate));
    return { vol, price };
  }, [cftLen, cftWid, cftHgt, cftRate]);

  // 2. Rod Weight & Cost Calculator (d^2 / 162.2 kg per meter -> / 3.28084 per foot)
  const [rodDia, setRodDia] = useState<number>(12);
  const [rodLenFt, setRodLenFt] = useState('39.5');
  const [rodPieces, setRodPieces] = useState('20');
  const [rodKgRate, setRodKgRate] = useState(String(shop.materialRates?.['রড'] || 95));

  const rodResult = useMemo(() => {
    const kgPerFoot = (rodDia * rodDia) / 162.2 / 3.28084;
    const totalKg = Math.round(kgPerFoot * toNum(rodLenFt) * toNum(rodPieces) * 100) / 100;
    const tons = Math.round((totalKg / 1000) * 1000) / 1000;
    const price = Math.round(totalKg * toNum(rodKgRate));
    return { totalKg, tons, price };
  }, [rodDia, rodLenFt, rodPieces, rodKgRate]);

  // 3. Brick Wall Estimator
  const [wallLen, setWallLen] = useState('10');
  const [wallHgt, setWallHgt] = useState('10');
  const [wallThickness, setWallThickness] = useState<'5' | '10'>('5');

  const wallResult = useMemo(() => {
    const areaSqFt = toNum(wallLen) * toNum(wallHgt);
    const thickFt = wallThickness === '5' ? 5 / 12 : 10 / 12;
    const wetCft = areaSqFt * thickFt;
    // Standard Bangladesh masonry rule of thumb: ~11.5 bricks/cft (5" wall ~5 bricks/sqft, 10" ~10 bricks/sqft)
    const bricks = Math.ceil(areaSqFt * (wallThickness === '5' ? 5 : 10));
    const cementBags = Math.max(1, Math.ceil((wetCft / 100) * 7.5));
    const sandCft = Math.ceil(wetCft * 0.35);
    const brickRate = shop.materialRates?.['ইট'] || 13;
    const cementRate = shop.materialRates?.['সিমেন্ট'] || 540;
    const sandRate = shop.materialRates?.['বালু'] || 45;
    const estCost = Math.round(bricks * brickRate + cementBags * cementRate + sandCft * sandRate);
    return { areaSqFt, bricks, cementBags, sandCft, estCost };
  }, [wallLen, wallHgt, wallThickness, shop.materialRates]);

  // 4. Quotation Builder State
  const [qCustomerName, setQCustomerName] = useState('');
  const [qCustomerMobile, setQCustomerMobile] = useState('');
  const [qCustomerAddress, setQCustomerAddress] = useState('');
  const [qValidDays, setQValidDays] = useState('7');
  const [qNote, setQNote] = useState('বাজার দরের সাথে সামঞ্জস্য রেখে ৭ দিন পর্যন্ত প্রযোজ্য।');
  const [qItems, setQItems] = useState<CashMemoItem[]>([
    { material: 'ইট', quantity: '1000', unit: 'পিস', rate: shop.materialRates?.['ইট'] || 13, amount: (shop.materialRates?.['ইট'] || 13) * 1000 },
  ]);
  const [printingQuote, setPrintingQuote] = useState<Quotation | null>(null);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [confirmDeleteQuoteId, setConfirmDeleteQuoteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const qTotal = useMemo(
    () => qItems.reduce((sum, item) => sum + item.amount, 0),
    [qItems]
  );

  const addItemToQuotation = (item: CashMemoItem) => {
    setQItems((prev) => [...prev, item]);
    setCalcTab('quote');
    setFeedback(`"${item.material}" দরপত্রে যোগ করা হয়েছে!`);
  };

  const handleSaveQuotation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qCustomerName.trim()) {
      setFeedback('দয়া করে কাস্টমারের নাম লিখুন।');
      return;
    }
    const validItems = qItems.filter((i) => i.material.trim() && i.amount > 0);
    if (validItems.length === 0) {
      setFeedback('কমপক্ষে একটি আইটেম যোগ করুন।');
      return;
    }
    const quoteNo = getNextSeqNo(quotations.map((q) => q.quoteNo), 'QT');
    onAddQuotation({
      quoteNo,
      customerName: qCustomerName.trim().slice(0, 120),
      customerMobile: qCustomerMobile.trim().slice(0, 30),
      customerAddress: qCustomerAddress.trim().slice(0, 160),
      dateStr: getTodayDateLabel(fmt),
      isoDate: todayIso,
      validDays: Math.max(1, parseFlexibleNumber(qValidDays) || 7),
      items: validItems,
      totalAmount: validItems.reduce((s, i) => s + i.amount, 0),
      note: qNote.trim().slice(0, 240),
    });
    setQCustomerName('');
    setQCustomerMobile('');
    setQCustomerAddress('');
    setFeedback(`দরপত্র (${quoteNo}) সেভ হয়েছে!`);
  };

  const handlePrintQuotation = (quote: Quotation) => {
    setPrintingQuote(quote);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const handleConvertToMemo = async (quote: Quotation) => {
    setConvertingId(quote.id);
    try {
      const created = await onCreateCashMemo({
        memoNo: `CM-${quote.quoteNo.replace('QT-', '')}`,
        docType: 'cash_memo',
        customerName: quote.customerName,
        customerMobile: quote.customerMobile,
        customerAddress: quote.customerAddress,
        dateStr: getTodayDateLabel(fmt),
        isoDate: todayIso,
        vehicleNo: '',
        driverName: '',
        driverMobile: '',
        paymentMethod: 'cash',
        items: quote.items,
        totalAmount: quote.totalAmount,
        paidAmount: quote.totalAmount,
        note: `দরপত্র #${quote.quoteNo} থেকে তৈরি`,
      });
      setFeedback(`দরপত্র থেকে ক্যাশ মেমো #${created.memoNo} তৈরি হয়েছে!`);
    } finally {
      setConvertingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <section className="no-print glass-panel rounded-[28px] overflow-hidden">
        <div className="pro-brand-gradient px-5 py-4 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center">
              <Calculator className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h2 className="font-display-bn text-base sm:text-lg font-bold">
                নির্মাণ ক্যালকুলেটর ও দরপত্র (Quotation)
              </h2>
              <p className="text-[11px] text-white/80">
                বালু-পাথর CFT, রডের ওজন, দেয়ালের ইট-সিমেন্ট হিসাব ও দরপত্র তৈরি
              </p>
            </div>
          </div>
        </div>

        <div className="p-3 bg-slate-50/85 flex flex-wrap items-center gap-1.5">
          {[
            { key: 'cft' as const, label: 'বালু/পাথর CFT', icon: Ruler },
            { key: 'rod' as const, label: 'রড ওজন হিসাব', icon: Layers },
            { key: 'brick' as const, label: 'ইট-সিমেন্ট এস্টিমেট', icon: Calculator },
            { key: 'quote' as const, label: `দরপত্র (${formatNumberText(quotations.length, fmt)})`, icon: FileText },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setCalcTab(t.key);
                  setFeedback(null);
                }}
                className={`px-3.5 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                  calcTab === t.key ? 'glass-btn-crimson text-white' : 'glass-btn-frosted text-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {feedback && (
        <div className="no-print px-4 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
          {feedback}
        </div>
      )}

      {calcTab === 'cft' && (
        <section className="no-print glass-card rounded-[28px] p-5 space-y-4">
          <h3 className="font-display-bn text-base font-bold text-slate-900">
            ট্রাক / ট্রলি বালু-পাথর CFT ক্যালকুলেটর
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">মালামাল</label>
              <select
                value={cftMaterial}
                onChange={(e) => setCftMaterial(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              >
                <option value="বালু">বালু</option>
                <option value="সিলেট বালু">সিলেট বালু</option>
                <option value="কনক্রিট">কনক্রিট / পাথর</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">দৈর্ঘ্য (ফুট)</label>
              <input
                type="text"
                inputMode="decimal"
                value={cftLen}
                onChange={(e) => setCftLen(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">প্রস্থ (ফুট)</label>
              <input
                type="text"
                inputMode="decimal"
                value={cftWid}
                onChange={(e) => setCftWid(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">উচ্চতা (ফুট)</label>
              <input
                type="text"
                inputMode="decimal"
                value={cftHgt}
                onChange={(e) => setCftHgt(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">দর / CFT (৳)</label>
              <input
                type="text"
                inputMode="decimal"
                value={cftRate}
                onChange={(e) => setCftRate(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl font-mono-num"
              />
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
            <div className="font-mono-num">
              <p className="text-xs text-slate-500">মোট আয়তন (সেফটি / CFT)</p>
              <p className="text-2xl font-extrabold text-slate-900">
                {formatNumberText(cftResult.vol, fmt)} CFT
              </p>
            </div>
            <div className="font-mono-num">
              <p className="text-xs text-slate-500">মোট আনুমানিক মূল্য</p>
              <p className="text-2xl font-extrabold text-[#B91C1C]">
                ৳ {formatAmount(cftResult.price, fmt)}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                addItemToQuotation({
                  material: cftMaterial,
                  quantity: String(cftResult.vol),
                  unit: 'ফুট/CFT',
                  rate: toNum(cftRate),
                  amount: cftResult.price,
                })
              }
              className="px-4 py-2.5 rounded-full glass-btn-crimson text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>দরপত্রে যোগ করুন</span>
            </button>
          </div>
        </section>
      )}

      {calcTab === 'rod' && (
        <section className="no-print glass-card rounded-[28px] p-5 space-y-4">
          <h3 className="font-display-bn text-base font-bold text-slate-900">
            রডের ওজন ও দাম ক্যালকুলেটর (d² / ১৬২.২ সূত্র)
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">রডের সাইজ (mm)</label>
              <select
                value={rodDia}
                onChange={(e) => setRodDia(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-bold glass-input rounded-xl font-mono-num"
              >
                {ROD_SIZES.map((d) => (
                  <option key={d} value={d}>
                    {formatNumberText(d, fmt)} mm
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">প্রতি পিস দৈর্ঘ্য (ফুট)</label>
              <input
                type="text"
                inputMode="decimal"
                value={rodLenFt}
                onChange={(e) => setRodLenFt(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">মোট পিস সংখ্যা</label>
              <input
                type="text"
                inputMode="decimal"
                value={rodPieces}
                onChange={(e) => setRodPieces(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">দর / কেজি (৳)</label>
              <input
                type="text"
                inputMode="decimal"
                value={rodKgRate}
                onChange={(e) => setRodKgRate(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl font-mono-num"
              />
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
            <div className="font-mono-num">
              <p className="text-xs text-slate-500">মোট ওজন</p>
              <p className="text-xl font-extrabold text-slate-900">
                {formatNumberText(rodResult.totalKg, fmt)} কেজি ({formatNumberText(rodResult.tons, fmt)} টন)
              </p>
            </div>
            <div className="font-mono-num">
              <p className="text-xs text-slate-500">মোট দাম</p>
              <p className="text-2xl font-extrabold text-[#B91C1C]">
                ৳ {formatAmount(rodResult.price, fmt)}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                addItemToQuotation({
                  material: `রড (${rodDia}mm)`,
                  quantity: String(Math.round(rodResult.totalKg)),
                  unit: 'কেজি',
                  rate: toNum(rodKgRate),
                  amount: rodResult.price,
                })
              }
              className="px-4 py-2.5 rounded-full glass-btn-crimson text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>দরপত্রে যোগ করুন</span>
            </button>
          </div>
        </section>
      )}

      {calcTab === 'brick' && (
        <section className="no-print glass-card rounded-[28px] p-5 space-y-4">
          <h3 className="font-display-bn text-base font-bold text-slate-900">
            দেয়ালের ইট, সিমেন্ট ও বালু এস্টিমেটর
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">দেয়ালের দৈর্ঘ্য (ফুট)</label>
              <input
                type="text"
                inputMode="decimal"
                value={wallLen}
                onChange={(e) => setWallLen(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">দেয়ালের উচ্চতা (ফুট)</label>
              <input
                type="text"
                inputMode="decimal"
                value={wallHgt}
                onChange={(e) => setWallHgt(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">দেয়ালের পুরুত্ব</label>
              <select
                value={wallThickness}
                onChange={(e) => setWallThickness(e.target.value as '5' | '10')}
                className="w-full px-3 py-2 text-sm font-bold glass-input rounded-xl"
              >
                <option value="5">৫ ইঞ্চি গাঁথুনি</option>
                <option value="10">১০ ইঞ্চি গাঁথুনি</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-num">
            <div className="p-3.5 rounded-2xl bg-rose-50/80 border border-rose-200">
              <p className="text-[11px] font-bold text-rose-800">প্রয়োজনীয় ইট</p>
              <p className="text-xl font-extrabold text-rose-900 mt-0.5">
                {formatAmount(wallResult.bricks, fmt)} পিস
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-200">
              <p className="text-[11px] font-bold text-emerald-800">সিমেন্ট (গাঁথুনি)</p>
              <p className="text-xl font-extrabold text-emerald-900 mt-0.5">
                {formatAmount(wallResult.cementBags, fmt)} বস্তা
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200">
              <p className="text-[11px] font-bold text-amber-800">বালু</p>
              <p className="text-xl font-extrabold text-amber-900 mt-0.5">
                {formatAmount(wallResult.sandCft, fmt)} CFT
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-100 border border-slate-200">
              <p className="text-[11px] font-bold text-slate-600">আনুমানিক খরচ</p>
              <p className="text-xl font-extrabold text-slate-900 mt-0.5">
                ৳ {formatAmount(wallResult.estCost, fmt)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              const bRate = shop.materialRates?.['ইট'] || 13;
              const cRate = shop.materialRates?.['সিমেন্ট'] || 540;
              const sRate = shop.materialRates?.['বালু'] || 45;
              setQItems((prev) => [
                ...prev,
                { material: 'ইট', quantity: String(wallResult.bricks), unit: 'পিস', rate: bRate, amount: wallResult.bricks * bRate },
                { material: 'সিমেন্ট', quantity: String(wallResult.cementBags), unit: 'বস্তা', rate: cRate, amount: wallResult.cementBags * cRate },
                { material: 'বালু', quantity: String(wallResult.sandCft), unit: 'ফুট', rate: sRate, amount: wallResult.sandCft * sRate },
              ]);
              setCalcTab('quote');
              setFeedback('দেয়ালের ইট, সিমেন্ট ও বালু দরপত্রে যোগ হয়েছে!');
            }}
            className="px-5 py-2.5 rounded-full glass-btn-crimson text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>সবগুলো দরপত্রে যোগ করুন</span>
          </button>
        </section>
      )}

      {calcTab === 'quote' && (
        <div className="no-print space-y-4">
          <form onSubmit={handleSaveQuotation} className="glass-card rounded-[28px] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display-bn text-base font-bold text-slate-900">
                নতুন দরপত্র / Quotation তৈরি করুন
              </h3>
              {customers.length > 0 && (
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const c = customers.find((x) => x.id === e.target.value);
                    if (!c) return;
                    setQCustomerName(c.name);
                    setQCustomerMobile(c.mobile);
                    setQCustomerAddress(c.address);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold glass-input rounded-xl max-w-[200px]"
                >
                  <option value="">কাস্টমার বাছুন</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                value={qCustomerName}
                onChange={(e) => setQCustomerName(e.target.value)}
                placeholder="ক্রেতা / কন্ট্রাক্টরের নাম *"
                required
                className="px-3.5 py-2 text-sm glass-input rounded-xl"
              />
              <input
                type="text"
                value={qCustomerMobile}
                onChange={(e) => setQCustomerMobile(e.target.value)}
                placeholder="মোবাইল"
                className="px-3.5 py-2 text-sm glass-input rounded-xl font-mono-num"
              />
              <input
                type="text"
                value={qCustomerAddress}
                onChange={(e) => setQCustomerAddress(e.target.value)}
                placeholder="প্রকল্প / ঠিকানা"
                className="px-3.5 py-2 text-sm glass-input rounded-xl"
              />
              <input
                type="text"
                inputMode="numeric"
                value={qValidDays}
                onChange={(e) => setQValidDays(e.target.value)}
                placeholder="মেয়াদ (দিন)"
                className="px-3.5 py-2 text-sm glass-input rounded-xl font-mono-num"
              />
            </div>

            <div className="space-y-2">
              {qItems.map((item, idx) => (
                <div key={idx} className="grid grid-cols-[1.4fr_0.8fr_0.8fr_0.9fr_1fr_auto] gap-1.5 items-center">
                  <input
                    type="text"
                    value={item.material}
                    onChange={(e) =>
                      setQItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, material: e.target.value } : x))
                      )
                    }
                    placeholder="মালামাল"
                    className="px-2.5 py-2 text-xs glass-input rounded-xl"
                  />
                  <input
                    type="text"
                    value={item.quantity}
                    onChange={(e) => {
                      const q = e.target.value;
                      setQItems((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { ...x, quantity: q, amount: Math.round(toNum(q) * x.rate) || x.amount }
                            : x
                        )
                      );
                    }}
                    placeholder="পরিমাণ"
                    className="px-2 py-2 text-xs glass-input rounded-xl font-mono-num"
                  />
                  <select
                    value={item.unit}
                    onChange={(e) =>
                      setQItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x))
                      )
                    }
                    aria-label="একক"
                    className="px-1.5 py-2 text-xs font-semibold glass-input rounded-xl focus:outline-none"
                  >
                    {getUnitOptionsForMaterial(item.material, item.unit).map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={item.rate || ''}
                    onChange={(e) => {
                      const r = toNum(e.target.value);
                      setQItems((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { ...x, rate: r, amount: Math.round(toNum(x.quantity) * r) || x.amount }
                            : x
                        )
                      );
                    }}
                    placeholder="দর"
                    className="px-2 py-2 text-xs glass-input rounded-xl font-mono-num"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    value={item.amount || ''}
                    onChange={(e) =>
                      setQItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, amount: parseFlexibleNumber(e.target.value) } : x
                        )
                      )
                    }
                    placeholder="মোট"
                    className="px-2 py-2 text-xs font-bold glass-input rounded-xl font-mono-num text-right"
                  />
                  <button
                    type="button"
                    onClick={() => setQItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-full cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setQItems((prev) => [
                    ...prev,
                    { material: '', quantity: '', unit: 'পিস', rate: 0, amount: 0 },
                  ])
                }
                className="px-3 py-1.5 rounded-full glass-btn-frosted text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>আইটেম যোগ করুন</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/80">
              <input
                type="text"
                value={qNote}
                onChange={(e) => setQNote(e.target.value)}
                placeholder="শর্তাবলি / নোট"
                className="flex-1 min-w-[200px] px-3 py-2 text-xs glass-input rounded-xl"
              />
              <span className="font-display-bn text-lg font-extrabold text-[#991B1B] font-mono-num">
                মোট দরপত্র: ৳ {formatAmount(qTotal, fmt)}
              </span>
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-full glass-btn-crimson text-white text-sm font-bold cursor-pointer"
            >
              দরপত্র সেভ করুন
            </button>
          </form>

          {/* Saved Quotations */}
          <section className="glass-card rounded-[28px] overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50/90 border-b border-slate-200/80">
              <h3 className="font-display-bn text-base font-bold text-slate-900">
                সংরক্ষিত দরপত্র ({formatNumberText(quotations.length, fmt)})
              </h3>
            </div>
            {quotations.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                এখনো কোনো দরপত্র তৈরি করা হয়নি।
              </div>
            ) : (
              <div className="divide-y divide-slate-200/75">
                {quotations.map((q) => {
                  const digits = toEnDigits(q.customerMobile).replace(/\D/g, '');
                  const phone = digits.startsWith('01') && digits.length === 11 ? `88${digits}` : digits;
                  const waText =
                    `আসসালামু আলাইকুম ${q.customerName},\n${shop.shopName} — দরপত্র (${q.quoteNo})\n` +
                    q.items
                      .map((i, idx) => `${idx + 1}. ${i.material} (${i.quantity} ${i.unit}) = ${formatAmount(i.amount, 'bn')}৳`)
                      .join('\n') +
                    `\nমোট আনুমানিক মূল্য: ${formatAmount(q.totalAmount, 'bn')} টাকা\n${q.note}`;
                  return (
                    <div key={q.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                            {q.quoteNo}
                          </span>
                          <span className="font-bold text-sm text-slate-900">{q.customerName}</span>
                        </div>
                        <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                          {q.dateStr} · {q.items.map((i) => i.material).join(', ')}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-sm text-[#991B1B] font-mono-num mr-1">
                          ৳ {formatAmount(q.totalAmount, fmt)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handlePrintQuotation(q)}
                          className="px-3 py-1.5 rounded-full glass-btn-frosted text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>প্রিন্ট/PDF</span>
                        </button>
                        <button
                          type="button"
                          disabled={convertingId === q.id}
                          onClick={() => void handleConvertToMemo(q)}
                          className="px-3 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          {convertingId === q.id ? '...' : 'মেমো বানান'}
                        </button>
                        {phone.length >= 10 && (
                          <a
                            href={`https://wa.me/${phone}?text=${encodeURIComponent(waText)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 rounded-full bg-green-50 text-green-700 border border-green-200"
                            title="WhatsApp-এ পাঠান"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {confirmDeleteQuoteId === q.id ? (
                          <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-full px-2 py-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteQuoteId(null);
                                onDeleteQuotation(q.id);
                              }}
                              className="px-2 py-0.5 text-[11px] font-bold text-white bg-[#B91C1C] rounded-full cursor-pointer"
                            >
                              মুছুন
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteQuoteId(null)}
                              className="px-1.5 py-0.5 text-[11px] font-bold text-slate-600 cursor-pointer"
                            >
                              না
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteQuoteId(q.id)}
                            className="p-2 rounded-full text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="মুছে ফেলুন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Hidden Printable Quotation Sheet */}
      {printingQuote && (
        <div className="hidden print-only print-sheet bg-white text-black p-6 space-y-4">
          <div className="border-b-2 border-red-800 pb-3 flex items-start justify-between">
            <div>
              <h1 className="text-2xl font-extrabold text-red-800">{shop.shopName}</h1>
              {shop.shopProprietor && <p className="text-xs font-bold">{shop.shopProprietor}</p>}
              <p className="text-xs">{shop.shopAddress}</p>
              <p className="text-xs font-mono-num">{shop.shopPhone}</p>
            </div>
            <div className="text-right">
              <span className="px-3 py-1 bg-red-800 text-white text-xs font-bold rounded">
                দরপত্র / QUOTATION
              </span>
              <p className="text-xs font-bold mt-2 font-mono-num">নং: {printingQuote.quoteNo}</p>
              <p className="text-xs font-mono-num">তারিখ: {printingQuote.dateStr}</p>
            </div>
          </div>

          <div className="text-sm">
            <p><strong>ক্রেতা:</strong> {printingQuote.customerName}</p>
            {printingQuote.customerMobile && <p><strong>মোবাইল:</strong> {printingQuote.customerMobile}</p>}
            {printingQuote.customerAddress && <p><strong>ঠিকানা:</strong> {printingQuote.customerAddress}</p>}
          </div>

          <table className="w-full border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-400 p-2 text-center">নং</th>
                <th className="border border-slate-400 p-2 text-left">বিবরণ</th>
                <th className="border border-slate-400 p-2 text-center">পরিমাণ</th>
                <th className="border border-slate-400 p-2 text-right">দর (৳)</th>
                <th className="border border-slate-400 p-2 text-right">মোট (৳)</th>
              </tr>
            </thead>
            <tbody>
              {printingQuote.items.map((item, idx) => (
                <tr key={idx}>
                  <td className="border border-slate-400 p-2 text-center font-mono-num">{formatNumberText(idx + 1, fmt)}</td>
                  <td className="border border-slate-400 p-2 font-bold">{item.material}</td>
                  <td className="border border-slate-400 p-2 text-center font-mono-num">
                    {item.quantity} {item.unit}
                  </td>
                  <td className="border border-slate-400 p-2 text-right font-mono-num">
                    {item.rate > 0 ? formatAmount(item.rate, fmt) : '—'}
                  </td>
                  <td className="border border-slate-400 p-2 text-right font-bold font-mono-num">
                    {formatAmount(item.amount, fmt)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 font-bold">
                <td colSpan={4} className="border border-slate-400 p-2 text-right">সর্বমোট আনুমানিক মূল্য:</td>
                <td className="border border-slate-400 p-2 text-right font-mono-num">
                  ৳ {formatAmount(printingQuote.totalAmount, fmt)}
                </td>
              </tr>
            </tfoot>
          </table>

          {printingQuote.note && (
            <p className="text-xs text-slate-700"><strong>শর্তাবলি:</strong> {printingQuote.note}</p>
          )}
        </div>
      )}
    </div>
  );
}
