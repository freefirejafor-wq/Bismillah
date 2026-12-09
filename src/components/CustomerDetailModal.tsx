import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  MessageCircle,
  MessageSquare,
  NotebookPen,
  Package,
  Pencil,
  Phone,
  Tag,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  CONSTRUCTION_MATERIALS,
  LABOR_CHARGE_LABEL,
  TRANSPORT_CHARGE_LABEL,
  buildMaterialBreakdownGroups,
  extractUserRemarkFromNote,
  formatMaterialSummary,
  getUnitOptionsForMaterial,
  matchesStockCategory,
} from '../constants/materials.ts';
import type {
  Customer,
  HalkhataSession,
  NumeralFormat,
  ShopProfile,
  StockItem,
  Transaction,
  TransactionSubmitPayload,
  TransactionType,
} from '../types.ts';
import {
  buildSmsReminderUrl,
  buildWhatsAppReminderUrl,
  formatAmount,
  formatIsoDateDisplay,
  formatIsoToShortDate,
  formatNumberText,
  formatSerial,
  getAdvanceBalance,
  getAvatarTone,
  getBengaliInitial,
  getCustomerAgingInfo,
  getPromiseDateStatus,
  getRemainingBalance,
  getTelHref,
  getTodayDateLabel,
  getTodayIsoDate,
  getYesterdayIsoDate,
  parseDateStrToIso,
  parseFlexibleNumber,
  toEnDigits,
} from '../utils/bengali.ts';

interface CustomerDetailModalProps {
  customer: Customer | null;
  transactions: Transaction[];
  shop: ShopProfile;
  halkhata: HalkhataSession;
  stockItems?: StockItem[];
  stockSellRates?: Record<string, number>;
  materialUnits?: Record<string, string>;
  defaultDeductStockOnSale?: boolean;
  onToggleDefaultDeductStock?: (val: boolean) => void;
  isClosed: boolean;
  creditLimit?: number;
  onUpdateCreditLimit?: (customerId: string, limit: number) => void;
  onClose: () => void;
  onSubmitTransaction: (payload: TransactionSubmitPayload) => Promise<void>;
  onSubmitTransactions?: (payloads: TransactionSubmitPayload[]) => Promise<void>;
  onEditTransaction?: (
    oldTx: Transaction,
    updates: {
      type: TransactionType;
      amount: number;
      dateStr: string;
      note: string;
      material?: string;
      quantity?: string;
      unit?: string;
      unitPrice?: number;
      stockItemId?: string;
      siteName?: string;
    },
    customer: Customer
  ) => Promise<void>;
  onDeleteTransaction: (tx: Transaction, customer: Customer) => Promise<void>;
  onEditCustomer: (customer: Customer) => void;
  onShowReceipt: (customer: Customer) => void;
  onOpenMarketRates?: () => void;
  onUpdatePromiseDate?: (customer: Customer, promiseDate: string) => Promise<void>;
}

interface MaterialRowState {
  id: string;
  stockItemId: string;
  customName: string;
  quantity: string;
  unit: string;
  rate: string;
  amount: string;
  detail: string;
  manualAmount: boolean;
}

function createInitialMaterialRows(
  materialRates?: Record<string, number>,
  materialUnits?: Record<string, string>
): MaterialRowState[] {
  return CONSTRUCTION_MATERIALS.map((mat) => {
    const defaultRate = materialRates?.[mat.id];
    return {
      id: mat.id,
      stockItemId: '',
      customName: '',
      quantity: '',
      unit: materialUnits?.[mat.id] || mat.defaultUnit,
      rate: typeof defaultRate === 'number' && defaultRate > 0 ? String(defaultRate) : '',
      amount: '',
      detail: '',
      manualAmount: false,
    };
  });
}

