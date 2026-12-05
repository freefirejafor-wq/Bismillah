import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  CONSTRUCTION_MATERIALS,
  formatMaterialSummary,
  getUnitOptionsForMaterial,
} from '../constants/materials.ts';
import type {
  Customer,
  NumeralFormat,
  TransactionSubmitPayload,
  TransactionType,
} from '../types.ts';
import {
  formatAmount,
  formatNumberText,
  getRemainingBalance,
  getTodayDateLabel,
  parseFlexibleNumber,
  toEnDigits,
} from '../utils/bengali.ts';

interface PaymentModalProps {
  open: boolean;
  customer: Customer | null;
  numeralFormat: NumeralFormat;
  materialRates?: Record<string, number>;
  materialUnits?: Record<string, string>;
  onClose: () => void;
  onSubmit: (payload: TransactionSubmitPayload) => Promise<void>;
  onSubmitBatch?: (payloads: TransactionSubmitPayload[]) => Promise<void>;
}

interface MaterialRowState {
  id: string;
  customName: string;
  quantity: string;
  unit: string;
  rate: string;
  amount: string;
  manualAmount: boolean;
}

function createInitialMaterialRows(
  materialRates?: Record<string, number>,
  materialUnits?: Record<string, string>
): MaterialRowState[] {
  return CONSTRUCTION_MATERIALS.map((mat) => {
    const defaultRate = materialRates?.[mat.id];
    const defaultUnit = materialUnits?.[mat.id] || mat.defaultUnit;
    return {
      id: mat.id,
      customName: '',
      quantity: '',
      unit: defaultUnit,
      rate: typeof defaultRate === 'number' && defaultRate > 0 ? String(defaultRate) : '',
      amount: '',
      manualAmount: false,
    };
  });
}

