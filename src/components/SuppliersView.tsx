import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Search,
  Share2,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  CONSTRUCTION_MATERIALS,
  LABOR_CHARGE_LABEL,
  TRANSPORT_CHARGE_LABEL,
  formatMaterialSummary,
  getUnitOptionsForMaterial,
  matchesStockCategory,
} from '../constants/materials.ts';
import type {
  ShopProfile,
  StockItem,
  Supplier,
  SupplierTransaction,
  SupplierTransactionType,
} from '../types.ts';
import {
  formatAmount,
  formatNumberText,
  getAvatarTone,
  getBengaliInitial,
  getTelHref,
  getTodayDateLabel,
  parseFlexibleNumber,
  toEnDigits,
} from '../utils/bengali.ts';
import {
  generateSupplierStatementPdf,
  type GeneratedPdfResult,
} from '../utils/pdfGenerator.ts';

function getOffsetIsoDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isoToDisplayDate(iso: string, fmt: 'bn' | 'en'): string {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return getTodayDateLabel(fmt);
  const [, yyyy, mm, dd] = match;
  const label = `${dd}.${mm}.${yyyy.slice(-2)}`;
  return formatNumberText(label, fmt);
}

function displayDateToIso(dateStr: string): string {
  const clean = toEnDigits(dateStr || '').trim();
  const isoMatch = clean.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  const dmyMatch = clean.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{2,4})$/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    const yy = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
    return `${yy}-${mm}-${dd}`;
  }
  return '';
}

const SUPPLIER_CATEGORIES = [
  'ইটভাটা',
  'সিমেন্ট ডিলার',
  'রড কোম্পানি',
  'বালু মহাজন',
  'পাথর/কংক্রিট',
  'অন্যান্য মহাজন',
] as const;

interface PurchaseRowState {
  id: string;
  stockItemId: string;
  customName: string;
  quantity: string;
  unit: string;
  rate: string;
  amount: string;
  manualAmount: boolean;
}

function createInitialPurchaseRows(
  stockCosts?: Record<string, number>,
  materialUnits?: Record<string, string>
): PurchaseRowState[] {
  return CONSTRUCTION_MATERIALS.map((mat) => {
    const defaultCost = stockCosts?.[mat.id];
    return {
      id: mat.id,
      stockItemId: '',
      customName: '',
      quantity: '',
      unit: materialUnits?.[mat.id] || mat.defaultUnit,
      rate: typeof defaultCost === 'number' && defaultCost > 0 ? String(defaultCost) : '',
      amount: '',
      manualAmount: false,
    };
  });
}

interface ManualPurchaseLine {
  id: string;
  itemDetail: string;
  quantityText: string;
  amountText: string;
}

interface SupplierTxPayload {
  supplier: Supplier;
  type: SupplierTransactionType;
  amount: number;
  dateStr: string;
  note: string;
  material?: string;
  quantity?: string;
  unit?: string;
  stockItemId?: string;
  syncStock?: boolean;
}

interface SuppliersViewProps {
  suppliers: Supplier[];
  supplierTransactions: SupplierTransaction[];
  stockItems?: StockItem[];
  stockCosts?: Record<string, number>;
  materialUnits?: Record<string, string>;
  autoAddStock?: boolean;
  onToggleAutoAddStock?: (val: boolean) => void;
  shop: ShopProfile;
  onAddSupplier: (payload: {
    name: string;
    company: string;
    category: string;
    mobile: string;
    address: string;
    totalPayable: number;
    totalPaid: number;
    notes: string;
  }) => Promise<void>;
  onEditSupplier?: (
    supplier: Supplier,
    updates: {
      name: string;
      company: string;
      category: string;
      mobile: string;
      address: string;
      totalPayable: number;
      totalPaid: number;
      notes: string;
    }
  ) => Promise<void>;
  onDeleteSupplier: (supplier: Supplier) => Promise<void>;
  onAddSupplierTransaction: (payload: SupplierTxPayload) => Promise<void>;
  onAddSupplierTransactions?: (payloads: SupplierTxPayload[]) => Promise<void>;
  onSaveStockCost?: (materialId: string, cost: number) => void;
  onEditSupplierTransaction?: (
    oldTx: SupplierTransaction,
    updates: {
      type: SupplierTransactionType;
      amount: number;
      dateStr: string;
      note: string;
      material?: string;
      quantity?: string;
      unit?: string;
      stockItemId?: string;
    },
    supplier: Supplier
  ) => Promise<void>;
  onDeleteSupplierTransaction?: (tx: SupplierTransaction, supplier: Supplier) => Promise<void>;
}