export function CustomerDetailModal({
  customer,
  transactions,
  shop,
  halkhata,
  stockItems = [],
  stockSellRates = {},
  materialUnits = {},
  defaultDeductStockOnSale = true,
  onToggleDefaultDeductStock,
  isClosed,
  creditLimit = 0,
  onUpdateCreditLimit,
  onClose,
  onSubmitTransaction,
  onSubmitTransactions,
  onEditTransaction,
  onDeleteTransaction,
  onEditCustomer,
  onShowReceipt,
  onOpenMarketRates,
  onUpdatePromiseDate,
}: CustomerDetailModalProps) {
  const fmt: NumeralFormat = shop.numeralFormat;

  // 3-mode entry: "দিলাম/বেচা" (due_added), "পেলাম" (cash/bank), "ফেরত / ছাড়" (return/discount)
  const [activeSide, setActiveSide] = useState<'pelam' | 'dilam' | 'adjust'>('pelam');
  const [paymentChannel, setPaymentChannel] = useState<'cash' | 'bank'>('cash');
  const [adjustType, setAdjustType] = useState<'return' | 'discount'>('return');
  const [dilamText, setDilamText] = useState('');
  const [pelamText, setPelamText] = useState('');
  const [adjustText, setAdjustText] = useState('');
  const [returnMaterial, setReturnMaterial] = useState<string>(CONSTRUCTION_MATERIALS[0].id);
  const [returnStockId, setReturnStockId] = useState('');
  const [returnQty, setReturnQty] = useState('');
  const [returnUnit, setReturnUnit] = useState<string>(
    () => materialUnits?.[CONSTRUCTION_MATERIALS[0].id] || CONSTRUCTION_MATERIALS[0].defaultUnit
  );
  const [returnRate, setReturnRate] = useState('');
  const [restoreStockOnReturn, setRestoreStockOnReturn] = useState(true);
  const [siteInput, setSiteInput] = useState('');

  const [transportChargeText, setTransportChargeText] = useState('');
  const [laborChargeText, setLaborChargeText] = useState('');
  const [deductStockOnSale, setDeductStockOnSale] = useState(defaultDeductStockOnSale);

  // Straight serial construction materials state (ইট → বালু → রড → সিমেন্ট → কনক্রিট → রিং → অন্যান্য)
  const [materialRows, setMaterialRows] = useState<MaterialRowState[]>(() =>
    createInitialMaterialRows(shop.materialRates, materialUnits)
  );

  const [dateStr, setDateStr] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [sendSmsAfterSave, setSendSmsAfterSave] = useState<boolean>(false);
  const [showDateInput, setShowDateInput] = useState<boolean>(false);

  const [saving, setSaving] = useState(false);
  const [savingPromiseDate, setSavingPromiseDate] = useState(false);
  const [editingLimit, setEditingLimit] = useState(false);
  const [limitInput, setLimitInput] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(null);
  const [deletingTxId, setDeletingTxId] = useState<string | null>(null);

  // Inline Transaction Edit state
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [editTxType, setEditTxType] = useState<TransactionType>('cash');
  const [editTxAmount, setEditTxAmount] = useState('');
  const [editTxDate, setEditTxDate] = useState('');
  const [editTxIsoDate, setEditTxIsoDate] = useState('');
  const [editTxNote, setEditTxNote] = useState('');
  const [editTxSite, setEditTxSite] = useState('');
  const [editTxMaterial, setEditTxMaterial] = useState('');
  const [editTxQty, setEditTxQty] = useState('');
  const [editTxUnit, setEditTxUnit] = useState('');
  const [editTxRate, setEditTxRate] = useState('');
  const [editTxError, setEditTxError] = useState<string | null>(null);
  const [savingTxEdit, setSavingTxEdit] = useState(false);

  // Date picker ISO synced with dateStr, plus expandable material groups & history filter
  const [isoDateInput, setIsoDateInput] = useState<string>(() => getTodayIsoDate());
  const [expandedMaterial, setExpandedMaterial] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<string>('all');

  useEffect(() => {
    if (!customer) return;
    setActiveSide('pelam');
    setPaymentChannel('cash');
    setAdjustType('return');
    setDilamText('');
    setPelamText('');
    setAdjustText('');
    setReturnMaterial(CONSTRUCTION_MATERIALS[0].id);
    setReturnStockId('');
    setReturnQty('');
    setReturnUnit(
      materialUnits?.[CONSTRUCTION_MATERIALS[0].id] || CONSTRUCTION_MATERIALS[0].defaultUnit
    );
    setReturnRate('');
    setRestoreStockOnReturn(true);
    setSiteInput(customer.siteName ?? '');
    setTransportChargeText('');
    setLaborChargeText('');
    setMaterialRows(createInitialMaterialRows(shop.materialRates, materialUnits));
    const todayIso = getTodayIsoDate();
    setIsoDateInput(todayIso);
    setDateStr(getTodayDateLabel(fmt));
    setNote('');
    setSendSmsAfterSave(false);
    setShowDateInput(false);
    setFeedback(null);
    setError(null);
    setConfirmDeleteTxId(null);
    setEditingTxId(null);
    setEditTxError(null);
    setExpandedMaterial(null);
    setHistoryFilter('all');
  }, [customer?.id, fmt]);

  useEffect(() => {
    setDeductStockOnSale(defaultDeductStockOnSale);
  }, [defaultDeductStockOnSale, customer?.id]);

  // Sync updated shop default market rates & default units live into the serial table
  useEffect(() => {
    if (!customer) return;
    setMaterialRows((prev) =>
      prev.map((row) => {
        const nextDefault = shop.materialRates?.[row.id];
        const nextRateStr =
          typeof nextDefault === 'number' && nextDefault > 0 ? String(nextDefault) : '';
        const qNum = Number(toEnDigits(row.quantity).replace(/[^\d.]/g, ''));
        const nextUnit =
          !row.stockItemId && !row.quantity.trim() && materialUnits?.[row.id]
            ? materialUnits[row.id]
            : row.unit;
        if (!row.manualAmount && Number.isFinite(qNum) && qNum > 0 && nextDefault && nextDefault > 0) {
          return {
            ...row,
            unit: nextUnit,
            rate: nextRateStr,
            amount: String(Math.round(qNum * nextDefault)),
          };
        }
        return {
          ...row,
          unit: nextUnit,
          rate: nextRateStr,
        };
      })
    );
  }, [shop.materialRates, materialUnits, customer?.id]);

  const customerTransactions = useMemo(() => {
    if (!customer) return [];
    return transactions.filter((t) => t.customerId === customer.id);
  }, [transactions, customer]);

  const materialBreakdown = useMemo(() => {
    const groups = buildMaterialBreakdownGroups(customerTransactions, (v) =>
      formatNumberText(v, fmt)
    );
    const orderIndex = new Map<string, number>(
      CONSTRUCTION_MATERIALS.map((m, idx) => [m.id, idx])
    );
    return groups.sort((a, b) => {
      const idxA = orderIndex.get(a.material) ?? 999;
      const idxB = orderIndex.get(b.material) ?? 999;
      if (idxA !== idxB) return idxA - idxB;
      return b.totalAmount - a.totalAmount;
    });
  }, [customerTransactions, fmt]);

  const filteredTransactions = useMemo(() => {
    if (historyFilter === 'all') return customerTransactions;
    if (historyFilter === '__payments__') {
      return customerTransactions.filter((t) => t.type === 'cash' || t.type === 'bank');
    }
    if (historyFilter === '__adjust__') {
      return customerTransactions.filter((t) => t.type === 'return' || t.type === 'discount');
    }
    return customerTransactions.filter(
      (t) => (t.material?.trim() || 'অন্যান্য বাকি') === historyFilter && t.type === 'due_added'
    );
  }, [customerTransactions, historyFilter]);

  if (!customer) return null;

  const updateMaterialRow = (
    rowId: string,
    field: 'quantity' | 'unit' | 'rate' | 'amount' | 'customName' | 'stockItemId' | 'detail',
    value: string
  ) => {
    setActiveSide('dilam');
    setPelamText('');
    setFeedback(null);
    setError(null);

    setMaterialRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const next: MaterialRowState = { ...row, [field]: value };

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

  const resetMaterialRows = () => {
    setMaterialRows(createInitialMaterialRows(shop.materialRates, materialUnits));
    setDilamText('');
    setTransportChargeText('');
    setLaborChargeText('');
    setError(null);
  };

  const filledMaterialRows = materialRows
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
    .filter((row) => row.parsedAmount > 0);

  const incompleteMaterialRows = materialRows.filter(
    (row) => row.quantity.trim() !== '' && parseFlexibleNumber(row.amount) <= 0
  );

  const hasAnyRowInput =
    materialRows.some(
      (row) =>
        row.quantity.trim() !== '' ||
        row.amount.trim() !== '' ||
        row.customName.trim() !== '' ||
        row.detail.trim() !== '' ||
        row.stockItemId !== ''
    ) ||
    transportChargeText.trim() !== '' ||
    laborChargeText.trim() !== '';

  const hasSavedRates = Object.values(shop.materialRates ?? {}).some(
    (v) => typeof v === 'number' && v > 0
  );

  const materialsTotal = filledMaterialRows.reduce((sum, r) => sum + r.parsedAmount, 0);
  const transportAmount = parseFlexibleNumber(transportChargeText);
  const laborAmount = parseFlexibleNumber(laborChargeText);
  const extraChargesTotal = transportAmount + laborAmount;
  const directDilamAmount = parseFlexibleNumber(dilamText);

  const entryType: TransactionType =
    activeSide === 'dilam'
      ? 'due_added'
      : activeSide === 'adjust'
      ? adjustType
      : paymentChannel;
  const parsedAmount =
    activeSide === 'dilam'
      ? (filledMaterialRows.length > 0 ? materialsTotal : directDilamAmount) + extraChargesTotal
      : activeSide === 'adjust'
      ? parseFlexibleNumber(adjustText)
      : parseFlexibleNumber(pelamText);

  const currentRemaining = getRemainingBalance(customer);
  const currentAdvance = getAdvanceBalance(customer);
  const nextCashPaid = entryType === 'cash' ? customer.cashPaid + parsedAmount : customer.cashPaid;
  const nextBankPaid = entryType === 'bank' ? customer.bankPaid + parsedAmount : customer.bankPaid;
  const nextTotalDue =
    entryType === 'due_added'
      ? customer.totalDue + parsedAmount
      : entryType === 'return' || entryType === 'discount'
      ? Math.max(0, customer.totalDue - parsedAmount)
      : customer.totalDue;
  const nextRemaining = Math.max(0, nextTotalDue - nextCashPaid - nextBankPaid);
  const nextAdvance = Math.max(0, nextCashPaid + nextBankPaid - nextTotalDue);

  const selectedMaterialsSummaryLabel = (() => {
    const names = filledMaterialRows.map((r) => r.displayName);
    if (transportAmount > 0) names.push(TRANSPORT_CHARGE_LABEL);
    if (laborAmount > 0) names.push(LABOR_CHARGE_LABEL);
    if (names.length === 1) return names[0];
    if (names.length > 1) return `${formatNumberText(names.length, fmt)}টি খাত (${names.join(', ')})`;
    return 'নতুন বাকি';
  })();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isClosed) return;

    if (activeSide === 'dilam' && incompleteMaterialRows.length > 0) {
      const names = incompleteMaterialRows.map((r) => r.id).join(', ');
      setError(`“${names}” এর পরিমাণ/দর লিখেছেন, কিন্তু মোট টাকা খালি আছে — দর বা মোট টাকা দিন।`);
      return;
    }

    if (parsedAmount <= 0) {
      setError('“দিলাম/বেচা” অথবা “পেলাম” ঘরে সঠিক টাকার পরিমাণ লিখুন।');
      return;
    }

    setSaving(true);
    setError(null);
    setFeedback(null);

    try {
      const finalDateStr = (dateStr.trim() || getTodayDateLabel(fmt)).slice(0, 40);
      const userNote = note.trim();

      if (activeSide === 'dilam' && (filledMaterialRows.length > 0 || extraChargesTotal > 0)) {
        const payloads: TransactionSubmitPayload[] = [];

        if (filledMaterialRows.length > 0) {
          filledMaterialRows.forEach((row) => {
            const cleanQty = row.quantity.trim().slice(0, 30);
            const cleanUnit = cleanQty ? row.unit.trim().slice(0, 20) : '';
            const cleanRate = row.parsedRate > 0 ? row.parsedRate : 0;
            const rowCustomDetail = [row.detail.trim(), userNote].filter(Boolean).join(' · ');

            const autoDetail = formatMaterialSummary({
              material: row.displayName,
              quantity: cleanQty,
              unit: cleanUnit,
              unitPrice: cleanRate,
            });
            const combinedNote =
              rowCustomDetail && autoDetail
                ? `${autoDetail} — ${rowCustomDetail}`.slice(0, 480)
                : (rowCustomDetail || autoDetail).slice(0, 480);

            payloads.push({
              customer,
              type: 'due_added',
              amount: row.parsedAmount,
              dateStr: finalDateStr,
              note: combinedNote,
              material: row.displayName,
              quantity: cleanQty || undefined,
              unit: cleanUnit || undefined,
              unitPrice: cleanRate > 0 ? cleanRate : undefined,
              stockItemId: row.pickedStock?.id,
              skipStockDeduct: !deductStockOnSale,
              ...(siteInput.trim() ? { siteName: siteInput.trim().slice(0, 80) } : {}),
            });
          });
        } else if (directDilamAmount > 0) {
          payloads.push({
            customer,
            type: 'due_added',
            amount: directDilamAmount,
            dateStr: finalDateStr,
            note: userNote.slice(0, 480),
            ...(siteInput.trim() ? { siteName: siteInput.trim().slice(0, 80) } : {}),
          });
        }

        if (transportAmount > 0) {
          payloads.push({
            customer,
            type: 'due_added',
            amount: transportAmount,
            dateStr: finalDateStr,
            note: userNote ? `${TRANSPORT_CHARGE_LABEL} — ${userNote}`.slice(0, 480) : TRANSPORT_CHARGE_LABEL,
            material: TRANSPORT_CHARGE_LABEL,
            skipStockDeduct: true,
            ...(siteInput.trim() ? { siteName: siteInput.trim().slice(0, 80) } : {}),
          });
        }

        if (laborAmount > 0) {
          payloads.push({
            customer,
            type: 'due_added',
            amount: laborAmount,
            dateStr: finalDateStr,
            note: userNote ? `${LABOR_CHARGE_LABEL} — ${userNote}`.slice(0, 480) : LABOR_CHARGE_LABEL,
            material: LABOR_CHARGE_LABEL,
            skipStockDeduct: true,
            ...(siteInput.trim() ? { siteName: siteInput.trim().slice(0, 80) } : {}),
          });
        }

        if (onSubmitTransactions) {
          await onSubmitTransactions(payloads);
        } else {
          for (const payload of payloads) {
            await onSubmitTransaction(payload);
          }
        }

        const labelList = [
          ...filledMaterialRows.map((r) => r.displayName),
          ...(transportAmount > 0 ? [TRANSPORT_CHARGE_LABEL] : []),
          ...(laborAmount > 0 ? [LABOR_CHARGE_LABEL] : []),
        ].join(', ');
        setFeedback(
          `${formatAmount(parsedAmount, fmt)} ৳ (${labelList || 'বাকি'} দিলাম) আগের হিসাবের সাথে যোগ হয়েছে।`
        );
      } else if (activeSide === 'adjust') {
        const pickedReturnStock = returnStockId
          ? stockItems.find((s) => s.id === returnStockId)
          : undefined;
        const resolvedReturnMat = pickedReturnStock ? pickedReturnStock.label : returnMaterial;
        const cleanReturnQty = returnQty.trim().slice(0, 30);
        const cleanReturnRate = parseFlexibleNumber(returnRate);
        const autoReturnSummary =
          adjustType === 'return'
            ? formatMaterialSummary({
                material: resolvedReturnMat,
                quantity: cleanReturnQty,
                unit: returnUnit,
                unitPrice: cleanReturnRate,
              })
            : 'হিসাব ছাড় / মওকুফ';
        const combinedNote =
          userNote && autoReturnSummary
            ? `${autoReturnSummary} — ${userNote}`.slice(0, 480)
            : (userNote || autoReturnSummary).slice(0, 480);

        await onSubmitTransaction({
          customer,
          type: adjustType,
          amount: parsedAmount,
          dateStr: finalDateStr,
          note: combinedNote,
          ...(adjustType === 'return'
            ? {
                material: resolvedReturnMat,
                quantity: cleanReturnQty || undefined,
                unit: cleanReturnQty ? returnUnit.trim().slice(0, 20) : undefined,
                unitPrice: cleanReturnRate > 0 ? cleanReturnRate : undefined,
                stockItemId: pickedReturnStock?.id,
                skipStockDeduct: !restoreStockOnReturn,
              }
            : {}),
          ...(siteInput.trim() ? { siteName: siteInput.trim().slice(0, 80) } : {}),
        });
        setFeedback(
          `${formatAmount(parsedAmount, fmt)} ৳ (${
            adjustType === 'return' ? 'মাল ফেরত' : 'ছাড় / মওকুফ'
          }) হিসাব থেকে সমন্বয় হয়েছে।`
        );
      } else {
        await onSubmitTransaction({
          customer,
          type: entryType,
          amount: parsedAmount,
          dateStr: finalDateStr,
          note: userNote.slice(0, 480),
          ...(entryType === 'due_added' && siteInput.trim()
            ? { siteName: siteInput.trim().slice(0, 80) }
            : {}),
        });

        const actionLabel =
          entryType === 'cash'
            ? 'নগদ পেলাম'
            : entryType === 'bank'
            ? 'ব্যাংক/বিকাশে পেলাম'
            : 'বাকি দিলাম';

        setFeedback(
          `${formatAmount(parsedAmount, fmt)} ৳ (${actionLabel}) আগের হিসাবের সাথে যোগ হয়েছে।`
        );
      }

      // If SMS toggle is enabled and mobile exists, open pre-filled SMS composer with updated balance
      if (sendSmsAfterSave && customer.mobile) {
        const updatedSnapshot: Customer = {
          ...customer,
          totalDue: nextTotalDue,
          cashPaid: nextCashPaid,
          bankPaid: nextBankPaid,
        };
        const smsUrl = buildSmsReminderUrl(updatedSnapshot, shop.shopName, halkhata.dateLabel);
        if (smsUrl) {
          window.location.href = smsUrl;
        }
      }

      setDilamText('');
      setPelamText('');
      setAdjustText('');
      setReturnQty('');
      setReturnRate('');
      setTransportChargeText('');
      setLaborChargeText('');
      setMaterialRows(createInitialMaterialRows(shop.materialRates, materialUnits));
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লেনদেন সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const startEditTx = (tx: Transaction) => {
    setConfirmDeleteTxId(null);
    setEditingTxId(tx.id);
    setEditTxType(tx.type);
    setEditTxAmount(String(tx.amount));
    setEditTxDate(tx.dateStr);
    setEditTxIsoDate(parseDateStrToIso(tx.dateStr) || getTodayIsoDate());
    setEditTxNote(extractUserRemarkFromNote(tx));
    setEditTxSite(tx.siteName || '');
    setEditTxMaterial(tx.material || '');
    setEditTxQty(tx.quantity || '');
    setEditTxUnit(tx.unit || '');
    setEditTxRate(tx.unitPrice ? String(tx.unitPrice) : '');
    setEditTxError(null);
    setError(null);
  };

  const handleSaveEditTx = async (oldTx: Transaction) => {
    if (!onEditTransaction) return;
    const amt = parseFlexibleNumber(editTxAmount);
    if (amt <= 0) {
      setEditTxError('সঠিক টাকার পরিমাণ লিখুন।');
      return;
    }
    setSavingTxEdit(true);
    setEditTxError(null);
    setError(null);
    try {
      const cleanMat = editTxMaterial.trim().slice(0, 40);
      const cleanQty = editTxQty.trim().slice(0, 30);
      const cleanUnit = editTxUnit.trim().slice(0, 20);
      const cleanRate = parseFlexibleNumber(editTxRate);
      const cleanRemark = editTxNote.trim();
      const autoSummary = cleanMat
        ? formatMaterialSummary({
            material: cleanMat,
            quantity: cleanQty || undefined,
            unit: cleanQty ? cleanUnit || undefined : undefined,
            unitPrice: cleanRate > 0 ? cleanRate : undefined,
          })
        : '';
      const finalNote =
        autoSummary && cleanRemark
          ? `${autoSummary} — ${cleanRemark}`.slice(0, 480)
          : (cleanRemark || autoSummary).slice(0, 480);

      await onEditTransaction(
        oldTx,
        {
          type: editTxType,
          amount: amt,
          dateStr: editTxDate.trim() || getTodayDateLabel(fmt),
          note: finalNote,
          material: cleanMat || undefined,
          quantity: cleanQty || undefined,
          unit: cleanUnit || undefined,
          unitPrice: cleanRate > 0 ? cleanRate : undefined,
          stockItemId: cleanMat === (oldTx.material || '') ? oldTx.stockItemId : undefined,
          siteName: editTxSite.trim().slice(0, 80) || undefined,
        },
        customer
      );
      setEditingTxId(null);
      setEditTxError(null);
      setFeedback('লেনদেনটি আপডেট করা হয়েছে এবং হিসাব সমন্বয় হয়েছে।');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'লেনদেন আপডেট করা যায়নি।';
      setEditTxError(msg);
      setError(msg);
    } finally {
      setSavingTxEdit(false);
    }
  };

  const handleConfirmDeleteTx = async (tx: Transaction) => {
    setDeletingTxId(tx.id);
    setError(null);
    try {
      await onDeleteTransaction(tx, customer);
      setConfirmDeleteTxId(null);
      setFeedback('লেনদেনটি মুছে ফেলা হয়েছে এবং হিসাব সমন্বয় করা হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লেনদেন মুছতে সমস্যা হয়েছে।');
    } finally {
      setDeletingTxId(null);
    }
  };

  const agingInfo = getCustomerAgingInfo(customer, transactions, fmt);
  const telHref = getTelHref(customer.mobile);
  const smsHref = buildSmsReminderUrl(customer, shop.shopName, halkhata.dateLabel);
  const waHref = buildWhatsAppReminderUrl(customer, shop.shopName, halkhata.dateLabel);
  const initial = getBengaliInitial(customer.name);
  const avatarTone = getAvatarTone(customer.name);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-modal w-full sm:max-w-2xl h-[96vh] sm:h-auto sm:max-h-[92vh] sm:rounded-3xl rounded-t-3xl flex flex-col overflow-hidden animate-modal-rise">
        {/* Liquid Glass Top Header */}
        <div className="px-4 py-3.5 bg-white/95 border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="পেছনে যান"
              className="p-2 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-full cursor-pointer shrink-0 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center font-bold text-base shrink-0 ${avatarTone}`}
            >
              {initial}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="font-display-bn text-base sm:text-lg font-bold text-slate-900 truncate leading-tight">
                  {customer.name}
                </h2>
                {customer.siteName && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                    <Building2 className="w-2.5 h-2.5" />
                    <span>{customer.siteName}</span>
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 font-mono-num mt-0.5">
                <span>নং {formatSerial(customer.serialNo, fmt)}</span>
                {customer.address && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{customer.address}</span>
                  </>
                )}
              </div>
              <div className="mt-1">
                {customer.mobile && telHref ? (
                  <a
                    href={telHref}
                    className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline font-mono-num"
                  >
                    <Phone className="w-3 h-3 shrink-0" />
                    <span>{formatNumberText(customer.mobile, fmt)}</span>
                  </a>
                ) : !isClosed ? (
                  <button
                    type="button"
                    onClick={() => onEditCustomer(customer)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold accent-text bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2.5 py-0.5 rounded-full cursor-pointer transition-colors"
                  >
                    <Phone className="w-3 h-3 shrink-0" />
                    <span>+ মোবাইল নম্বর যোগ করুন</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                    <Phone className="w-3 h-3 shrink-0" />
                    <span>মোবাইল নম্বর নেই</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {telHref && (
              <a
                href={telHref}
                title="কল করুন"
                className="p-2 text-emerald-700 hover:bg-emerald-50 rounded-full transition-colors"
              >
                <Phone className="w-4 h-4" />
              </a>
            )}
            {smsHref && (
              <a
                href={smsHref}
                title="SMS পাঠান"
                className="p-2 text-amber-700 hover:bg-amber-50 rounded-full transition-colors"
              >
                <MessageSquare className="w-4 h-4" />
              </a>
            )}
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                title="WhatsApp মেসেজ"
                className="p-2 text-green-700 hover:bg-green-50 rounded-full transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
              </a>
            )}
            {!isClosed && (
              <button
                type="button"
                onClick={() => onEditCustomer(customer)}
                title="তথ্য এডিট করুন"
                className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-full cursor-pointer transition-colors"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Balance Strip + স্টেটমেন্ট PDF Button */}
        <div
          className={`px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0 ${
            currentRemaining === 0 ? 'bg-emerald-50/75' : 'bg-slate-50/90'
          }`}
        >
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-600">
                {currentAdvance > 0 ? 'অগ্রিম জমা' : currentRemaining > 0 ? 'পাবো' : 'পরিশোধ'}
              </span>
              <span
                className={`text-xl sm:text-2xl font-bold font-mono-num ${
                  currentAdvance > 0
                    ? 'text-sky-700'
                    : currentRemaining > 0
                    ? 'accent-text'
                    : 'text-emerald-700'
                }`}
              >
                ৳ {formatAmount(currentAdvance > 0 ? currentAdvance : currentRemaining, fmt)}
              </span>
              {currentRemaining === 0 && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                    currentAdvance > 0
                      ? 'bg-sky-100 text-sky-800 border border-sky-200'
                      : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{currentAdvance > 0 ? 'অগ্রিমসহ পরিশোধিত' : 'সম্পূর্ণ পরিশোধিত'}</span>
                </span>
              )}
              {currentRemaining > 0 && agingInfo.bucket && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono-num ${
                    agingInfo.bucket === '90+'
                      ? 'bg-rose-100 accent-text border border-rose-200'
                      : agingInfo.bucket === '60+'
                      ? 'bg-orange-100 text-orange-800 border border-orange-200'
                      : 'bg-amber-100 text-amber-800 border border-amber-200'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  <span>বকেয়া বয়স: {agingInfo.label}</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 font-mono-num">
              পাওনা {formatAmount(customer.totalDue, fmt)} ৳ · নগদ{' '}
              {formatAmount(customer.cashPaid, fmt)} ৳ · ব্যাংক{' '}
              {formatAmount(customer.bankPaid, fmt)} ৳
              {customer.pageNo ? ` · পৃষ্ঠা ${formatNumberText(customer.pageNo, fmt)}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onShowReceipt(customer)}
            className="px-3.5 py-2 glass-btn-frosted text-slate-800 rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-all"
          >
            <FileText className="w-4 h-4 accent-text" />
            <span>স্টেটমেন্ট PDF</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto flex-1 divide-y divide-slate-200/75">
          {/* Inline Due Date / Tagada Tracker Strip */}
          {currentRemaining > 0 && onUpdatePromiseDate && (
            <div className="px-5 py-2.5 bg-white/90 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <CalendarClock
                  className={`w-4 h-4 shrink-0 ${
                    getPromiseDateStatus(customer.promiseDate, currentRemaining) === 'overdue'
                      ? 'accent-text'
                      : getPromiseDateStatus(customer.promiseDate, currentRemaining) === 'today'
                      ? 'text-amber-600'
                      : 'text-slate-500'
                  }`}
                />
                <span className="font-bold text-slate-700 whitespace-nowrap">তাগাদার তারিখ:</span>
                {customer.promiseDate ? (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold font-mono-num ${
                      getPromiseDateStatus(customer.promiseDate, currentRemaining) === 'overdue'
                        ? 'bg-rose-100 accent-text'
                        : getPromiseDateStatus(customer.promiseDate, currentRemaining) === 'today'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-sky-50 text-sky-800'
                    }`}
                  >
                    {formatIsoDateDisplay(customer.promiseDate, fmt)}
                    {getPromiseDateStatus(customer.promiseDate, currentRemaining) === 'overdue'
                      ? ' (তারিখ পার)'
                      : getPromiseDateStatus(customer.promiseDate, currentRemaining) === 'today'
                      ? ' (আজ)'
                      : ''}
                  </span>
                ) : (
                  <span className="text-slate-400 text-[11px]">নির্ধারিত নেই</span>
                )}
              </div>
              {!isClosed && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={customer.promiseDate ?? ''}
                    disabled={savingPromiseDate}
                    onChange={async (e) => {
                      setSavingPromiseDate(true);
                      try {
                        await onUpdatePromiseDate(customer, e.target.value);
                      } finally {
                        setSavingPromiseDate(false);
                      }
                    }}
                    aria-label="তাগাদার তারিখ নির্বাচন"
                    className="px-2 py-1 text-[11px] font-semibold glass-input rounded-lg font-mono-num focus:outline-none focus:border-[var(--accent-600)]"
                  />
                  {customer.promiseDate && (
                    <button
                      type="button"
                      disabled={savingPromiseDate}
                      onClick={async () => {
                        setSavingPromiseDate(true);
                        try {
                          await onUpdatePromiseDate(customer, '');
                        } finally {
                          setSavingPromiseDate(false);
                        }
                      }}
                      className="text-[11px] font-bold text-slate-500 hover:accent-text cursor-pointer px-1"
                    >
                      মুছুন
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Credit Limit Bar & Exceeded Alert */}
          {onUpdateCreditLimit && (
            <div
              className={`px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                creditLimit > 0 && currentRemaining >= creditLimit ? 'bg-rose-50/90' : 'bg-slate-50/70'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-700">বাকির সীমা (Credit Limit):</span>
                {creditLimit > 0 ? (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold font-mono-num ${
                      currentRemaining >= creditLimit
                        ? 'bg-[var(--accent-700)] text-white'
                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    }`}
                  >
                    ৳ {formatAmount(creditLimit, fmt)}
                    {currentRemaining >= creditLimit ? ' (সীমা অতিক্রম!)' : ''}
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-400">নির্ধারিত নেই</span>
                )}
              </div>

              {editingLimit ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={limitInput}
                    onChange={(e) => setLimitInput(e.target.value)}
                    placeholder="যেমন: 50000"
                    className="w-24 px-2 py-1 text-[11px] glass-input rounded-lg font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateCreditLimit(customer.id, parseFlexibleNumber(limitInput));
                      setEditingLimit(false);
                    }}
                    className="px-2.5 py-1 text-[11px] font-bold bg-emerald-600 text-white rounded-lg cursor-pointer"
                  >
                    সেভ
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setLimitInput(creditLimit > 0 ? String(creditLimit) : '');
                    setEditingLimit(true);
                  }}
                  className="text-[11px] font-bold accent-text hover:underline cursor-pointer"
                >
                  {creditLimit > 0 ? 'পরিবর্তন' : '+ সীমা সেট করুন'}
                </button>
              )}
            </div>
          )}

          {!isClosed && (
            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {/* Split Dual Input Row + 3rd Mode Toggle (ফেরত / ছাড়) */}
              <div className="flex items-center justify-between gap-2">
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 border border-slate-200/80 rounded-full text-xs font-bold w-full">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSide('dilam');
                      setPelamText('');
                      setAdjustText('');
                    }}
                    className={`py-1.5 px-2 rounded-full cursor-pointer transition-all ${
                      activeSide === 'dilam'
                        ? 'glass-btn-crimson text-white'
                        : 'accent-text hover:bg-rose-50'
                    }`}
                  >
                    + দিলাম / বাকি
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSide('pelam');
                      setDilamText('');
                      setAdjustText('');
                    }}
                    className={`py-1.5 px-2 rounded-full cursor-pointer transition-all ${
                      activeSide === 'pelam'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-emerald-700 hover:bg-emerald-50'
                    }`}
                  >
                    + টাকা পেলাম
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSide('adjust');
                      setDilamText('');
                      setPelamText('');
                    }}
                    className={`py-1.5 px-2 rounded-full cursor-pointer transition-all ${
                      activeSide === 'adjust'
                        ? 'bg-amber-600 text-white shadow-sm'
                        : 'text-amber-800 hover:bg-amber-50'
                    }`}
                  >
                    ফেরত / ছাড়
                  </button>
                </div>
              </div>

              {activeSide !== 'adjust' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div
                    onClick={() => setActiveSide('dilam')}
                    className={`rounded-2xl border-2 px-3.5 py-2.5 transition-all cursor-text ${
                      activeSide === 'dilam'
                        ? 'border-[var(--accent-600)] bg-rose-50/85 shadow-[0_6px_20px_rgba(185,28,28,0.10)]'
                        : 'border-slate-200 bg-white/80 hover:border-slate-300'
                    }`}
                  >
                    <label className="block text-[11px] font-bold accent-text mb-0.5">
                      + নতুন বাকি / মাল নিলে
                    </label>
                    <div className="flex items-center gap-1.5">
                      <span className="text-lg font-bold accent-text">৳</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={
                          filledMaterialRows.length > 0
                            ? formatAmount(materialsTotal, fmt)
                            : dilamText
                        }
                        readOnly={filledMaterialRows.length > 0}
                        onFocus={() => setActiveSide('dilam')}
                        onChange={(e) => {
                          setActiveSide('dilam');
                          setPelamText('');
                          setDilamText(e.target.value);
                        }}
                        placeholder="নতুন বাকি লিখুন"
                        className="w-full text-base sm:text-lg font-bold text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none font-mono-num"
                      />
                    </div>
                    <p className="text-[10px] accent-text/80 font-medium mt-0.5">
                      আগের টাকার সাথে যোগ হবে
                    </p>
                  </div>

                  <div
                    onClick={() => setActiveSide('pelam')}
                    className={`rounded-2xl border-2 px-3.5 py-2.5 transition-all cursor-text ${
                      activeSide === 'pelam'
                        ? 'border-emerald-600 bg-emerald-50/85 shadow-[0_6px_20px_rgba(5,150,105,0.10)]'
                        : 'border-slate-200 bg-white/80 hover:border-slate-300'
                    }`}
                  >
                    <label className="block text-[11px] font-bold text-emerald-700 mb-0.5">
                      + টাকা জমা দিলে
                    </label>
                    <div className="flex items-center gap-1.5">
                      <span className="text-lg font-bold text-emerald-700">৳</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={pelamText}
                        onFocus={() => setActiveSide('pelam')}
                        onChange={(e) => {
                          setActiveSide('pelam');
                          setDilamText('');
                          setPelamText(e.target.value);
                        }}
                        placeholder="নতুন জমা লিখুন"
                        className="w-full text-base sm:text-lg font-bold text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none font-mono-num"
                      />
                    </div>
                    <p className="text-[10px] text-emerald-700/80 font-medium mt-0.5">
                      আগের জমার সাথে যোগ হবে
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border-2 border-amber-400 bg-amber-50/75 p-3.5 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAdjustType('return')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                        adjustType === 'return'
                          ? 'bg-amber-600 text-white shadow-sm'
                          : 'bg-white/90 text-amber-900 border border-amber-200'
                      }`}
                    >
                      মাল ফেরত (স্টকে ফিরবে)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdjustType('discount')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                        adjustType === 'discount'
                          ? 'bg-purple-600 text-white shadow-sm'
                          : 'bg-white/90 text-purple-900 border border-purple-200'
                      }`}
                    >
                      ছাড় / মওকুফ (বাকি কমবে)
                    </button>
                  </div>

                  {adjustType === 'return' && (
                    <div className="space-y-2.5 bg-white/85 rounded-xl p-3 border border-amber-200/90">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 mb-1">
                            মালামাল
                          </label>
                          <select
                            value={returnMaterial}
                            onChange={(e) => {
                              const id = e.target.value;
                              setReturnMaterial(id);
                              setReturnStockId('');
                              const preset = CONSTRUCTION_MATERIALS.find((m) => m.id === id);
                              if (preset) setReturnUnit(materialUnits?.[id] || preset.defaultUnit);
                            }}
                            className="w-full px-2 py-2 text-xs font-bold glass-input rounded-xl focus:outline-none"
                          >
                            {CONSTRUCTION_MATERIALS.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 mb-1">
                            ফেরত পরিমাণ
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={returnQty}
                            onChange={(e) => {
                              const q = e.target.value;
                              setReturnQty(q);
                              const qNum = Number(toEnDigits(q).replace(/[^\d.]/g, ''));
                              const rNum = Number(toEnDigits(returnRate).replace(/[^\d.]/g, ''));
                              if (Number.isFinite(qNum) && qNum > 0 && Number.isFinite(rNum) && rNum > 0) {
                                setAdjustText(String(Math.round(qNum * rNum)));
                              }
                            }}
                            placeholder="০"
                            className="w-full px-2.5 py-2 text-xs glass-input rounded-xl font-mono-num focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 mb-1">
                            দর (৳)
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={returnRate}
                            onChange={(e) => {
                              const r = e.target.value;
                              setReturnRate(r);
                              const qNum = Number(toEnDigits(returnQty).replace(/[^\d.]/g, ''));
                              const rNum = Number(toEnDigits(r).replace(/[^\d.]/g, ''));
                              if (Number.isFinite(qNum) && qNum > 0 && Number.isFinite(rNum) && rNum > 0) {
                                setAdjustText(String(Math.round(qNum * rNum)));
                              }
                            }}
                            placeholder="দর"
                            className="w-full px-2.5 py-2 text-xs glass-input rounded-xl font-mono-num focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 mb-1">
                            একক
                          </label>
                          <select
                            value={returnUnit}
                            onChange={(e) => setReturnUnit(e.target.value)}
                            aria-label="ফেরত একক"
                            className="w-full px-2 py-2 text-xs font-semibold glass-input rounded-xl focus:outline-none"
                          >
                            {getUnitOptionsForMaterial(returnMaterial, returnUnit).map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {stockItems.filter((s) => matchesStockCategory(s, returnMaterial)).length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <select
                            value={returnStockId}
                            onChange={(e) => {
                              const id = e.target.value;
                              setReturnStockId(id);
                              const stk = stockItems.find((s) => s.id === id);
                              if (stk) setReturnUnit(stk.unit);
                            }}
                            className="px-2.5 py-1.5 text-[11px] font-bold text-sky-900 bg-sky-50 border border-sky-200 rounded-xl focus:outline-none"
                          >
                            <option value="">সাধারণ {returnMaterial} (ব্র্যান্ড/স্টক বাছুন)</option>
                            {stockItems
                              .filter((s) => matchesStockCategory(s, returnMaterial))
                              .map((stk) => (
                                <option key={stk.id} value={stk.id}>
                                  {stk.label} — স্টক {formatNumberText(stk.quantity, fmt)} {stk.unit}
                                </option>
                              ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => setRestoreStockOnReturn((v) => !v)}
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer border ${
                              restoreStockOnReturn
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                : 'bg-slate-100 text-slate-600 border-slate-300'
                            }`}
                          >
                            {restoreStockOnReturn ? '✓ স্টকে ফেরত যোগ হবে' : 'স্টকে যোগ করবেন না'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {adjustType === 'return' ? 'ফেরত মালের মোট টাকা (৳)' : 'ছাড় / মওকুফ টাকা (৳)'}
                    </label>
                    <div className="flex items-center gap-1.5 px-3 py-2 bg-white border border-amber-300 rounded-xl">
                      <span className="text-base font-bold text-amber-700">৳</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={adjustText}
                        onChange={(e) => setAdjustText(e.target.value)}
                        placeholder="টাকার পরিমাণ লিখুন"
                        className="w-full text-base font-bold text-slate-900 bg-transparent focus:outline-none font-mono-num"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Payment Channel Selector (when পেলাম active) */}
              {activeSide === 'pelam' && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 p-1 bg-slate-100 border border-slate-200/80 rounded-full text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setPaymentChannel('cash')}
                      className={`px-3.5 py-1.5 rounded-full cursor-pointer transition-all ${
                        paymentChannel === 'cash'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      নগদ পেলাম
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentChannel('bank')}
                      className={`px-3.5 py-1.5 rounded-full cursor-pointer transition-all ${
                        paymentChannel === 'bank'
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      ব্যাংক / বিকাশ
                    </button>
                  </div>

                  {currentRemaining > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSide('pelam');
                        setDilamText('');
                        setPelamText(String(currentRemaining));
                      }}
                      className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                    >
                      সম্পূর্ণ বাকি ({formatAmount(currentRemaining, fmt)} ৳) বসান
                    </button>
                  )}
                </div>
              )}

              {/* Straight Serial Construction Material Table (when দিলাম active) */}
              {activeSide === 'dilam' && (
                <div className="border border-slate-200/90 rounded-2xl overflow-hidden bg-white/80">
                  <div className="px-3.5 py-2.5 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900">
                        মালামালের সিরিয়াল তালিকা
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {hasSavedRates
                          ? 'বাজার দর অটো বসানো আছে — শুধু পরিমাণ লিখলেই মোট হবে'
                          : 'যেগুলো নিয়েছে শুধু সেগুলোতে লিখুন, না নিলে ফাঁকা রাখুন'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {onOpenMarketRates && (
                        <button
                          type="button"
                          onClick={onOpenMarketRates}
                          className="px-2.5 py-1 text-[11px] font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-full inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Tag className="w-3 h-3" />
                          <span>{hasSavedRates ? 'দর বদলান' : 'দর সেট করুন'}</span>
                        </button>
                      )}
                      {hasAnyRowInput && (
                        <button
                          type="button"
                          onClick={resetMaterialRows}
                          className="text-[11px] font-bold text-slate-500 hover:accent-text cursor-pointer"
                        >
                          মুছুন
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Column Headers */}
                  <div className="grid grid-cols-[minmax(84px,1.15fr)_minmax(54px,0.85fr)_minmax(60px,0.9fr)_minmax(74px,1fr)] gap-1.5 px-2.5 py-2 bg-slate-100/75 border-b border-slate-200/80 text-[11px] font-bold text-slate-600">
                    <span>মালামাল</span>
                    <span className="text-center">পরিমাণ</span>
                    <span className="text-center">দর (৳)</span>
                    <span className="text-right pr-1">মোট (৳)</span>
                  </div>

                  {/* Serial Rows: ১. ইট → ২. বালু → ৩. রড → ৪. সিমেন্ট → ৫. কনক্রিট → ৬. রিং → ৭. অন্যান্য */}
                  <div className="divide-y divide-slate-200/70">
                    {CONSTRUCTION_MATERIALS.map((preset, idx) => {
                      const row = materialRows.find((r) => r.id === preset.id)!;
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
                              ? 'bg-rose-50/80'
                              : isIncomplete
                              ? 'bg-amber-50/80'
                              : 'bg-transparent'
                          }`}
                        >
                          <div className="grid grid-cols-[minmax(84px,1.15fr)_minmax(54px,0.85fr)_minmax(60px,0.9fr)_minmax(74px,1fr)] gap-1.5 items-center">
                            {/* Serial + Name + Unit + Brand Selector */}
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
                                    updateMaterialRow(preset.id, 'unit', e.target.value)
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
                                  <span
                                    className={`text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded-md ${
                                      pickedStock.quantity <= pickedStock.minThreshold
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-emerald-50 text-emerald-700'
                                    }`}
                                  >
                                    স্টক: {formatNumberText(pickedStock.quantity, fmt)}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* পরিমাণ */}
                            <input
                              type="text"
                              inputMode="decimal"
                              value={row.quantity}
                              onChange={(e) =>
                                updateMaterialRow(preset.id, 'quantity', e.target.value)
                              }
                              placeholder="০"
                              maxLength={20}
                              aria-label={`${preset.label} পরিমাণ`}
                              className={`w-full h-9 px-1.5 text-xs sm:text-sm text-center glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)] font-mono-num ${
                                isActiveRow ? 'border-rose-300 font-semibold' : ''
                              }`}
                            />

                            {/* দর */}
                            <input
                              type="text"
                              inputMode="decimal"
                              value={row.rate}
                              onChange={(e) => updateMaterialRow(preset.id, 'rate', e.target.value)}
                              placeholder="দর"
                              maxLength={15}
                              aria-label={`${preset.label} দর`}
                              className={`w-full h-9 px-1.5 text-xs sm:text-sm text-center glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)] font-mono-num ${
                                isIncomplete
                                  ? 'border-amber-400'
                                  : isActiveRow
                                  ? 'border-rose-300'
                                  : ''
                              }`}
                            />

                            {/* মোট (৳) */}
                            <input
                              type="text"
                              inputMode="decimal"
                              value={row.amount}
                              onChange={(e) =>
                                updateMaterialRow(preset.id, 'amount', e.target.value)
                              }
                              placeholder="০"
                              maxLength={15}
                              aria-label={`${preset.label} মোট টাকা`}
                              className={`w-full h-9 px-2 text-xs sm:text-sm text-right glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)] font-mono-num ${
                                isActiveRow
                                  ? 'border-rose-300 accent-text font-bold'
                                  : isIncomplete
                                  ? 'border-amber-400 text-slate-900'
                                  : 'text-slate-900'
                              }`}
                            />
                          </div>

                          {/* Multi-Company / Warehouse Stock Selector (especially for Cement brands!) */}
                          {categoryStocks.length > 0 &&
                            (preset.id === 'সিমেন্ট' || categoryStocks.length > 1 || row.stockItemId) && (
                              <div className="mt-1.5 pl-3.5">
                                <select
                                  value={row.stockItemId}
                                  onChange={(e) =>
                                    updateMaterialRow(preset.id, 'stockItemId', e.target.value)
                                  }
                                  aria-label={`${preset.label} কোম্পানি বা স্টক নির্বাচন`}
                                  className="w-full sm:w-auto max-w-full px-2.5 py-1 text-[11px] font-bold text-sky-900 bg-sky-50/90 border border-sky-200 rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
                                >
                                  <option value="">সাধারণ {preset.label} (ব্র্যান্ড বাছুন)</option>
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

                          {showCustomNameInput && (
                            <div className="mt-2 pl-3.5">
                              <input
                                type="text"
                                value={row.customName}
                                onChange={(e) =>
                                  updateMaterialRow(preset.id, 'customName', e.target.value)
                                }
                                placeholder="অন্যান্য মালামালের নাম লিখুন (যেমন: পাথর, টিন...)"
                                maxLength={40}
                                className="w-full px-3 py-1.5 text-xs glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)]"
                              />
                            </div>
                          )}

                          {/* Per-Material Optional Details Input (shows whenever this material has qty/amount) */}
                          {(isActiveRow || isIncomplete || row.detail.trim() !== '') && (
                            <div className="mt-1.5 pl-3.5">
                              <input
                                type="text"
                                value={row.detail}
                                onChange={(e) =>
                                  updateMaterialRow(preset.id, 'detail', e.target.value)
                                }
                                placeholder={`${preset.label}-এর আলাদা বিস্তারিত (যেমন: গ্রেড/মান, গাড়ি নং, কে নিলো...)`}
                                maxLength={200}
                                className="w-full px-2.5 py-1.5 text-[11px] bg-white/90 border border-rose-200/80 rounded-xl placeholder:text-slate-400 text-slate-800 focus:outline-none focus:border-[var(--accent-600)]"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Extra Charges: গাড়ি ভাড়া & লেবার / মজুরি + Stock Auto-Deduct */}
                  <div className="p-3 bg-sky-50/55 border-t border-slate-200/80 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-700">
                        অতিরিক্ত চার্জ (মোট বিলের সাথে যোগ হবে)
                      </span>
                      {stockItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = !deductStockOnSale;
                            setDeductStockOnSale(next);
                            onToggleDefaultDeductStock?.(next);
                          }}
                          className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer border transition-colors ${
                            deductStockOnSale
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : 'bg-slate-100 text-slate-600 border-slate-300'
                          }`}
                        >
                          {deductStockOnSale ? '✓ গোডাউন স্টক অটো কমবে' : 'স্টক কমাবেন না'}
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="flex items-center gap-1 text-[11px] font-bold text-sky-900 mb-1">
                          <Truck className="w-3.5 h-3.5 text-sky-700" />
                          <span>গাড়ি ভাড়া (৳)</span>
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={transportChargeText}
                          onChange={(e) => {
                            setActiveSide('dilam');
                            setPelamText('');
                            setTransportChargeText(e.target.value);
                          }}
                          placeholder="যেমন: ৫০০"
                          className="w-full h-9 px-3 text-xs sm:text-sm font-bold glass-input rounded-xl focus:outline-none focus:border-sky-600 font-mono-num"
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
                          onChange={(e) => {
                            setActiveSide('dilam');
                            setPelamText('');
                            setLaborChargeText(e.target.value);
                          }}
                          placeholder="যেমন: ৩০০"
                          className="w-full h-9 px-3 text-xs sm:text-sm font-bold glass-input rounded-xl focus:outline-none focus:border-indigo-600 font-mono-num"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Summary Footer Bar */}
                  {(filledMaterialRows.length > 0 || extraChargesTotal > 0) && (
                    <div className="px-3.5 py-2.5 bg-rose-50 border-t border-rose-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-700">
                        মাল {formatNumberText(filledMaterialRows.length, fmt)}টি (৳{formatAmount(materialsTotal, fmt)})
                        {extraChargesTotal > 0 && ` + ভাড়া/লেবার ৳${formatAmount(extraChargesTotal, fmt)}`}
                      </span>
                      <span className="font-bold accent-text font-mono-num text-sm">
                        সর্বমোট: ৳ {formatAmount(parsedAmount, fmt)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {(activeSide === 'dilam' || (activeSide === 'adjust' && adjustType === 'return')) && (
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 glass-input focus-within:border-[var(--accent-600)] rounded-2xl">
                  <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={siteInput}
                    onChange={(e) => setSiteInput(e.target.value)}
                    placeholder="প্রজেক্ট / সাইট / রাজমিস্ত্রির নাম (ঐচ্ছিক)"
                    maxLength={80}
                    className="w-full text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
                  />
                </div>
              )}

              {/* Spacious Multi-Line "বিস্তারিত / বিবরণ" Input Box */}
              <div className="space-y-1">
                <div className="flex items-center justify-between px-1">
                  <label className="block text-[11px] font-bold accent-text">
                    বিস্তারিত / বিবরণ
                  </label>
                  <span className="text-[10px] text-slate-400 font-mono-num">
                    {formatNumberText(note.length, fmt)}/{formatNumberText(450, fmt)}
                  </span>
                </div>
                <div className="flex items-start gap-2.5 px-3.5 py-2.5 glass-input focus-within:border-[var(--accent-600)] rounded-2xl">
                  <NotebookPen className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={
                      activeSide === 'dilam'
                        ? 'বিস্তারিত লিখুন: যেমন — ১নং ইট, ড্রাইভার রফিক, ট্রাক ভাড়াসহ, মাল রিসিভ করলো...'
                        : activeSide === 'adjust'
                        ? adjustType === 'return'
                          ? 'বিস্তারিত লিখুন: যেমন — অবশিষ্ট সিমেন্ট/রড ফেরত...'
                          : 'বিস্তারিত লিখুন: যেমন — চূড়ান্ত হিসাব ছাড়...'
                        : 'বিস্তারিত লিখুন: যেমন — নগদ জমা / বিকাশ ট্রানজেকশন নং / কে টাকা দিয়েছে...'
                    }
                    maxLength={450}
                    className="w-full text-sm text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none resize-y leading-relaxed"
                  />
                </div>
              </div>

              {/* Date Picker Row (Calendar + Quick আজ/গতকাল + SMS Toggle) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <label className="px-3 py-1.5 glass-btn-frosted rounded-full text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer font-mono-num">
                      <Calendar className="w-3.5 h-3.5 accent-text shrink-0" />
                      <input
                        type="date"
                        value={isoDateInput}
                        onChange={(e) => {
                          const iso = e.target.value;
                          setIsoDateInput(iso);
                          if (iso) setDateStr(formatIsoToShortDate(iso, fmt));
                        }}
                        aria-label="তারিখ বাছুন"
                        className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const iso = getTodayIsoDate();
                        setIsoDateInput(iso);
                        setDateStr(formatIsoToShortDate(iso, fmt));
                      }}
                      className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold cursor-pointer border transition-colors ${
                        isoDateInput === getTodayIsoDate()
                          ? 'bg-slate-800 text-white border-slate-800'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      আজ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const iso = getYesterdayIsoDate();
                        setIsoDateInput(iso);
                        setDateStr(formatIsoToShortDate(iso, fmt));
                      }}
                      className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold cursor-pointer border transition-colors ${
                        isoDateInput === getYesterdayIsoDate()
                          ? 'bg-slate-800 text-white border-slate-800'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      গতকাল
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowDateInput((v) => !v)}
                      className="px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showDateInput ? 'লুকান' : 'হাতে লিখুন'}
                    </button>
                  </div>

                  {customer.mobile && (
                    <button
                      type="button"
                      onClick={() => setSendSmsAfterSave((prev) => !prev)}
                      className="px-3.5 py-1.5 glass-btn-frosted rounded-full text-xs font-semibold text-slate-700 inline-flex items-center gap-2.5 cursor-pointer"
                    >
                      <span>টালি-মেসেজ (SMS)</span>
                      <span
                        className={`w-9 h-5 rounded-full relative transition-colors ${
                          sendSmsAfterSave ? 'bg-[var(--accent-700)]' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full bg-white shadow-sm absolute top-0.5 transition-all ${
                            sendSmsAfterSave ? 'left-4.5' : 'left-0.5'
                          }`}
                        />
                      </span>
                    </button>
                  )}
                </div>

                {showDateInput && (
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                      কাস্টম তারিখ:
                    </label>
                    <input
                      type="text"
                      value={dateStr}
                      onChange={(e) => {
                        setDateStr(e.target.value);
                        const parsedIso = parseDateStrToIso(e.target.value);
                        if (parsedIso) setIsoDateInput(parsedIso);
                      }}
                      placeholder="যেমন: ০৮.১২.২৬"
                      maxLength={40}
                      className="flex-1 px-3 py-1.5 text-xs glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)] font-mono-num"
                    />
                  </div>
                )}
              </div>

              {/* Live Additive Preview Bar */}
              <div className="bg-slate-50/90 border border-dashed border-slate-300 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs">
                <div className="font-mono-num text-slate-600">
                  {entryType === 'cash' && (
                    <span>
                      আগের নগদ <strong className="text-slate-900">{formatAmount(customer.cashPaid, fmt)}</strong> + নতুন{' '}
                      <strong className="text-emerald-700">
                        {formatAmount(parsedAmount, fmt)}
                      </strong>{' '}
                      = মোট{' '}
                      <strong className="text-emerald-800">
                        {formatAmount(nextCashPaid, fmt)} ৳
                      </strong>
                    </span>
                  )}
                  {entryType === 'bank' && (
                    <span>
                      আগের ব্যাংক <strong className="text-slate-900">{formatAmount(customer.bankPaid, fmt)}</strong> + নতুন{' '}
                      <strong className="text-sky-700">{formatAmount(parsedAmount, fmt)}</strong> =
                      মোট{' '}
                      <strong className="text-sky-800">{formatAmount(nextBankPaid, fmt)} ৳</strong>
                    </span>
                  )}
                  {entryType === 'due_added' && (
                    <span>
                      আগের পাওনা <strong className="text-slate-900">{formatAmount(customer.totalDue, fmt)}</strong> +{' '}
                      {selectedMaterialsSummaryLabel}{' '}
                      <strong className="accent-text">{formatAmount(parsedAmount, fmt)}</strong>{' '}
                      = মোট{' '}
                      <strong className="text-slate-900">{formatAmount(nextTotalDue, fmt)} ৳</strong>
                    </span>
                  )}
                  {(entryType === 'return' || entryType === 'discount') && (
                    <span>
                      আগের পাওনা <strong className="text-slate-900">{formatAmount(customer.totalDue, fmt)}</strong> −{' '}
                      {entryType === 'return' ? 'মাল ফেরত' : 'ছাড়/মওকুফ'}{' '}
                      <strong className={entryType === 'return' ? 'text-amber-700' : 'text-purple-700'}>
                        {formatAmount(parsedAmount, fmt)}
                      </strong>{' '}
                      = নিট পাওনা{' '}
                      <strong className="text-slate-900">{formatAmount(nextTotalDue, fmt)} ৳</strong>
                    </span>
                  )}
                </div>
                <div className="font-mono-num text-slate-600 shrink-0">
                  {nextAdvance > 0 ? (
                    <>
                      অগ্রিম জমা:{' '}
                      <strong className="text-sm text-sky-700">
                        ৳ {formatAmount(nextAdvance, fmt)}
                      </strong>
                    </>
                  ) : (
                    <>
                      নতুন পাবো:{' '}
                      <strong
                        className={`text-sm ${
                          nextRemaining > 0 ? 'accent-text' : 'text-emerald-700'
                        }`}
                      >
                        ৳ {formatAmount(nextRemaining, fmt)}
                        {nextRemaining === 0 && parsedAmount > 0 ? ' (✓ পরিশোধ)' : ''}
                      </strong>
                    </>
                  )}
                </div>
              </div>

              {feedback && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-semibold text-emerald-800">
                  {feedback}
                </div>
              )}
              {error && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold accent-text">
                  {error}
                </div>
              )}

              {/* Full-Width Primary Button */}
              <button
                type="submit"
                disabled={saving || parsedAmount <= 0}
                className={`w-full py-3.5 text-sm sm:text-base font-bold text-white rounded-full transition-all cursor-pointer disabled:opacity-40 ${
                  activeSide === 'dilam'
                    ? 'glass-btn-crimson'
                    : activeSide === 'adjust'
                    ? adjustType === 'return'
                      ? 'bg-amber-600 hover:bg-amber-700 shadow-lg'
                      : 'bg-purple-600 hover:bg-purple-700 shadow-lg'
                    : 'bg-emerald-600 hover:bg-emerald-700 shadow-lg'
                }`}
              >
                {saving
                  ? 'সংরক্ষণ হচ্ছে...'
                  : activeSide === 'dilam'
                  ? filledMaterialRows.length > 1 || extraChargesTotal > 0
                    ? `নিশ্চিত করুন (${formatAmount(parsedAmount, fmt)} ৳ আগের হিসাবের সাথে যোগ)`
                    : filledMaterialRows.length === 1
                    ? `নিশ্চিত করুন (${filledMaterialRows[0].displayName} আগের হিসাবের সাথে যোগ)`
                    : 'নিশ্চিত করুন (আগের টাকার সাথে যোগ)'
                  : activeSide === 'adjust'
                  ? adjustType === 'return'
                    ? 'নিশ্চিত করুন (মাল ফেরত সমন্বয়)'
                    : 'নিশ্চিত করুন (ছাড় / মওকুফ সমন্বয়)'
                  : paymentChannel === 'cash'
                  ? 'নিশ্চিত করুন (নগদ জমা যোগ)'
                  : 'নিশ্চিত করুন (ব্যাংক/বিকাশ জমা যোগ)'}
              </button>
            </form>
          )}

          {/* Expandable Material-Wise Separate Breakdown (ইট, সিমেন্ট, বালু, রড আলাদা হিসাব) */}
          {materialBreakdown.length > 0 && (
            <div className="p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 accent-text" />
                  <span>মালামাল অনুযায়ী আলাদা হিসাব ({formatNumberText(materialBreakdown.length, fmt)}টি খাত)</span>
                </h3>
                <span className="text-[10px] text-slate-400 font-medium">
                  ট্যাপ করে বিস্তারিত দেখুন
                </span>
              </div>
              <div className="border border-slate-200/85 rounded-2xl overflow-hidden divide-y divide-slate-200/70 bg-white/85">
                {materialBreakdown.map((item, idx) => {
                  const isOpen = expandedMaterial === item.material;
                  return (
                    <div key={item.material}>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMaterial((prev) =>
                            prev === item.material ? null : item.material
                          )
                        }
                        className="w-full px-3.5 py-3 flex items-center justify-between gap-2 hover:bg-slate-50/90 transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-rose-50 text-[var(--accent-700)] text-[11px] font-bold font-mono-num flex items-center justify-center shrink-0">
                            {formatNumberText(idx + 1, fmt)}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">
                              {item.material}
                            </p>
                            <p className="text-[11px] text-slate-600 font-mono-num">
                              {item.quantitySummary
                                ? `মোট ${item.quantitySummary}`
                                : 'পরিমাণ উল্লেখ নেই'}{' '}
                              · {formatNumberText(item.count, fmt)} বার
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-sm font-bold accent-text font-mono-num whitespace-nowrap">
                            ৳ {formatAmount(item.totalAmount, fmt)}
                          </span>
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4 text-slate-400" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                      </button>

                      {isOpen && (
                        <div className="px-3.5 pb-3 pt-1 bg-slate-50/85 border-t border-slate-200/70 space-y-1.5">
                          {item.entries.map((entry) => {
                            const remark = extractUserRemarkFromNote(entry);
                            return (
                              <div
                                key={entry.id}
                                className="px-3 py-2 rounded-xl bg-white border border-slate-200/80 flex items-start justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <span className="font-bold text-slate-700 font-mono-num">
                                      {formatNumberText(entry.dateStr, fmt)}
                                    </span>
                                    {entry.quantity && (
                                      <span className="px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-800 font-semibold font-mono-num text-[11px]">
                                        {formatNumberText(entry.quantity, fmt)} {entry.unit || ''}
                                        {entry.unitPrice
                                          ? ` × ৳${formatAmount(entry.unitPrice, fmt)}`
                                          : ''}
                                      </span>
                                    )}
                                    {entry.siteName && (
                                      <span className="px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-semibold text-[10px]">
                                        {entry.siteName}
                                      </span>
                                    )}
                                  </div>
                                  {remark && (
                                    <p className="text-[11px] text-slate-600 leading-snug">
                                      বিস্তারিত: {remark}
                                    </p>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="font-bold accent-text font-mono-num">
                                    ৳ {formatAmount(entry.amount, fmt)}
                                  </span>
                                  {!isClosed && onEditTransaction && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setHistoryFilter(item.material);
                                        startEditTx(entry);
                                      }}
                                      title="এডিট করুন"
                                      className="p-1 text-slate-400 hover:text-amber-700 hover:bg-amber-50 rounded-md cursor-pointer"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Transaction History */}
          <div className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-700">
                লেনদেন তালিকা ({formatNumberText(filteredTransactions.length, fmt)}টি)
              </h3>
              {customer.notes && (
                <span className="text-xs text-amber-800 font-medium">
                  নোট: {customer.notes}
                </span>
              )}
            </div>

            {/* Quick Material / Type Filter Chips */}
            {customerTransactions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setHistoryFilter('all')}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer border transition-colors ${
                    historyFilter === 'all'
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  সব ({formatNumberText(customerTransactions.length, fmt)})
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryFilter('__payments__')}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer border transition-colors ${
                    historyFilter === '__payments__'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-emerald-50/70 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                  }`}
                >
                  জমা
                </button>
                {materialBreakdown.map((grp) => (
                  <button
                    key={grp.material}
                    type="button"
                    onClick={() => setHistoryFilter(grp.material)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer border transition-colors ${
                      historyFilter === grp.material
                        ? 'bg-[var(--accent-700)] text-white border-[var(--accent-700)]'
                        : 'bg-rose-50/70 text-rose-800 border-rose-200 hover:bg-rose-100'
                    }`}
                  >
                    {grp.material} ({formatNumberText(grp.count, fmt)})
                  </button>
                ))}
              </div>
            )}

            {filteredTransactions.length === 0 ? (
              <div className="py-7 text-center text-xs sm:text-sm text-slate-500 border border-dashed border-slate-300 rounded-2xl bg-slate-50/70">
                {customerTransactions.length === 0
                  ? 'বেচার সময় “দিলাম/বেচা” ঘরে লিখুন, অথবা আদায়ের সময় “পেলাম” ঘরে লিখুন।'
                  : 'এই ফিল্টারে কোনো লেনদেন পাওয়া যায়নি।'}
              </div>
            ) : (
              <div className="divide-y divide-slate-200/75 border border-slate-200/85 rounded-2xl overflow-hidden bg-white/80">
                {filteredTransactions.map((tx) => {
                  const matText = formatMaterialSummary(tx);
                  const remarkText = extractUserRemarkFromNote(tx);
                  const isDue = tx.type === 'due_added';
                  const isCash = tx.type === 'cash';
                  const isReturn = tx.type === 'return';
                  const isDiscount = tx.type === 'discount';
                  const isEditingThis = editingTxId === tx.id;

                  if (isEditingThis) {
                    const knownMaterialNames = [
                      ...CONSTRUCTION_MATERIALS.map((m) => m.id),
                      TRANSPORT_CHARGE_LABEL,
                      LABOR_CHARGE_LABEL,
                    ];
                    const isCustomMaterial =
                      editTxMaterial.trim() !== '' &&
                      !knownMaterialNames.includes(editTxMaterial.trim());

                    return (
                      <div key={tx.id} className="p-3.5 bg-amber-50/85 space-y-2.5 border-l-4 border-amber-500">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-amber-900">
                            লেনদেন সংশোধন করুন
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTxId(null);
                              setEditTxError(null);
                            }}
                            className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            বন্ধ করুন
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                              ধরন
                            </label>
                            <select
                              value={editTxType}
                              onChange={(e) => setEditTxType(e.target.value as TransactionType)}
                              className="w-full px-2.5 py-1.5 text-xs font-bold glass-input rounded-xl focus:outline-none"
                            >
                              <option value="due_added">দিলাম / বাকি</option>
                              <option value="cash">নগদ পেলাম</option>
                              <option value="bank">ব্যাংক/বিকাশ</option>
                              <option value="return">মাল ফেরত</option>
                              <option value="discount">ছাড়/মওকুফ</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                              মোট টাকা (৳)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={editTxAmount}
                              onChange={(e) => setEditTxAmount(e.target.value)}
                              placeholder="টাকা"
                              className="w-full px-2.5 py-1.5 text-xs font-bold glass-input rounded-xl font-mono-num focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                              তারিখ (ক্যালেন্ডার)
                            </label>
                            <div className="flex items-center gap-1">
                              <input
                                type="date"
                                value={editTxIsoDate}
                                onChange={(e) => {
                                  const iso = e.target.value;
                                  setEditTxIsoDate(iso);
                                  if (iso) setEditTxDate(formatIsoToShortDate(iso, fmt));
                                }}
                                aria-label="তারিখ বাছুন"
                                className="flex-1 min-w-0 px-2 py-1.5 text-xs glass-input rounded-xl font-mono-num focus:outline-none"
                              />
                            </div>
                          </div>
                        </div>

                        {(editTxType === 'due_added' || editTxType === 'return') && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                মালামাল
                              </label>
                              <select
                                value={isCustomMaterial ? '__custom__' : editTxMaterial}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  if (v === '__custom__') {
                                    setEditTxMaterial('');
                                  } else {
                                    setEditTxMaterial(v);
                                    const preset = CONSTRUCTION_MATERIALS.find((m) => m.id === v);
                                    if (preset && !editTxUnit) {
                                      setEditTxUnit(materialUnits?.[v] || preset.defaultUnit);
                                    }
                                  }
                                }}
                                className="w-full px-2 py-1.5 text-xs font-semibold glass-input rounded-xl focus:outline-none"
                              >
                                <option value="">মালামাল বাছুন</option>
                                {CONSTRUCTION_MATERIALS.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.label}
                                  </option>
                                ))}
                                <option value={TRANSPORT_CHARGE_LABEL}>{TRANSPORT_CHARGE_LABEL}</option>
                                <option value={LABOR_CHARGE_LABEL}>{LABOR_CHARGE_LABEL}</option>
                                {isCustomMaterial && (
                                  <option value="__custom__">{editTxMaterial} (কাস্টম)</option>
                                )}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                পরিমাণ
                              </label>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={editTxQty}
                                onChange={(e) => {
                                  const q = e.target.value;
                                  setEditTxQty(q);
                                  const qNum = Number(toEnDigits(q).replace(/[^\d.]/g, ''));
                                  const rNum = Number(toEnDigits(editTxRate).replace(/[^\d.]/g, ''));
                                  if (Number.isFinite(qNum) && qNum > 0 && Number.isFinite(rNum) && rNum > 0) {
                                    setEditTxAmount(String(Math.round(qNum * rNum)));
                                  }
                                }}
                                placeholder="পরিমাণ"
                                className="w-full px-2.5 py-1.5 text-xs glass-input rounded-xl font-mono-num focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                একক
                              </label>
                              <select
                                value={editTxUnit}
                                onChange={(e) => setEditTxUnit(e.target.value)}
                                aria-label="একক"
                                className="w-full px-2 py-1.5 text-xs font-semibold glass-input rounded-xl focus:outline-none"
                              >
                                <option value="">একক</option>
                                {getUnitOptionsForMaterial(editTxMaterial, editTxUnit).map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                দর (৳)
                              </label>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={editTxRate}
                                onChange={(e) => {
                                  const r = e.target.value;
                                  setEditTxRate(r);
                                  const qNum = Number(toEnDigits(editTxQty).replace(/[^\d.]/g, ''));
                                  const rNum = Number(toEnDigits(r).replace(/[^\d.]/g, ''));
                                  if (Number.isFinite(qNum) && qNum > 0 && Number.isFinite(rNum) && rNum > 0) {
                                    setEditTxAmount(String(Math.round(qNum * rNum)));
                                  }
                                }}
                                placeholder="দর (৳)"
                                className="w-full px-2.5 py-1.5 text-xs glass-input rounded-xl font-mono-num focus:outline-none"
                              />
                            </div>
                          </div>
                        )}

                        {(editTxType === 'due_added' || editTxType === 'return') && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={editTxMaterial}
                              onChange={(e) => setEditTxMaterial(e.target.value)}
                              placeholder="অথবা মালামালের কাস্টম নাম লিখুন (যেমন: শাহ সিমেন্ট)"
                              maxLength={40}
                              className="px-2.5 py-1.5 text-xs glass-input rounded-xl focus:outline-none"
                            />
                            <input
                              type="text"
                              value={editTxSite}
                              onChange={(e) => setEditTxSite(e.target.value)}
                              placeholder="প্রজেক্ট / সাইট (ঐচ্ছিক)"
                              maxLength={80}
                              className="px-2.5 py-1.5 text-xs glass-input rounded-xl focus:outline-none"
                            />
                          </div>
                        )}

                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                            বিস্তারিত / বিবরণ
                          </label>
                          <textarea
                            rows={2}
                            value={editTxNote}
                            onChange={(e) => setEditTxNote(e.target.value)}
                            placeholder="বিস্তারিত বিবরণ লিখুন (যেমন: ড্রাইভারের নাম, গ্রেড, রিসিভকারী...)"
                            maxLength={400}
                            className="w-full px-2.5 py-1.5 text-xs glass-input rounded-xl focus:outline-none resize-y"
                          />
                        </div>

                        {editTxError && (
                          <div className="p-2 bg-rose-50 border border-rose-200 rounded-xl text-[11px] font-bold text-rose-700">
                            {editTxError}
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] text-slate-500 font-mono-num">
                            তারিখ দেখাবে: {editTxDate || getTodayDateLabel(fmt)}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTxId(null);
                                setEditTxError(null);
                              }}
                              className="px-3 py-1.5 text-xs font-semibold text-slate-700 glass-btn-frosted rounded-full inline-flex items-center gap-1 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                              <span>বাতিল</span>
                            </button>
                            <button
                              type="button"
                              disabled={savingTxEdit}
                              onClick={() => void handleSaveEditTx(tx)}
                              className="px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-full inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3 h-3" />
                              <span>{savingTxEdit ? 'সেভ হচ্ছে...' : 'আপডেট সেভ করুন'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={tx.id}
                      className="px-4 py-3 flex items-start justify-between gap-3 hover:bg-slate-50/90 transition-colors"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span
                            className={`font-bold ${
                              isCash
                                ? 'text-emerald-700'
                                : isDue
                                ? 'accent-text'
                                : isReturn
                                ? 'text-amber-700'
                                : isDiscount
                                ? 'text-purple-700'
                                : 'text-sky-700'
                            }`}
                          >
                            {isCash
                              ? 'নগদ পেলাম'
                              : isDue
                              ? tx.material
                                ? `দিলাম (${tx.material})`
                                : 'দিলাম / বাকি'
                              : isReturn
                              ? tx.material
                                ? `মাল ফেরত (${tx.material})`
                                : 'মাল ফেরত'
                              : isDiscount
                              ? 'ছাড় / মওকুফ'
                              : 'ব্যাংক / বিকাশে পেলাম'}
                          </span>
                          {tx.quantity && (
                            <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold font-mono-num text-[10px]">
                              {formatNumberText(tx.quantity, fmt)} {tx.unit || ''}
                              {tx.unitPrice ? ` × ৳${formatAmount(tx.unitPrice, fmt)}` : ''}
                            </span>
                          )}
                          {tx.siteName && (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                              {tx.siteName}
                            </span>
                          )}
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-500 font-mono-num">
                            {formatNumberText(tx.dateStr, fmt)}
                          </span>
                        </div>
                        {(remarkText || (!tx.quantity && matText)) && (
                          <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                            {remarkText || formatNumberText(matText, fmt)}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`text-sm font-bold font-mono-num ${
                            isDue
                              ? 'accent-text'
                              : isReturn
                              ? 'text-amber-700'
                              : isDiscount
                              ? 'text-purple-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {isDue ? '+' : '−'} ৳ {formatAmount(tx.amount, fmt)}
                        </span>

                        {!isClosed &&
                          (confirmDeleteTxId === tx.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingTxId === tx.id}
                                onClick={() => void handleConfirmDeleteTx(tx)}
                                className="px-2 py-1 text-[11px] font-bold text-white glass-btn-crimson rounded-md cursor-pointer"
                              >
                                {deletingTxId === tx.id ? '...' : 'মুছুন'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTxId(null)}
                                className="px-2 py-1 text-[11px] font-semibold text-slate-700 glass-btn-frosted rounded-md cursor-pointer"
                              >
                                না
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-0.5">
                              {onEditTransaction && (
                                <button
                                  type="button"
                                  onClick={() => startEditTx(tx)}
                                  title="সংশোধন করুন"
                                  className="p-1.5 text-slate-400 hover:text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTxId(tx.id)}
                                title="মুছে ফেলুন"
                                className="p-1.5 text-slate-400 hover:accent-text hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
