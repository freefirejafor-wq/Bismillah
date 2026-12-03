import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Minus,
  PackagePlus,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CEMENT_BRAND_PRESETS,
  CONSTRUCTION_MATERIALS,
  ROD_BRAND_PRESETS,
  buildBrandStockName,
  matchesStockCategory,
} from '../constants/materials.ts';
import type { ShopProfile, StockItem } from '../types.ts';
import { formatAmount, formatNumberText, toEnDigits } from '../utils/bengali.ts';

interface StockViewProps {
  stockItems: StockItem[];
  shop: ShopProfile;
  stockCosts?: Record<string, number>;
  stockSellRates?: Record<string, number>;
  onSaveStockCost?: (materialId: string, cost: number) => void;
  onSaveStockSellRate?: (materialId: string, rate: number) => void;
  onUpsertStockItem: (payload: {
    id?: string;
    materialId: string;
    label: string;
    unit: string;
    quantity: number;
    minThreshold: number;
  }) => Promise<void>;
  onAdjustStock: (item: StockItem, delta: number) => Promise<void>;
  onDeleteStockItem: (item: StockItem) => Promise<void>;
  onInitDefaultStock: () => Promise<void>;
}

type StockFilterMode = 'all' | 'cement' | 'other' | 'low';

function parseDecimal(val: string): number {
  const cleaned = toEnDigits(val).replace(/[^\d.]/g, '');
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : 0;
}

