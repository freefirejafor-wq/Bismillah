import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { CONSTRUCTION_MATERIALS, formatMaterialSummary } from '../constants/materials.ts';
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

function createInitialMaterialRows(materialRates?: Record<string, number>): MaterialRowState[] {
  return CONSTRUCTION_MATERIALS.map((mat) => {
    const defaultRate = materialRates?.[mat.id];
    return {
      id: mat.id,
      customName: '',
      quantity: '',
      unit: mat.defaultUnit,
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
  onClose,
  onSubmit,
  onSubmitBatch,
}: PaymentModalProps) {
  const [type, setType] = useState<TransactionType>('cash');
  const [materialRows, setMaterialRows] = useState<MaterialRowState[]>(() =>
    createInitialMaterialRows(materialRates)
  );
  const [amountText, setAmountText] = useState('');
  const [dateStr, setDateStr] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !customer) return;
    setType('cash');
    setMaterialRows(createInitialMaterialRows(materialRates));
    setAmountText('');
    setDateStr(getTodayDateLabel(numeralFormat));
    setNote('');
    setError(null);
  }, [open, customer, numeralFormat, materialRates]);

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
  const nextDue = type === 'due_added' ? customer.totalDue + parsedAmount : customer.totalDue;
  const previewRemaining = Math.max(0, nextDue - nextCash - nextBank);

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
        await onSubmit({
          customer,
          type,
          amount: parsedAmount,
          dateStr: finalDateStr,
          note: userNote.slice(0, 200),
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
    <div className="fixed inset-0 z-50 bg-zinc-950/55 flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white border border-zinc-200 sm:rounded-3xl rounded-t-3xl w-full max-w-lg max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 sticky top-0 bg-white z-10">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-zinc-900">
              জমা / মালামাল বাকি এন্ট্রি
            </h2>
            <p className="text-xs text-zinc-500">
              {customer.name} {customer.address ? `· ${customer.address}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 text-zinc-500 hover:text-zinc-900 rounded-full hover:bg-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-3 gap-2 p-3 bg-[#FAFAFB] border border-zinc-200 rounded-2xl text-center">
            <div>
              <p className="text-xs text-zinc-500">মোট পাওনা</p>
              <p className="text-sm font-bold text-zinc-900 font-mono-num">
                {formatAmount(customer.totalDue, numeralFormat)}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">মোট জমা</p>
              <p className="text-sm font-bold text-emerald-700 font-mono-num">
                {formatAmount(customer.cashPaid + customer.bankPaid, numeralFormat)}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">বর্তমান বাকি</p>
              <p className="text-sm font-bold text-[#B91C1C] font-mono-num">
                {formatAmount(currentRemaining, numeralFormat)}
              </p>
            </div>
          </div>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold text-rose-800">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-2">
              লেনদেনের ধরন (আগের হিসাবের সাথে স্বয়ংক্রিয়ভাবে যোগ হবে)
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-zinc-100 rounded-full">
              <button
                type="button"
                onClick={() => setType('cash')}
                className={`py-2 px-2 text-xs font-bold rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                  type === 'cash'
                    ? 'bg-emerald-700 text-white'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                + জমা নগদ
              </button>
              <button
                type="button"
                onClick={() => setType('bank')}
                className={`py-2 px-2 text-xs font-bold rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                  type === 'bank'
                    ? 'bg-sky-700 text-white'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                + ব্যাংক/বিকাশ
              </button>
              <button
                type="button"
                onClick={() => setType('due_added')}
                className={`py-2 px-2 text-xs font-bold rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                  type === 'due_added'
                    ? 'bg-[#B91C1C] text-white'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                + মালামাল বাকি
              </button>
            </div>
          </div>

          {type === 'due_added' && (
            <div className="border border-zinc-200 rounded-2xl overflow-hidden bg-white">
              <div className="px-3.5 py-2.5 bg-[#FAFAFB] border-b border-zinc-200 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-zinc-900">মালামালের সিরিয়াল তালিকা</p>
                  <p className="text-[11px] text-zinc-500">
                    যেগুলো নিয়েছে শুধু সেগুলোতে লিখুন, না নিলে ফাঁকা রাখুন
                  </p>
                </div>
                {hasAnyRowInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setMaterialRows(createInitialMaterialRows(materialRates));
                      setAmountText('');
                      setError(null);
                    }}
                    className="text-[11px] font-bold text-[#B91C1C] hover:underline cursor-pointer shrink-0"
                  >
                    সব মুছুন
                  </button>
                )}
              </div>

              <div className="grid grid-cols-[minmax(84px,1.15fr)_minmax(54px,0.85fr)_minmax(60px,0.9fr)_minmax(74px,1fr)] gap-1.5 px-2.5 py-2 bg-zinc-50 border-b border-zinc-200 text-[11px] font-bold text-zinc-600">
                <span>মালামাল</span>
                <span className="text-center">পরিমাণ</span>
                <span className="text-center">দর (৳)</span>
                <span className="text-right pr-1">মোট (৳)</span>
              </div>

              <div className="divide-y divide-zinc-200">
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
                          ? 'bg-red-50/45'
                          : isIncomplete
                          ? 'bg-amber-50/50'
                          : 'bg-white'
                      }`}
                    >
                      <div className="grid grid-cols-[minmax(84px,1.15fr)_minmax(54px,0.85fr)_minmax(60px,0.9fr)_minmax(74px,1fr)] gap-1.5 items-center">
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-1">
                            <span
                              className={`text-[11px] font-mono-num shrink-0 ${
                                isActiveRow ? 'text-[#B91C1C] font-bold' : 'text-zinc-400'
                              }`}
                            >
                              {formatNumberText(idx + 1, numeralFormat)}.
                            </span>
                            <span
                              className={`text-xs sm:text-sm font-bold truncate ${
                                isActiveRow ? 'text-[#991B1B]' : 'text-zinc-900'
                              }`}
                            >
                              {preset.label}
                            </span>
                          </div>
                          <div className="pl-3.5 mt-0.5">
                            {preset.units.length > 1 ? (
                              <select
                                value={row.unit}
                                onChange={(e) =>
                                  updateMaterialRow(preset.id, 'unit', e.target.value)
                                }
                                aria-label={`${preset.label} একক`}
                                className="text-[10px] font-medium text-zinc-600 bg-zinc-100 border border-zinc-200 rounded-md px-1 py-0.5 focus:outline-none focus:border-[#B91C1C]"
                              >
                                {preset.units.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-[10px] text-zinc-500">{row.unit}</span>
                            )}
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
                          className={`w-full h-9 px-1.5 text-xs sm:text-sm text-center bg-white border rounded-xl focus:outline-none focus:ring-2 focus:ring-[#B91C1C] font-mono-num ${
                            isActiveRow ? 'border-[#B91C1C]/40 font-semibold' : 'border-zinc-300'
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
                          className={`w-full h-9 px-1.5 text-xs sm:text-sm text-center bg-white border rounded-xl focus:outline-none focus:ring-2 focus:ring-[#B91C1C] font-mono-num ${
                            isIncomplete
                              ? 'border-amber-400'
                              : isActiveRow
                              ? 'border-[#B91C1C]/40'
                              : 'border-zinc-300'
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
                          className={`w-full h-9 px-2 text-xs sm:text-sm text-right bg-white border rounded-xl focus:outline-none focus:ring-2 focus:ring-[#B91C1C] font-mono-num ${
                            isActiveRow
                              ? 'border-[#B91C1C] text-[#B91C1C] font-bold'
                              : isIncomplete
                              ? 'border-amber-400 text-zinc-900'
                              : 'border-zinc-300 text-zinc-900'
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
                            className="w-full px-3 py-1.5 text-xs bg-white border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#B91C1C]"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {filledMaterialRows.length > 0 && (
                <div className="px-3.5 py-2 bg-red-50/60 border-t border-red-200/80 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-zinc-700">
                    মোট {formatNumberText(filledMaterialRows.length, numeralFormat)}টি মালামাল
                  </span>
                  <span className="font-bold text-[#B91C1C] font-mono-num text-sm">
                    সর্বমোট: ৳ {formatAmount(materialsTotal, numeralFormat)}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                {type === 'due_added' ? 'নতুন বাকি টাকা' : 'নতুন জমার টাকা'}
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
                className="w-full px-3 py-2.5 text-base font-bold border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#B91C1C] font-mono-num"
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
              <label className="block text-xs font-semibold text-zinc-700 mb-1">তারিখ</label>
              <input
                type="text"
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                placeholder="১৮/১১/২৬"
                maxLength={40}
                className="w-full px-3 py-2.5 text-sm border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#B91C1C] font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1">নোট (ঐচ্ছিক)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="যেমন: বিকাশ / ব্যাংক রসিদ / ট্রাক ভাড়াসহ"
              maxLength={140}
              className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#B91C1C]"
            />
          </div>

          <div className="space-y-1 px-4 py-3 bg-[#FAFAFB] border border-dashed border-zinc-300 rounded-2xl text-xs">
            <div className="text-zinc-700 font-mono-num">
              {type === 'cash' && (
                <span>
                  আগের নগদ {formatAmount(customer.cashPaid, numeralFormat)} + নতুন{' '}
                  <strong className="text-emerald-700">
                    {formatAmount(parsedAmount, numeralFormat)}
                  </strong>{' '}
                  = মোট নগদ <strong>{formatAmount(nextCash, numeralFormat)} ৳</strong>
                </span>
              )}
              {type === 'bank' && (
                <span>
                  আগের ব্যাংক {formatAmount(customer.bankPaid, numeralFormat)} + নতুন{' '}
                  <strong className="text-sky-700">
                    {formatAmount(parsedAmount, numeralFormat)}
                  </strong>{' '}
                  = মোট ব্যাংক <strong>{formatAmount(nextBank, numeralFormat)} ৳</strong>
                </span>
              )}
              {type === 'due_added' && (
                <span>
                  আগের পাওনা {formatAmount(customer.totalDue, numeralFormat)} + নতুন{' '}
                  <strong className="text-[#B91C1C]">
                    {formatAmount(parsedAmount, numeralFormat)}
                  </strong>{' '}
                  = মোট পাওনা <strong>{formatAmount(nextDue, numeralFormat)} ৳</strong>
                </span>
              )}
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-zinc-200">
              <span className="font-medium text-zinc-600">এই এন্ট্রির পর অবশিষ্ট বাকি:</span>
              <span className="text-base font-bold text-zinc-900 font-mono-num">
                ৳ {formatAmount(previewRemaining, numeralFormat)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-semibold text-zinc-700 bg-white border border-zinc-300 rounded-full hover:bg-zinc-50 cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={saving || parsedAmount <= 0}
              className={`px-5 py-2.5 text-sm font-bold text-white disabled:opacity-45 rounded-full cursor-pointer ${
                type === 'due_added'
                  ? 'bg-[#B91C1C] hover:bg-[#991B1B]'
                  : 'bg-emerald-700 hover:bg-emerald-800'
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
