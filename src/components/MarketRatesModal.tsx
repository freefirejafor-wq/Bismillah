import React, { useEffect, useState } from 'react';
import { ArrowLeft, Tag } from 'lucide-react';
import {
  CONSTRUCTION_MATERIALS,
  getUnitOptionsForMaterial,
} from '../constants/materials.ts';
import type { NumeralFormat } from '../types.ts';
import { formatNumberText, parseFlexibleNumber } from '../utils/bengali.ts';

interface MarketRatesModalProps {
  open: boolean;
  materialRates?: Record<string, number>;
  materialUnits?: Record<string, string>;
  numeralFormat: NumeralFormat;
  onClose: () => void;
  onSave: (rates: Record<string, number>, units: Record<string, string>) => Promise<void>;
}

export function MarketRatesModal({
  open,
  materialRates,
  materialUnits,
  numeralFormat,
  onClose,
  onSave,
}: MarketRatesModalProps) {
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [units, setUnits] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const nextRates: Record<string, string> = {};
    const nextUnits: Record<string, string> = {};
    CONSTRUCTION_MATERIALS.forEach((mat) => {
      const val = materialRates?.[mat.id];
      nextRates[mat.id] = typeof val === 'number' && val > 0 ? String(val) : '';
      const savedUnit = materialUnits?.[mat.id]?.trim();
      nextUnits[mat.id] = savedUnit || mat.defaultUnit;
    });
    setInputs(nextRates);
    setUnits(nextUnits);
    setError(null);
  }, [open, materialRates, materialUnits]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const cleanedRates: Record<string, number> = {};
      const cleanedUnits: Record<string, string> = {};
      CONSTRUCTION_MATERIALS.forEach((mat) => {
        const parsed = parseFlexibleNumber(inputs[mat.id] ?? '');
        if (parsed > 0) {
          cleanedRates[mat.id] = parsed;
        }
        const chosenUnit = (units[mat.id] || mat.defaultUnit).trim().slice(0, 20);
        if (chosenUnit) {
          cleanedUnits[mat.id] = chosenUnit;
        }
      });
      await onSave(cleanedRates, cleanedUnits);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'বাজার দর সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleClearAll = () => {
    const empty: Record<string, string> = {};
    CONSTRUCTION_MATERIALS.forEach((mat) => {
      empty[mat.id] = '';
    });
    setInputs(empty);
  };

  const hasAnyValue = Object.values(inputs).some((v) => v.trim() !== '');

  return (
    <div
      className="fixed inset-0 z-[65] bg-slate-900/45 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-modal w-full sm:max-w-xl sm:rounded-3xl rounded-t-3xl max-h-[92vh] flex flex-col overflow-hidden animate-modal-rise">
        {/* Header */}
        <div className="px-4 py-3.5 bg-white/95 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="পেছনে যান"
              className="p-2 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-full cursor-pointer transition-colors shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h2 className="font-display-bn text-base sm:text-lg font-bold text-slate-900 flex items-center gap-1.5">
                <Tag className="w-4 h-4 accent-text shrink-0" />
                <span className="truncate">আজকের বাজার দর ও একক</span>
              </h2>
              <p className="text-[11px] text-slate-500">
                একবার একক ও দর সেভ রাখলে শুধু পরিমাণ লিখলেই মোট টাকা অটো বসে যাবে
              </p>
            </div>
          </div>

          {hasAnyValue && (
            <button
              type="button"
              onClick={handleClearAll}
              className="text-xs font-bold accent-text hover:underline cursor-pointer shrink-0 px-2"
            >
              দর মুছুন
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-3.5 sm:p-5 space-y-4">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold accent-text">
              {error}
            </div>
          )}

          {/* Straight Serial Market Rate Table */}
          <div className="border border-slate-200/90 rounded-2xl overflow-hidden divide-y divide-slate-200/75 bg-white/80">
            <div className="grid grid-cols-[minmax(74px,1fr)_minmax(96px,0.95fr)_minmax(92px,1fr)] gap-2 px-3 py-2.5 bg-slate-50/90 text-[11px] font-bold text-slate-600">
              <span>মালামাল</span>
              <span className="text-center">মূল একক</span>
              <span className="text-right pr-1">ডিফল্ট দর (৳)</span>
            </div>

            {CONSTRUCTION_MATERIALS.map((mat, idx) => {
              const val = inputs[mat.id] ?? '';
              const currentUnit = units[mat.id] || mat.defaultUnit;
              const unitOptions = getUnitOptionsForMaterial(mat.id, currentUnit);
              const hasRate = parseFlexibleNumber(val) > 0;
              return (
                <div
                  key={mat.id}
                  className={`grid grid-cols-[minmax(74px,1fr)_minmax(96px,0.95fr)_minmax(92px,1fr)] gap-2 px-3 py-2.5 items-center transition-colors ${
                    hasRate ? 'bg-rose-50/75' : 'bg-transparent'
                  }`}
                >
                  <div className="flex items-baseline gap-1 min-w-0">
                    <span className="text-xs font-mono-num text-slate-400 shrink-0">
                      {formatNumberText(idx + 1, numeralFormat)}.
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                      {mat.label}
                    </span>
                  </div>

                  <div className="min-w-0 flex items-center justify-center">
                    <select
                      value={currentUnit}
                      onChange={(e) =>
                        setUnits((prev) => ({
                          ...prev,
                          [mat.id]: e.target.value,
                        }))
                      }
                      aria-label={`${mat.label} মূল একক`}
                      className="w-full h-9 px-1.5 text-xs font-semibold text-slate-800 glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
                    >
                      {unitOptions.map((u) => (
                        <option key={u} value={u}>
                          প্রতি {u}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="relative min-w-0">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 pointer-events-none">
                      ৳
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={val}
                      onChange={(e) =>
                        setInputs((prev) => ({
                          ...prev,
                          [mat.id]: e.target.value,
                        }))
                      }
                      placeholder="দর লিখুন"
                      maxLength={15}
                      aria-label={`${mat.label} ডিফল্ট দর`}
                      className={`w-full min-w-0 h-9 pl-6 pr-2 text-xs sm:text-sm text-right glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)] font-mono-num ${
                        hasRate ? 'border-rose-300 font-bold accent-text' : 'text-slate-900'
                      }`}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            টিপস: প্রতিটি মালামালের জন্য পিস, কেজি, ফুট, লিটার, বস্তা, হাজার বা গাড়ি—যেকোনো একক সিলেক্ট করতে পারবেন। আলাদা কাস্টমারের জন্য এন্ট্রি করার সময়ও একক ও দর বদলানো যাবে।
          </p>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3.5 text-sm sm:text-base font-bold text-white glass-btn-crimson disabled:opacity-50 rounded-full cursor-pointer transition-all"
          >
            {saving ? 'সংরক্ষণ হচ্ছে...' : 'বাজার দর ও একক সংরক্ষণ করুন'}
          </button>
        </form>
      </div>
    </div>
  );
}
