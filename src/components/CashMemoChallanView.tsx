import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  ExternalLink,
  FileText,
  MessageCircle,
  Pencil,
  Receipt,
  Share2,
  SlidersHorizontal,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  CONSTRUCTION_MATERIALS,
  LABOR_CHARGE_LABEL,
  TRANSPORT_CHARGE_LABEL,
  getUnitOptionsForMaterial,
  matchesStockCategory,
} from '../constants/materials.ts';
import type {
  CashMemo,
  CashMemoDocType,
  CashMemoItem,
  CashMemoPaymentMethod,
  Customer,
  ShopProfile,
  StockItem,
} from '../types.ts';
import {
  formatAmount,
  formatNumberText,
  getNextSeqNo,
  getTodayDateLabel,
  getTodayIsoDate,
  isTodayDateStr,
  parseFlexibleNumber,
  toEnDigits,
} from '../utils/bengali.ts';
import type {
  CashMemoChallanPdfOverrides,
  GeneratedPdfResult,
} from '../utils/pdfGenerator.ts';

interface RowState {
  id: string;
  stockItemId: string;
  customName: string;
  quantity: string;
  unit: string;
  rate: string;
  amount: string;
  manualAmount: boolean;
}

function buildInitialRows(
  rates?: Record<string, number>,
  materialUnits?: Record<string, string>
): RowState[] {
  return CONSTRUCTION_MATERIALS.map((m) => {
    const r = rates?.[m.id];
    return {
      id: m.id,
      stockItemId: '',
      customName: '',
      quantity: '',
      unit: materialUnits?.[m.id] || m.defaultUnit,
      rate: typeof r === 'number' && r > 0 ? String(r) : '',
      amount: '',
      manualAmount: false,
    };
  });
}

interface CashMemoChallanViewProps {
  cashMemos: CashMemo[];
  customers: Customer[];
  stockItems?: StockItem[];
  stockSellRates?: Record<string, number>;
  materialUnits?: Record<string, string>;
  autoDeductStock?: boolean;
  onToggleAutoDeductStock?: (val: boolean) => void;
  shop: ShopProfile;
  isClosed?: boolean;
  onCreateCashMemo: (
    payload: Omit<CashMemo, 'id' | 'ownerId' | 'createdAt'>,
    options?: { customerId?: string; syncDueToLedger?: boolean; syncStock?: boolean }
  ) => Promise<CashMemo>;
  onEditCashMemo?: (
    oldMemo: CashMemo,
    updatedPayload: Omit<CashMemo, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<CashMemo>;
  onDeleteCashMemo: (memo: CashMemo) => Promise<void>;
}

export function CashMemoChallanView({
  cashMemos,
  customers,
  stockItems = [],
  stockSellRates = {},
  materialUnits = {},
  autoDeductStock = true,
  onToggleAutoDeductStock,
  shop,
  isClosed = false,
  onCreateCashMemo,
  onEditCashMemo,
  onDeleteCashMemo,
}: CashMemoChallanViewProps) {
  const fmt = shop.numeralFormat;

  const [docType, setDocType] = useState<CashMemoDocType>('cash_memo');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [syncDueToLedger, setSyncDueToLedger] = useState(true);
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [siteName, setSiteName] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverMobile, setDriverMobile] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<CashMemoPaymentMethod>('cash');
  const [paidText, setPaidText] = useState('');
  const [transportChargeText, setTransportChargeText] = useState('');
  const [laborChargeText, setLaborChargeText] = useState('');
  const [note, setNote] = useState('');
  const [rows, setRows] = useState<RowState[]>(() =>
    buildInitialRows(shop.materialRates, materialUnits)
  );