export function StockView({
  stockItems,
  shop,
  stockCosts = {},
  stockSellRates = {},
  onSaveStockCost,
  onSaveStockSellRate,
  onUpsertStockItem,
  onAdjustStock,
  onDeleteStockItem,
  onInitDefaultStock,
}: StockViewProps) {
  const fmt = shop.numeralFormat;

  const [filterMode, setFilterMode] = useState<StockFilterMode>('all');
  const [addingOpen, setAddingOpen] = useState(false);
  const [materialId, setMaterialId] = useState<string>('সিমেন্ট');
  const [brandName, setBrandName] = useState('');
  const [customLabel, setCustomLabel] = useState('');
  const [unit, setUnit] = useState<string>('বস্তা');
  const [qtyText, setQtyText] = useState('');
  const [buyRateText, setBuyRateText] = useState('');
  const [sellRateText, setSellRateText] = useState('');
  const [minText, setMinText] = useState('25');
  const [saving, setSaving] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [adjustingId, setAdjustingId] = useState<string | null>(null);
  const [adjustMode, setAdjustMode] = useState<'add' | 'sub'>('add');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [editingMinId, setEditingMinId] = useState<string | null>(null);
  const [editingMinVal, setEditingMinVal] = useState('');
  const [editingCostId, setEditingCostId] = useState<string | null>(null);
  const [editingCostVal, setEditingCostVal] = useState('');
  const [editingSellId, setEditingSellId] = useState<string | null>(null);
  const [editingSellVal, setEditingSellVal] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const getEffectiveSellRate = (item: StockItem): number => {
    return (
      stockSellRates[item.materialId] ||
      stockSellRates[item.label] ||
      shop.materialRates?.[item.materialId] ||
      (matchesStockCategory(item, 'সিমেন্ট') ? shop.materialRates?.['সিমেন্ট'] || 0 : 0)
    );
  };

  const lowStockItems = useMemo(
    () => stockItems.filter((item) => item.quantity <= item.minThreshold),
    [stockItems]
  );

  const cementStockItems = useMemo(
    () => stockItems.filter((item) => matchesStockCategory(item, 'সিমেন্ট')),
    [stockItems]
  );

  const totalCementBags = useMemo(
    () => cementStockItems.reduce((sum, item) => sum + item.quantity, 0),
    [cementStockItems]
  );

  const filteredStockItems = useMemo(() => {
    if (filterMode === 'cement') return cementStockItems;
    if (filterMode === 'other') {
      return stockItems.filter((item) => !matchesStockCategory(item, 'সিমেন্ট'));
    }
    if (filterMode === 'low') return lowStockItems;
    return stockItems;
  }, [stockItems, cementStockItems, lowStockItems, filterMode]);

  const stockValuation = useMemo(() => {
    let sellTotal = 0;
    let buyTotal = 0;
    stockItems.forEach((item) => {
      const sellRate = getEffectiveSellRate(item);
      const buyRate = stockCosts[item.materialId] || 0;
      sellTotal += Math.round(item.quantity * sellRate);
      buyTotal += Math.round(item.quantity * buyRate);
    });
    return { sellTotal, buyTotal, estProfit: Math.max(0, sellTotal - buyTotal) };
  }, [stockItems, shop.materialRates, stockCosts, stockSellRates]);

  const handleMaterialChange = (nextMatId: string) => {
    setMaterialId(nextMatId);
    setBrandName('');
    const preset = CONSTRUCTION_MATERIALS.find((m) => m.id === nextMatId);
    if (preset) {
      setUnit(preset.defaultUnit);
    }
    setMinText(nextMatId === 'সিমেন্ট' ? '25' : nextMatId === 'রড' ? '200' : '10');
  };

  const handleOpenCementBrandForm = (presetBrand?: string) => {
    setMaterialId('সিমেন্ট');
    setUnit('বস্তা');
    setMinText('25');
    if (presetBrand) {
      setBrandName(presetBrand);
    }
    setAddingOpen(true);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let finalLabel = '';
    if (materialId === 'অন্যান্য') {
      finalLabel = customLabel.trim() || 'অন্যান্য মালামাল';
    } else if (brandName.trim()) {
      finalLabel = buildBrandStockName(materialId, brandName);
    } else {
      finalLabel = materialId;
    }

    if (!finalLabel) {
      setError('মালামালের নাম বা কোম্পানির নাম লিখুন।');
      return;
    }

    const matKey = finalLabel.slice(0, 40);
    const quantity = parseDecimal(qtyText);
    const minThreshold = parseDecimal(minText);
    const buyRate = parseDecimal(buyRateText);
    const sellRate = parseDecimal(sellRateText);

    setSaving(true);
    setError(null);
    try {
      await onUpsertStockItem({
        materialId: matKey,
        label: finalLabel.slice(0, 60),
        unit: (unit.trim() || 'পিস').slice(0, 20),
        quantity,
        minThreshold,
      });
      if (buyRate > 0 && onSaveStockCost) {
        onSaveStockCost(matKey, buyRate);
      }
      if (sellRate > 0 && onSaveStockSellRate) {
        onSaveStockSellRate(matKey, sellRate);
      }
      setQtyText('');
      setBrandName('');
      setCustomLabel('');
      setBuyRateText('');
      setSellRateText('');
      setAddingOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'স্টক সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAdjustSubmit = async (item: StockItem) => {
    const val = parseDecimal(adjustAmount);
    if (val <= 0) return;
    setSaving(true);
    try {
      await onAdjustStock(item, adjustMode === 'add' ? val : -val);
      setAdjustingId(null);
      setAdjustAmount('');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMinThreshold = async (item: StockItem) => {
    const nextMin = parseDecimal(editingMinVal);
    setSaving(true);
    try {
      await onUpsertStockItem({
        id: item.id,
        materialId: item.materialId,
        label: item.label,
        unit: item.unit,
        quantity: item.quantity,
        minThreshold: nextMin,
      });
      setEditingMinId(null);
      setEditingMinVal('');
    } finally {
      setSaving(false);
    }
  };

  const handleInitDefaults = async () => {
    setInitializing(true);
    try {
      await onInitDefaultStock();
    } finally {
      setInitializing(false);
    }
  };

  const selectedPreset = CONSTRUCTION_MATERIALS.find((m) => m.id === materialId);
  const brandSuggestions =
    materialId === 'সিমেন্ট'
      ? CEMENT_BRAND_PRESETS
      : materialId === 'রড'
      ? ROD_BRAND_PRESETS
      : [];

  return (
    <div className="space-y-4">
      {/* Top Summary Banner */}
      <section className="glass-panel rounded-[28px] overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 py-4 px-3 text-center">
          <div className="px-2 py-1.5">
            <p className="font-display-bn text-xl sm:text-2xl font-extrabold text-slate-900 font-mono-num">
              {formatNumberText(stockItems.length, fmt)} টি
            </p>
            <p className="mt-0.5 text-[11px] sm:text-xs font-semibold text-slate-600">
              মোট স্টক আইটেম
            </p>
          </div>
          <div className="px-2 py-1.5">
            <p className="font-display-bn text-xl sm:text-2xl font-extrabold text-sky-800 font-mono-num">
              {formatNumberText(totalCementBags, fmt)} বস্তা
            </p>
            <p className="mt-0.5 text-[11px] sm:text-xs font-semibold text-slate-600">
              মোট সিমেন্ট ({formatNumberText(cementStockItems.length, fmt)} কোম্পানি)
            </p>
          </div>
          <div className="px-2 py-1.5">
            <p
              className={`font-display-bn text-xl sm:text-2xl font-extrabold font-mono-num ${
                lowStockItems.length > 0 ? 'text-[#B91C1C]' : 'text-emerald-700'
              }`}
            >
              {formatNumberText(lowStockItems.length, fmt)} টি
            </p>
            <p className="mt-0.5 text-[11px] sm:text-xs font-semibold text-slate-600">
              লো-স্টক সতর্কতা
            </p>
          </div>
          <div className="px-2 py-1.5">
            <p className="font-display-bn text-xl sm:text-2xl font-extrabold text-emerald-700 font-mono-num">
              ৳ {formatAmount(stockValuation.sellTotal || stockValuation.buyTotal, fmt)}
            </p>
            <p className="mt-0.5 text-[11px] sm:text-xs font-semibold text-slate-600">
              {stockValuation.sellTotal > 0 ? 'মোট বিক্রয় মূল্য' : 'গোডাউন কেনা মূল্য'}
            </p>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3 bg-slate-50/85 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-emerald-800 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              বাকি খাতা বা ক্যাশ মেমোতে কোম্পানি বেছে বিক্রি করলে গোডাউন থেকে স্টক অটো কমে যাবে।
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {stockItems.length === 0 && (
              <button
                type="button"
                disabled={initializing}
                onClick={handleInitDefaults}
                className="px-3.5 py-2 text-xs font-bold text-[#991B1B] glass-btn-frosted rounded-full inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{initializing ? 'সেটআপ হচ্ছে...' : 'ডিফল্ট মালামাল সেটআপ'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleOpenCementBrandForm()}
              className="px-4 py-2 text-xs sm:text-sm font-bold text-white glass-btn-crimson rounded-full inline-flex items-center gap-1.5 cursor-pointer"
            >
              <PackagePlus className="w-4 h-4" />
              <span>নতুন কোম্পানি / মাল যোগ</span>
            </button>
          </div>
        </div>
      </section>

      {/* Filter Pills */}
      {stockItems.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 glass-card rounded-full text-xs font-bold">
            {(
              [
                { id: 'all', label: `সব (${formatNumberText(stockItems.length, fmt)})` },
                { id: 'cement', label: `সিমেন্ট ব্র্যান্ড (${formatNumberText(cementStockItems.length, fmt)})` },
                { id: 'other', label: 'ইট / বালু / রড' },
                { id: 'low', label: `কম স্টক (${formatNumberText(lowStockItems.length, fmt)})` },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilterMode(pill.id)}
                className={`px-3.5 py-1.5 rounded-full cursor-pointer transition-all ${
                  filterMode === pill.id
                    ? 'accent-pill-active shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Low Stock Alert Strip */}
      {lowStockItems.length > 0 && (
        <section className="rounded-3xl bg-rose-50/90 border border-rose-200 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs sm:text-sm font-bold text-[#991B1B]">
                স্টক ফুরিয়ে আসছে ({formatNumberText(lowStockItems.length, fmt)}টি আইটেম)
              </p>
              <p className="text-xs text-rose-900/80 mt-0.5">
                {lowStockItems
                  .map((i) => `${i.label} (${formatNumberText(i.quantity, fmt)} ${i.unit})`)
                  .join(' · ')}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Add New Stock Item / Cement Brand Form */}
      {addingOpen && (
        <form
          onSubmit={handleAddSubmit}
          className="glass-card rounded-3xl p-5 space-y-4 border border-rose-200/80"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display-bn text-base font-bold text-slate-900">
                গোডাউনে নতুন কোম্পানি বা মালামাল যোগ
              </h3>
              <p className="text-[11px] text-slate-500">
                যেকোনো কোম্পানির সিমেন্ট (যেমন শাহ, বসুন্ধরা, ফ্রেশ) আলাদা স্টক ও দরে রাখুন
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAddingOpen(false)}
              className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              বন্ধ করুন
            </button>
          </div>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold text-[#991B1B]">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">মালামালের ধরন</label>
              <select
                value={materialId}
                onChange={(e) => handleMaterialChange(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-semibold glass-input rounded-xl focus:outline-none focus:border-[#B91C1C]"
              >
                {CONSTRUCTION_MATERIALS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            {materialId === 'অন্যান্য' ? (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  মালামালের নাম *
                </label>
                <input
                  type="text"
                  value={customLabel}
                  onChange={(e) => setCustomLabel(e.target.value)}
                  placeholder="যেমন: পাথর, টিন, পাইপ"
                  maxLength={40}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[#B91C1C]"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  কোম্পানি / ব্র্যান্ডের নাম {materialId === 'সিমেন্ট' ? '(যেমন: শাহ, ফ্রেশ)' : '(ঐচ্ছিক)'}
                </label>
                <input
                  type="text"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder={
                    materialId === 'সিমেন্ট'
                      ? 'যেমন: শাহ সিমেন্ট / বসুন্ধরা'
                      : materialId === 'রড'
                      ? 'যেমন: বিএসআরএম / একেএস'
                      : 'ফাঁকা রাখলে সাধারণ নাম থাকবে'
                  }
                  maxLength={35}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[#B91C1C]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">একক (Unit)</label>
              {selectedPreset && selectedPreset.units.length > 1 ? (
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-semibold glass-input rounded-xl focus:outline-none focus:border-[#B91C1C]"
                >
                  {selectedPreset.units.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="বস্তা / হাজার / গাড়ি"
                  maxLength={20}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[#B91C1C]"
                />
              )}
            </div>
          </div>

          {brandSuggestions.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold text-slate-500">
                জনপ্রিয় {materialId} কোম্পানি (১ ট্যাপে বাছাই করুন):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {brandSuggestions.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBrandName(b)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer border transition-colors ${
                      brandName === b
                        ? 'bg-[#991B1B] text-white border-[#991B1B]'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-rose-300'
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                বর্তমান মজুদ ({unit || 'বস্তা'})
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={qtyText}
                onChange={(e) => setQtyText(e.target.value)}
                placeholder="যেমন: ২০০"
                className="w-full px-3.5 py-2.5 text-sm font-bold glass-input rounded-xl focus:outline-none focus:border-[#B91C1C] font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                কেনা দর (৳ / {unit || 'একক'})
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={buyRateText}
                onChange={(e) => setBuyRateText(e.target.value)}
                placeholder="যেমন: ৫২০"
                className="w-full px-3.5 py-2.5 text-sm font-bold glass-input rounded-xl focus:outline-none focus:border-[#B91C1C] font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                বেচা দর (৳ / {unit || 'একক'})
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={sellRateText}
                onChange={(e) => setSellRateText(e.target.value)}
                placeholder="যেমন: ৫৫০"
                className="w-full px-3.5 py-2.5 text-sm font-bold glass-input rounded-xl focus:outline-none focus:border-emerald-600 font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                কম স্টক সতর্কতা (≤)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={minText}
                onChange={(e) => setMinText(e.target.value)}
                placeholder="যেমন: ২৫"
                className="w-full px-3.5 py-2.5 text-sm font-bold glass-input rounded-xl focus:outline-none focus:border-[#B91C1C] font-mono-num"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddingOpen(false)}
              className="px-4 py-2 text-xs font-bold text-slate-700 glass-btn-frosted rounded-full cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs sm:text-sm font-bold text-white glass-btn-crimson rounded-full cursor-pointer disabled:opacity-50"
            >
              {saving ? 'সেভ হচ্ছে...' : 'স্টক সংরক্ষণ করুন'}
            </button>
          </div>
        </form>
      )}

      {/* Stock Cards Grid */}
      {stockItems.length === 0 ? (
        <section className="glass-card rounded-[28px] p-8 sm:p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-[#B91C1C] flex items-center justify-center mx-auto">
            <Boxes className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-display-bn text-lg font-bold text-slate-900">
              গোডাউনের স্টক তালিকা এখনো খালি
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
              এক ক্লিকে ইট, বালু, রড, সিমেন্ট, কনক্রিট ও রিং-এর স্টক চালু করুন, অথবা আলাদা আলাদা সিমেন্ট কোম্পানি যোগ করুন।
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={initializing}
              onClick={handleInitDefaults}
              className="px-5 py-2.5 text-xs sm:text-sm font-bold text-white glass-btn-crimson rounded-full inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              <span>{initializing ? 'চালু হচ্ছে...' : 'ডিফল্ট মালামাল সেটআপ করুন'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenCementBrandForm()}
              className="px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-800 glass-btn-frosted rounded-full inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#991B1B]" />
              <span>সিমেন্ট কোম্পানি যোগ</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredStockItems.map((item) => {
            const isLow = item.quantity <= item.minThreshold;
            const isCement = matchesStockCategory(item, 'সিমেন্ট');
            const buyRate = stockCosts[item.materialId] || 0;
            const sellRate = getEffectiveSellRate(item);
            const estValue = sellRate > 0 ? Math.round(item.quantity * sellRate) : 0;

            return (
              <div
                key={item.id}
                className={`glass-card rounded-3xl p-4 sm:p-5 space-y-3 border transition-colors ${
                  isLow ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-display-bn text-base sm:text-lg font-bold text-slate-900 truncate">
                        {item.label}
                      </h3>
                      {isCement && (
                        <span className="px-2 py-0.5 text-[10px] font-bold bg-sky-100 text-sky-900 rounded-full shrink-0">
                          সিমেন্ট
                        </span>
                      )}
                      {isLow && (
                        <span className="px-2 py-0.5 text-[10px] font-bold bg-[#B91C1C] text-white rounded-full shrink-0">
                          স্টক কম
                        </span>
                      )}
                    </div>
                    {estValue > 0 && (
                      <p className="text-[11px] text-slate-600 font-mono-num mt-0.5">
                        মোট বিক্রয় মূল্য: ৳ {formatAmount(estValue, fmt)}
                      </p>
                    )}

                    {/* Inline Buy & Sell Rates */}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-num">
                      {onSaveStockCost &&
                        (editingCostId === item.id ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={editingCostVal}
                              onChange={(e) => setEditingCostVal(e.target.value)}
                              placeholder="কেনা দর"
                              className="w-20 px-2 py-0.5 text-[11px] glass-input rounded-lg"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                onSaveStockCost(item.materialId, parseDecimal(editingCostVal));
                                setEditingCostId(null);
                              }}
                              className="px-2 py-0.5 text-[10px] font-bold bg-indigo-600 text-white rounded-lg cursor-pointer"
                            >
                              সেভ
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCostId(item.id);
                              setEditingCostVal(String(buyRate || ''));
                            }}
                            className="font-semibold text-indigo-700 hover:underline cursor-pointer"
                          >
                            {buyRate > 0 ? `কেনা: ৳${formatAmount(buyRate, fmt)}` : '+ কেনা দর'}
                          </button>
                        ))}

                      {onSaveStockSellRate &&
                        (editingSellId === item.id ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={editingSellVal}
                              onChange={(e) => setEditingSellVal(e.target.value)}
                              placeholder="বেচা দর"
                              className="w-20 px-2 py-0.5 text-[11px] glass-input rounded-lg"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                onSaveStockSellRate(item.materialId, parseDecimal(editingSellVal));
                                setEditingSellId(null);
                              }}
                              className="px-2 py-0.5 text-[10px] font-bold bg-emerald-600 text-white rounded-lg cursor-pointer"
                            >
                              সেভ
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSellId(item.id);
                              setEditingSellVal(String(sellRate || ''));
                            }}
                            className="font-semibold text-emerald-700 hover:underline cursor-pointer"
                          >
                            {sellRate > 0 ? `বেচা: ৳${formatAmount(sellRate, fmt)}` : '+ বেচা দর'}
                          </button>
                        ))}
                    </div>
                  </div>

                  {confirmDeleteId === item.id ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onDeleteStockItem(item)}
                        className="px-2.5 py-1 text-[11px] font-bold text-white bg-[#B91C1C] rounded-full cursor-pointer"
                      >
                        মুছুন
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 text-[11px] font-bold text-slate-600 bg-slate-100 rounded-full cursor-pointer"
                      >
                        না
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(item.id)}
                      title="স্টক আইটেম মুছুন"
                      className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-full cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Quantity Display */}
                <div className="flex items-baseline justify-between gap-2 bg-white/80 border border-slate-200/80 rounded-2xl px-4 py-3">
                  <div>
                    <span
                      className={`font-display-bn text-2xl font-extrabold font-mono-num ${
                        isLow ? 'text-[#B91C1C]' : 'text-emerald-700'
                      }`}
                    >
                      {formatNumberText(item.quantity, fmt)}
                    </span>
                    <span className="ml-1.5 text-xs font-bold text-slate-600">{item.unit}</span>
                    {buyRate > 0 && sellRate > buyRate && (
                      <p className="text-[10px] font-bold text-emerald-700 mt-0.5 font-mono-num">
                        প্রতি {item.unit} লাভ: +৳{formatAmount(sellRate - buyRate, fmt)}
                      </p>
                    )}
                  </div>

                  {editingMinId === item.id ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={editingMinVal}
                        onChange={(e) => setEditingMinVal(e.target.value)}
                        className="w-16 px-2 py-1 text-xs font-bold glass-input rounded-lg font-mono-num text-center"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveMinThreshold(item)}
                        className="px-2 py-1 text-[11px] font-bold text-white bg-emerald-600 rounded-lg cursor-pointer"
                      >
                        সেভ
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMinId(item.id);
                        setEditingMinVal(String(item.minThreshold));
                      }}
                      className="text-[11px] font-semibold text-slate-500 hover:text-[#991B1B] cursor-pointer font-mono-num"
                    >
                      সতর্কতা ≤ {formatNumberText(item.minThreshold, fmt)}
                    </button>
                  )}
                </div>

                {/* Quick Adjust Controls */}
                {adjustingId === item.id ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      autoFocus
                      value={adjustAmount}
                      onChange={(e) => setAdjustAmount(e.target.value)}
                      placeholder={adjustMode === 'add' ? 'নতুন মাল কত এল?' : 'কত বাদ দেবেন?'}
                      className="flex-1 px-3 py-2 text-xs font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-[#B91C1C]"
                    />
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleQuickAdjustSubmit(item)}
                      className={`px-3 py-2 text-xs font-bold text-white rounded-xl cursor-pointer ${
                        adjustMode === 'add'
                          ? 'bg-emerald-600 hover:bg-emerald-700'
                          : 'bg-[#B91C1C] hover:bg-[#991B1B]'
                      }`}
                    >
                      {adjustMode === 'add' ? 'যোগ' : 'বাদ'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustingId(null);
                        setAdjustAmount('');
                      }}
                      className="px-2.5 py-2 text-xs font-bold text-slate-600 bg-slate-100 rounded-xl cursor-pointer"
                    >
                      বাতিল
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustingId(item.id);
                        setAdjustMode('add');
                        setAdjustAmount('');
                      }}
                      className="py-2 px-3 rounded-full text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>মাল এসেছে (+)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustingId(item.id);
                        setAdjustMode('sub');
                        setAdjustAmount('');
                      }}
                      className="py-2 px-3 rounded-full text-xs font-bold text-[#991B1B] bg-rose-50 hover:bg-rose-100 border border-rose-200 inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                    >
                      <Minus className="w-3.5 h-3.5" />
                      <span>স্টক বাদ (-)</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