export function PaymentModal({
  open,
  customer,
  numeralFormat,
  materialRates,
  materialUnits,
  onClose,
  onSubmit,
  onSubmitBatch,
}: PaymentModalProps) {
  const [type, setType] = useState<TransactionType>('cash');
  const [materialRows, setMaterialRows] = useState<MaterialRowState[]>(() =>
    createInitialMaterialRows(materialRates, materialUnits)
  );
  const [returnMaterial, setReturnMaterial] = useState<string>(CONSTRUCTION_MATERIALS[0].id);
  const [returnQty, setReturnQty] = useState('');
  const [returnUnit, setReturnUnit] = useState<string>(
    materialUnits?.[CONSTRUCTION_MATERIALS[0].id] || CONSTRUCTION_MATERIALS[0].defaultUnit
  );
  const [amountText, setAmountText] = useState('');
  const [dateStr, setDateStr] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !customer) return;
    setType('cash');
    setMaterialRows(createInitialMaterialRows(materialRates, materialUnits));
    setReturnMaterial(CONSTRUCTION_MATERIALS[0].id);
    setReturnQty('');
    setReturnUnit(
      materialUnits?.[CONSTRUCTION_MATERIALS[0].id] || CONSTRUCTION_MATERIALS[0].defaultUnit
    );
    setAmountText('');
    setDateStr(getTodayDateLabel(numeralFormat));
    setNote('');
    setError(null);
  }, [open, customer, numeralFormat, materialRates, materialUnits]);

  if (!open || !customer) return null;

  const updateMaterialRow = (
    rowId: string,
    field: 'quantity' | 'unit' | 'rate' | 'amount' | 'customName',
    value: string
  ) => {
    setError(null);
    setMaterialRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const next: MaterialRowState = { ...row, [field]: value };

        if (field === 'quantity' || field === 'rate') {
          const qNum = Number(toEnDigits(next.quantity).replace(/[^\d.]/g, ''));
          const rNum = Number(toEnDigits(next.rate).replace(/[^\d.]/g, ''));
          if (Number.isFinite(qNum) && qNum > 0 && Number.isFinite(rNum) && rNum > 0) {
            next.amount = String(Math.round(qNum * rNum));
            next.manualAmount = false;
          } else if (!next.manualAmount) {
            next.amount = '';
          }
        } else if (field === 'amount') {
          next.manualAmount = value.trim() !== '';
        }

        return next;
      })
    );
  };

  const filledMaterialRows = materialRows
    .map((row) => ({
      ...row,
      parsedAmount: parseFlexibleNumber(row.amount),
      parsedRate: parseFlexibleNumber(row.rate),
      displayName: (row.id === 'অন্যান্য'
        ? row.customName.trim() || 'অন্যান্য'
        : row.id
      ).slice(0, 40),
    }))
    .filter((row) => row.parsedAmount > 0);

  const incompleteMaterialRows = materialRows.filter(
    (row) => row.quantity.trim() !== '' && parseFlexibleNumber(row.amount) <= 0
  );

  const hasAnyRowInput = materialRows.some(
    (row) =>
      row.quantity.trim() !== '' ||
      row.amount.trim() !== '' ||
      row.customName.trim() !== ''
  );

  const materialsTotal = filledMaterialRows.reduce((sum, r) => sum + r.parsedAmount, 0);

  const currentRemaining = getRemainingBalance(customer);
  const parsedAmount =
    type === 'due_added' && filledMaterialRows.length > 0
      ? materialsTotal
      : parseFlexibleNumber(amountText);

  const nextCash = type === 'cash' ? customer.cashPaid + parsedAmount : customer.cashPaid;
  const nextBank = type === 'bank' ? customer.bankPaid + parsedAmount : customer.bankPaid;
  const nextDue =
    type === 'due_added'
      ? customer.totalDue + parsedAmount
      : type === 'return' || type === 'discount'
      ? Math.max(0, customer.totalDue - parsedAmount)
      : customer.totalDue;
  const previewRemaining = Math.max(0, nextDue - nextCash - nextBank);
  const previewAdvance = Math.max(0, nextCash + nextBank - nextDue);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (type === 'due_added' && incompleteMaterialRows.length > 0) {
      const names = incompleteMaterialRows.map((r) => r.id).join(', ');
      setError(`“${names}” এর পরিমাণ/দর লিখেছেন, কিন্তু মোট টাকা খালি আছে — দর বা মোট টাকা দিন।`);
      return;
    }

    if (parsedAmount <= 0) {
      setError('সঠিক টাকার পরিমাণ লিখুন (০-এর বেশি)।');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const finalDateStr = (dateStr.trim() || getTodayDateLabel(numeralFormat)).slice(0, 40);
      const userNote = note.trim();

      if (type === 'due_added' && filledMaterialRows.length > 0) {
        const payloads: TransactionSubmitPayload[] = filledMaterialRows.map((row) => {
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

          return {
            customer,
            type: 'due_added',
            amount: row.parsedAmount,
            dateStr: finalDateStr,
            note: combinedNote,
            material: row.displayName,
            quantity: cleanQty || undefined,
            unit: cleanUnit || undefined,
            unitPrice: cleanRate > 0 ? cleanRate : undefined,
          };
        });

        if (onSubmitBatch) {
          await onSubmitBatch(payloads);
        } else {
          for (const payload of payloads) {
            await onSubmit(payload);
          }
        }
      } else {
        const cleanReturnQty = type === 'return' ? returnQty.trim().slice(0, 30) : '';
        await onSubmit({
          customer,
          type,
          amount: parsedAmount,
          dateStr: finalDateStr,
          note: (
            userNote ||
            (type === 'return'
              ? `মাল ফেরত (${returnMaterial}${cleanReturnQty ? ` ${cleanReturnQty} ${returnUnit}` : ''})`
              : type === 'discount'
              ? 'হিসাব ছাড় / মওকুফ'
              : '')
          ).slice(0, 200),
          ...(type === 'return' && cleanReturnQty
            ? {
                material: returnMaterial,
                quantity: cleanReturnQty,
                unit: returnUnit,
              }
            : {}),
        });
      }

      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লেনদেন সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
      <div className="glass-modal sm:rounded-3xl rounded-t-3xl w-full max-w-lg max-h-[92vh] overflow-y-auto animate-modal-rise">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/80 sticky top-0 bg-white/95 backdrop-blur-xl z-10">
          <div>
            <h2 className="font-display-bn text-base sm:text-lg font-bold text-slate-900">
              জমা / মালামাল বাকি এন্ট্রি
            </h2>
            <p className="text-xs text-slate-500">
              {customer.name} {customer.address ? `· ${customer.address}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-full hover:bg-slate-100 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-3 gap-2 p-3 bg-slate-50/90 border border-slate-200/80 rounded-2xl text-center">
            <div>
              <p className="text-xs text-slate-500">মোট পাওনা</p>
              <p className="text-sm font-bold text-slate-900 font-mono-num">
                {formatAmount(customer.totalDue, numeralFormat)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">মোট জমা</p>
              <p className="text-sm font-bold text-emerald-700 font-mono-num">
                {formatAmount(customer.cashPaid + customer.bankPaid, numeralFormat)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">বর্তমান বাকি</p>
              <p className="text-sm font-bold accent-text font-mono-num">
                {formatAmount(currentRemaining, numeralFormat)}
              </p>
            </div>
          </div>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold accent-text">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              লেনদেনের ধরন (আগের হিসাবের সাথে স্বয়ংক্রিয়ভাবে যোগ হবে)
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 p-1 bg-slate-100 border border-slate-200/80 rounded-2xl">
              <button
                type="button"
                onClick={() => setType('cash')}
                className={`py-2 px-2 text-xs font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                  type === 'cash'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                + জমা নগদ
              </button>
              <button
                type="button"
                onClick={() => setType('bank')}
                className={`py-2 px-2 text-xs font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                  type === 'bank'
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                + ব্যাংক/বিকাশ
              </button>
              <button
                type="button"
                onClick={() => setType('due_added')}
                className={`py-2 px-2 text-xs font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                  type === 'due_added'
                    ? 'glass-btn-crimson text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                + মাল বাকি
              </button>
              <button
                type="button"
                onClick={() => setType('return')}
                className={`py-2 px-2 text-xs font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                  type === 'return'
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'text-amber-700 hover:text-amber-900'
                }`}
              >
                মাল ফেরত
              </button>
              <button
                type="button"
                onClick={() => setType('discount')}
                className={`py-2 px-2 text-xs font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                  type === 'discount'
                    ? 'bg-purple-600 text-white shadow-sm'
                    : 'text-purple-700 hover:text-purple-900'
                }`}
              >
                ছাড়/মওকুফ
              </button>
            </div>
          </div>

          {type === 'return' && (
            <div className="grid grid-cols-3 gap-2 p-3 rounded-2xl bg-amber-50/80 border border-amber-200">
              <div>
                <label className="block text-[10px] font-bold text-amber-900 mb-1">ফেরত মালামাল</label>
                <select
                  value={returnMaterial}
                  onChange={(e) => {
                    const id = e.target.value;
                    setReturnMaterial(id);
                    const preset = CONSTRUCTION_MATERIALS.find((m) => m.id === id);
                    setReturnUnit(materialUnits?.[id] || preset?.defaultUnit || 'পিস');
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
                <label className="block text-[10px] font-bold text-amber-900 mb-1">পরিমাণ (স্টকে ফিরবে)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={returnQty}
                  onChange={(e) => setReturnQty(e.target.value)}
                  placeholder="যেমন: ৫"
                  className="w-full px-2.5 py-2 text-xs glass-input rounded-xl font-mono-num focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-amber-900 mb-1">একক</label>
                <select
                  value={returnUnit}
                  onChange={(e) => setReturnUnit(e.target.value)}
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
          )}

          {type === 'due_added' && (
            <div className="border border-slate-200/90 rounded-2xl overflow-hidden bg-white/80">
              <div className="px-3.5 py-2.5 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-900">মালামালের সিরিয়াল তালিকা</p>
                  <p className="text-[11px] text-slate-500">
                    যেগুলো নিয়েছে শুধু সেগুলোতে লিখুন, না নিলে ফাঁকা রাখুন
                  </p>
                </div>
                {hasAnyRowInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setMaterialRows(createInitialMaterialRows(materialRates, materialUnits));
                      setAmountText('');
                      setError(null);
                    }}
                    className="text-[11px] font-bold accent-text hover:underline cursor-pointer shrink-0"
                  >
                    সব মুছুন
                  </button>
                )}
              </div>

              <div className="grid grid-cols-[minmax(84px,1.15fr)_minmax(54px,0.85fr)_minmax(60px,0.9fr)_minmax(74px,1fr)] gap-1.5 px-2.5 py-2 bg-slate-100/75 border-b border-slate-200/80 text-[11px] font-bold text-slate-600">
                <span>মালামাল</span>
                <span className="text-center">পরিমাণ</span>
                <span className="text-center">দর (৳)</span>
                <span className="text-right pr-1">মোট (৳)</span>
              </div>

              <div className="divide-y divide-slate-200/70">
                {CONSTRUCTION_MATERIALS.map((preset, idx) => {
                  const row = materialRows.find((r) => r.id === preset.id)!;
                  const rowAmount = parseFlexibleNumber(row.amount);
                  const isActiveRow = rowAmount > 0;
                  const isIncomplete = row.quantity.trim() !== '' && rowAmount <= 0;
                  const showCustomNameInput =
                    preset.id === 'অন্যান্য' &&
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
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-1">
                            <span
                              className={`text-[11px] font-mono-num shrink-0 ${
                                isActiveRow ? 'accent-text font-bold' : 'text-slate-400'
                              }`}
                            >
                              {formatNumberText(idx + 1, numeralFormat)}.
                            </span>
                            <span
                              className={`text-xs sm:text-sm font-bold truncate ${
                                isActiveRow ? 'accent-text' : 'text-slate-800'
                              }`}
                            >
                              {preset.label}
                            </span>
                          </div>
                          <div className="pl-3.5 mt-0.5">
                            <select
                              value={row.unit}
                              onChange={(e) =>
                                updateMaterialRow(preset.id, 'unit', e.target.value)
                              }
                              aria-label={`${preset.label} একক`}
                              className="text-[10px] font-medium text-slate-700 glass-input rounded-md px-1 py-0.5 focus:outline-none focus:border-[var(--accent-600)]"
                            >
                              {getUnitOptionsForMaterial(preset.id, row.unit).map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <input
                          type="text"
                          inputMode="decimal"
                          value={row.quantity}
                          onChange={(e) => updateMaterialRow(preset.id, 'quantity', e.target.value)}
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

                        <input
                          type="text"
                          inputMode="decimal"
                          value={row.amount}
                          onChange={(e) => updateMaterialRow(preset.id, 'amount', e.target.value)}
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
                    </div>
                  );
                })}
              </div>

              {filledMaterialRows.length > 0 && (
                <div className="px-3.5 py-2 bg-rose-50 border-t border-rose-200 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700">
                    মোট {formatNumberText(filledMaterialRows.length, numeralFormat)}টি মালামাল
                  </span>
                  <span className="font-bold accent-text font-mono-num text-sm">
                    সর্বমোট: ৳ {formatAmount(materialsTotal, numeralFormat)}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {type === 'due_added'
                  ? 'নতুন বাকি টাকা'
                  : type === 'return'
                  ? 'ফেরত মালের মূল্য (৳)'
                  : type === 'discount'
                  ? 'ছাড় / মওকুফ টাকা (৳)'
                  : 'নতুন জমার টাকা'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={
                  type === 'due_added' && filledMaterialRows.length > 0
                    ? formatAmount(materialsTotal, numeralFormat)
                    : amountText
                }
                readOnly={type === 'due_added' && filledMaterialRows.length > 0}
                onChange={(e) => setAmountText(e.target.value)}
                placeholder="যেমন: ৫০০০"
                autoFocus={type !== 'due_added'}
                className="w-full px-3 py-2.5 text-base font-bold glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)] font-mono-num"
              />
              {type !== 'due_added' && currentRemaining > 0 && (
                <button
                  type="button"
                  onClick={() => setAmountText(String(currentRemaining))}
                  className="mt-1.5 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  সম্পূর্ণ বাকি ({formatAmount(currentRemaining, numeralFormat)}) বসান
                </button>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">তারিখ</label>
              <input
                type="text"
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                placeholder="১৮/১১/২৬"
                maxLength={40}
                className="w-full px-3 py-2.5 text-sm glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)] font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">নোট (ঐচ্ছিক)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="যেমন: বিকাশ / ব্যাংক রসিদ / ট্রাক ভাড়াসহ"
              maxLength={140}
              className="w-full px-3 py-2 text-sm glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)]"
            />
          </div>

          <div className="space-y-1 px-4 py-3 bg-slate-50/90 border border-dashed border-slate-300 rounded-2xl text-xs">
            <div className="text-slate-600 font-mono-num">
              {type === 'cash' && (
                <span>
                  আগের নগদ {formatAmount(customer.cashPaid, numeralFormat)} + নতুন{' '}
                  <strong className="text-emerald-700">
                    {formatAmount(parsedAmount, numeralFormat)}
                  </strong>{' '}
                  = মোট নগদ <strong className="text-slate-900">{formatAmount(nextCash, numeralFormat)} ৳</strong>
                </span>
              )}
              {type === 'bank' && (
                <span>
                  আগের ব্যাংক {formatAmount(customer.bankPaid, numeralFormat)} + নতুন{' '}
                  <strong className="text-sky-700">
                    {formatAmount(parsedAmount, numeralFormat)}
                  </strong>{' '}
                  = মোট ব্যাংক <strong className="text-slate-900">{formatAmount(nextBank, numeralFormat)} ৳</strong>
                </span>
              )}
              {type === 'due_added' && (
                <span>
                  আগের পাওনা {formatAmount(customer.totalDue, numeralFormat)} + নতুন{' '}
                  <strong className="accent-text">
                    {formatAmount(parsedAmount, numeralFormat)}
                  </strong>{' '}
                  = মোট পাওনা <strong className="text-slate-900">{formatAmount(nextDue, numeralFormat)} ৳</strong>
                </span>
              )}
              {(type === 'return' || type === 'discount') && (
                <span>
                  আগের পাওনা {formatAmount(customer.totalDue, numeralFormat)} −{' '}
                  {type === 'return' ? 'মাল ফেরত' : 'ছাড়'}{' '}
                  <strong className={type === 'return' ? 'text-amber-700' : 'text-purple-700'}>
                    {formatAmount(parsedAmount, numeralFormat)}
                  </strong>{' '}
                  = নিট পাওনা <strong className="text-slate-900">{formatAmount(nextDue, numeralFormat)} ৳</strong>
                </span>
              )}
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-200/80">
              <span className="font-medium text-slate-600">
                {previewAdvance > 0 ? 'এই এন্ট্রির পর অগ্রিম জমা:' : 'এই এন্ট্রির পর অবশিষ্ট বাকি:'}
              </span>
              <span
                className={`text-base font-bold font-mono-num ${
                  previewAdvance > 0
                    ? 'text-sky-700'
                    : previewRemaining === 0
                    ? 'text-emerald-700'
                    : 'text-slate-900'
                }`}
              >
                ৳ {formatAmount(previewAdvance > 0 ? previewAdvance : previewRemaining, numeralFormat)}
                {previewRemaining === 0 && previewAdvance === 0 && parsedAmount > 0
                  ? ' (✓ পরিশোধ)'
                  : ''}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-semibold text-slate-700 glass-btn-frosted rounded-full cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={saving || parsedAmount <= 0}
              className={`px-5 py-2.5 text-sm font-bold text-white disabled:opacity-45 rounded-full cursor-pointer transition-all ${
                type === 'due_added'
                  ? 'glass-btn-crimson'
                  : type === 'return'
                  ? 'bg-amber-600 hover:bg-amber-700 shadow-lg'
                  : type === 'discount'
                  ? 'bg-purple-600 hover:bg-purple-700 shadow-lg'
                  : 'bg-emerald-600 hover:bg-emerald-700 shadow-lg'
              }`}
            >
              {saving ? 'জমা হচ্ছে...' : 'নিশ্চিত করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
