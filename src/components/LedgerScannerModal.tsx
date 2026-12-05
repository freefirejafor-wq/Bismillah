import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { auth } from '../firebase.ts';
import type { NumeralFormat, ScannedCustomerDraft } from '../types.ts';
import { formatAmount, formatNumberText, parseFlexibleNumber } from '../utils/bengali.ts';

interface LedgerScannerModalProps {
  open: boolean;
  nextSerialNo: number;
  numeralFormat: NumeralFormat;
  onClose: () => void;
  onImportCustomers: (drafts: ScannedCustomerDraft[]) => Promise<void>;
}

async function compressImageToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ছবিটি পড়া যায়নি।'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('সঠিক ছবি নির্বাচন করুন (JPG/PNG/WebP)।'));
      img.onload = () => {
        const MAX_DIM = 1800;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          const ratio = Math.min(MAX_DIM / width, MAX_DIM / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const commaIdx = dataUrl.indexOf(',');
          const rawMime = allowedMimes.includes(file.type) ? file.type : 'image/jpeg';
          resolve({
            base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
            mimeType: rawMime,
          });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outMime = 'image/jpeg';
        const compressedUrl = canvas.toDataURL(outMime, 0.86);
        const commaIdx = compressedUrl.indexOf(',');
        resolve({
          base64: commaIdx >= 0 ? compressedUrl.slice(commaIdx + 1) : compressedUrl,
          mimeType: outMime,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function LedgerScannerModal({
  open,
  nextSerialNo,
  numeralFormat,
  onClose,
  onImportCustomers,
}: LedgerScannerModalProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detectedHeader, setDetectedHeader] = useState<string>('');
  const [drafts, setDrafts] = useState<ScannedCustomerDraft[]>([]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!open) return null;

  const resetAll = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setScanning(false);
    setImporting(false);
    setError(null);
    setDetectedHeader('');
    setDrafts([]);
  };

  const handleClose = () => {
    resetAll();
    onClose();
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setDrafts([]);
    setDetectedHeader('');
    setScanning(true);

    try {
      const objectUrl = URL.createObjectURL(file);
      setPreviewUrl(objectUrl);

      const { base64, mimeType } = await compressImageToBase64(file);
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        throw new Error('স্ক্যান করার জন্য আগে লগইন থাকতে হবে।');
      }

      const res = await fetch('/api/scan-ledger', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ imageBase64: base64, mimeType }),
      });

      const data = (await res.json()) as {
        error?: string;
        shopName?: string;
        dateLabel?: string;
        customers?: Array<Partial<ScannedCustomerDraft>>;
      };

      if (!res.ok) {
        throw new Error(data.error || 'খাতা স্ক্যান করতে সমস্যা হয়েছে।');
      }

      const parsed: ScannedCustomerDraft[] = (data.customers ?? [])
        .filter((c) => String(c.name || '').trim().length > 0)
        .map((c, idx) => ({
          serialNo: nextSerialNo + idx,
          pageNo: String(c.pageNo ?? '').slice(0, 30),
          name: String(c.name ?? '').trim().slice(0, 120),
          address: String(c.address ?? '').trim().slice(0, 120),
          mobile: String(c.mobile ?? '').trim().slice(0, 30),
          totalDue: parseFlexibleNumber(c.totalDue ?? 0),
          cashPaid: parseFlexibleNumber(c.cashPaid ?? 0),
          bankPaid: parseFlexibleNumber(c.bankPaid ?? 0),
          notes: String(c.notes ?? '').trim().slice(0, 300),
          selected: true,
        }));

      if (parsed.length === 0) {
        setError('ছবি থেকে কোনো কাস্টমারের হিসাব পাওয়া যায়নি। আরও পরিষ্কার ছবি তুলে চেষ্টা করুন।');
      } else {
        setDrafts(parsed);
        const headerParts = [data.shopName, data.dateLabel].filter(Boolean);
        setDetectedHeader(headerParts.join(' · '));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ছবি স্ক্যান করা যায়নি।');
    } finally {
      setScanning(false);
    }
  };

  const updateDraft = (idx: number, patch: Partial<ScannedCustomerDraft>) => {
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  };

  const removeDraft = (idx: number) => {
    setDrafts((prev) => prev.filter((_, i) => i !== idx));
  };

  const selectedDrafts = drafts.filter((d) => d.selected && d.name.trim().length > 0);

  const handleImport = async () => {
    if (selectedDrafts.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      await onImportCustomers(selectedDrafts);
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'খাতায় যোগ করা যায়নি।');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !scanning && !importing) handleClose();
      }}
    >
      <div className="glass-modal rounded-t-3xl sm:rounded-3xl w-full max-w-3xl max-h-[94vh] flex flex-col overflow-hidden animate-modal-rise">
        {/* Header */}
        <div className="px-5 py-4 bg-white/95 border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-200 accent-text flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display-bn text-base sm:text-lg font-bold text-slate-900 truncate">
                AI খাতা / বিল ছবি স্ক্যানার
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                হাতে লেখা হালখাতা বা বিলের ছবি তুললেই কাস্টমার ও টাকার হিসাব অটো উঠে আসবে
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="বন্ধ করুন"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-full cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden Inputs */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          onChange={handleFilePicked}
          className="hidden"
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFilePicked}
          className="hidden"
        />

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {error && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-xs sm:text-sm font-semibold accent-text">
              {error}
            </div>
          )}

          {/* Upload / Capture Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={scanning}
              onClick={() => cameraInputRef.current?.click()}
              className="p-4 rounded-2xl glass-btn-crimson text-white flex items-center justify-center gap-2.5 font-bold text-sm cursor-pointer disabled:opacity-50"
            >
              <Camera className="w-5 h-5" />
              <span>ক্যামেরা দিয়ে খাতার ছবি তুলুন</span>
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => galleryInputRef.current?.click()}
              className="p-4 rounded-2xl glass-btn-frosted text-slate-800 flex items-center justify-center gap-2.5 font-bold text-sm cursor-pointer disabled:opacity-50"
            >
              <ImageIcon className="w-5 h-5 accent-text" />
              <span>গ্যালারি থেকে ছবি বাছুন</span>
            </button>
          </div>

          {scanning && (
            <div className="glass-card rounded-2xl p-8 text-center space-y-3 border border-rose-200">
              <Loader2 className="w-8 h-8 accent-text animate-spin mx-auto" />
              <p className="font-display-bn text-base font-bold text-slate-900">
                AI খাতার লেখা পড়ে হিসাব বের করছে...
              </p>
              <p className="text-xs text-slate-500">
                কয়েক সেকেন্ড অপেক্ষা করুন, বাংলা নাম ও টাকার অংক আলাদা করা হচ্ছে।
              </p>
            </div>
          )}

          {previewUrl && !scanning && (
            <div className="flex items-center gap-3 p-3 bg-slate-50/90 border border-slate-200/80 rounded-2xl">
              <img
                src={previewUrl}
                alt="স্ক্যান করা খাতা"
                className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-800 truncate">
                  {detectedHeader || 'খাতার ছবি স্ক্যান সম্পন্ন'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  মোট {formatNumberText(drafts.length, numeralFormat)} জন কাস্টমার পাওয়া গেছে — নিচে যাচাই করে খাতায় যোগ করুন।
                </p>
              </div>
            </div>
          )}

          {/* Editable Draft List */}
          {drafts.length > 0 && !scanning && (
            <div className="space-y-2.5">
              {drafts.map((draft, idx) => (
                <div
                  key={`${idx}-${draft.serialNo}`}
                  className={`p-3.5 rounded-2xl border transition-colors space-y-2.5 ${
                    draft.selected
                      ? 'bg-white border-rose-200/90 shadow-xs'
                      : 'bg-slate-50/70 border-slate-200/70 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.selected}
                        onChange={(e) => updateDraft(idx, { selected: e.target.checked })}
                        className="w-4 h-4 accent-[var(--accent-700)] rounded"
                      />
                      <span className="text-xs font-bold accent-text font-mono-num">
                        নং {formatNumberText(draft.serialNo, numeralFormat)}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => removeDraft(idx)}
                      className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(e) => updateDraft(idx, { name: e.target.value })}
                      placeholder="কাস্টমারের নাম"
                      className="px-3 py-1.5 text-xs sm:text-sm font-bold glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
                    />
                    <input
                      type="text"
                      value={draft.address}
                      onChange={(e) => updateDraft(idx, { address: e.target.value })}
                      placeholder="ঠিকানা"
                      className="px-3 py-1.5 text-xs glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
                    />
                    <input
                      type="text"
                      value={draft.mobile}
                      onChange={(e) => updateDraft(idx, { mobile: e.target.value })}
                      placeholder="মোবাইল"
                      className="px-3 py-1.5 text-xs glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)] font-mono-num"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <span className="block text-[10px] font-bold accent-text mb-0.5">
                        মোট পাওনা (৳)
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={draft.totalDue ? String(draft.totalDue) : ''}
                        onChange={(e) =>
                          updateDraft(idx, { totalDue: parseFlexibleNumber(e.target.value) })
                        }
                        placeholder="০"
                        className="w-full px-2.5 py-1.5 text-xs font-bold glass-input rounded-xl font-mono-num"
                      />
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold text-emerald-700 mb-0.5">
                        নগদ জমা (৳)
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={draft.cashPaid ? String(draft.cashPaid) : ''}
                        onChange={(e) =>
                          updateDraft(idx, { cashPaid: parseFlexibleNumber(e.target.value) })
                        }
                        placeholder="০"
                        className="w-full px-2.5 py-1.5 text-xs font-bold glass-input rounded-xl font-mono-num"
                      />
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold text-sky-700 mb-0.5">
                        ব্যাংক জমা (৳)
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={draft.bankPaid ? String(draft.bankPaid) : ''}
                        onChange={(e) =>
                          updateDraft(idx, { bankPaid: parseFlexibleNumber(e.target.value) })
                        }
                        placeholder="০"
                        className="w-full px-2.5 py-1.5 text-xs font-bold glass-input rounded-xl font-mono-num"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer Action Bar */}
        {drafts.length > 0 && (
          <div className="px-5 py-3.5 bg-white/95 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="text-xs font-semibold text-slate-600 font-mono-num">
              নির্বাচিত: <strong className="text-slate-900">{formatNumberText(selectedDrafts.length, numeralFormat)} জন</strong> · মোট পাওনা:{' '}
              <strong className="accent-text">
                ৳ {formatAmount(selectedDrafts.reduce((s, d) => s + d.totalDue, 0), numeralFormat)}
              </strong>
            </div>
            <button
              type="button"
              disabled={importing || selectedDrafts.length === 0}
              onClick={handleImport}
              className="px-5 py-2.5 text-xs sm:text-sm font-bold text-white glass-btn-crimson rounded-full inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {importing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>যোগ হচ্ছে...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    খাতায় যোগ করুন ({formatNumberText(selectedDrafts.length, numeralFormat)} জন)
                  </span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
