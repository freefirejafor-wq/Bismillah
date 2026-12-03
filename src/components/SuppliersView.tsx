import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Check,
  ChevronRight,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  CONSTRUCTION_MATERIALS,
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

const SUPPLIER_CATEGORIES = [
  'ইটভাটা',
  'সিমেন্ট ডিলার',
  'রড কোম্পানি',
  'বালু মহাজন',
  'পাথর/কংক্রিট',
  'অন্যান্য মহাজন',
] as const;

interface SuppliersViewProps {
  suppliers: Supplier[];
  supplierTransactions: SupplierTransaction[];
  stockItems?: StockItem[];
  materialUnits?: Record<string, string>;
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
  onDeleteSupplier: (supplier: Supplier) => Promise<void>;
  onAddSupplierTransaction: (payload: {
    supplier: Supplier;
    type: SupplierTransactionType;
    amount: number;
    dateStr: string;
    note: string;
    material?: string;
    quantity?: string;
    unit?: string;
    stockItemId?: string;
  }) => Promise<void>;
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
  materialUnits = {},
  shop,
  onAddSupplier,
  onDeleteSupplier,
  onAddSupplierTransaction,
  onEditSupplierTransaction,
  onDeleteSupplierTransaction,
}: SuppliersViewProps) {
  const fmt = shop.numeralFormat;

  const [searchQuery, setSearchQuery] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);

  // Add Supplier form state
  const [sName, setSName] = useState('');
  const [sCompany, setSCompany] = useState('');
  const [sCategory, setSCategory] = useState<string>(SUPPLIER_CATEGORIES[0]);
  const [sMobile, setSMobile] = useState('');
  const [sAddress, setSAddress] = useState('');
  const [sOpeningPayable, setSOpeningPayable] = useState('');
  const [sNotes, setSNotes] = useState('');
  const [savingSupplier, setSavingSupplier] = useState(false);
  const [supplierError, setSupplierError] = useState<string | null>(null);

  // Supplier transaction form state
  const [txType, setTxType] = useState<SupplierTransactionType>('purchase');
  const [txAmount, setTxAmount] = useState('');
  const [txDate, setTxDate] = useState(getTodayDateLabel(fmt));
  const [txNote, setTxNote] = useState('');
  const [txMaterial, setTxMaterial] = useState('');
  const [txStockItemId, setTxStockItemId] = useState('');
  const [txQty, setTxQty] = useState('');
  const [txUnit, setTxUnit] = useState(() => materialUnits?.['সিমেন্ট'] || 'বস্তা');
  const [savingTx, setSavingTx] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);
  const [confirmDeleteSupplier, setConfirmDeleteSupplier] = useState(false);
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(null);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [editTxType, setEditTxType] = useState<SupplierTransactionType>('purchase');
  const [editTxAmount, setEditTxAmount] = useState('');
  const [editTxDate, setEditTxDate] = useState('');
  const [editTxNote, setEditTxNote] = useState('');
  const [editTxMaterial, setEditTxMaterial] = useState('');
  const [editTxStockItemId, setEditTxStockItemId] = useState('');
  const [editTxQty, setEditTxQty] = useState('');
  const [editTxUnit, setEditTxUnit] = useState('বস্তা');
  const [savingEditTx, setSavingEditTx] = useState(false);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === selectedSupplierId) ?? null,
    [suppliers, selectedSupplierId]
  );

  const selectedTxs = useMemo(() => {
    if (!selectedSupplier) return [];
    return supplierTransactions.filter((t) => t.supplierId === selectedSupplier.id);
  }, [supplierTransactions, selectedSupplier]);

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

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim()) {
      setSupplierError('মহাজন / সাপ্লায়ারের নাম লিখুন।');
      return;
    }
    setSavingSupplier(true);
    setSupplierError(null);
    try {
      await onAddSupplier({
        name: sName.trim().slice(0, 120),
        company: sCompany.trim().slice(0, 120),
        category: sCategory,
        mobile: sMobile.trim().slice(0, 30),
        address: sAddress.trim().slice(0, 120),
        totalPayable: parseFlexibleNumber(sOpeningPayable),
        totalPaid: 0,
        notes: sNotes.trim().slice(0, 300),
      });
      setSName('');
      setSCompany('');
      setSMobile('');
      setSAddress('');
      setSOpeningPayable('');
      setSNotes('');
      setAddModalOpen(false);
    } catch (err) {
      setSupplierError(err instanceof Error ? err.message : 'মহাজন যোগ করা যায়নি।');
    } finally {
      setSavingSupplier(false);
    }
  };

  const handleSubmitTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupplier) return;
    const amount = parseFlexibleNumber(txAmount);
    if (amount <= 0) {
      setTxError('সঠিক টাকার পরিমাণ লিখুন।');
      return;
    }
    setSavingTx(true);
    setTxError(null);
    try {
      await onAddSupplierTransaction({
        supplier: selectedSupplier,
        type: txType,
        amount,
        dateStr: (txDate.trim() || getTodayDateLabel(fmt)).slice(0, 40),
        note: txNote.trim().slice(0, 200),
        material: txType === 'purchase' && txMaterial ? txMaterial : undefined,
        quantity: txType === 'purchase' && txQty.trim() ? txQty.trim().slice(0, 30) : undefined,
        unit: txType === 'purchase' && txQty.trim() ? txUnit : undefined,
        stockItemId: txType === 'purchase' && txStockItemId ? txStockItemId : undefined,
      });
      setTxAmount('');
      setTxNote('');
      setTxQty('');
      setTxStockItemId('');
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
            <p className="mt-1 text-lg sm:text-xl font-extrabold text-[#B91C1C] font-mono-num">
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
          className="w-full pl-11 pr-4 py-2.5 text-sm glass-input rounded-full focus:outline-none focus:border-[#B91C1C]"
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
              ইটভাটা, সিমেন্ট ডিলার বা রড সাপ্লায়ার যোগ করে মাল ক্রয় ও পরিশোধের হিসাব রাখুন। মাল ক্রয় এন্ট্রি করলে গোডাউন স্টকও অটো বাড়বে!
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
                      onClick={() => setSelectedSupplierId(sup.id)}
                      className="flex items-center gap-1.5 text-right cursor-pointer"
                    >
                      <div>
                        <p
                          className={`text-sm sm:text-base font-bold font-mono-num ${
                            dueToPay > 0 ? 'text-[#B91C1C]' : 'text-emerald-700'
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

      {/* Add Supplier Modal */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddModalOpen(false);
          }}
        >
          <div className="glass-modal rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[92vh] overflow-y-auto animate-modal-rise">
            <div className="px-5 py-4 bg-white/95 border-b border-slate-200/80 flex items-center justify-between">
              <h3 className="font-display-bn text-lg font-bold text-slate-900">
                নতুন মহাজন / সাপ্লায়ার যোগ
              </h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-2 text-slate-500 hover:bg-slate-100 rounded-full cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateSupplier} className="p-5 space-y-3.5">
              {supplierError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold text-[#991B1B]">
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
                className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[#B91C1C]"
              />
              <input
                type="text"
                value={sCompany}
                onChange={(e) => setSCompany(e.target.value)}
                placeholder="প্রতিষ্ঠান / ভাটা / কোম্পানির নাম"
                maxLength={120}
                className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[#B91C1C]"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={sMobile}
                  onChange={(e) => setSMobile(e.target.value)}
                  placeholder="মোবাইল নম্বর"
                  maxLength={30}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl font-mono-num focus:outline-none focus:border-[#B91C1C]"
                />
                <input
                  type="text"
                  value={sAddress}
                  onChange={(e) => setSAddress(e.target.value)}
                  placeholder="ঠিকানা"
                  maxLength={120}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[#B91C1C]"
                />
              </div>
              <input
                type="text"
                inputMode="decimal"
                value={sOpeningPayable}
                onChange={(e) => setSOpeningPayable(e.target.value)}
                placeholder="পূর্বের বকেয়া পাওনা (যদি থাকে, ৳)"
                className="w-full px-3.5 py-2.5 text-sm font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-[#B91C1C]"
              />
              <input
                type="text"
                value={sNotes}
                onChange={(e) => setSNotes(e.target.value)}
                placeholder="মন্তব্য / নোট (ঐচ্ছিক)"
                maxLength={300}
                className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[#B91C1C]"
              />
              <button
                type="submit"
                disabled={savingSupplier}
                className="w-full py-3 text-sm font-bold text-white glass-btn-crimson rounded-full cursor-pointer"
              >
                {savingSupplier ? 'সংরক্ষণ হচ্ছে...' : 'মহাজন সংরক্ষণ করুন'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Supplier Detail & Transaction Modal */}
      {selectedSupplier && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedSupplierId(null);
          }}
        >
          <div className="glass-modal w-full sm:max-w-xl h-[92vh] sm:h-auto sm:max-h-[90vh] sm:rounded-3xl rounded-t-3xl flex flex-col overflow-hidden animate-modal-rise">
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
                    href={`https://wa.me/${
                      toEnDigits(selectedSupplier.mobile).replace(/\D/g, '').startsWith('01')
                        ? '88' + toEnDigits(selectedSupplier.mobile).replace(/\D/g, '')
                        : toEnDigits(selectedSupplier.mobile).replace(/\D/g, '')
                    }`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 text-green-700 hover:bg-green-50 rounded-full"
                    title="WhatsApp"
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
                      className="px-2.5 py-0.5 text-[11px] font-bold text-white bg-[#B91C1C] rounded-full cursor-pointer"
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
              <span className="text-base font-bold text-[#B91C1C]">
                দেবো: ৳ {formatAmount(Math.max(0, selectedSupplier.totalPayable - selectedSupplier.totalPaid), fmt)}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-200/80">
              <form onSubmit={handleSubmitTx} className="p-5 space-y-3.5">
                {txError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold text-[#991B1B]">
                    {txError}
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

                {txType === 'purchase' && (
                  <div className="grid grid-cols-3 gap-2 p-3 bg-amber-50/70 border border-amber-200/80 rounded-2xl">
                    <select
                      value={txMaterial}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTxMaterial(val);
                        setTxStockItemId('');
                        const preset = CONSTRUCTION_MATERIALS.find((m) => m.id === val);
                        if (preset) setTxUnit(materialUnits?.[val] || preset.defaultUnit);
                      }}
                      className="px-2.5 py-2 text-xs font-bold glass-input rounded-xl"
                    >
                      <option value="">মালামাল (ঐচ্ছিক)</option>
                      {CONSTRUCTION_MATERIALS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={txQty}
                      onChange={(e) => setTxQty(e.target.value)}
                      placeholder="পরিমাণ (স্টকে যোগ)"
                      className="px-2.5 py-2 text-xs glass-input rounded-xl font-mono-num"
                    />
                    <select
                      value={txUnit}
                      onChange={(e) => setTxUnit(e.target.value)}
                      aria-label="একক"
                      className="px-2 py-2 text-xs font-semibold glass-input rounded-xl focus:outline-none"
                    >
                      {getUnitOptionsForMaterial(txMaterial, txUnit).map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                    {stockItems.length > 0 && (
                      <select
                        value={txStockItemId}
                        onChange={(e) => {
                          const stkId = e.target.value;
                          setTxStockItemId(stkId);
                          const stk = stockItems.find((s) => s.id === stkId);
                          if (stk) {
                            setTxUnit(stk.unit);
                            if (!txMaterial) setTxMaterial(stk.materialId);
                          }
                        }}
                        className="col-span-3 px-2.5 py-2 text-xs font-bold text-sky-900 bg-sky-50/90 border border-sky-200 rounded-xl"
                      >
                        <option value="">গোডাউন ব্র্যান্ড / স্টক বাছুন (ঐচ্ছিক)</option>
                        {(txMaterial
                          ? stockItems.filter((s) => matchesStockCategory(s, txMaterial))
                          : stockItems
                        ).map((stk) => (
                          <option key={stk.id} value={stk.id}>
                            {stk.label} — বর্তমান স্টক: {formatNumberText(stk.quantity, fmt)} {stk.unit}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    placeholder="টাকার পরিমাণ (৳)"
                    className="px-3.5 py-2.5 text-base font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-[#B91C1C]"
                  />
                  <input
                    type="text"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    placeholder="তারিখ"
                    className="px-3.5 py-2.5 text-sm glass-input rounded-xl font-mono-num focus:outline-none focus:border-[#B91C1C]"
                  />
                </div>

                <input
                  type="text"
                  value={txNote}
                  onChange={(e) => setTxNote(e.target.value)}
                  placeholder="নোট / চালান নং / ব্যাংক রেফারেন্স"
                  maxLength={200}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[#B91C1C]"
                />

                <button
                  type="submit"
                  disabled={savingTx}
                  className={`w-full py-3 text-sm font-bold text-white rounded-full cursor-pointer ${
                    txType === 'purchase'
                      ? 'glass-btn-crimson'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {savingTx
                    ? 'সেভ হচ্ছে...'
                    : txType === 'purchase'
                    ? 'মাল ক্রয় নিশ্চিত করুন'
                    : 'পরিশোধ নিশ্চিত করুন'}
                </button>
              </form>

              <div className="p-5 space-y-2.5">
                <h4 className="text-xs font-bold text-slate-600">
                  লেনদেন ইতিহাস ({formatNumberText(selectedTxs.length, fmt)})
                </h4>
                {selectedTxs.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">কোনো লেনদেন নেই।</p>
                ) : (
                  <div className="space-y-2">
                    {selectedTxs.map((tx) =>
                      editingTxId === tx.id ? (
                        <div
                          key={tx.id}
                          className="p-3 rounded-2xl bg-amber-50/85 border border-amber-200 space-y-2 text-xs"
                        >
                          <div className="grid grid-cols-3 gap-1.5">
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
                              type="text"
                              value={editTxDate}
                              onChange={(e) => setEditTxDate(e.target.value)}
                              placeholder="তারিখ"
                              className="px-2.5 py-1.5 glass-input rounded-xl font-mono-num"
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
                          className="px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800">
                              {tx.type === 'purchase'
                                ? `মাল ক্রয়${tx.material ? ` (${tx.material}${tx.quantity ? ` · ${tx.quantity} ${tx.unit ?? ''}` : ''})` : ''}`
                                : tx.type === 'cash_paid'
                                ? 'নগদ পরিশোধ'
                                : 'ব্যাংক/বিকাশ পরিশোধ'}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono-num">
                              {formatNumberText(tx.dateStr, fmt)}
                              {tx.note ? ` · ${tx.note}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`font-bold text-sm font-mono-num ${
                                tx.type === 'purchase' ? 'text-[#B91C1C]' : 'text-emerald-700'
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
                                    className="px-2 py-0.5 text-[10px] font-bold text-white bg-[#B91C1C] rounded-full cursor-pointer"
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
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