  const [editingMemo, setEditingMemo] = useState<CashMemo | null>(null);
  const [confirmDeleteMemoId, setConfirmDeleteMemoId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [pdfEditMemo, setPdfEditMemo] = useState<CashMemo | null>(null);
  const [pdfDraft, setPdfDraft] = useState<CashMemoChallanPdfOverrides>({});
  const [customPdfResult, setCustomPdfResult] = useState<GeneratedPdfResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const recentTransportPresets = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ vehicleNo: string; driverName: string; driverMobile: string }> = [];
    for (const m of cashMemos) {
      const v = (m.vehicleNo || '').trim();
      const d = (m.driverName || '').trim();
      const p = (m.driverMobile || '').trim();
      if (!v && !d) continue;
      const key = `${v.toLowerCase()}|${d.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ vehicleNo: v, driverName: d, driverMobile: p });
      if (list.length >= 6) break;
    }
    return list;
  }, [cashMemos]);

  const nextMemoNo = useMemo(() => {
    if (editingMemo) return editingMemo.memoNo;
    const prefix = docType === 'challan' ? 'CH' : 'CM';
    return getNextSeqNo(
      cashMemos.filter((m) => m.docType === docType).map((m) => m.memoNo),
      prefix
    );
  }, [cashMemos, docType, editingMemo]);

  const updateRow = (
    rowId: string,
    field: 'quantity' | 'unit' | 'rate' | 'amount' | 'customName' | 'stockItemId',
    value: string
  ) => {
    setError(null);
    setRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const next: RowState = { ...row, [field]: value };
        if (field === 'stockItemId') {
          const pickedStock = stockItems.find((s) => s.id === value);
          if (pickedStock) {
            next.unit = pickedStock.unit;
            const brandSellRate =
              stockSellRates[pickedStock.materialId] ||
              stockSellRates[pickedStock.label] ||
              shop.materialRates?.[pickedStock.materialId] ||
              shop.materialRates?.[rowId];
            if (typeof brandSellRate === 'number' && brandSellRate > 0) {
              next.rate = String(brandSellRate);
              next.manualAmount = false;
            }
          } else {
            const preset = CONSTRUCTION_MATERIALS.find((m) => m.id === rowId);
            const fallbackRate = shop.materialRates?.[rowId];
            if (preset) next.unit = materialUnits?.[rowId] || preset.defaultUnit;
            next.rate = typeof fallbackRate === 'number' && fallbackRate > 0 ? String(fallbackRate) : '';
          }
        }
        if (field === 'quantity' || field === 'rate' || field === 'stockItemId') {
          const q = Number(toEnDigits(next.quantity).replace(/[^\d.]/g, ''));
          const r = Number(toEnDigits(next.rate).replace(/[^\d.]/g, ''));
          if (Number.isFinite(q) && q > 0 && Number.isFinite(r) && r > 0) {
            next.amount = String(Math.round(q * r));
            next.manualAmount = false;
          } else if (!next.manualAmount && field !== 'stockItemId') {
            next.amount = '';
          }
        } else if (field === 'amount') {
          next.manualAmount = value.trim() !== '';
        }
        return next;
      })
    );
  };

  const materialItems: CashMemoItem[] = useMemo(() => {
    return rows
      .map((r) => {
        const pickedStock = r.stockItemId
          ? stockItems.find((s) => s.id === r.stockItemId)
          : undefined;
        const amt = parseFlexibleNumber(r.amount);
        const rateNum = parseFlexibleNumber(r.rate);
        const label = pickedStock
          ? pickedStock.label
          : r.id === 'অন্যান্য'
          ? r.customName.trim() || 'অন্যান্য'
          : r.id;
        return {
          material: label.slice(0, 40),
          quantity: r.quantity.trim().slice(0, 30),
          unit: r.unit.trim().slice(0, 20),
          rate: rateNum,
          amount: amt,
          ...(pickedStock?.id ? { stockItemId: pickedStock.id } : {}),
        };
      })
      .filter((item) => item.amount > 0 || item.quantity !== '');
  }, [rows, stockItems]);

  const transportCharge = parseFlexibleNumber(transportChargeText);
  const laborCharge = parseFlexibleNumber(laborChargeText);

  const filledItems: CashMemoItem[] = useMemo(() => {
    const extras: CashMemoItem[] = [];
    if (transportCharge > 0) {
      extras.push({
        material: TRANSPORT_CHARGE_LABEL,
        quantity: vehicleNo.trim() ? vehicleNo.trim().slice(0, 24) : '১ ট্রিপ',
        unit: '',
        rate: transportCharge,
        amount: transportCharge,
      });
    }
    if (laborCharge > 0) {
      extras.push({
        material: LABOR_CHARGE_LABEL,
        quantity: '—',
        unit: '',
        rate: laborCharge,
        amount: laborCharge,
      });
    }
    return [...materialItems, ...extras].slice(0, 20);
  }, [materialItems, transportCharge, laborCharge, vehicleNo]);

  const materialsSubtotal = useMemo(
    () => materialItems.reduce((sum, item) => sum + item.amount, 0),
    [materialItems]
  );

  const totalAmount = useMemo(
    () => filledItems.reduce((sum, item) => sum + item.amount, 0),
    [filledItems]
  );

  const effectivePaid =
    paymentMethod === 'due'
      ? parseFlexibleNumber(paidText)
      : paidText.trim() !== ''
      ? parseFlexibleNumber(paidText)
      : totalAmount;

  const remainingDue = Math.max(0, totalAmount - effectivePaid);

  const handleQuickSelectCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    const found = customers.find((c) => c.id === custId);
    if (!found) return;
    setCustomerName(found.name);
    setCustomerMobile(found.mobile);
    setCustomerAddress(found.address);
    setSiteName(found.siteName || '');
  };

  const resetBuilderForm = () => {
    setEditingMemo(null);
    setSelectedCustomerId('');
    setCustomerName('');
    setCustomerMobile('');
    setCustomerAddress('');
    setSiteName('');
    setVehicleNo('');
    setDriverName('');
    setDriverMobile('');
    setPaidText('');
    setTransportChargeText('');
    setLaborChargeText('');
    setNote('');
    setRows(buildInitialRows(shop.materialRates, materialUnits));
  };

  const startEditMemo = (memo: CashMemo) => {
    setEditingMemo(memo);
    setDocType(memo.docType);
    setSelectedCustomerId(memo.linkedCustomerId || '');
    setCustomerName(memo.customerName);
    setCustomerMobile(memo.customerMobile);
    setCustomerAddress(memo.customerAddress);
    setSiteName(memo.siteName || '');
    setVehicleNo(memo.vehicleNo);
    setDriverName(memo.driverName);
    setDriverMobile(memo.driverMobile);
    setPaymentMethod(memo.paymentMethod);
    setPaidText(String(memo.paidAmount));
    setNote(memo.note);
    setError(null);
    setSuccessMsg(null);

    const tItem = memo.items.find((i) => i.material === TRANSPORT_CHARGE_LABEL);
    const lItem = memo.items.find((i) => i.material === LABOR_CHARGE_LABEL);
    setTransportChargeText(tItem && tItem.amount > 0 ? String(tItem.amount) : '');
    setLaborChargeText(lItem && lItem.amount > 0 ? String(lItem.amount) : '');

    const nextRows = buildInitialRows(shop.materialRates, materialUnits);
    const matItems = memo.items.filter(
      (i) => i.material !== TRANSPORT_CHARGE_LABEL && i.material !== LABOR_CHARGE_LABEL
    );
    matItems.forEach((item) => {
      const stk = item.stockItemId
        ? stockItems.find((s) => s.id === item.stockItemId)
        : stockItems.find((s) => s.label === item.material);
      const targetRowId =
        stk?.materialId ||
        CONSTRUCTION_MATERIALS.find((m) => m.id === item.material)?.id ||
        'অন্যান্য';
      const idx = nextRows.findIndex((r) => r.id === targetRowId);
      const fallbackIdx = idx >= 0 ? idx : nextRows.findIndex((r) => r.id === 'অন্যান্য');
      if (fallbackIdx >= 0) {
        const target = nextRows[fallbackIdx];
        nextRows[fallbackIdx] = {
          ...target,
          stockItemId: stk?.id || item.stockItemId || '',
          customName:
            target.id === 'অন্যান্য' && !stk ? item.material : target.customName,
          quantity: item.quantity,
          unit: item.unit || target.unit,
          rate: item.rate > 0 ? String(item.rate) : target.rate,
          amount: item.amount > 0 ? String(item.amount) : '',
          manualAmount: item.amount > 0,
        };
      }
    });
    setRows(nextRows);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDownloadPdf = async (
    memo: CashMemo,
    share = false,
    overrides?: CashMemoChallanPdfOverrides
  ) => {
    setExportingId(memo.id);
    try {
      const { generateCashMemoOrChallanPdf } = await import('../utils/pdfGenerator.ts');
      const result = await generateCashMemoOrChallanPdf({ memo, shop, overrides });
      if (overrides) {
        setCustomPdfResult(result);
      }
      if (share && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const file = new File([result.blob], result.fileName, { type: 'application/pdf' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `${overrides?.shopName || shop.shopName} — ${overrides?.memoNo || memo.memoNo}`,
          });
        }
      }
      if (!overrides) {
        setTimeout(() => URL.revokeObjectURL(result.url), 10000);
      }
    } catch {
      // Ignore user cancel
    } finally {
      setExportingId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      setError('ক্রেতার নাম লিখুন।');
      return;
    }
    if (filledItems.length === 0) {
      setError('কমপক্ষে একটি মালামালের পরিমাণ বা টাকা লিখুন।');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const basePayload = {
        memoNo: editingMemo ? editingMemo.memoNo : nextMemoNo,
        docType,
        customerName: customerName.trim().slice(0, 120),
        customerMobile: customerMobile.trim().slice(0, 30),
        customerAddress: customerAddress.trim().slice(0, 160),
        ...(siteName.trim() ? { siteName: siteName.trim().slice(0, 80) } : {}),
        dateStr: editingMemo ? editingMemo.dateStr : getTodayDateLabel(fmt),
        isoDate: editingMemo ? editingMemo.isoDate : getTodayIsoDate(),
        vehicleNo: vehicleNo.trim().slice(0, 60),
        driverName: driverName.trim().slice(0, 80),
        driverMobile: driverMobile.trim().slice(0, 30),
        paymentMethod,
        items: filledItems,
        totalAmount,
        paidAmount: effectivePaid,
        note: note.trim().slice(0, 250),
      };

      if (editingMemo && onEditCashMemo) {
        const updated = await onEditCashMemo(editingMemo, basePayload);
        setSuccessMsg(
          `${docType === 'challan' ? 'ডেলিভারি চালান' : 'ক্যাশ মেমো'} (${updated.memoNo}) আপডেট হয়েছে!`
        );
        resetBuilderForm();
      } else {
        const created = await onCreateCashMemo(basePayload, {
          customerId: selectedCustomerId || undefined,
          syncDueToLedger: Boolean(
            selectedCustomerId && !isClosed && syncDueToLedger && remainingDue > 0
          ),
          syncStock: autoDeductStock,
        });
        setSuccessMsg(
          `${docType === 'challan' ? 'ডেলিভারি চালান' : 'ক্যাশ মেমো'} (${created.memoNo}) তৈরি হয়েছে${
            selectedCustomerId && !isClosed && syncDueToLedger && remainingDue > 0
              ? ' ও বাকি টাকা কাস্টমারের খাতায় যুক্ত হয়েছে'
              : ''
          }!`
        );
        resetBuilderForm();
        await handleDownloadPdf(created, false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const todayCashSales = useMemo(() => {
    const today = getTodayIsoDate();
    return cashMemos.reduce((sum, m) => {
      if (m.isoDate !== today && !isTodayDateStr(m.dateStr)) return sum;
      const paid = typeof m.paidAmount === 'number' ? m.paidAmount : m.totalAmount;
      if (m.paymentMethod === 'cash' || (m.paymentMethod === 'due' && paid > 0)) {
        return sum + paid;
      }
      return sum;
    }, 0);
  }, [cashMemos]);

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <section className="glass-panel rounded-[28px] overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-[var(--accent-800)] via-[var(--accent-700)] to-sky-900 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-white/15 border border-white/25 flex items-center justify-center">
              {docType === 'challan' ? (
                <Truck className="w-5 h-5 text-amber-300" />
              ) : (
                <Receipt className="w-5 h-5 text-amber-300" />
              )}
            </div>
            <div>
              <h2 className="font-display-bn text-base sm:text-lg font-bold">
                নগদ ক্যাশ মেমো ও ডেলিভারি চালান
              </h2>
              <p className="text-[11px] text-rose-100/85">
                সরাসরি নগদ বিক্রি বা গাড়ি-ড্রাইভারসহ ডেলিভারি চালান A4 PDF বানান
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-rose-100/85">আজকের নগদ মেমো বিক্রি</p>
            <p className="font-display-bn text-xl font-extrabold font-mono-num text-[#FCE89C]">
              ৳ {formatAmount(todayCashSales, fmt)}
            </p>
          </div>
        </div>

        {/* Mode Toggle */}
        <div className="p-4 bg-white/85 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-full text-xs font-bold">
            <button
              type="button"
              onClick={() => setDocType('cash_memo')}
              className={`px-4 py-2 rounded-full cursor-pointer transition-all ${
                docType === 'cash_memo' ? 'glass-btn-crimson text-white' : 'text-slate-700'
              }`}
            >
              নগদ ক্যাশ মেমো
            </button>
            <button
              type="button"
              onClick={() => setDocType('challan')}
              className={`px-4 py-2 rounded-full cursor-pointer transition-all ${
                docType === 'challan' ? 'bg-sky-700 text-white shadow-sm' : 'text-slate-700'
              }`}
            >
              ডেলিভারি চালান (ট্রাক/ভ্যান)
            </button>
          </div>
          <span className="text-xs font-bold text-slate-600 font-mono-num">
            {docType === 'challan' ? 'চালান নং:' : 'মেমো নং:'}{' '}
            <strong className="accent-text">{formatNumberText(nextMemoNo, fmt)}</strong>
          </span>
        </div>
      </section>

      {/* Builder Form */}
      <form onSubmit={handleSubmit} className="glass-card rounded-[28px] p-5 space-y-4">
        {editingMemo && (
          <div className="p-3 bg-amber-50/90 border border-amber-200 rounded-2xl flex items-center justify-between gap-2 text-xs font-bold text-amber-950">
            <span>
              সম্পাদনা চলছে: {editingMemo.memoNo} ({editingMemo.customerName})
            </span>
            <button
              type="button"
              onClick={resetBuilderForm}
              className="px-2.5 py-1 rounded-full bg-white border border-amber-300 text-amber-900 inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>বাতিল</span>
            </button>
          </div>
        )}
        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold accent-text">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-semibold text-emerald-800">
            {successMsg}
          </div>
        )}

        {/* Quick pick from existing customers */}
        {customers.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-600">খাতার কাস্টমার থেকে বসান:</span>
            <select
              value={selectedCustomerId}
              onChange={(e) => handleQuickSelectCustomer(e.target.value)}
              className="px-3 py-1.5 text-xs font-semibold glass-input rounded-xl max-w-xs"
            >
              <option value="">-- নগদ / নতুন ক্রেতা --</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.address ? `(${c.address})` : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Buyer Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="ক্রেতার নাম *"
            required
            maxLength={120}
            className="px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
          />
          <input
            type="text"
            value={customerMobile}
            onChange={(e) => setCustomerMobile(e.target.value)}
            placeholder="ক্রেতার মোবাইল (ঐচ্ছিক)"
            maxLength={30}
            className="px-3.5 py-2.5 text-sm glass-input rounded-xl font-mono-num focus:outline-none focus:border-[var(--accent-600)]"
          />
          <input
            type="text"
            value={customerAddress}
            onChange={(e) => setCustomerAddress(e.target.value)}
            placeholder={docType === 'challan' ? 'ডেলিভারি সাইট / ঠিকানা' : 'ঠিকানা (ঐচ্ছিক)'}
            maxLength={160}
            className="px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
          />
          <input
            type="text"
            value={siteName}
            onChange={(e) => setSiteName(e.target.value)}
            placeholder="প্রজেক্ট / সাইট (ঐচ্ছিক)"
            maxLength={80}
            className="px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
          />
        </div>

        {/* Transport & Driver Info (always visible for Challan, optional for Cash Memo) */}
        <div className="p-3.5 rounded-2xl bg-sky-50/70 border border-sky-200/80 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-sky-900 inline-flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5" />
              <span>গাড়ি ও ড্রাইভারের তথ্য ({docType === 'challan' ? 'চালানের জন্য' : 'ঐচ্ছিক'})</span>
            </p>
            {recentTransportPresets.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold text-sky-700">সাম্প্রতিক:</span>
                {recentTransportPresets.map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      if (preset.vehicleNo) setVehicleNo(preset.vehicleNo);
                      if (preset.driverName) setDriverName(preset.driverName);
                      if (preset.driverMobile) setDriverMobile(preset.driverMobile);
                    }}
                    className="px-2.5 py-1 text-[11px] font-bold text-sky-900 bg-white hover:bg-sky-100 border border-sky-200 rounded-full cursor-pointer transition-colors"
                  >
                    {[preset.vehicleNo, preset.driverName].filter(Boolean).join(' · ')}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={vehicleNo}
              onChange={(e) => setVehicleNo(e.target.value)}
              placeholder="ট্রাক / ট্রলি / ভ্যান নং"
              maxLength={60}
              className="px-3 py-2 text-xs sm:text-sm glass-input rounded-xl"
            />
            <input
              type="text"
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              placeholder="ড্রাইভারের নাম"
              maxLength={80}
              className="px-3 py-2 text-xs sm:text-sm glass-input rounded-xl"
            />
            <input
              type="text"
              value={driverMobile}
              onChange={(e) => setDriverMobile(e.target.value)}
              placeholder="ড্রাইভারের মোবাইল"
              maxLength={30}
              className="px-3 py-2 text-xs sm:text-sm glass-input rounded-xl font-mono-num"
            />
          </div>
        </div>

        {/* Materials Serial Table */}
        <div className="border border-slate-200/90 rounded-2xl overflow-hidden bg-white/85">
          <div className="grid grid-cols-[minmax(86px,1.15fr)_minmax(54px,0.85fr)_minmax(60px,0.9fr)_minmax(76px,1fr)] gap-1.5 px-3 py-2 bg-slate-100/90 border-b border-slate-200 text-[11px] font-bold text-slate-600">
            <span>মালামাল</span>
            <span className="text-center">পরিমাণ</span>
            <span className="text-center">দর (৳)</span>
            <span className="text-right pr-1">মোট (৳)</span>
          </div>
          <div className="divide-y divide-slate-200/70">
            {CONSTRUCTION_MATERIALS.map((preset, idx) => {
              const row = rows.find((r) => r.id === preset.id)!;
              const active = parseFlexibleNumber(row.amount) > 0 || row.quantity.trim() !== '';
              const categoryStocks = stockItems.filter((s) =>
                matchesStockCategory(s, preset.id)
              );
              const pickedStock = row.stockItemId
                ? stockItems.find((s) => s.id === row.stockItemId)
                : categoryStocks.length === 1 &&
                  (categoryStocks[0].materialId === preset.id || categoryStocks[0].label === preset.id)
                ? categoryStocks[0]
                : undefined;

              return (
                <div
                  key={preset.id}
                  className={`px-3 py-2 ${active ? 'bg-rose-50/60' : ''}`}
                >
                  <div className="grid grid-cols-[minmax(86px,1.15fr)_minmax(54px,0.85fr)_minmax(60px,0.9fr)_minmax(76px,1fr)] gap-1.5 items-center">
                    <div className="min-w-0">
                      <span className="text-xs sm:text-sm font-bold text-slate-900 block truncate">
                        {formatNumberText(idx + 1, fmt)}. {preset.label}
                      </span>
                      <div className="flex flex-wrap items-center gap-1 mt-0.5">
                        <select
                          value={row.unit}
                          onChange={(e) => updateRow(preset.id, 'unit', e.target.value)}
                          aria-label={`${preset.label} একক`}
                          className="text-[10px] text-slate-600 glass-input rounded px-1 py-0.5 focus:outline-none focus:border-[var(--accent-600)]"
                        >
                          {getUnitOptionsForMaterial(preset.id, row.unit).map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                        {pickedStock && (
                          <span className="text-[10px] font-mono-num font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                            স্টক: {formatNumberText(pickedStock.quantity, fmt)}
                          </span>
                        )}
                      </div>
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={row.quantity}
                      onChange={(e) => updateRow(preset.id, 'quantity', e.target.value)}
                      placeholder="০"
                      className="w-full h-9 px-1.5 text-xs sm:text-sm text-center glass-input rounded-xl font-mono-num"
                    />
                    <input
                      type="text"
                      inputMode="decimal"
                      value={row.rate}
                      onChange={(e) => updateRow(preset.id, 'rate', e.target.value)}
                      placeholder="দর"
                      className="w-full h-9 px-1.5 text-xs sm:text-sm text-center glass-input rounded-xl font-mono-num"
                    />
                    <input
                      type="text"
                      inputMode="decimal"
                      value={row.amount}
                      onChange={(e) => updateRow(preset.id, 'amount', e.target.value)}
                      placeholder="০"
                      className="w-full h-9 px-2 text-xs sm:text-sm text-right font-bold glass-input rounded-xl font-mono-num accent-text"
                    />
                  </div>
                  {categoryStocks.length > 0 &&
                    (preset.id === 'সিমেন্ট' || categoryStocks.length > 1 || row.stockItemId) && (
                      <div className="mt-1.5">
                        <select
                          value={row.stockItemId}
                          onChange={(e) => updateRow(preset.id, 'stockItemId', e.target.value)}
                          className="w-full sm:w-auto max-w-full px-2.5 py-1 text-[11px] font-bold text-sky-900 bg-sky-50/90 border border-sky-200 rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
                        >
                          <option value="">সাধারণ {preset.label} (কোম্পানি বাছুন)</option>
                          {categoryStocks.map((stk) => {
                            const sRate =
                              stockSellRates[stk.materialId] ||
                              stockSellRates[stk.label] ||
                              shop.materialRates?.[stk.materialId] ||
                              0;
                            return (
                              <option key={stk.id} value={stk.id}>
                                {stk.label} — স্টক {formatNumberText(stk.quantity, fmt)} {stk.unit}
                                {sRate > 0 ? ` · দর ৳${formatAmount(sRate, fmt)}` : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    )}
                  {preset.id === 'অন্যান্য' && active && !row.stockItemId && (
                    <input
                      type="text"
                      value={row.customName}
                      onChange={(e) => updateRow(preset.id, 'customName', e.target.value)}
                      placeholder="মালামালের নাম লিখুন (যেমন: পাথর, টিন...)"
                      className="mt-1.5 w-full px-3 py-1.5 text-xs glass-input rounded-xl"
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* Dedicated Extra Charges: গাড়ি ভাড়া & লেবার / মজুরি */}
          <div className="p-3 bg-sky-50/55 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="flex items-center gap-1 text-[11px] font-bold text-sky-900 mb-1">
                <Truck className="w-3.5 h-3.5 text-sky-700" />
                <span>গাড়ি ভাড়া (৳)</span>
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={transportChargeText}
                onChange={(e) => setTransportChargeText(e.target.value)}
                placeholder="যেমন: ৮০০"
                className="w-full h-9 px-3 text-xs sm:text-sm font-bold glass-input rounded-xl font-mono-num"
              />
            </div>
            <div>
              <label className="flex items-center gap-1 text-[11px] font-bold text-indigo-900 mb-1">
                <Users className="w-3.5 h-3.5 text-indigo-700" />
                <span>লেবার / মজুরি (৳)</span>
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={laborChargeText}
                onChange={(e) => setLaborChargeText(e.target.value)}
                placeholder="যেমন: ৩০০"
                className="w-full h-9 px-3 text-xs sm:text-sm font-bold glass-input rounded-xl font-mono-num"
              />
            </div>
          </div>

          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
            <span className="text-xs sm:text-sm text-slate-700">
              মালামাল ৳{formatAmount(materialsSubtotal, fmt)}
              {(transportCharge > 0 || laborCharge > 0) &&
                ` + ভাড়া/লেবার ৳${formatAmount(transportCharge + laborCharge, fmt)}`}
              {' · '}সর্বমোট বিল:
            </span>
            <span className="text-lg accent-text font-mono-num">
              ৳ {formatAmount(totalAmount, fmt)}
            </span>
          </div>
        </div>

        {/* Payment Method & Note */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">পরিশোধের ধরন</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as CashMemoPaymentMethod)}
              className="w-full px-3 py-2.5 text-sm font-semibold glass-input rounded-xl"
            >
              <option value="cash">নগদ পরিশোধ</option>
              <option value="bank">ব্যাংক / বিকাশ</option>
              <option value="due">বাকি চালান</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              জমা টাকা (ফাঁকা রাখলে পূর্ণ বিল)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={paidText}
              onChange={(e) => setPaidText(e.target.value)}
              placeholder={String(totalAmount)}
              className="w-full px-3.5 py-2.5 text-sm font-bold glass-input rounded-xl font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">মন্তব্য (ঐচ্ছিক)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ভাড়া ক্রেতা বহন করবে / বিশেষ নোট"
              maxLength={250}
              className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl"
            />
          </div>
        </div>

        {selectedCustomerId && !isClosed && remainingDue > 0 && (
          <label className="flex items-center gap-2.5 p-3 rounded-2xl bg-amber-50/90 border border-amber-200 cursor-pointer text-xs font-bold text-amber-950">
            <input
              type="checkbox"
              checked={syncDueToLedger}
              onChange={(e) => setSyncDueToLedger(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent-700)] rounded"
            />
            <span>
              অপরিশোধিত বাকি ৳ {formatAmount(remainingDue, fmt)} স্বয়ংক্রিয়ভাবে কাস্টমারের হালখাতায় যোগ করুন
            </span>
          </label>
        )}

        {!editingMemo && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-50/90 border border-slate-200/80">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-800">
                গোডাউন স্টক থেকে অটো বাদ: {autoDeductStock ? 'চালু (ON)' : 'বন্ধ (OFF)'}
              </p>
              <p className="text-[11px] text-slate-500">
                {autoDeductStock
                  ? 'মেমো সেভ করলে তালিকাভুক্ত মাল স্টক থেকে অটো কমে যাবে।'
                  : 'বন্ধ আছে — মেমো সেভ হবে, স্টক পরিবর্তন হবে না।'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoDeductStock}
              onClick={() => onToggleAutoDeductStock?.(!autoDeductStock)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer shrink-0 ${
                autoDeductStock
                  ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                  : 'bg-slate-200 text-slate-700 border-slate-300'
              }`}
            >
              <span>{autoDeductStock ? 'চালু (ON)' : 'বন্ধ (OFF)'}</span>
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={saving || filledItems.length === 0}
          className="w-full py-3.5 text-sm sm:text-base font-bold text-white glass-btn-crimson disabled:opacity-45 rounded-full inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <FileText className="w-4 h-4" />
          <span>
            {saving
              ? 'সংরক্ষণ হচ্ছে...'
              : editingMemo
              ? `পরিবর্তন সেভ করুন (${editingMemo.memoNo})`
              : docType === 'challan'
              ? 'ডেলিভারি চালান সেভ ও PDF ডাউনলোড'
              : 'নগদ ক্যাশ মেমো সেভ ও PDF ডাউনলোড'}
          </span>
        </button>
      </form>

