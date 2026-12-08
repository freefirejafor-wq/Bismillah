import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Check,
  Download,
  ExternalLink,
  FileText,
  MessageCircle,
  Minus,
  NotebookPen,
  PackagePlus,
  Pencil,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  CEMENT_BRAND_PRESETS,
  CONSTRUCTION_MATERIALS,
  ROD_BRAND_PRESETS,
  buildBrandStockName,
  getUnitOptionsForMaterial,
  matchesStockCategory,
} from '../constants/materials.ts';
import type { ShopProfile, StockItem, StockManualNote, StockSyncPrefs, Supplier } from '../types.ts';
import {
  formatAmount,
  formatNumberText,
  getTodayDateLabel,
  getTodayIsoDate,
  toEnDigits,
} from '../utils/bengali.ts';
import {
  generateStockInventoryPdf,
  type GeneratedPdfResult,
} from '../utils/pdfGenerator.ts';

interface StockViewProps {
  stockItems: StockItem[];
  suppliers?: Supplier[];
  shop: ShopProfile;
  stockCosts?: Record<string, number>;
  stockSellRates?: Record<string, number>;
  materialUnits?: Record<string, string>;
  stockSyncPrefs?: StockSyncPrefs;
  stockManualNotes?: StockManualNote[];
  onUpdateStockSyncPrefs?: (updates: Partial<StockSyncPrefs>) => void;
  onAddStockManualNote?: (entry: Omit<StockManualNote, 'id' | 'createdAt'>) => void;
  onUpdateStockManualNote?: (updated: StockManualNote) => void;
  onDeleteStockManualNote?: (noteId: string) => void;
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
  suppliers = [],
  shop,
  stockCosts = {},
  stockSellRates = {},
  materialUnits = {},
  stockSyncPrefs = { autoAddOnPurchase: false, autoDeductOnSale: true },
  stockManualNotes = [],
  onUpdateStockSyncPrefs,
  onAddStockManualNote,
  onUpdateStockManualNote,
  onDeleteStockManualNote,
  onSaveStockCost,
  onSaveStockSellRate,
  onUpsertStockItem,
  onAdjustStock,
  onDeleteStockItem,
  onInitDefaultStock,
}: StockViewProps) {
  const fmt = shop.numeralFormat;

  const [filterMode, setFilterMode] = useState<StockFilterMode>('all');
  const [exportingStockPdf, setExportingStockPdf] = useState(false);
  const [stockPdfResult, setStockPdfResult] = useState<GeneratedPdfResult | null>(null);
  const [stockPdfError, setStockPdfError] = useState<string | null>(null);
  const [lowStockSupplierId, setLowStockSupplierId] = useState('');
  const [addingOpen, setAddingOpen] = useState(false);
  const [materialId, setMaterialId] = useState<string>('সিমেন্ট');
  const [brandName, setBrandName] = useState('');
  const [customLabel, setCustomLabel] = useState('');
  const [unit, setUnit] = useState<string>(() => materialUnits?.['সিমেন্ট'] || 'বস্তা');
  const [qtyText, setQtyText] = useState('');
  const [buyRateText, setBuyRateText] = useState('');
  const [sellRateText, setSellRateText] = useState('');
  const [minText, setMinText] = useState('25');
  const [addItemDetails, setAddItemDetails] = useState('');
  const [saving, setSaving] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [adjustingId, setAdjustingId] = useState<string | null>(null);
  const [adjustMode, setAdjustMode] = useState<'add' | 'sub'>('add');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [editingMinId, setEditingMinId] = useState<string | null>(null);
  const [editingMinVal, setEditingMinVal] = useState('');
  const [editingCostId, setEditingCostId] = useState<string | null>(null);
  const [editingCostVal, setEditingCostVal] = useState('');
  const [editingSellId, setEditingSellId] = useState<string | null>(null);
  const [editingSellVal, setEditingSellVal] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Manual Stock Detailed Log Form State
  const [manualLogOpen, setManualLogOpen] = useState(false);
  const [manualActionType, setManualActionType] = useState<'note' | 'in' | 'out'>('note');
  const [manualStockItemId, setManualStockItemId] = useState('');
  const [manualMaterialText, setManualMaterialText] = useState('');
  const [manualQtyText, setManualQtyText] = useState('');
  const [manualDateText, setManualDateText] = useState(() => getTodayDateLabel(fmt));
  const [manualDetailsText, setManualDetailsText] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editNoteDetails, setEditNoteDetails] = useState('');
  const [editNoteQty, setEditNoteQty] = useState('');
  const [editNoteMaterial, setEditNoteMaterial] = useState('');
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);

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
      setUnit(materialUnits?.[nextMatId] || preset.defaultUnit);
    }
    setMinText(nextMatId === 'সিমেন্ট' ? '25' : nextMatId === 'রড' ? '200' : '10');
  };

  const handleOpenCementBrandForm = (presetBrand?: string) => {
    setMaterialId('সিমেন্ট');
    setUnit(materialUnits?.['সিমেন্ট'] || 'বস্তা');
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
      if (addItemDetails.trim() && onAddStockManualNote) {
        onAddStockManualNote({
          dateStr: getTodayDateLabel(fmt),
          isoDate: getTodayIsoDate(),
          materialLabel: finalLabel.slice(0, 60),
          actionType: quantity > 0 ? 'in' : 'note',
          quantityText: quantity > 0 ? `${formatNumberText(quantity, fmt)} ${unit}` : '',
          details: addItemDetails.trim().slice(0, 600),
        });
      }
      setQtyText('');
      setBrandName('');
      setCustomLabel('');
      setBuyRateText('');
      setSellRateText('');
      setAddItemDetails('');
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
      if (onAddStockManualNote && (adjustNote.trim() || val > 0)) {
        onAddStockManualNote({
          dateStr: getTodayDateLabel(fmt),
          isoDate: getTodayIsoDate(),
          materialLabel: item.label,
          actionType: adjustMode === 'add' ? 'in' : 'out',
          quantityText: `${formatNumberText(val, fmt)} ${item.unit}`,
          details:
            adjustNote.trim().slice(0, 600) ||
            (adjustMode === 'add' ? 'ম্যানুয়ালি স্টকে যোগ করা হয়েছে' : 'ম্যানুয়ালি স্টক থেকে বাদ দেওয়া হয়েছে'),
        });
      }
      setAdjustingId(null);
      setAdjustAmount('');
      setAdjustNote('');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveManualNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddStockManualNote) return;
    const picked = manualStockItemId
      ? stockItems.find((s) => s.id === manualStockItemId)
      : undefined;
    const resolvedMaterial =
      picked?.label || manualMaterialText.trim() || 'সাধারণ স্টক নোট';
    const cleanDetails = manualDetailsText.trim();
    const cleanQty = manualQtyText.trim();
    const numericQty = parseDecimal(cleanQty);

    if (!cleanDetails && !cleanQty) {
      setManualError('বিস্তারিত বিবরণ বা পরিমাণ লিখুন।');
      return;
    }
    if ((manualActionType === 'in' || manualActionType === 'out') && picked && numericQty <= 0) {
      setManualError('স্টক বাড়াতে বা কমাতে সঠিক পরিমাণ (সংখ্যা) লিখুন।');
      return;
    }

    setSaving(true);
    setManualError(null);
    try {
      if (picked && numericQty > 0 && (manualActionType === 'in' || manualActionType === 'out')) {
        await onAdjustStock(picked, manualActionType === 'in' ? numericQty : -numericQty);
      }
      onAddStockManualNote({
        dateStr: (manualDateText.trim() || getTodayDateLabel(fmt)).slice(0, 40),
        isoDate: getTodayIsoDate(),
        materialLabel: resolvedMaterial.slice(0, 60),
        actionType: manualActionType,
        quantityText:
          cleanQty
            ? picked && numericQty > 0
              ? `${formatNumberText(numericQty, fmt)} ${picked.unit}`
              : cleanQty.slice(0, 40)
            : '',
        details: (cleanDetails || `${resolvedMaterial} (${cleanQty})`).slice(0, 600),
      });
      setManualStockItemId('');
      setManualMaterialText('');
      setManualQtyText('');
      setManualDetailsText('');
      setManualDateText(getTodayDateLabel(fmt));
      setManualLogOpen(false);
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
                lowStockItems.length > 0 ? 'accent-text' : 'text-emerald-700'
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

        <div className="px-4 sm:px-5 py-3.5 bg-slate-50/90 border-t border-slate-200/80 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {onUpdateStockSyncPrefs && (
                <>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={stockSyncPrefs.autoAddOnPurchase}
                    onClick={() =>
                      onUpdateStockSyncPrefs({
                        autoAddOnPurchase: !stockSyncPrefs.autoAddOnPurchase,
                      })
                    }
                    className={`px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
                      stockSyncPrefs.autoAddOnPurchase
                        ? 'bg-emerald-600 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        stockSyncPrefs.autoAddOnPurchase ? 'bg-white' : 'bg-slate-400'
                      }`}
                    />
                    <span>
                      মহাজন ক্রয়ে অটো যোগ:{' '}
                      {stockSyncPrefs.autoAddOnPurchase ? 'চালু (ON)' : 'বন্ধ (OFF)'}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={stockSyncPrefs.autoDeductOnSale}
                    onClick={() =>
                      onUpdateStockSyncPrefs({
                        autoDeductOnSale: !stockSyncPrefs.autoDeductOnSale,
                      })
                    }
                    className={`px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
                      stockSyncPrefs.autoDeductOnSale
                        ? 'bg-sky-700 text-white border-sky-800'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        stockSyncPrefs.autoDeductOnSale ? 'bg-white' : 'bg-slate-400'
                      }`}
                    />
                    <span>
                      বিক্রি/মেমোতে অটো বাদ:{' '}
                      {stockSyncPrefs.autoDeductOnSale ? 'চালু (ON)' : 'বন্ধ (OFF)'}
                    </span>
                  </button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {stockItems.length === 0 && (
                <button
                  type="button"
                  disabled={initializing}
                  onClick={handleInitDefaults}
                  className="px-3.5 py-2 text-xs font-bold accent-text glass-btn-frosted rounded-full inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{initializing ? 'সেটআপ হচ্ছে...' : 'ডিফল্ট মালামাল সেটআপ'}</span>
                </button>
              )}
              {onAddStockManualNote && (
                <button
                  type="button"
                  onClick={() => {
                    setManualDateText(getTodayDateLabel(fmt));
                    setManualError(null);
                    setManualLogOpen((v) => !v);
                  }}
                  className="px-3.5 py-2 text-xs font-bold text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-full inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <NotebookPen className="w-3.5 h-3.5" />
                  <span>ম্যানুয়াল বিস্তারিত লিখুন</span>
                </button>
              )}
              <button
                type="button"
                disabled={exportingStockPdf || stockItems.length === 0}
                onClick={async () => {
                  setExportingStockPdf(true);
                  setStockPdfError(null);
                  try {
                    const res = await generateStockInventoryPdf({
                      stockItems,
                      stockCosts,
                      stockSellRates,
                      shop,
                    });
                    setStockPdfResult(res);
                  } catch (err) {
                    setStockPdfError(
                      err instanceof Error ? err.message : 'স্টক রিপোর্ট PDF তৈরি করা যায়নি।'
                    );
                  } finally {
                    setExportingStockPdf(false);
                  }
                }}
                className="px-3.5 py-2 text-xs font-bold text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 disabled:opacity-50 rounded-full inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exportingStockPdf ? 'তৈরি হচ্ছে...' : 'স্টক A4 PDF'}</span>
              </button>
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

          {stockPdfError && (
            <p className="text-xs font-semibold accent-text bg-rose-50 border border-rose-200 rounded-2xl px-3.5 py-2">
              {stockPdfError}
            </p>
          )}

          {stockPdfResult && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs">
              <span className="font-bold text-emerald-900">
                ✓ {stockPdfResult.fileName} তৈরি হয়েছে!
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={stockPdfResult.url}
                  download={stockPdfResult.fileName}
                  className="px-3 py-1 font-bold text-white bg-emerald-700 rounded-full inline-flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  <span>সেভ</span>
                </a>
                <a
                  href={stockPdfResult.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1 font-bold text-emerald-800 bg-white border border-emerald-300 rounded-full inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>খুলুন</span>
                </a>
                {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const file = new File([stockPdfResult.blob], stockPdfResult.fileName, {
                          type: 'application/pdf',
                        });
                        if (navigator.canShare && navigator.canShare({ files: [file] })) {
                          await navigator.share({
                            files: [file],
                            title: `${shop.shopName} — স্টক রিপোর্ট`,
                          });
                        }
                      } catch {
                        // ignore cancel
                      }
                    }}
                    className="px-3 py-1 font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-full inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Share2 className="w-3 h-3" />
                    <span>শেয়ার</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setStockPdfResult(null)}
                  className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                  aria-label="বন্ধ"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <p className="text-[11px] text-slate-600 leading-relaxed">
            {stockSyncPrefs.autoAddOnPurchase
              ? '✓ মহাজন ক্রয় লিখলে স্টকে অটো যোগ হবে।'
              : '• মহাজন ক্রয়ে স্টকে অটো যোগ বন্ধ আছে — আপনার মন চাইলে অন করতে পারেন বা নিচে ম্যানুয়ালি বিস্তারিত লিখে রাখতে পারেন।'}
            {' '}
            {stockSyncPrefs.autoDeductOnSale
              ? 'বিক্রি/মেমোতে স্টক অটো কমবে।'
              : 'বিক্রি/মেমোতেও অটো স্টক কমানো বন্ধ আছে।'}
          </p>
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

      {/* Low Stock Alert Strip + 1-Click Supplier WhatsApp Reorder */}
      {lowStockItems.length > 0 && (
        <section className="rounded-3xl bg-rose-50/90 border border-rose-200 px-4 sm:px-5 py-3.5 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 accent-text shrink-0 mt-0.5" />
              <div>
                <p className="text-xs sm:text-sm font-bold accent-text">
                  স্টক ফুরিয়ে আসছে ({formatNumberText(lowStockItems.length, fmt)}টি আইটেম)
                </p>
                <p className="text-xs text-rose-900/80 mt-0.5">
                  {lowStockItems
                    .map((i) => `${i.label} (${formatNumberText(i.quantity, fmt)} ${i.unit})`)
                    .join(' · ')}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {suppliers.length > 0 && (
                <select
                  value={lowStockSupplierId}
                  onChange={(e) => setLowStockSupplierId(e.target.value)}
                  aria-label="মহাজন বাছুন"
                  className="px-3 py-1.5 text-xs font-bold bg-white border border-rose-200 rounded-full text-slate-800"
                >
                  <option value="">-- মহাজন বাছুন (ঐচ্ছিক) --</option>
                  {suppliers.map((sup) => (
                    <option key={sup.id} value={sup.id}>
                      {sup.name}
                      {sup.company ? ` (${sup.company})` : ''}
                    </option>
                  ))}
                </select>
              )}
              <a
                href={(() => {
                  const chosen = suppliers.find((s) => s.id === lowStockSupplierId);
                  const rawDigits = chosen?.mobile
                    ? toEnDigits(chosen.mobile).replace(/\D/g, '')
                    : '';
                  const phone =
                    rawDigits.length >= 10
                      ? rawDigits.startsWith('01') && rawDigits.length === 11
                        ? `88${rawDigits}`
                        : rawDigits
                      : '';
                  const greeting = chosen
                    ? `আসসালামু আলাইকুম ${chosen.name},`
                    : 'আসসালামু আলাইকুম,';
                  const itemsText = lowStockItems
                    .map(
                      (item, idx) =>
                        `${idx + 1}. ${item.label} — বর্তমান স্টক: ${formatNumberText(item.quantity, 'bn')} ${item.unit} (প্রয়োজন: ${formatNumberText(Math.max(item.minThreshold * 2, 20), 'bn')} ${item.unit})`
                    )
                    .join('\n');
                  const msg =
                    `${greeting}\n` +
                    `${shop.shopName} (${shop.shopAddress || ''}) থেকে জরুরি মালের অর্ডার (${getTodayDateLabel('bn')}):\n\n` +
                    `${itemsText}\n\n` +
                    `দয়া করে বর্তমান রেট ও গাড়ি পাঠানোর সময় জানাবেন। ধন্যবাদ।`;
                  return phone
                    ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
                    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
                })()}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-1.5 text-xs font-bold text-white bg-green-600 hover:bg-green-700 rounded-full inline-flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>মহাজনকে WhatsApp অর্ডার</span>
              </a>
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
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold accent-text">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">মালামালের ধরন</label>
              <select
                value={materialId}
                onChange={(e) => handleMaterialChange(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-semibold glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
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
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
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
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">একক (Unit)</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-semibold glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
              >
                {getUnitOptionsForMaterial(materialId, unit).map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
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
                        ? 'bg-[var(--accent-800)] text-white border-[var(--accent-700)]'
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
                className="w-full px-3.5 py-2.5 text-sm font-bold glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)] font-mono-num"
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
                className="w-full px-3.5 py-2.5 text-sm font-bold glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)] font-mono-num"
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
                className="w-full px-3.5 py-2.5 text-sm font-bold glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)] font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              বিস্তারিত বিবরণ / নোট (ঐচ্ছিক — কোথা থেকে এল, মান, চালান নং)
            </label>
            <textarea
              rows={2}
              value={addItemDetails}
              onChange={(e) => setAddItemDetails(e.target.value)}
              placeholder="যেমন: ডিলার আকরাম থেকে ২০০ বস্তা, গাড়ি ঢাকা মেট্রো-ট-১১-২২৩৩"
              maxLength={600}
              className="w-full px-3.5 py-2 text-xs sm:text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
            />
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

      {/* Manual Detailed Stock Entry Form */}
      {manualLogOpen && onAddStockManualNote && (
        <form
          onSubmit={handleSaveManualNoteSubmit}
          className="glass-card rounded-3xl p-5 space-y-3.5 border border-indigo-200/90"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <NotebookPen className="w-4 h-4 text-indigo-700" />
              <div>
                <h3 className="font-display-bn text-base font-bold text-slate-900">
                  ম্যানুয়াল বিস্তারিত নোট ও স্টক খাতা
                </h3>
                <p className="text-[11px] text-slate-500">
                  স্টক বাড়া-কমা ছাড়াই শুধু বিস্তারিত লিখে রাখতে পারেন, অথবা সাথে পরিমাণ দিয়ে স্টকেও যোগ/বাদ করতে পারেন।
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setManualLogOpen(false)}
              className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-full cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {manualError && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold accent-text">
              {manualError}
            </div>
          )}

          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-full text-xs font-bold">
            <button
              type="button"
              onClick={() => setManualActionType('note')}
              className={`py-2 rounded-full cursor-pointer transition-all ${
                manualActionType === 'note'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              শুধু বিস্তারিত নোট
            </button>
            <button
              type="button"
              onClick={() => setManualActionType('in')}
              className={`py-2 rounded-full cursor-pointer transition-all ${
                manualActionType === 'in'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              মাল এসেছে (+ স্টক)
            </button>
            <button
              type="button"
              onClick={() => setManualActionType('out')}
              className={`py-2 rounded-full cursor-pointer transition-all ${
                manualActionType === 'out'
                  ? 'bg-[var(--accent-700)] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              মাল গেছে (- স্টক)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {stockItems.length > 0 && (
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  গোডাউন আইটেম বাছুন (ঐচ্ছিক)
                </label>
                <select
                  value={manualStockItemId}
                  onChange={(e) => setManualStockItemId(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold glass-input rounded-xl focus:outline-none focus:border-indigo-600"
                >
                  <option value="">-- নিজে নাম লিখব --</option>
                  {stockItems.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} ({formatNumberText(s.quantity, fmt)} {s.unit})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {!manualStockItemId && (
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  মালামাল / শিরোনাম
                </label>
                <input
                  type="text"
                  value={manualMaterialText}
                  onChange={(e) => setManualMaterialText(e.target.value)}
                  placeholder="যেমন: ১নং ইট / শাহ সিমেন্ট / বালু"
                  maxLength={60}
                  className="w-full px-3 py-2 text-xs glass-input rounded-xl focus:outline-none focus:border-indigo-600"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                পরিমাণ {manualActionType === 'note' ? '(ঐচ্ছিক)' : '(সংখ্যায় *)'}
              </label>
              <input
                type="text"
                value={manualQtyText}
                onChange={(e) => setManualQtyText(e.target.value)}
                placeholder={
                  manualStockItemId
                    ? 'সংখ্যা লিখুন (যেমন: ১০০)'
                    : 'যেমন: ৫০ বস্তা / ৩,০০০ পিস'
                }
                maxLength={40}
                className="w-full px-3 py-2 text-xs font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-indigo-600"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">তারিখ</label>
              <input
                type="text"
                value={manualDateText}
                onChange={(e) => setManualDateText(e.target.value)}
                placeholder="তারিখ"
                maxLength={40}
                className="w-full px-3 py-2 text-xs glass-input rounded-xl font-mono-num focus:outline-none focus:border-indigo-600"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-slate-700">
                বিস্তারিত বিবরণ লিখুন *
              </label>
              <span className="text-[10px] text-slate-400 font-mono-num">
                {formatNumberText(manualDetailsText.length, fmt)}/{formatNumberText(600, fmt)}
              </span>
            </div>
            <textarea
              rows={3}
              value={manualDetailsText}
              onChange={(e) => setManualDetailsText(e.target.value)}
              placeholder="কোন ডিলার থেকে আনলেন, গাড়ি নং, চালান নং, ১নং/২নং ইট বা সিমেন্টের বিবরণ, সাইটের নাম—সব বিস্তারিত লিখে রাখুন..."
              maxLength={600}
              className="w-full px-3.5 py-2.5 text-xs sm:text-sm glass-input rounded-xl focus:outline-none focus:border-indigo-600 resize-y"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setManualLogOpen(false)}
              className="px-4 py-2 text-xs font-bold text-slate-700 glass-btn-frosted rounded-full cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs sm:text-sm font-bold text-white bg-indigo-700 hover:bg-indigo-800 rounded-full cursor-pointer disabled:opacity-50"
            >
              {saving ? 'সেভ হচ্ছে...' : 'বিস্তারিত সংরক্ষণ করুন'}
            </button>
          </div>
        </form>
      )}

      {/* Stock Cards Grid */}
      {stockItems.length === 0 ? (
        <section className="glass-card rounded-[28px] p-8 sm:p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 accent-text flex items-center justify-center mx-auto">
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
              <Plus className="w-4 h-4 accent-text" />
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
                        <span className="px-2 py-0.5 text-[10px] font-bold bg-[var(--accent-700)] text-white rounded-full shrink-0">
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
                        className="px-2.5 py-1 text-[11px] font-bold text-white bg-[var(--accent-700)] rounded-full cursor-pointer"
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
                        isLow ? 'accent-text' : 'text-emerald-700'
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
                      className="text-[11px] font-semibold text-slate-500 hover:accent-text cursor-pointer font-mono-num"
                    >
                      সতর্কতা ≤ {formatNumberText(item.minThreshold, fmt)}
                    </button>
                  )}
                </div>

                {/* Quick Adjust Controls */}
                {adjustingId === item.id ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        autoFocus
                        value={adjustAmount}
                        onChange={(e) => setAdjustAmount(e.target.value)}
                        placeholder={adjustMode === 'add' ? 'নতুন মাল কত এল?' : 'কত বাদ দেবেন?'}
                        className="flex-1 px-3 py-2 text-xs font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-[var(--accent-600)]"
                      />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleQuickAdjustSubmit(item)}
                        className={`px-3 py-2 text-xs font-bold text-white rounded-xl cursor-pointer ${
                          adjustMode === 'add'
                            ? 'bg-emerald-600 hover:bg-emerald-700'
                            : 'bg-[var(--accent-700)] hover:bg-[var(--accent-800)]'
                        }`}
                      >
                        {adjustMode === 'add' ? 'যোগ' : 'বাদ'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAdjustingId(null);
                          setAdjustAmount('');
                          setAdjustNote('');
                        }}
                        className="px-2.5 py-2 text-xs font-bold text-slate-600 bg-slate-100 rounded-xl cursor-pointer"
                      >
                        বাতিল
                      </button>
                    </div>
                    <input
                      type="text"
                      value={adjustNote}
                      onChange={(e) => setAdjustNote(e.target.value)}
                      placeholder="বিস্তারিত নোট (ডিলার / গাড়ি / সাইট — ঐচ্ছিক)"
                      maxLength={300}
                      className="w-full px-3 py-1.5 text-[11px] glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustingId(item.id);
                        setAdjustMode('add');
                        setAdjustAmount('');
                        setAdjustNote('');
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
                        setAdjustNote('');
                      }}
                      className="py-2 px-3 rounded-full text-xs font-bold accent-text bg-rose-50 hover:bg-rose-100 border border-rose-200 inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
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

      {/* Manual Detailed Stock Notes & History */}
      {onAddStockManualNote && (
        <section className="glass-card rounded-[28px] overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50/90 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-indigo-700" />
              <div>
                <h3 className="font-display-bn text-sm sm:text-base font-bold text-slate-900">
                  ম্যানুয়াল বিস্তারিত নোট ও স্টক খাতা ({formatNumberText(stockManualNotes.length, fmt)})
                </h3>
                <p className="text-[11px] text-slate-500">
                  স্টক অটো না হয়ে আপনার নিজের লেখা বিস্তারিত হিসাব ও নোটগুলো এখানে জমা থাকবে
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setManualDateText(getTodayDateLabel(fmt));
                setManualError(null);
                setManualLogOpen(true);
              }}
              className="px-3.5 py-1.5 text-xs font-bold text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-full inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>নতুন বিস্তারিত লিখুন</span>
            </button>
          </div>

          {stockManualNotes.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              এখনো কোনো ম্যানুয়াল বিস্তারিত নোট লেখা হয়নি — উপরের “নতুন বিস্তারিত লিখুন” বাটনে ক্লিক করে লিখতে পারেন।
            </div>
          ) : (
            <div className="divide-y divide-slate-200/75">
              {stockManualNotes.map((entry) =>
                editingNoteId === entry.id ? (
                  <div key={entry.id} className="p-4 bg-amber-50/75 space-y-2.5 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={editNoteMaterial}
                        onChange={(e) => setEditNoteMaterial(e.target.value)}
                        placeholder="মালামাল / শিরোনাম"
                        maxLength={60}
                        className="px-3 py-1.5 font-bold glass-input rounded-xl"
                      />
                      <input
                        type="text"
                        value={editNoteQty}
                        onChange={(e) => setEditNoteQty(e.target.value)}
                        placeholder="পরিমাণ (ঐচ্ছিক)"
                        maxLength={40}
                        className="px-3 py-1.5 font-mono-num glass-input rounded-xl"
                      />
                    </div>
                    <textarea
                      rows={3}
                      value={editNoteDetails}
                      onChange={(e) => setEditNoteDetails(e.target.value)}
                      maxLength={600}
                      className="w-full px-3 py-2 glass-input rounded-xl resize-y"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingNoteId(null)}
                        className="px-3 py-1 rounded-full bg-slate-200 text-slate-700 font-bold cursor-pointer"
                      >
                        বাতিল
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (onUpdateStockManualNote && editNoteDetails.trim()) {
                            onUpdateStockManualNote({
                              ...entry,
                              materialLabel: editNoteMaterial.trim() || entry.materialLabel,
                              quantityText: editNoteQty.trim(),
                              details: editNoteDetails.trim().slice(0, 600),
                            });
                          }
                          setEditingNoteId(null);
                        }}
                        className="px-3 py-1 rounded-full bg-emerald-600 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>সেভ করুন</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    key={entry.id}
                    className="px-4 sm:px-5 py-3 flex items-start justify-between gap-3 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                            entry.actionType === 'in'
                              ? 'bg-emerald-100 text-emerald-800'
                              : entry.actionType === 'out'
                                ? 'bg-rose-100 accent-text'
                                : 'bg-indigo-100 text-indigo-800'
                          }`}
                        >
                          {entry.actionType === 'in'
                            ? '+ স্টক যোগ'
                            : entry.actionType === 'out'
                              ? '− স্টক বাদ'
                              : 'বিস্তারিত নোট'}
                        </span>
                        <span className="text-xs sm:text-sm font-bold text-slate-900">
                          {entry.materialLabel}
                        </span>
                        {entry.quantityText && (
                          <span className="text-xs font-bold font-mono-num text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                            {formatNumberText(entry.quantityText, fmt)}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-400 font-mono-num">
                          · {formatNumberText(entry.dateStr, fmt)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line break-words">
                        {entry.details}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {onUpdateStockManualNote && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteId(entry.id);
                            setEditNoteMaterial(entry.materialLabel);
                            setEditNoteQty(entry.quantityText);
                            setEditNoteDetails(entry.details);
                            setConfirmDeleteNoteId(null);
                          }}
                          title="সম্পাদনা করুন"
                          className="p-1.5 text-slate-400 hover:text-indigo-700 rounded-full cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onDeleteStockManualNote &&
                        (confirmDeleteNoteId === entry.id ? (
                          <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-full px-1.5 py-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteStockManualNote(entry.id);
                                setConfirmDeleteNoteId(null);
                              }}
                              className="px-2 py-0.5 text-[10px] font-bold text-white bg-[var(--accent-700)] rounded-full cursor-pointer"
                            >
                              মুছুন
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteNoteId(null)}
                              className="px-1.5 py-0.5 text-[10px] font-bold text-slate-600 cursor-pointer"
                            >
                              না
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteNoteId(entry.id)}
                            title="মুছে ফেলুন"
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-full cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ))}
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