export function SuppliersView({
  suppliers,
  supplierTransactions,
  stockItems = [],
  stockCosts = {},
  materialUnits = {},
  autoAddStock = false,
  onToggleAutoAddStock,
  shop,
  onAddSupplier,
  onEditSupplier,
  onDeleteSupplier,
  onAddSupplierTransaction,
  onAddSupplierTransactions,
  onSaveStockCost,
  onEditSupplierTransaction,
  onDeleteSupplierTransaction,
}: SuppliersViewProps) {
  const fmt = shop.numeralFormat;

  const [searchQuery, setSearchQuery] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);

  // Add / Edit Supplier form state
  const [sName, setSName] = useState('');
  const [sCompany, setSCompany] = useState('');
  const [sCategory, setSCategory] = useState<string>(SUPPLIER_CATEGORIES[0]);
  const [sMobile, setSMobile] = useState('');
  const [sAddress, setSAddress] = useState('');
  const [sOpeningPayable, setSOpeningPayable] = useState('');
  const [sOpeningPaid, setSOpeningPaid] = useState('');
  const [sNotes, setSNotes] = useState('');
  const [savingSupplier, setSavingSupplier] = useState(false);
  const [supplierError, setSupplierError] = useState<string | null>(null);

  // Supplier transaction form state
  const [txType, setTxType] = useState<SupplierTransactionType>('purchase');
  const [purchaseEntryMode, setPurchaseEntryMode] = useState<'table' | 'manual'>('table');
  const [txAmount, setTxAmount] = useState('');
  const [txIsoDate, setTxIsoDate] = useState(() => getOffsetIsoDate(0));
  const [txDate, setTxDate] = useState(() => isoToDisplayDate(getOffsetIsoDate(0), fmt));
  const [txChallanNo, setTxChallanNo] = useState('');
  const [txVehicleNo, setTxVehicleNo] = useState('');
  const [txNote, setTxNote] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'purchase' | 'paid'>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [purchaseRows, setPurchaseRows] = useState<PurchaseRowState[]>(() =>
    createInitialPurchaseRows(stockCosts, materialUnits)
  );
  const [manualLines, setManualLines] = useState<ManualPurchaseLine[]>([
    { id: 'ml_1', itemDetail: '', quantityText: '', amountText: '' },
  ]);
  const [transportChargeText, setTransportChargeText] = useState('');
  const [laborChargeText, setLaborChargeText] = useState('');
  const [instantPayText, setInstantPayText] = useState('');
  const [instantPayChannel, setInstantPayChannel] = useState<'cash_paid' | 'bank_paid'>('cash_paid');
  const [savingTx, setSavingTx] = useState(false);
  const [txFeedback, setTxFeedback] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [confirmDeleteSupplier, setConfirmDeleteSupplier] = useState(false);
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(null);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [editTxType, setEditTxType] = useState<SupplierTransactionType>('purchase');
  const [editTxAmount, setEditTxAmount] = useState('');
  const [editTxDate, setEditTxDate] = useState('');
  const [editTxIsoDate, setEditTxIsoDate] = useState('');
  const [editTxNote, setEditTxNote] = useState('');
  const [editTxMaterial, setEditTxMaterial] = useState('');
  const [editTxStockItemId, setEditTxStockItemId] = useState('');
  const [editTxQty, setEditTxQty] = useState('');
  const [editTxUnit, setEditTxUnit] = useState(() => materialUnits?.['সিমেন্ট'] || 'বস্তা');
  const [savingEditTx, setSavingEditTx] = useState(false);
  const [exportingStatementPdf, setExportingStatementPdf] = useState(false);
  const [statementPdfResult, setStatementPdfResult] = useState<GeneratedPdfResult | null>(null);
  const [statementPdfError, setStatementPdfError] = useState<string | null>(null);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === selectedSupplierId) ?? null,
    [suppliers, selectedSupplierId]
  );

  const selectedTxs = useMemo(() => {
    if (!selectedSupplier) return [];
    return [...supplierTransactions]
      .filter((t) => t.supplierId === selectedSupplier.id)
      .sort((a, b) => {
        const isoA = displayDateToIso(a.dateStr);
        const isoB = displayDateToIso(b.dateStr);
        if (isoA && isoB && isoA !== isoB) return isoB.localeCompare(isoA);
        return 0;
      });
  }, [supplierTransactions, selectedSupplier]);

  const filteredGroupedTxs = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const qEn = toEnDigits(q);
    const filtered = selectedTxs.filter((tx) => {
      if (historyFilter === 'purchase' && tx.type !== 'purchase') return false;
      if (historyFilter === 'paid' && tx.type === 'purchase') return false;
      if (!q) return true;
      return (
        (tx.material || '').toLowerCase().includes(q) ||
        (tx.note || '').toLowerCase().includes(q) ||
        tx.dateStr.toLowerCase().includes(q) ||
        toEnDigits(tx.dateStr).includes(qEn) ||
        String(tx.amount).includes(qEn)
      );
    });

    const groups: Array<{
      dateKey: string;
      displayDate: string;
      purchaseTotal: number;
      paidTotal: number;
      items: SupplierTransaction[];
    }> = [];
    const map = new Map<string, (typeof groups)[number]>();

    filtered.forEach((tx) => {
      const iso = displayDateToIso(tx.dateStr);
      const dateKey = iso || tx.dateStr || 'unknown';
      const displayDate = iso ? isoToDisplayDate(iso, fmt) : formatNumberText(tx.dateStr || 'তারিখ নেই', fmt);
      let grp = map.get(dateKey);
      if (!grp) {
        grp = { dateKey, displayDate, purchaseTotal: 0, paidTotal: 0, items: [] };
        map.set(dateKey, grp);
        groups.push(grp);
      }
      grp.items.push(tx);
      if (tx.type === 'purchase') grp.purchaseTotal += tx.amount;
      else grp.paidTotal += tx.amount;
    });

    return { totalCount: filtered.length, groups };
  }, [selectedTxs, historyFilter, historySearch, fmt]);

  const handleSelectTxIsoDate = (nextIso: string) => {
    setTxIsoDate(nextIso);
    if (nextIso) {
      setTxDate(isoToDisplayDate(nextIso, fmt));
    }
  };

  const todayIsoStr = getOffsetIsoDate(0);
  const yesterdayIsoStr = getOffsetIsoDate(-1);
  const twoDaysAgoIsoStr = getOffsetIsoDate(-2);
  const isPastDateEntry = Boolean(txIsoDate && txIsoDate !== todayIsoStr);

  const totals = useMemo(() => {
    return suppliers.reduce(
      (acc, s) => {
        acc.payable += s.totalPayable;
        acc.paid += s.totalPaid;
        acc.remaining += Math.max(0, s.totalPayable - s.totalPaid);
        return acc;
      },
      { payable: 0, paid: 0, remaining: 0 }
    );
  }, [suppliers]);

  const filteredSuppliers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return suppliers;
    const qEn = toEnDigits(q);
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.company.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        toEnDigits(s.mobile).includes(qEn)
    );
  }, [suppliers, searchQuery]);

  const openEditSupplierModal = (sup: Supplier) => {
    setEditingSupplier(sup);
    setSName(sup.name);
    setSCompany(sup.company);
    setSCategory(sup.category || SUPPLIER_CATEGORIES[0]);
    setSMobile(sup.mobile);
    setSAddress(sup.address);
    setSOpeningPayable(String(sup.totalPayable));
    setSOpeningPaid(String(sup.totalPaid));
    setSNotes(sup.notes);
    setSupplierError(null);
    setAddModalOpen(true);
  };

  const closeSupplierFormModal = () => {
    setAddModalOpen(false);
    setEditingSupplier(null);
    setSupplierError(null);
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim()) {
      setSupplierError('মহাজন / সাপ্লায়ারের নাম লিখুন।');
      return;
    }
    setSavingSupplier(true);
    setSupplierError(null);
    try {
      const cleanData = {
        name: sName.trim().slice(0, 120),
        company: sCompany.trim().slice(0, 120),
        category: (sCategory || SUPPLIER_CATEGORIES[0]).slice(0, 50),
        mobile: sMobile.trim().slice(0, 30),
        address: sAddress.trim().slice(0, 120),
        totalPayable: parseFlexibleNumber(sOpeningPayable),
        totalPaid: editingSupplier ? parseFlexibleNumber(sOpeningPaid) : 0,
        notes: sNotes.trim().slice(0, 300),
      };
      if (editingSupplier && onEditSupplier) {
        await onEditSupplier(editingSupplier, cleanData);
      } else {
        await onAddSupplier(cleanData);
      }
      setSName('');
      setSCompany('');
      setSMobile('');
      setSAddress('');
      setSOpeningPayable('');
      setSOpeningPaid('');
      setSNotes('');
      setEditingSupplier(null);
      setAddModalOpen(false);
    } catch (err) {
      setSupplierError(err instanceof Error ? err.message : 'মহাজন সংরক্ষণ করা যায়নি।');
    } finally {
      setSavingSupplier(false);
    }
  };

  const supplierMaterialBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        label: string;
        count: number;
        totalAmount: number;
        unitSums: Map<string, number>;
        rawQuantities: string[];
      }
    >();
    selectedTxs.forEach((tx) => {
      if (tx.type !== 'purchase' || !tx.material) return;
      const key = tx.material.trim();
      if (!key) return;
      const existing = map.get(key) ?? {
        label: key,
        count: 0,
        totalAmount: 0,
        unitSums: new Map<string, number>(),
        rawQuantities: [],
      };
      existing.count += 1;
      existing.totalAmount += tx.amount;
      if (tx.quantity) {
        const numericVal = Number(toEnDigits(tx.quantity).replace(/[^\d.]/g, ''));
        if (Number.isFinite(numericVal) && numericVal > 0) {
          const u = (tx.unit || '').trim();
          existing.unitSums.set(u, Math.round(((existing.unitSums.get(u) ?? 0) + numericVal) * 100) / 100);
        } else {
          existing.rawQuantities.push(tx.unit ? `${tx.quantity} ${tx.unit}` : tx.quantity);
        }
      }
      map.set(key, existing);
    });
    const orderIndex = new Map<string, number>(
      CONSTRUCTION_MATERIALS.map((m, idx) => [m.id, idx])
    );
    return Array.from(map.values())
      .map((entry) => {
        const summedParts = Array.from(entry.unitSums.entries()).map(([u, totalQty]) =>
          u ? `${formatNumberText(totalQty, fmt)} ${u}` : formatNumberText(totalQty, fmt)
        );
        return {
          label: entry.label,
          count: entry.count,
          totalAmount: entry.totalAmount,
          quantities: [...summedParts, ...entry.rawQuantities],
        };
      })
      .sort((a, b) => {
        const idxA = orderIndex.get(a.label) ?? 999;
        const idxB = orderIndex.get(b.label) ?? 999;
        if (idxA !== idxB) return idxA - idxB;
        return a.label.localeCompare(b.label, 'bn');
      });
  }, [selectedTxs, fmt]);

  const updatePurchaseRow = (
    rowId: string,
    field: 'quantity' | 'unit' | 'rate' | 'amount' | 'customName' | 'stockItemId',
    value: string
  ) => {
    setTxError(null);
    setTxFeedback(null);
    setPurchaseRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const next: PurchaseRowState = { ...row, [field]: value };

        if (field === 'stockItemId') {
          const pickedStock = stockItems.find((s) => s.id === value);
          if (pickedStock) {
            next.unit = pickedStock.unit;
            const brandBuyRate =
              stockCosts[pickedStock.materialId] ||
              stockCosts[pickedStock.label] ||
              stockCosts[rowId];
            if (typeof brandBuyRate === 'number' && brandBuyRate > 0) {
              next.rate = String(brandBuyRate);
              next.manualAmount = false;
            }
          } else {
            const preset = CONSTRUCTION_MATERIALS.find((m) => m.id === rowId);
            const fallbackCost = stockCosts[rowId];
            if (preset) next.unit = materialUnits?.[rowId] || preset.defaultUnit;
            next.rate =
              typeof fallbackCost === 'number' && fallbackCost > 0 ? String(fallbackCost) : '';
          }
        }

        if (field === 'quantity' || field === 'rate' || field === 'stockItemId') {
          const qNum = Number(toEnDigits(next.quantity).replace(/[^\d.]/g, ''));
          const rNum = Number(toEnDigits(next.rate).replace(/[^\d.]/g, ''));
          if (Number.isFinite(qNum) && qNum > 0 && Number.isFinite(rNum) && rNum > 0) {
            next.amount = String(Math.round(qNum * rNum));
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

  const resetPurchaseRows = () => {
    setPurchaseRows(createInitialPurchaseRows(stockCosts, materialUnits));
    setManualLines([{ id: 'ml_1', itemDetail: '', quantityText: '', amountText: '' }]);
    setTransportChargeText('');
    setLaborChargeText('');
    setInstantPayText('');
    setTxAmount('');
    setTxError(null);
  };

  const addManualLine = () => {
    setManualLines((prev) => [
      ...prev,
      { id: `ml_${Date.now()}_${prev.length + 1}`, itemDetail: '', quantityText: '', amountText: '' },
    ]);
  };

  const updateManualLine = (
    id: string,
    field: 'itemDetail' | 'quantityText' | 'amountText',
    value: string
  ) => {
    setTxError(null);
    setTxFeedback(null);
    setManualLines((prev) => prev.map((l) => (l.id === id ? { ...l, [field]: value } : l)));
  };

  const removeManualLine = (id: string) => {
    setManualLines((prev) => (prev.length > 1 ? prev.filter((l) => l.id !== id) : prev));
  };

  const filledManualLines = useMemo(
    () =>
      manualLines
        .map((l) => ({
          ...l,
          parsedAmount: parseFlexibleNumber(l.amountText),
        }))
        .filter((l) => l.parsedAmount > 0),
    [manualLines]
  );

  const filledPurchaseRows = useMemo(
    () =>
      purchaseRows
        .map((row) => {
          const pickedStock = row.stockItemId
            ? stockItems.find((s) => s.id === row.stockItemId)
            : undefined;
          const resolvedName = pickedStock
            ? pickedStock.label.slice(0, 40)
            : (row.id === 'অন্যান্য' ? row.customName.trim() || 'অন্যান্য' : row.id).slice(0, 40);
          return {
            ...row,
            pickedStock,
            parsedAmount: parseFlexibleNumber(row.amount),
            parsedRate: parseFlexibleNumber(row.rate),
            displayName: resolvedName,
          };
        })
        .filter((r) => r.parsedAmount > 0),
    [purchaseRows, stockItems]
  );

  const incompletePurchaseRows = useMemo(
    () =>
      purchaseEntryMode === 'table'
        ? purchaseRows.filter(
            (row) => row.quantity.trim() !== '' && parseFlexibleNumber(row.amount) <= 0
          )
        : [],
    [purchaseRows, purchaseEntryMode]
  );

  const hasAnyPurchaseInput =
    purchaseRows.some(
      (r) =>
        r.quantity.trim() !== '' ||
        r.amount.trim() !== '' ||
        r.customName.trim() !== '' ||
        r.stockItemId !== ''
    ) ||
    manualLines.some(
      (l) => l.itemDetail.trim() !== '' || l.quantityText.trim() !== '' || l.amountText.trim() !== ''
    ) ||
    transportChargeText.trim() !== '' ||
    laborChargeText.trim() !== '';

  const purchaseMaterialsTotal =
    purchaseEntryMode === 'manual'
      ? filledManualLines.reduce((sum, l) => sum + l.parsedAmount, 0)
      : filledPurchaseRows.reduce((sum, r) => sum + r.parsedAmount, 0);
  const transportAmount = parseFlexibleNumber(transportChargeText);
  const laborAmount = parseFlexibleNumber(laborChargeText);
  const extraChargesTotal = transportAmount + laborAmount;
  const directPurchaseAmount = parseFlexibleNumber(txAmount);
  const hasItemizedPurchase =
    purchaseEntryMode === 'manual'
      ? filledManualLines.length > 0
      : filledPurchaseRows.length > 0;
  const effectivePurchaseTotal =
    txType === 'purchase'
      ? (hasItemizedPurchase ? purchaseMaterialsTotal : directPurchaseAmount) +
        extraChargesTotal
      : parseFlexibleNumber(txAmount);
  const instantPayAmount = txType === 'purchase' ? parseFlexibleNumber(instantPayText) : 0;

  const handleSubmitTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupplier) return;

    if (txType === 'purchase' && incompletePurchaseRows.length > 0) {
      const names = incompletePurchaseRows.map((r) => r.id).join(', ');
      setTxError(`“${names}” এর পরিমাণ লিখেছেন, কিন্তু মোট টাকা ফাঁকা — কেনা দর বা মোট টাকা দিন।`);
      return;
    }

    if (effectivePurchaseTotal <= 0) {
      setTxError(
        txType === 'purchase'
          ? 'মালামালের তালিকা পূরণ করুন অথবা সরাসরি মোট টাকার পরিমাণ লিখুন।'
          : 'সঠিক টাকার পরিমাণ লিখুন।'
      );
      return;
    }

    setSavingTx(true);
    setTxError(null);
    setTxFeedback(null);

    try {
      const finalDate = (txDate.trim() || getTodayDateLabel(fmt)).slice(0, 40);
      const detailParts: string[] = [];
      if (txChallanNo.trim()) detailParts.push(`চালান #${txChallanNo.trim()}`);
      if (txVehicleNo.trim()) detailParts.push(`গাড়ি: ${txVehicleNo.trim()}`);
      if (txNote.trim()) detailParts.push(txNote.trim());
      const userNote = detailParts.join(' · ');

      if (txType === 'purchase') {
        const payloads: SupplierTxPayload[] = [];

        if (purchaseEntryMode === 'manual' && filledManualLines.length > 0) {
          filledManualLines.forEach((line) => {
            const cleanItem = line.itemDetail.trim().slice(0, 40) || 'মালামাল';
            const cleanQty = line.quantityText.trim().slice(0, 30);
            const autoSummary = cleanQty ? `${cleanItem} — ${cleanQty}` : cleanItem;
            const combinedNote =
              userNote && autoSummary
                ? `${autoSummary} | ${userNote}`.slice(0, 200)
                : (userNote || autoSummary).slice(0, 200);
            payloads.push({
              supplier: selectedSupplier,
              type: 'purchase',
              amount: line.parsedAmount,
              dateStr: finalDate,
              note: combinedNote,
              material: cleanItem,
              quantity: cleanQty || undefined,
              syncStock: autoAddStock,
            });
          });
        } else if (purchaseEntryMode === 'table' && filledPurchaseRows.length > 0) {
          filledPurchaseRows.forEach((row) => {
            const cleanQty = row.quantity.trim().slice(0, 30);
            const cleanUnit = cleanQty ? row.unit.trim().slice(0, 20) : '';
            const cleanRate = row.parsedRate > 0 ? row.parsedRate : 0;
            const autoDetail = formatMaterialSummary({
              material: row.displayName,
              quantity: cleanQty,
              unit: cleanUnit,
              unitPrice: cleanRate,
            });
            const combinedNote =
              userNote && autoDetail
                ? `${autoDetail} — ${userNote}`.slice(0, 200)
                : (userNote || autoDetail).slice(0, 200);

            payloads.push({
              supplier: selectedSupplier,
              type: 'purchase',
              amount: row.parsedAmount,
              dateStr: finalDate,
              note: combinedNote,
              material: row.displayName,
              quantity: cleanQty || undefined,
              unit: cleanUnit || undefined,
              stockItemId: row.pickedStock?.id,
              syncStock: autoAddStock,
            });

            if (cleanRate > 0 && onSaveStockCost) {
              onSaveStockCost(row.pickedStock?.materialId || row.displayName, cleanRate);
            }
          });
        } else if (directPurchaseAmount > 0) {
          payloads.push({
            supplier: selectedSupplier,
            type: 'purchase',
            amount: directPurchaseAmount,
            dateStr: finalDate,
            note: userNote.slice(0, 200),
            syncStock: autoAddStock,
          });
        }

        if (transportAmount > 0) {
          payloads.push({
            supplier: selectedSupplier,
            type: 'purchase',
            amount: transportAmount,
            dateStr: finalDate,
            note: userNote
              ? `${TRANSPORT_CHARGE_LABEL} — ${userNote}`.slice(0, 200)
              : TRANSPORT_CHARGE_LABEL,
            material: TRANSPORT_CHARGE_LABEL,
            syncStock: false,
          });
        }

        if (laborAmount > 0) {
          payloads.push({
            supplier: selectedSupplier,
            type: 'purchase',
            amount: laborAmount,
            dateStr: finalDate,
            note: userNote ? `${LABOR_CHARGE_LABEL} — ${userNote}`.slice(0, 200) : LABOR_CHARGE_LABEL,
            material: LABOR_CHARGE_LABEL,
            syncStock: false,
          });
        }

        if (instantPayAmount > 0) {
          payloads.push({
            supplier: selectedSupplier,
            type: instantPayChannel,
            amount: instantPayAmount,
            dateStr: finalDate,
            note: userNote
              ? `মাল ক্রয়ের সাথে পরিশোধ — ${userNote}`.slice(0, 200)
              : 'মাল ক্রয়ের সাথে সাথে পরিশোধ',
          });
        }

        if (payloads.length > 1 && onAddSupplierTransactions) {
          await onAddSupplierTransactions(payloads);
        } else {
          for (const p of payloads) {
            await onAddSupplierTransaction(p);
          }
        }

        resetPurchaseRows();
        setTxChallanNo('');
        setTxVehicleNo('');
        setTxNote('');
        setTxFeedback(
          `(${finalDate}) মোট ৳ ${formatAmount(effectivePurchaseTotal, fmt)} টাকার ক্রয় হিসাব${
            instantPayAmount > 0 ? ` ও ৳ ${formatAmount(instantPayAmount, fmt)} পরিশোধ` : ''
          } সেভ হয়েছে${autoAddStock ? ' (স্টকে যোগ হয়েছে)' : ' (স্টকে যোগ হয়নি)'}!`
        );
      } else {
        await onAddSupplierTransaction({
          supplier: selectedSupplier,
          type: txType,
          amount: effectivePurchaseTotal,
          dateStr: finalDate,
          note: userNote.slice(0, 200),
        });
        setTxAmount('');
        setTxChallanNo('');
        setTxVehicleNo('');
        setTxNote('');
        setTxFeedback(`(${finalDate}) ৳ ${formatAmount(effectivePurchaseTotal, fmt)} পরিশোধ সেভ হয়েছে!`);
      }
    } catch (err) {
      setTxError(err instanceof Error ? err.message : 'লেনদেন সেভ করা যায়নি।');
    } finally {
      setSavingTx(false);
    }
  };

  const startEditTx = (tx: SupplierTransaction) => {
    setEditingTxId(tx.id);
    setConfirmDeleteTxId(null);
    setEditTxType(tx.type);
    setEditTxAmount(String(tx.amount));
    setEditTxDate(tx.dateStr);
    setEditTxIsoDate(displayDateToIso(tx.dateStr));
    setEditTxNote(tx.note || '');
    setEditTxMaterial(tx.material || '');
    setEditTxStockItemId(tx.stockItemId || '');
    setEditTxQty(tx.quantity || '');
    setEditTxUnit(tx.unit || 'বস্তা');
  };

  const handleSaveEditTx = async (oldTx: SupplierTransaction) => {
    if (!selectedSupplier || !onEditSupplierTransaction) return;
    const amt = parseFlexibleNumber(editTxAmount);
    if (amt <= 0) return;
    setSavingEditTx(true);
    try {
      await onEditSupplierTransaction(
        oldTx,
        {
          type: editTxType,
          amount: amt,
          dateStr: (editTxDate.trim() || oldTx.dateStr).slice(0, 40),
          note: editTxNote.trim().slice(0, 200),
          material: editTxType === 'purchase' && editTxMaterial ? editTxMaterial : undefined,
          quantity: editTxType === 'purchase' && editTxQty.trim() ? editTxQty.trim().slice(0, 30) : undefined,
          unit: editTxType === 'purchase' && editTxQty.trim() ? editTxUnit : undefined,
          stockItemId: editTxType === 'purchase' && editTxStockItemId ? editTxStockItemId : undefined,
        },
        selectedSupplier
      );
      setEditingTxId(null);
    } finally {
      setSavingEditTx(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Summary Header Card */}
      <section className="glass-panel rounded-[28px] overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-900 via-slate-900 to-slate-800 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-white/15 border border-white/25 flex items-center justify-center">
              <Truck className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h2 className="font-display-bn text-base sm:text-lg font-bold">
                মহাজন / সাপ্লায়ার খাতা
              </h2>
              <p className="text-[11px] text-slate-300">
                ইটভাটা, সিমেন্ট ডিলার ও রড কোম্পানির ক্রয় ও পরিশোধের হিসাব
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="px-4 py-2 text-xs sm:text-sm font-bold text-white glass-btn-crimson rounded-full inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন মহাজন</span>
          </button>
        </div>

        <div className="grid grid-cols-3 divide-x divide-slate-200/80 py-4 px-3 text-center bg-white/90">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">মোট দেবো (বাকি)</p>
            <p className="mt-1 text-lg sm:text-xl font-extrabold accent-text font-mono-num">
              ৳ {formatAmount(totals.remaining, fmt)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500">মোট পরিশোধ</p>
            <p className="mt-1 text-lg sm:text-xl font-extrabold text-emerald-700 font-mono-num">
              ৳ {formatAmount(totals.paid, fmt)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500">মোট মাল ক্রয়</p>
            <p className="mt-1 text-lg sm:text-xl font-extrabold text-slate-900 font-mono-num">
              ৳ {formatAmount(totals.payable, fmt)}
            </p>
          </div>
        </div>
      </section>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="মহাজনের নাম, কোম্পানি বা মোবাইল খুঁজুন..."
          className="w-full pl-11 pr-4 py-2.5 text-sm glass-input rounded-full focus:outline-none focus:border-[var(--accent-600)]"
        />
      </div>

      {/* Supplier List */}
      <section className="glass-card rounded-[28px] overflow-hidden">
        {filteredSuppliers.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Building2 className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="font-display-bn text-base font-bold text-slate-800">
              এখনো কোনো মহাজন / সাপ্লায়ার যোগ করা হয়নি
            </p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              ইটভাটা, সিমেন্ট ডিলার বা রড সাপ্লায়ার যোগ করে মাল ক্রয় ও পরিশোধের হিসাব রাখুন। চাইলে স্টকে অটো যোগ অপশন অন/অফ রাখতে পারবেন!
            </p>
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="px-5 py-2.5 text-sm font-bold text-white glass-btn-crimson rounded-full inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>প্রথম মহাজন যোগ করুন</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/75">
            {filteredSuppliers.map((sup) => {
              const dueToPay = Math.max(0, sup.totalPayable - sup.totalPaid);
              const telHref = getTelHref(sup.mobile);
              return (
                <div
                  key={sup.id}
                  className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-indigo-50/35 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSupplierId(sup.id);
                      setTxDate(getTodayDateLabel(fmt));
                      setTxError(null);
                      setTxFeedback(null);
                      resetPurchaseRows();
                      setConfirmDeleteSupplier(false);
                      setEditingTxId(null);
                      setConfirmDeleteTxId(null);
                    }}
                    className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div
                      className={`w-11 h-11 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ${getAvatarTone(
                        sup.name
                      )}`}
                    >
                      {getBengaliInitial(sup.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span className="font-display-bn font-bold text-sm sm:text-base text-slate-900 truncate">
                          {sup.name}
                        </span>
                        {sup.category && (
                          <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">
                            {sup.category}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {[sup.company, sup.address, sup.mobile ? formatNumberText(sup.mobile, fmt) : '']
                          .filter(Boolean)
                          .join(' · ') || 'বিস্তারিত দেখতে ক্লিক করুন'}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    {telHref && (
                      <a
                        href={telHref}
                        title="কল করুন"
                        className="p-2 text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full hover:bg-emerald-100"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSupplierId(sup.id);
                        setTxDate(getTodayDateLabel(fmt));
                        setTxError(null);
                        setTxFeedback(null);
                        resetPurchaseRows();
                        setConfirmDeleteSupplier(false);
                        setEditingTxId(null);
                        setConfirmDeleteTxId(null);
                      }}
                      className="flex items-center gap-1.5 text-right cursor-pointer"
                    >
                      <div>
                        <p
                          className={`text-sm sm:text-base font-bold font-mono-num ${
                            dueToPay > 0 ? 'accent-text' : 'text-emerald-700'
                          }`}
                        >
                          ৳ {formatAmount(dueToPay, fmt)}
                        </p>
                        <p className="text-[10px] font-bold text-slate-500">
                          {dueToPay > 0 ? 'দেবো' : 'পরিশোধ'}
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Add / Edit Supplier Modal */}
      {addModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeSupplierFormModal();
            }}
          >
          <div className="glass-modal rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[92vh] overflow-y-auto animate-modal-rise">
            <div className="px-5 py-4 bg-white/95 border-b border-slate-200/80 flex items-center justify-between">
              <h3 className="font-display-bn text-lg font-bold text-slate-900">
                {editingSupplier ? 'মহাজনের তথ্য সংশোধন' : 'নতুন মহাজন / সাপ্লায়ার যোগ'}
              </h3>
              <button
                type="button"
                onClick={closeSupplierFormModal}
                className="p-2 text-slate-500 hover:bg-slate-100 rounded-full cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateSupplier} className="p-5 space-y-3.5">
              {supplierError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold accent-text">
                  {supplierError}
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {SUPPLIER_CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSCategory(c)}
                    className={`px-3 py-1 text-xs font-bold rounded-full cursor-pointer ${
                      sCategory === c ? 'glass-btn-crimson text-white' : 'glass-btn-frosted text-slate-700'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                placeholder="মহাজনের নাম *"
                required
                maxLength={120}
                className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
              />
              <input
                type="text"
                value={sCompany}
                onChange={(e) => setSCompany(e.target.value)}
                placeholder="প্রতিষ্ঠান / ভাটা / কোম্পানির নাম"
                maxLength={120}
                className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={sMobile}
                  onChange={(e) => setSMobile(e.target.value)}
                  placeholder="মোবাইল নম্বর"
                  maxLength={30}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl font-mono-num focus:outline-none focus:border-[var(--accent-600)]"
                />
                <input
                  type="text"
                  value={sAddress}
                  onChange={(e) => setSAddress(e.target.value)}
                  placeholder="ঠিকানা"
                  maxLength={120}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
                />
              </div>
              {editingSupplier ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold accent-text mb-1">মোট ক্রয় (৳)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={sOpeningPayable}
                      onChange={(e) => setSOpeningPayable(e.target.value)}
                      placeholder="০"
                      className="w-full px-3.5 py-2 text-sm font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-[var(--accent-600)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-emerald-700 mb-1">মোট পরিশোধ (৳)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={sOpeningPaid}
                      onChange={(e) => setSOpeningPaid(e.target.value)}
                      placeholder="০"
                      className="w-full px-3.5 py-2 text-sm font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>
              ) : (
                <input
                  type="text"
                  inputMode="decimal"
                  value={sOpeningPayable}
                  onChange={(e) => setSOpeningPayable(e.target.value)}
                  placeholder="পূর্বের বকেয়া পাওনা (যদি থাকে, ৳)"
                  className="w-full px-3.5 py-2.5 text-sm font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-[var(--accent-600)]"
                />
              )}
              <input
                type="text"
                value={sNotes}
                onChange={(e) => setSNotes(e.target.value)}
                placeholder="মন্তব্য / নোট (ঐচ্ছিক)"
                maxLength={300}
                className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
              />
              <button
                type="submit"
                disabled={savingSupplier}
                className="w-full py-3 text-sm font-bold text-white glass-btn-crimson rounded-full cursor-pointer"
              >
                {savingSupplier ? 'সংরক্ষণ হচ্ছে...' : editingSupplier ? 'আপডেট সংরক্ষণ করুন' : 'মহাজন সংরক্ষণ করুন'}
              </button>
            </form>
          </div>
        </div>,
          document.body
        )}

      {/* Supplier Detail & Transaction Modal */}
      {selectedSupplier &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedSupplierId(null);
            }}
          >
            <div className="glass-modal w-full sm:max-w-2xl h-[94dvh] sm:h-auto sm:max-h-[92vh] sm:rounded-3xl rounded-t-3xl flex flex-col overflow-hidden animate-modal-rise">
            <div className="px-4 py-3.5 bg-white/95 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedSupplierId(null)}
                  className="p-2 -ml-1 text-slate-600 hover:bg-slate-100 rounded-full cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <h3 className="font-display-bn text-base font-bold text-slate-900 truncate">
                    {selectedSupplier.name}
                  </h3>
                  <p className="text-xs text-slate-500 truncate">
                    {[selectedSupplier.company, selectedSupplier.category].filter(Boolean).join(' · ')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={exportingStatementPdf}
                  onClick={async () => {
                    setExportingStatementPdf(true);
                    setStatementPdfError(null);
                    try {
                      const res = await generateSupplierStatementPdf({
                        supplier: selectedSupplier,
                        transactions: selectedTxs,
                        shop,
                      });
                      setStatementPdfResult(res);
                    } catch (err) {
                      setStatementPdfError(
                        err instanceof Error ? err.message : 'স্টেটমেন্ট PDF তৈরি করা যায়নি।'
                      );
                    } finally {
                      setExportingStatementPdf(false);
                    }
                  }}
                  title="মহাজন স্টেটমেন্ট A4 PDF"
                  className="px-2.5 py-1.5 text-[11px] font-bold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-full inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{exportingStatementPdf ? 'তৈরি...' : 'A4 PDF'}</span>
                </button>
                {onEditSupplier && (
                  <button
                    type="button"
                    onClick={() => openEditSupplierModal(selectedSupplier)}
                    title="মহাজনের তথ্য এডিট করুন"
                    className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-full cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                )}
                {getTelHref(selectedSupplier.mobile) && (
                  <a
                    href={getTelHref(selectedSupplier.mobile)!}
                    className="p-2 text-emerald-700 hover:bg-emerald-50 rounded-full"
                    title="কল করুন"
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                )}
                {selectedSupplier.mobile && (
                  <a
                    href={(() => {
                      const raw = toEnDigits(selectedSupplier.mobile).replace(/\D/g, '');
                      const phone = raw.startsWith('01') ? `88${raw}` : raw;
                      const due = Math.max(0, selectedSupplier.totalPayable - selectedSupplier.totalPaid);
                      const recent = selectedTxs
                        .slice(0, 6)
                        .map(
                          (t) =>
                            `• ${formatNumberText(t.dateStr, 'bn')} — ${
                              t.type === 'purchase'
                                ? `ক্রয় (${t.material || 'মাল'}${t.quantity ? ` ${t.quantity} ${t.unit ?? ''}` : ''})`
                                : t.type === 'cash_paid'
                                ? 'নগদ শোধ'
                                : 'ব্যাংক শোধ'
                            }: ৳${formatAmount(t.amount, 'bn')}`
                        )
                        .join('\n');
                      const msg =
                        `আসসালামু আলাইকুম ${selectedSupplier.name},\n` +
                        `${shop.shopName} — মহাজন / ডিলার হিসাব:\n` +
                        `• মোট ক্রয়: ৳${formatAmount(selectedSupplier.totalPayable, 'bn')}\n` +
                        `• মোট পরিশোধ: ৳${formatAmount(selectedSupplier.totalPaid, 'bn')}\n` +
                        `• অবশিষ্ট পাওনা: ৳${formatAmount(due, 'bn')}` +
                        (recent ? `\n\nসাম্প্রতিক লেনদেন:\n${recent}` : '') +
                        `\nধন্যবাদ।`;
                      return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
                    })()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 text-green-700 hover:bg-green-50 rounded-full"
                    title="WhatsApp-এ হিসাব পাঠান"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </a>
                )}
                {confirmDeleteSupplier ? (
                  <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-full px-2 py-1">
                    <button
                      type="button"
                      onClick={async () => {
                        const target = selectedSupplier;
                        setConfirmDeleteSupplier(false);
                        setSelectedSupplierId(null);
                        await onDeleteSupplier(target);
                      }}
                      className="px-2.5 py-0.5 text-[11px] font-bold text-white bg-[var(--accent-700)] rounded-full cursor-pointer"
                    >
                      মুছুন
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSupplier(false)}
                      className="px-2 py-0.5 text-[11px] font-bold text-slate-600 cursor-pointer"
                    >
                      না
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteSupplier(true)}
                    title="মহাজন মুছে ফেলুন"
                    className="p-2 text-rose-600 hover:bg-rose-50 rounded-full cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between text-xs font-mono-num shrink-0">
              <span>
                মোট ক্রয়: <strong>৳ {formatAmount(selectedSupplier.totalPayable, fmt)}</strong> · পরিশোধ:{' '}
                <strong className="text-emerald-700">
                  ৳ {formatAmount(selectedSupplier.totalPaid, fmt)}
                </strong>
              </span>
              <span className="text-base font-bold accent-text">
                দেবো: ৳ {formatAmount(Math.max(0, selectedSupplier.totalPayable - selectedSupplier.totalPaid), fmt)}
              </span>
            </div>

            {statementPdfError && (
              <div className="px-5 py-2 bg-rose-50 border-b border-rose-200 text-xs font-semibold accent-text shrink-0">
                {statementPdfError}
              </div>
            )}

            {statementPdfResult && (
              <div className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                <span className="font-bold text-emerald-900 truncate">
                  ✓ {statementPdfResult.fileName} তৈরি হয়েছে
                </span>
                <div className="flex items-center gap-1.5">
                  <a
                    href={statementPdfResult.url}
                    download={statementPdfResult.fileName}
                    className="px-2.5 py-1 font-bold text-white bg-emerald-700 rounded-full inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    <span>সেভ</span>
                  </a>
                  <a
                    href={statementPdfResult.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 font-bold text-emerald-800 bg-white border border-emerald-300 rounded-full inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>খুলুন</span>
                  </a>
                  {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const file = new File(
                            [statementPdfResult.blob],
                            statementPdfResult.fileName,
                            { type: 'application/pdf' }
                          );
                          if (navigator.canShare && navigator.canShare({ files: [file] })) {
                            await navigator.share({
                              files: [file],
                              title: `${selectedSupplier.name} — স্টেটমেন্ট`,
                            });
                          }
                        } catch {
                          // ignore cancel
                        }
                      }}
                      className="px-2.5 py-1 font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-full inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Share2 className="w-3 h-3" />
                      <span>শেয়ার</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setStatementPdfResult(null)}
                    className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                    aria-label="বন্ধ"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto divide-y divide-slate-200/80 pb-10">
              <form onSubmit={handleSubmitTx} className="p-4 sm:p-5 space-y-3.5">
                {txError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold accent-text">
                    {txError}
                  </div>
                )}

                {txFeedback && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-semibold text-emerald-800">
                    {txFeedback}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-full text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setTxType('purchase')}
                    className={`py-2 rounded-full cursor-pointer ${
                      txType === 'purchase' ? 'glass-btn-crimson text-white' : 'text-slate-600'
                    }`}
                  >
                    + মাল কিনলাম
                  </button>
                  <button
                    type="button"
                    onClick={() => setTxType('cash_paid')}
                    className={`py-2 rounded-full cursor-pointer ${
                      txType === 'cash_paid' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    নগদ শোধ
                  </button>
                  <button
                    type="button"
                    onClick={() => setTxType('bank_paid')}
                    className={`py-2 rounded-full cursor-pointer ${
                      txType === 'bank_paid' ? 'bg-sky-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    ব্যাংক শোধ
                  </button>
                </div>

                {/* Prominent Purchase / Past-Date Picker Bar */}
                <div
                  className={`p-3 rounded-2xl border space-y-2 transition-colors ${
                    isPastDateEntry
                      ? 'bg-amber-50/90 border-amber-300'
                      : 'bg-slate-50/90 border-slate-200/90'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <Calendar className="w-3.5 h-3.5 text-[var(--accent-700)]" />
                      <span>কোন তারিখের হিসাব?</span>
                    </span>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { label: 'আজ', iso: todayIsoStr },
                          { label: 'গতকাল', iso: yesterdayIsoStr },
                          { label: 'পরশু', iso: twoDaysAgoIsoStr },
                        ] as const
                      ).map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => handleSelectTxIsoDate(chip.iso)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer border transition-colors ${
                            txIsoDate === chip.iso
                              ? 'bg-[var(--accent-700)] text-white border-[var(--accent-700)]'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                    <label className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700">
                      <span className="shrink-0 text-slate-500">ক্যালেন্ডার:</span>
                      <input
                        type="date"
                        value={txIsoDate}
                        max={todayIsoStr}
                        onChange={(e) => handleSelectTxIsoDate(e.target.value)}
                        className="w-full bg-transparent text-xs font-bold text-slate-900 font-mono-num focus:outline-none cursor-pointer"
                      />
                    </label>
                    <input
                      type="text"
                      value={txDate}
                      onChange={(e) => {
                        setTxDate(e.target.value);
                        const parsed = displayDateToIso(e.target.value);
                        if (parsed) setTxIsoDate(parsed);
                      }}
                      placeholder="তারিখ (যেমন: ০৫.১২.২৬)"
                      className="px-3 py-2 text-xs font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-[var(--accent-600)]"
                    />
                  </div>
                  {isPastDateEntry && (
                    <p className="text-[11px] font-bold text-amber-900">
                      ✓ আগের তারিখে ({formatNumberText(txDate, fmt)}) মাল ক্রয় / লেনদেন যোগ হচ্ছে — ইতিহাসে এই তারিখের ঘরেই সাজানো থাকবে।
                    </p>
                  )}
                </div>

                {txType === 'purchase' && (
                  <div className="space-y-3">
                    {/* Auto Stock Toggle Bar + Entry Mode Switch */}
                    <div className="p-3 rounded-2xl border border-slate-200/90 bg-slate-50/90 flex flex-wrap items-center justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900">
                          মাল কিনলে গোডাউন স্টকে অটো যোগ:{' '}
                          <span className={autoAddStock ? 'text-emerald-700' : 'text-slate-600'}>
                            {autoAddStock ? 'চালু (ON)' : 'বন্ধ (OFF)'}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {autoAddStock
                            ? 'এখন ক্রয় লিখলে গোডাউনের স্টকও অটো বাড়বে।'
                            : 'এখন শুধু মহাজনের খাতায় হিসাব থাকবে, স্টকে অটো যোগ হবে না।'}
                        </p>
                      </div>
                      {onToggleAutoAddStock && (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={autoAddStock}
                          onClick={() => onToggleAutoAddStock(!autoAddStock)}
                          className={`px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 border ${
                            autoAddStock
                              ? 'bg-emerald-600 text-white border-emerald-700'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          <span
                            className={`w-2.5 h-2.5 rounded-full ${
                              autoAddStock ? 'bg-white' : 'bg-slate-400'
                            }`}
                          />
                          <span>{autoAddStock ? 'অটো স্টক: চালু' : 'অটো স্টক: বন্ধ'}</span>
                        </button>
                      )}
                    </div>

                    {/* Switch between Serial Table and Free Manual Entry */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex p-1 bg-slate-100 border border-slate-200/80 rounded-full text-xs font-bold">
                        <button
                          type="button"
                          onClick={() => setPurchaseEntryMode('table')}
                          className={`px-3.5 py-1.5 rounded-full cursor-pointer transition-all ${
                            purchaseEntryMode === 'table'
                              ? 'bg-white accent-text shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          তালিকা থেকে (ইট/বালু/রড)
                        </button>
                        <button
                          type="button"
                          onClick={() => setPurchaseEntryMode('manual')}
                          className={`px-3.5 py-1.5 rounded-full cursor-pointer transition-all ${
                            purchaseEntryMode === 'manual'
                              ? 'bg-white accent-text shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          ম্যানুয়ালি বিস্তারিত লিখুন
                        </button>
                      </div>
                      {hasAnyPurchaseInput && (
                        <button
                          type="button"
                          onClick={resetPurchaseRows}
                          className="text-[11px] font-bold text-slate-500 hover:accent-text cursor-pointer"
                        >
                          সব মুছুন
                        </button>
                      )}
                    </div>

                    {purchaseEntryMode === 'manual' ? (
                      <div className="border border-slate-200/90 rounded-2xl overflow-hidden bg-white/90">
                        <div className="px-3.5 py-2.5 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-slate-900">
                              নিজের মতো মালামাল ও বিবরণ লিখুন (ম্যানুয়াল)
                            </p>
                            <p className="text-[11px] text-slate-500">
                              যেকোনো মালামালের নাম, পরিমাণ ও টাকা লিখে রাখতে পারেন — অথবা নিচে সরাসরি মোট টাকা ও বিস্তারিত নোট দিন।
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={addManualLine}
                            className="px-3 py-1.5 text-[11px] font-bold accent-text bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-full inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Plus className="w-3 h-3" />
                            <span>আরও লাইন</span>
                          </button>
                        </div>
                        <div className="p-3 space-y-2">
                          {manualLines.map((line, idx) => (
                            <div
                              key={line.id}
                              className="grid grid-cols-1 sm:grid-cols-[1.4fr_0.9fr_0.9fr_auto] gap-2 items-center"
                            >
                              <input
                                type="text"
                                value={line.itemDetail}
                                onChange={(e) =>
                                  updateManualLine(line.id, 'itemDetail', e.target.value)
                                }
                                placeholder={`${formatNumberText(idx + 1, fmt)}. মালামালের বিবরণ (যেমন: ১নং ইট / শাহ সিমেন্ট)`}
                                maxLength={40}
                                className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
                              />
                              <input
                                type="text"
                                value={line.quantityText}
                                onChange={(e) =>
                                  updateManualLine(line.id, 'quantityText', e.target.value)
                                }
                                placeholder="পরিমাণ (যেমন: ২,০০০ পিস)"
                                maxLength={30}
                                className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl font-mono-num focus:outline-none focus:border-[var(--accent-600)]"
                              />
                              <input
                                type="text"
                                inputMode="decimal"
                                value={line.amountText}
                                onChange={(e) =>
                                  updateManualLine(line.id, 'amountText', e.target.value)
                                }
                                placeholder="টাকা (৳)"
                                maxLength={15}
                                className="w-full px-3 py-2 text-xs sm:text-sm font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-[var(--accent-600)]"
                              />
                              {manualLines.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeManualLine(line.id)}
                                  title="লাইন সরান"
                                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-full cursor-pointer justify-self-end"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>

                        {/* গাড়ি ভাড়া ও লেবার খরচ */}
                        <div className="px-3 py-2.5 bg-sky-50/55 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                              placeholder="যেমন: ১,২০০ (ঐচ্ছিক)"
                              className="w-full h-9 px-3 text-xs sm:text-sm font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-sky-600"
                            />
                          </div>
                          <div>
                            <label className="flex items-center gap-1 text-[11px] font-bold text-indigo-900 mb-1">
                              <Users className="w-3.5 h-3.5 text-indigo-700" />
                              <span>লেবার / আনলোড খরচ (৳)</span>
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={laborChargeText}
                              onChange={(e) => setLaborChargeText(e.target.value)}
                              placeholder="যেমন: ৫০০ (ঐচ্ছিক)"
                              className="w-full h-9 px-3 text-xs sm:text-sm font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-indigo-600"
                            />
                          </div>
                        </div>

                        {effectivePurchaseTotal > 0 && (
                          <div className="px-3.5 py-2.5 bg-rose-50/90 border-t border-rose-200/80 flex items-center justify-between text-xs font-bold">
                            <span className="text-slate-700">
                              {filledManualLines.length > 0
                                ? `${formatNumberText(filledManualLines.length, fmt)}টি লাইন`
                                : 'ম্যানুয়াল ক্রয়'}
                              {extraChargesTotal > 0
                                ? ` + ভাড়া/লেবার ৳${formatAmount(extraChargesTotal, fmt)}`
                                : ''}
                            </span>
                            <span className="text-sm font-extrabold accent-text font-mono-num">
                              মোট বিল: ৳ {formatAmount(effectivePurchaseTotal, fmt)}
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                    <div className="border border-slate-200/90 rounded-2xl overflow-hidden bg-white/85">
                      <div className="px-3.5 py-2.5 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900">
                            ডিলার থেকে কেনা মালামালের বিস্তারিত তালিকা
                          </p>
                          <p className="text-[11px] text-slate-500">
                            ইট, বালু, রড, সিমেন্ট বা অন্যান্য—যেগুলো এনেছেন পরিমাণ ও কেনা দর লিখুন (
                            {autoAddStock ? 'স্টকে অটো যোগ হবে' : 'স্টকে অটো যোগ বন্ধ আছে'})
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-[minmax(84px,1.15fr)_minmax(54px,0.85fr)_minmax(60px,0.9fr)_minmax(74px,1fr)] gap-1.5 px-2.5 py-2 bg-slate-100/75 border-b border-slate-200/80 text-[11px] font-bold text-slate-600">
                        <span>মালামাল</span>
                        <span className="text-center">পরিমাণ</span>
                        <span className="text-center">কেনা দর (৳)</span>
                        <span className="text-right pr-1">মোট (৳)</span>
                      </div>

                      <div className="divide-y divide-slate-200/70">
                        {CONSTRUCTION_MATERIALS.map((preset, idx) => {
                          const row = purchaseRows.find((r) => r.id === preset.id)!;
                          const rowAmount = parseFlexibleNumber(row.amount);
                          const isActiveRow = rowAmount > 0;
                          const isIncomplete = row.quantity.trim() !== '' && rowAmount <= 0;
                          const categoryStocks = stockItems.filter((s) =>
                            matchesStockCategory(s, preset.id)
                          );
                          const pickedStock = row.stockItemId
                            ? stockItems.find((s) => s.id === row.stockItemId)
                            : categoryStocks.length === 1 &&
                              (categoryStocks[0].materialId === preset.id ||
                                categoryStocks[0].label === preset.id)
                            ? categoryStocks[0]
                            : undefined;
                          const showCustomNameInput =
                            preset.id === 'অন্যান্য' &&
                            !row.stockItemId &&
                            (row.quantity.trim() !== '' ||
                              row.amount.trim() !== '' ||
                              row.customName.trim() !== '');

                          return (
                            <div
                              key={preset.id}
                              className={`px-2.5 py-2 transition-colors ${
                                isActiveRow
                                  ? 'bg-rose-50/75'
                                  : isIncomplete
                                  ? 'bg-amber-50/80'
                                  : 'bg-transparent'
                              }`}
                            >
                              <div className="grid grid-cols-[minmax(84px,1.15fr)_minmax(54px,0.85fr)_minmax(60px,0.9fr)_minmax(74px,1fr)] gap-1.5 items-center">
                                <div className="min-w-0">
                                  <div className="flex items-baseline gap-1">
                                    <span
                                      className={`text-[11px] font-mono-num shrink-0 ${
                                        isActiveRow ? 'accent-text font-bold' : 'text-slate-400'
                                      }`}
                                    >
                                      {formatNumberText(idx + 1, fmt)}.
                                    </span>
                                    <span
                                      className={`text-xs sm:text-sm font-bold truncate ${
                                        isActiveRow ? 'accent-text' : 'text-slate-800'
                                      }`}
                                    >
                                      {preset.label}
                                    </span>
                                  </div>
                                  <div className="pl-3.5 mt-0.5 flex flex-wrap items-center gap-1">
                                    <select
                                      value={row.unit}
                                      onChange={(e) =>
                                        updatePurchaseRow(preset.id, 'unit', e.target.value)
                                      }
                                      aria-label={`${preset.label} একক`}
                                      className="text-[10px] sm:text-[11px] font-medium text-slate-700 glass-input rounded-md px-1 py-0.5 focus:outline-none focus:border-[var(--accent-600)]"
                                    >
                                      {getUnitOptionsForMaterial(preset.id, row.unit).map((u) => (
                                        <option key={u} value={u}>
                                          {u}
                                        </option>
                                      ))}
                                    </select>
                                    {pickedStock && (
                                      <span className="text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700">
                                        স্টক: {formatNumberText(pickedStock.quantity, fmt)}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={row.quantity}
                                  onChange={(e) =>
                                    updatePurchaseRow(preset.id, 'quantity', e.target.value)
                                  }
                                  placeholder="০"
                                  maxLength={20}
                                  aria-label={`${preset.label} পরিমাণ`}
                                  className={`w-full h-9 px-1.5 text-xs sm:text-sm text-center glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)] font-mono-num ${
                                    isActiveRow ? 'border-rose-300 font-semibold' : ''
                                  }`}
                                />

                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={row.rate}
                                  onChange={(e) =>
                                    updatePurchaseRow(preset.id, 'rate', e.target.value)
                                  }
                                  placeholder="দর"
                                  maxLength={15}
                                  aria-label={`${preset.label} কেনা দর`}
                                  className={`w-full h-9 px-1.5 text-xs sm:text-sm text-center glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)] font-mono-num ${
                                    isIncomplete
                                      ? 'border-amber-400'
                                      : isActiveRow
                                      ? 'border-rose-300'
                                      : ''
                                  }`}
                                />

                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={row.amount}
                                  onChange={(e) =>
                                    updatePurchaseRow(preset.id, 'amount', e.target.value)
                                  }
                                  placeholder="৳"
                                  maxLength={15}
                                  aria-label={`${preset.label} মোট টাকা`}
                                  className={`w-full h-9 px-1.5 text-xs sm:text-sm text-right font-bold glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)] font-mono-num ${
                                    isActiveRow ? 'border-rose-400 accent-text' : 'text-slate-900'
                                  }`}
                                />
                              </div>

                              {categoryStocks.length > 0 &&
                                (preset.id === 'সিমেন্ট' ||
                                  categoryStocks.length > 1 ||
                                  row.stockItemId) && (
                                  <div className="mt-1.5 pl-3.5">
                                    <select
                                      value={row.stockItemId}
                                      onChange={(e) =>
                                        updatePurchaseRow(preset.id, 'stockItemId', e.target.value)
                                      }
                                      className="w-full sm:w-auto max-w-full px-2.5 py-1 text-[11px] font-bold text-sky-900 bg-sky-50/90 border border-sky-200 rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
                                    >
                                      <option value="">সাধারণ {preset.label} (কোম্পানি/ব্র্যান্ড বাছুন)</option>
                                      {categoryStocks.map((stk) => {
                                        const cRate =
                                          stockCosts[stk.materialId] ||
                                          stockCosts[stk.label] ||
                                          0;
                                        return (
                                          <option key={stk.id} value={stk.id}>
                                            {stk.label} — স্টক {formatNumberText(stk.quantity, fmt)} {stk.unit}
                                            {cRate > 0 ? ` · কেনা ৳${formatAmount(cRate, fmt)}` : ''}
                                          </option>
                                        );
                                      })}
                                    </select>
                                  </div>
                                )}

                              {showCustomNameInput && (
                                <div className="mt-1.5 pl-3.5">
                                  <input
                                    type="text"
                                    value={row.customName}
                                    onChange={(e) =>
                                      updatePurchaseRow(preset.id, 'customName', e.target.value)
                                    }
                                    placeholder="কী মালামাল? (যেমন: পাথর, তারকাটা, টিন...)"
                                    maxLength={40}
                                    className="w-full px-2.5 py-1.5 text-xs glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)]"
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* গাড়ি ভাড়া ও লেবার খরচ */}
                      <div className="px-3 py-2.5 bg-sky-50/55 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                            placeholder="যেমন: ১,২০০ (ঐচ্ছিক)"
                            className="w-full h-9 px-3 text-xs sm:text-sm font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-sky-600"
                          />
                        </div>
                        <div>
                          <label className="flex items-center gap-1 text-[11px] font-bold text-indigo-900 mb-1">
                            <Users className="w-3.5 h-3.5 text-indigo-700" />
                            <span>লেবার / আনলোড খরচ (৳)</span>
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={laborChargeText}
                            onChange={(e) => setLaborChargeText(e.target.value)}
                            placeholder="যেমন: ৫০০ (ঐচ্ছিক)"
                            className="w-full h-9 px-3 text-xs sm:text-sm font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-indigo-600"
                          />
                        </div>
                      </div>

                      {effectivePurchaseTotal > 0 && (
                        <div className="px-3.5 py-2.5 bg-rose-50/90 border-t border-rose-200/80 flex items-center justify-between text-xs font-bold">
                          <span className="text-slate-700">
                            {filledPurchaseRows.length > 0
                              ? `${formatNumberText(filledPurchaseRows.length, fmt)}টি মালামাল`
                              : 'সরাসরি ক্রয়'}
                            {extraChargesTotal > 0
                              ? ` + ভাড়া/লেবার ৳${formatAmount(extraChargesTotal, fmt)}`
                              : ''}
                          </span>
                          <span className="text-sm font-extrabold accent-text font-mono-num">
                            মোট বিল: ৳ {formatAmount(effectivePurchaseTotal, fmt)}
                          </span>
                        </div>
                      )}
                    </div>
                    )}

                    {/* Optional Instant Payment while buying */}
                    <div className="p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-bold text-emerald-900 shrink-0">
                          সাথে সাথে পরিশোধ (ঐচ্ছিক):
                        </span>
                        <div className="inline-flex p-0.5 bg-white border border-emerald-200 rounded-full text-[10px] font-bold">
                          <button
                            type="button"
                            onClick={() => setInstantPayChannel('cash_paid')}
                            className={`px-2 py-0.5 rounded-full cursor-pointer ${
                              instantPayChannel === 'cash_paid'
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-600'
                            }`}
                          >
                            নগদ
                          </button>
                          <button
                            type="button"
                            onClick={() => setInstantPayChannel('bank_paid')}
                            className={`px-2 py-0.5 rounded-full cursor-pointer ${
                              instantPayChannel === 'bank_paid'
                                ? 'bg-sky-600 text-white'
                                : 'text-slate-600'
                            }`}
                          >
                            ব্যাংক
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={instantPayText}
                        onChange={(e) => setInstantPayText(e.target.value)}
                        placeholder="কত টাকা সাথে সাথে দিলেন (৳)"
                        className="w-full px-3 py-2 text-xs sm:text-sm font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                  </div>
                )}

                {txType === 'purchase' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="flex items-center gap-1 text-[11px] font-bold text-slate-700 mb-1">
                        <FileText className="w-3 h-3 text-slate-500" />
                        <span>চালান / মেমো নং</span>
                      </label>
                      <input
                        type="text"
                        value={txChallanNo}
                        onChange={(e) => setTxChallanNo(e.target.value)}
                        placeholder="যেমন: CH-৪৫০ (ঐচ্ছিক)"
                        maxLength={40}
                        className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl font-mono-num focus:outline-none focus:border-[var(--accent-600)]"
                      />
                    </div>
                    <div>
                      <label className="flex items-center gap-1 text-[11px] font-bold text-slate-700 mb-1">
                        <Truck className="w-3 h-3 text-slate-500" />
                        <span>গাড়ি / ড্রাইভার নং</span>
                      </label>
                      <input
                        type="text"
                        value={txVehicleNo}
                        onChange={(e) => setTxVehicleNo(e.target.value)}
                        placeholder="যেমন: ট্রাক ১৪-২২১০ (ঐচ্ছিক)"
                        maxLength={50}
                        className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
                      />
                    </div>
                  </div>
                )}

                {txType === 'purchase' && hasItemizedPurchase ? (
                  <div className="px-3.5 py-2.5 text-xs sm:text-sm font-bold bg-slate-100/90 border border-slate-200 rounded-xl flex items-center justify-between">
                    <span className="text-slate-600">
                      মোট ক্রয় বিল ({formatNumberText(txDate, fmt)})
                    </span>
                    <span className="accent-text font-mono-num text-base">
                      ৳ {formatAmount(effectivePurchaseTotal, fmt)}
                    </span>
                  </div>
                ) : (
                  <input
                    type="text"
                    inputMode="decimal"
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    placeholder={
                      txType === 'purchase'
                        ? 'অথবা সরাসরি মোট ক্রয়ের টাকা (৳)'
                        : 'পরিশোধের টাকার পরিমাণ (৳)'
                    }
                    className="w-full px-3.5 py-2.5 text-base font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-[var(--accent-600)]"
                  />
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-slate-700">
                      ম্যানুয়াল বিস্তারিত বিবরণ / নোট
                    </label>
                    <span className="text-[10px] text-slate-400 font-mono-num">
                      {formatNumberText(txNote.length, fmt)}/{formatNumberText(200, fmt)}
                    </span>
                  </div>
                  <textarea
                    rows={txType === 'purchase' && purchaseEntryMode === 'manual' ? 3 : 2}
                    value={txNote}
                    onChange={(e) => setTxNote(e.target.value)}
                    placeholder="চালান নং, গাড়ি নং, ড্রাইভার, মালামালের গ্রেড/বিবরণ বা অন্যান্য কথা বিস্তারিত লিখুন..."
                    maxLength={200}
                    className="w-full px-3.5 py-2 text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)] resize-y"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingTx || effectivePurchaseTotal <= 0}
                  className={`w-full py-3 text-sm font-bold text-white rounded-full cursor-pointer disabled:opacity-45 ${
                    txType === 'purchase'
                      ? 'glass-btn-crimson'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {savingTx
                    ? 'সেভ হচ্ছে...'
                    : txType === 'purchase'
                    ? effectivePurchaseTotal > 0
                      ? `মাল ক্রয় নিশ্চিত করুন (৳ ${formatAmount(effectivePurchaseTotal, fmt)})`
                      : 'মাল ক্রয় নিশ্চিত করুন'
                    : 'পরিশোধ নিশ্চিত করুন'}
                </button>
              </form>

              {/* Serial Material-Wise Purchase Breakdown */}
              {supplierMaterialBreakdown.length > 0 && (
                <div className="p-5 space-y-2.5">
                  <h4 className="text-xs font-bold text-slate-600">
                    এই ডিলার থেকে ক্রয়কৃত মালামালের মোট হিসাব (সিরিয়াল)
                  </h4>
                  <div className="border border-slate-200/85 rounded-2xl overflow-hidden divide-y divide-slate-200/70 bg-white/80">
                    <div className="grid grid-cols-[1.2fr_1.4fr_auto] gap-2 px-3.5 py-2 bg-slate-50/90 text-[11px] font-bold text-slate-600">
                      <span>মালামাল</span>
                      <span>মোট পরিমাণ</span>
                      <span className="text-right">মোট ক্রয় (৳)</span>
                    </div>
                    {supplierMaterialBreakdown.map((item, idx) => (
                      <div
                        key={item.label}
                        className="grid grid-cols-[1.2fr_1.4fr_auto] gap-2 px-3.5 py-2.5 items-center"
                      >
                        <div className="flex items-baseline gap-1.5 min-w-0">
                          <span className="text-xs text-slate-400 font-mono-num shrink-0">
                            {formatNumberText(idx + 1, fmt)}.
                          </span>
                          <span className="text-sm font-bold text-slate-900 truncate">
                            {item.label}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs text-slate-700 truncate font-mono-num">
                            {item.quantities.length > 0
                              ? formatNumberText(item.quantities.join(', '), fmt)
                              : '—'}
                          </p>
                          <p className="text-[10px] text-slate-500 font-mono-num">
                            {formatNumberText(item.count, fmt)} চালান/বার
                          </p>
                        </div>
                        <span className="text-sm font-bold accent-text font-mono-num text-right whitespace-nowrap">
                          ৳ {formatAmount(item.totalAmount, fmt)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-slate-700">
                    তারিখ অনুযায়ী লেনদেন ইতিহাস ({formatNumberText(filteredGroupedTxs.totalCount, fmt)})
                  </h4>
                  <div className="inline-flex p-0.5 bg-slate-100 border border-slate-200 rounded-full text-[11px] font-bold">
                    {(
                      [
                        { id: 'all', label: 'সব' },
                        { id: 'purchase', label: 'মাল ক্রয়' },
                        { id: 'paid', label: 'পরিশোধ' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setHistoryFilter(f.id)}
                        className={`px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                          historyFilter === f.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {selectedTxs.length > 2 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="তারিখ, মাল, চালান নং বা টাকা দিয়ে খুঁজুন..."
                      className="w-full pl-8 pr-3 py-2 text-xs glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
                    />
                  </div>
                )}

                {filteredGroupedTxs.groups.length === 0 ? (
                  <p className="text-xs text-slate-400 py-5 text-center">কোনো লেনদেন পাওয়া যায়নি।</p>
                ) : (
                  <div className="space-y-3.5">
                    {filteredGroupedTxs.groups.map((grp) => (
                      <div key={grp.dateKey} className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100/90 border border-slate-200/75 text-[11px] font-bold">
                          <span className="inline-flex items-center gap-1 text-slate-800 font-mono-num">
                            <Calendar className="w-3 h-3 text-[var(--accent-700)]" />
                            <span>{grp.displayDate}</span>
                          </span>
                          <div className="flex items-center gap-2 font-mono-num">
                            {grp.purchaseTotal > 0 && (
                              <span className="accent-text">
                                ক্রয়: ৳{formatAmount(grp.purchaseTotal, fmt)}
                              </span>
                            )}
                            {grp.paidTotal > 0 && (
                              <span className="text-emerald-700">
                                শোধ: ৳{formatAmount(grp.paidTotal, fmt)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          {grp.items.map((tx) =>
                            editingTxId === tx.id ? (
                              <div
                                key={tx.id}
                                className="p-3 rounded-2xl bg-amber-50/90 border border-amber-300 space-y-2 text-xs"
                              >
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                                  <select
                                    value={editTxType}
                                    onChange={(e) => setEditTxType(e.target.value as SupplierTransactionType)}
                                    className="px-2 py-1.5 font-bold glass-input rounded-xl"
                                  >
                                    <option value="purchase">মাল ক্রয়</option>
                                    <option value="cash_paid">নগদ শোধ</option>
                                    <option value="bank_paid">ব্যাংক শোধ</option>
                                  </select>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={editTxAmount}
                                    onChange={(e) => setEditTxAmount(e.target.value)}
                                    placeholder="টাকা (৳)"
                                    className="px-2.5 py-1.5 font-bold glass-input rounded-xl font-mono-num"
                                  />
                                  <input
                                    type="date"
                                    value={editTxIsoDate}
                                    onChange={(e) => {
                                      setEditTxIsoDate(e.target.value);
                                      if (e.target.value) {
                                        setEditTxDate(isoToDisplayDate(e.target.value, fmt));
                                      }
                                    }}
                                    className="col-span-2 sm:col-span-1 px-2 py-1.5 glass-input rounded-xl font-mono-num font-bold"
                                  />
                                </div>
                          {editTxType === 'purchase' && (
                            <div className="grid grid-cols-3 gap-1.5">
                              <select
                                value={editTxMaterial}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setEditTxMaterial(val);
                                  const preset = CONSTRUCTION_MATERIALS.find((m) => m.id === val);
                                  if (preset) setEditTxUnit(materialUnits?.[val] || preset.defaultUnit);
                                }}
                                className="px-2 py-1.5 glass-input rounded-xl font-semibold"
                              >
                                <option value="">মালামাল</option>
                                {CONSTRUCTION_MATERIALS.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.label}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={editTxQty}
                                onChange={(e) => setEditTxQty(e.target.value)}
                                placeholder="পরিমাণ"
                                className="px-2 py-1.5 glass-input rounded-xl font-mono-num"
                              />
                              <select
                                value={editTxUnit}
                                onChange={(e) => setEditTxUnit(e.target.value)}
                                aria-label="একক"
                                className="px-2 py-1.5 font-semibold glass-input rounded-xl focus:outline-none"
                              >
                                {getUnitOptionsForMaterial(editTxMaterial, editTxUnit).map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                              {stockItems.length > 0 && (
                                <select
                                  value={editTxStockItemId}
                                  onChange={(e) => setEditTxStockItemId(e.target.value)}
                                  className="col-span-3 px-2 py-1.5 glass-input rounded-xl font-semibold"
                                >
                                  <option value="">সাধারণ স্টক (অটো ম্যাচ)</option>
                                  {stockItems.map((stk) => (
                                    <option key={stk.id} value={stk.id}>
                                      {stk.label} ({formatNumberText(stk.quantity, fmt)} {stk.unit})
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          )}
                          <input
                            type="text"
                            value={editTxNote}
                            onChange={(e) => setEditTxNote(e.target.value)}
                            placeholder="নোট / চালান নং"
                            className="w-full px-2.5 py-1.5 glass-input rounded-xl"
                          />
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingTxId(null)}
                              className="px-3 py-1 rounded-full bg-slate-200 text-slate-700 font-bold cursor-pointer"
                            >
                              বাতিল
                            </button>
                            <button
                              type="button"
                              disabled={savingEditTx}
                              onClick={() => void handleSaveEditTx(tx)}
                              className="px-3 py-1 rounded-full bg-emerald-600 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{savingEditTx ? '...' : 'সেভ করুন'}</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          key={tx.id}
                          className="px-3.5 py-2.5 rounded-2xl bg-white border border-slate-200/85 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900">
                              {tx.type === 'purchase'
                                ? `${tx.material || 'মাল ক্রয়'}${tx.quantity ? ` · ${formatNumberText(tx.quantity, fmt)} ${tx.unit ?? ''}` : ''}`
                                : tx.type === 'cash_paid'
                                ? 'নগদ পরিশোধ'
                                : 'ব্যাংক/বিকাশ পরিশোধ'}
                            </p>
                            {tx.note && (
                              <p className="text-[11px] text-slate-500 font-mono-num whitespace-pre-line break-words mt-0.5">
                                {formatNumberText(tx.note, fmt)}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`font-bold text-sm font-mono-num ${
                                tx.type === 'purchase' ? 'accent-text' : 'text-emerald-700'
                              }`}
                            >
                              {tx.type === 'purchase' ? '+' : '−'} ৳ {formatAmount(tx.amount, fmt)}
                            </span>
                            {onEditSupplierTransaction && (
                              <button
                                type="button"
                                onClick={() => startEditTx(tx)}
                                title="সম্পাদনা করুন"
                                className="p-1.5 text-slate-400 hover:text-indigo-700 rounded-full cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {onDeleteSupplierTransaction && (
                              confirmDeleteTxId === tx.id ? (
                                <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-full px-1.5 py-0.5">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      setConfirmDeleteTxId(null);
                                      await onDeleteSupplierTransaction(tx, selectedSupplier);
                                    }}
                                    className="px-2 py-0.5 text-[10px] font-bold text-white bg-[var(--accent-700)] rounded-full cursor-pointer"
                                  >
                                    মুছুন
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteTxId(null)}
                                    className="px-1.5 py-0.5 text-[10px] font-bold text-slate-600 cursor-pointer"
                                  >
                                    না
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteTxId(tx.id)}
                                  title="মুছে ফেলুন"
                                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-full cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      )
                    )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
}
