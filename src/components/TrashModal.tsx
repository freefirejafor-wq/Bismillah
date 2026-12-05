import { useState } from 'react';
import { RotateCcw, Trash2, X } from 'lucide-react';
import type { NumeralFormat, TrashItem, TrashItemType } from '../types.ts';
import { formatAmount, formatNumberText } from '../utils/bengali.ts';

interface TrashModalProps {
  open: boolean;
  items: TrashItem[];
  numeralFormat: NumeralFormat;
  onClose: () => void;
  onRestore: (item: TrashItem) => Promise<void>;
  onPermanentDelete: (item: TrashItem) => Promise<void>;
  onEmptyTrash: () => Promise<void>;
}

const TYPE_LABELS: Record<TrashItemType, { label: string; tone: string }> = {
  customer: { label: 'কাস্টমার', tone: 'bg-rose-50 accent-text border-rose-200' },
  transaction: { label: 'লেনদেন', tone: 'bg-sky-50 text-sky-800 border-sky-200' },
  expense: { label: 'দোকানের খরচ', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
  supplier: { label: 'মহাজন', tone: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  cash_memo: { label: 'মেমো / চালান', tone: 'bg-teal-50 text-teal-800 border-teal-200' },
  supplier_transaction: { label: 'মহাজন লেনদেন', tone: 'bg-purple-50 text-purple-800 border-purple-200' },
};

export function TrashModal({
  open,
  items,
  numeralFormat,
  onClose,
  onRestore,
  onPermanentDelete,
  onEmptyTrash,
}: TrashModalProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  if (!open) return null;

  const handleRestore = async (item: TrashItem) => {
    setBusyId(item.id);
    try {
      await onRestore(item);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: TrashItem) => {
    setBusyId(item.id);
    try {
      await onPermanentDelete(item);
    } finally {
      setBusyId(null);
    }
  };

  const handleEmptyAll = async () => {
    setBusyId('__all__');
    try {
      await onEmptyTrash();
      setConfirmEmpty(false);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-modal rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-modal-rise">
        <div className="px-5 py-4 bg-white/95 border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="font-display-bn text-base sm:text-lg font-bold text-slate-900">
              রিসাইকেল বিন / ট্র্যাশ ({formatNumberText(items.length, numeralFormat)})
            </h2>
            <p className="text-[11px] text-slate-500">
              ভুল করে মুছে ফেলা হিসাব এক ক্লিকে আবার খাতায় ফিরিয়ে আনুন
            </p>
          </div>
          <div className="flex items-center gap-2">
            {items.length > 0 && (
              confirmEmpty ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === '__all__'}
                    onClick={() => void handleEmptyAll()}
                    className="px-3 py-1.5 text-xs font-bold text-white bg-[var(--accent-700)] rounded-full cursor-pointer"
                  >
                    নিশ্চিত মুছুন
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmEmpty(false)}
                    className="px-2.5 py-1.5 text-xs font-bold text-slate-600 bg-slate-100 rounded-full cursor-pointer"
                  >
                    বাতিল
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmEmpty(true)}
                  className="px-3 py-1.5 text-xs font-bold accent-text bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-full cursor-pointer"
                >
                  সব খালি করুন
                </button>
              )
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-full cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto flex-1">
          {items.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <Trash2 className="w-6 h-6" />
              </div>
              <p className="font-display-bn text-base font-bold text-slate-800">
                রিসাইকেল বিন একদম পরিষ্কার
              </p>
              <p className="text-xs text-slate-500">
                কোনো কাস্টমার, লেনদেন, খরচ বা মহাজন মুছলে সেটি এখানে সংরক্ষিত থাকবে।
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {items.map((item) => {
                const badge = TYPE_LABELS[item.itemType] ?? TYPE_LABELS.customer;
                const isBusy = busyId === item.id;
                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl bg-white/85 border border-slate-200/85 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold border rounded-full ${badge.tone}`}
                        >
                          {badge.label}
                        </span>
                        <p className="font-bold text-sm text-slate-900 truncate">{item.title}</p>
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        {item.subtitle}
                        {item.amount > 0
                          ? ` · ৳ ${formatAmount(item.amount, numeralFormat)}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRestore(item)}
                        className="px-3.5 py-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-full inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>ফিরিয়ে আনুন</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDelete(item)}
                        title="স্থায়ীভাবে মুছুন"
                        className="p-2 text-rose-600 hover:bg-rose-50 rounded-full cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