      {/* Saved Cash Memos & Challans List */}
      <section className="glass-card rounded-[28px] overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between">
          <h3 className="font-display-bn text-base font-bold text-slate-900">
            পূর্বের মেমো ও চালান ({formatNumberText(cashMemos.length, fmt)})
          </h3>
        </div>
        {cashMemos.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            এখনো কোনো নগদ মেমো বা চালান তৈরি করা হয়নি।
          </div>
        ) : (
          <div className="divide-y divide-slate-200/75">
            {cashMemos.map((memo) => (
              <div
                key={memo.id}
                className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        memo.docType === 'challan'
                          ? 'bg-sky-50 text-sky-800 border border-sky-200'
                          : 'bg-rose-50 accent-text border border-rose-200'
                      }`}
                    >
                      {memo.docType === 'challan' ? 'চালান' : 'ক্যাশ মেমো'} · {memo.memoNo}
                    </span>
                    <span className="font-bold text-sm text-slate-900">{memo.customerName}</span>
                    {memo.siteName && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                        সাইট: {memo.siteName}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                    {formatNumberText(memo.dateStr, fmt)} · {memo.items.map((i) => i.material).join(', ')}
                    {memo.vehicleNo ? ` · গাড়ি: ${memo.vehicleNo}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-bold text-sm text-slate-900 font-mono-num">
                    ৳ {formatAmount(memo.totalAmount, fmt)}
                  </span>
                  <button
                    type="button"
                    disabled={exportingId === memo.id}
                    onClick={() => void handleDownloadPdf(memo, false)}
                    title="PDF ডাউনলোড"
                    className="px-3 py-1.5 text-xs font-bold text-white glass-btn-crimson rounded-full inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPdfEditMemo(memo);
                      setPdfDraft({
                        shopName: shop.shopName,
                        shopPhone: shop.shopPhone,
                        shopAddress: shop.shopAddress,
                        badgeTitle:
                          memo.docType === 'challan' ? 'ডেলিভারি চালান' : 'নগদ ক্যাশ মেমো',
                        memoNo: memo.memoNo,
                        dateStr: memo.dateStr,
                        customerName: memo.customerName,
                        customerMobile: memo.customerMobile,
                        customerAddress: memo.customerAddress,
                        vehicleNo: memo.vehicleNo,
                        driverName: memo.driverName,
                        driverMobile: memo.driverMobile,
                        note: memo.note,
                        footerMotto: '“নামায কায়েম করুন”',
                      });
                      setCustomPdfResult(null);
                    }}
                    title="PDF এডিট করে ডাউনলোড"
                    className="px-2.5 py-1.5 text-xs font-bold text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-full inline-flex items-center gap-1 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">PDF এডিট</span>
                  </button>
                  {onEditCashMemo && (
                    <button
                      type="button"
                      onClick={() => startEditMemo(memo)}
                      title="সম্পাদনা করুন"
                      className="p-2 text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-full cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {memo.customerMobile && toEnDigits(memo.customerMobile).replace(/\D/g, '').length >= 10 && (
                    <a
                      href={`https://wa.me/${(() => {
                        const d = toEnDigits(memo.customerMobile).replace(/\D/g, '');
                        return d.startsWith('01') && d.length === 11 ? `88${d}` : d;
                      })()}?text=${encodeURIComponent(
                        `আসসালামু আলাইকুম ${memo.customerName},\n${shop.shopName} (${memo.memoNo})\nতারিখ: ${memo.dateStr}\nমালামাল: ${memo.items.map((i) => `${i.material} (${i.quantity} ${i.unit})`).join(', ')}\nমোট বিল: ${formatAmount(memo.totalAmount, 'bn')} টাকা\nজমা: ${formatAmount(memo.paidAmount, 'bn')} টাকা\nধন্যবাদ।`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="WhatsApp-এ মেমো পাঠান"
                      className="p-2 text-green-700 bg-green-50 border border-green-200 rounded-full"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                    <button
                      type="button"
                      disabled={exportingId === memo.id}
                      onClick={() => void handleDownloadPdf(memo, true)}
                      title="WhatsApp / শেয়ার"
                      className="p-2 text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {confirmDeleteMemoId === memo.id ? (
                    <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-full px-2 py-0.5">
                      <button
                        type="button"
                        onClick={async () => {
                          setConfirmDeleteMemoId(null);
                          await onDeleteCashMemo(memo);
                        }}
                        className="px-2 py-0.5 text-[11px] font-bold text-white bg-[var(--accent-700)] rounded-full cursor-pointer"
                      >
                        মুছুন
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteMemoId(null)}
                        className="px-1.5 py-0.5 text-[11px] font-bold text-slate-600 cursor-pointer"
                      >
                        না
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteMemoId(memo.id)}
                      title="মুছে ফেলুন"
                      className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-full cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Cash Memo / Challan PDF Editor Modal */}
      {pdfEditMemo &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[65] bg-slate-900/55 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setPdfEditMemo(null);
              setCustomPdfResult(null);
            }
          }}
        >
          <div className="glass-modal w-full sm:max-w-xl max-h-[92vh] sm:rounded-3xl rounded-t-3xl flex flex-col overflow-hidden animate-modal-rise">
            <div className="px-5 py-3.5 bg-white/95 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="font-display-bn text-base font-extrabold text-slate-900 inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="w-4 h-4 text-sky-700" />
                  <span>PDF এডিট করুন ({pdfEditMemo.memoNo})</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  ডাউনলোডের আগে শিরোনাম, তারিখ, গাড়ি/ড্রাইভার বা নোট নিজের মতো বদলে নিন
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPdfEditMemo(null);
                  setCustomPdfResult(null);
                }}
                className="p-2 text-slate-500 hover:bg-slate-100 rounded-full cursor-pointer"
                aria-label="বন্ধ"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">ব্যাজ শিরোনাম</label>
                  <input
                    type="text"
                    value={pdfDraft.badgeTitle ?? ''}
                    onChange={(e) => setPdfDraft((p) => ({ ...p, badgeTitle: e.target.value }))}
                    className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">তারিখ</label>
                  <input
                    type="text"
                    value={pdfDraft.dateStr ?? ''}
                    onChange={(e) => setPdfDraft((p) => ({ ...p, dateStr: e.target.value }))}
                    className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">দোকানের নাম</label>
                  <input
                    type="text"
                    value={pdfDraft.shopName ?? ''}
                    onChange={(e) => setPdfDraft((p) => ({ ...p, shopName: e.target.value }))}
                    className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">দোকানের ফোন</label>
                  <input
                    type="text"
                    value={pdfDraft.shopPhone ?? ''}
                    onChange={(e) => setPdfDraft((p) => ({ ...p, shopPhone: e.target.value }))}
                    className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">ক্রেতার নাম</label>
                  <input
                    type="text"
                    value={pdfDraft.customerName ?? ''}
                    onChange={(e) => setPdfDraft((p) => ({ ...p, customerName: e.target.value }))}
                    className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">ঠিকানা / সাইট</label>
                  <input
                    type="text"
                    value={pdfDraft.customerAddress ?? ''}
                    onChange={(e) => setPdfDraft((p) => ({ ...p, customerAddress: e.target.value }))}
                    className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">গাড়ি নম্বর</label>
                  <input
                    type="text"
                    value={pdfDraft.vehicleNo ?? ''}
                    onChange={(e) => setPdfDraft((p) => ({ ...p, vehicleNo: e.target.value }))}
                    className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">ড্রাইভারের নাম</label>
                  <input
                    type="text"
                    value={pdfDraft.driverName ?? ''}
                    onChange={(e) => setPdfDraft((p) => ({ ...p, driverName: e.target.value }))}
                    className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">বিশেষ মন্তব্য / নোট</label>
                  <input
                    type="text"
                    value={pdfDraft.note ?? ''}
                    onChange={(e) => setPdfDraft((p) => ({ ...p, note: e.target.value }))}
                    className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">নিচের স্লোগান</label>
                  <input
                    type="text"
                    value={pdfDraft.footerMotto ?? ''}
                    onChange={(e) => setPdfDraft((p) => ({ ...p, footerMotto: e.target.value }))}
                    className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl"
                  />
                </div>
              </div>

              {customPdfResult && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs">
                  <span className="font-bold text-emerald-900">✓ {customPdfResult.fileName} তৈরি হয়েছে!</span>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={customPdfResult.url}
                      download={customPdfResult.fileName}
                      className="px-3 py-1 font-bold text-white bg-emerald-700 rounded-full inline-flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      <span>সেভ</span>
                    </a>
                    <a
                      href={customPdfResult.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1 font-bold text-emerald-800 bg-white border border-emerald-300 rounded-full inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>খুলুন</span>
                    </a>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setPdfEditMemo(null);
                    setCustomPdfResult(null);
                  }}
                  className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 rounded-full cursor-pointer"
                >
                  বন্ধ করুন
                </button>
                <button
                  type="button"
                  disabled={exportingId === pdfEditMemo.id}
                  onClick={() => void handleDownloadPdf(pdfEditMemo, false, pdfDraft)}
                  className="px-5 py-2 text-xs font-bold text-white glass-btn-crimson disabled:opacity-50 rounded-full inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{exportingId === pdfEditMemo.id ? 'তৈরি হচ্ছে...' : 'কাস্টম PDF ডাউনলোড'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
}
