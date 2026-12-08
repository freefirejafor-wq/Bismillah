import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  MessageCircle,
  PackageCheck,
  Plus,
  Send,
  Trash2,
  Truck,
} from 'lucide-react';
import {
  CONSTRUCTION_MATERIALS,
  getUnitOptionsForMaterial,
} from '../constants/materials.ts';
import type {
  CashMemo,
  CashMemoItem,
  Customer,
  MaterialOrder,
  MaterialOrderStatus,
  ShopProfile,
  StockItem,
  Supplier,
  TransactionSubmitPayload,
} from '../types.ts';
import {
  formatAmount,
  formatIsoDateDisplay,
  formatNumberText,
  getNextSeqNo,
  getTodayDateLabel,
  getTodayIsoDate,
  parseFlexibleNumber,
  toEnDigits,
} from '../utils/bengali.ts';

interface OrderRowDraft {
  id: string;
  customName: string;
  quantity: string;
  unit: string;
  rate: string;
  amount: string;
  manualAmount: boolean;
}

function buildOrderRows(
  rates?: Record<string, number>,
  units?: Record<string, string>
): OrderRowDraft[] {
  return CONSTRUCTION_MATERIALS.map((m) => {
    const r = rates?.[m.id];
    return {
      id: m.id,
      customName: '',
      quantity: '',
      unit: units?.[m.id] || m.defaultUnit,
      rate: typeof r === 'number' && r > 0 ? String(r) : '',
      amount: '',
      manualAmount: false,
    };
  });
}

const STATUS_META: Record<MaterialOrderStatus, { label: string; badge: string }> = {
  pending: { label: 'অপেক্ষমাণ', badge: 'bg-amber-100 text-amber-900 border border-amber-200' },
  dispatched: { label: 'পথে আছে', badge: 'bg-sky-100 text-sky-900 border border-sky-200' },
  delivered: { label: 'ডেলিভারি সম্পন্ন', badge: 'bg-emerald-100 text-emerald-900 border border-emerald-200' },
  cancelled: { label: 'বাতিল', badge: 'bg-slate-100 text-slate-600 border border-slate-200' },
};

interface OrdersViewProps {
  orders: MaterialOrder[];
  customers: Customer[];
  suppliers: Supplier[];
  stockItems: StockItem[];
  shop: ShopProfile;
  materialUnits?: Record<string, string>;
  isClosed: boolean;
  onAddOrder: (order: Omit<MaterialOrder, 'id'>) => void;
  onUpdateOrderStatus: (orderId: string, status: MaterialOrderStatus, convertedMemoNo?: string) => void;
  onDeleteOrder: (orderId: string) => void;
  onCreateCashMemo: (
    payload: Omit<CashMemo, 'id' | 'ownerId' | 'createdAt'>,
    options?: { customerId?: string; syncDueToLedger?: boolean }
  ) => Promise<CashMemo>;
  onBatchTransactionsSubmit?: (payloads: TransactionSubmitPayload[]) => Promise<void>;
}

export function OrdersView({
  orders,
  customers,
  suppliers,
  stockItems,
  shop,
  materialUnits,
  isClosed,
  onAddOrder,
  onUpdateOrderStatus,
  onDeleteOrder,
  onCreateCashMemo,
  onBatchTransactionsSubmit,
}: OrdersViewProps) {
  const fmt = shop.numeralFormat;
  const todayIso = getTodayIsoDate();

  const [subTab, setSubTab] = useState<'customer_orders' | 'supplier_po'>('customer_orders');
  const [statusFilter, setStatusFilter] = useState<'all' | MaterialOrderStatus>('all');
  const [formOpen, setFormOpen] = useState(false);

  // Customer Order Form State
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [deliveryIsoDate, setDeliveryIsoDate] = useState(todayIso);
  const [advanceText, setAdvanceText] = useState('');
  const [vehicleInfo, setVehicleInfo] = useState('');
  const [note, setNote] = useState('');
  const [rows, setRows] = useState<OrderRowDraft[]>(() =>
    buildOrderRows(shop.materialRates, materialUnits)
  );
  const [error, setError] = useState<string | null>(null);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [convertingDueId, setConvertingDueId] = useState<string | null>(null);
  const [pickingCustomerOrderId, setPickingCustomerOrderId] = useState<string | null>(null);
  const [pickedCustomerId, setPickedCustomerId] = useState('');
  const [confirmDeleteOrderId, setConfirmDeleteOrderId] = useState<string | null>(null);

  // Supplier PO State
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [poRows, setPoRows] = useState<Array<{ material: string; qty: string; unit: string }>>([
    { material: 'সিমেন্ট', qty: '100', unit: 'বস্তা' },
  ]);
  const [poNote, setPoNote] = useState('');

  const lowStockItems = useMemo(
    () => stockItems.filter((item) => item.quantity <= item.minThreshold),
    [stockItems]
  );

  const nextOrderNo = useMemo(
    () => getNextSeqNo(orders.map((o) => o.orderNo), 'ORD'),
    [orders]
  );

  const updateRow = (
    rowId: string,
    field: 'quantity' | 'unit' | 'rate' | 'amount' | 'customName',
    value: string
  ) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const next: OrderRowDraft = { ...row, [field]: value };
        if (field === 'quantity' || field === 'rate') {
          const q = Number(toEnDigits(next.quantity).replace(/[^\d.]/g, ''));
          const r = Number(toEnDigits(next.rate).replace(/[^\d.]/g, ''));
          if (Number.isFinite(q) && q > 0 && Number.isFinite(r) && r > 0) {
            next.amount = String(Math.round(q * r));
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

  const filledItems: CashMemoItem[] = useMemo(() => {
    return rows
      .map((r) => {
        const amt = parseFlexibleNumber(r.amount);
        const rateNum = parseFlexibleNumber(r.rate);
        const label = r.id === 'অন্যান্য' ? r.customName.trim() || 'অন্যান্য' : r.id;
        return {
          material: label.slice(0, 40),
          quantity: r.quantity.trim().slice(0, 30),
          unit: r.unit.trim().slice(0, 20),
          rate: rateNum,
          amount: amt,
        };
      })
      .filter((i) => i.amount > 0 || i.quantity !== '');
  }, [rows]);

  const totalAmount = useMemo(
    () => filledItems.reduce((sum, i) => sum + i.amount, 0),
    [filledItems]
  );

  const pendingStats = useMemo(() => {
    const active = orders.filter((o) => o.status === 'pending' || o.status === 'dispatched');
    const dueToday = active.filter((o) => o.deliveryIsoDate <= todayIso).length;
    const totalVal = active.reduce((sum, o) => sum + o.totalAmount, 0);
    return { activeCount: active.length, dueToday, totalVal };
  }, [orders, todayIso]);

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'all') return orders;
    return orders.filter((o) => o.status === statusFilter);
  }, [orders, statusFilter]);

  const handleSelectCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    const c = customers.find((x) => x.id === custId);
    if (!c) return;
    setCustomerName(c.name);
    setCustomerMobile(c.mobile);
    setCustomerAddress(c.address);
  };

  const handleCreateOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      setError('ক্রেতার নাম লিখুন।');
      return;
    }
    if (filledItems.length === 0) {
      setError('কমপক্ষে একটি মালামালের পরিমাণ বা টাকা লিখুন।');
      return;
    }
    setError(null);
    onAddOrder({
      orderNo: nextOrderNo,
      customerId: selectedCustomerId || undefined,
      customerName: customerName.trim().slice(0, 120),
      customerMobile: customerMobile.trim().slice(0, 30),
      customerAddress: customerAddress.trim().slice(0, 160),
      deliveryIsoDate: deliveryIsoDate || todayIso,
      items: filledItems,
      totalAmount,
      advancePaid: parseFlexibleNumber(advanceText),
      status: 'pending',
      vehicleInfo: vehicleInfo.trim().slice(0, 80),
      note: note.trim().slice(0, 240),
      createdIsoDate: todayIso,
    });
    setSelectedCustomerId('');
    setCustomerName('');
    setCustomerMobile('');
    setCustomerAddress('');
    setAdvanceText('');
    setVehicleInfo('');
    setNote('');
    setRows(buildOrderRows(shop.materialRates, materialUnits));
    setFormOpen(false);
  };

  const handleConvertOrderToChallan = async (order: MaterialOrder) => {
    setConvertingId(order.id);
    try {
      const remaining = Math.max(0, order.totalAmount - order.advancePaid);
      const created = await onCreateCashMemo(
        {
          memoNo: `CH-${order.orderNo.replace('ORD-', '')}`,
          docType: 'challan',
          customerName: order.customerName,
          customerMobile: order.customerMobile,
          customerAddress: order.customerAddress,
          dateStr: getTodayDateLabel(fmt),
          isoDate: todayIso,
          vehicleNo: order.vehicleInfo,
          driverName: '',
          driverMobile: '',
          paymentMethod: remaining > 0 ? 'due' : 'cash',
          items: order.items,
          totalAmount: order.totalAmount,
          paidAmount: order.advancePaid,
          note: `অর্ডার #${order.orderNo} ডেলিভারি${order.note ? ` · ${order.note}` : ''}`,
        },
        {
          customerId: order.customerId,
          syncDueToLedger: Boolean(order.customerId && !isClosed && remaining > 0),
        }
      );
      onUpdateOrderStatus(order.id, 'delivered', created.memoNo);
    } finally {
      setConvertingId(null);
    }
  };

  const handleConvertOrderToDue = async (order: MaterialOrder, explicitCustomerId?: string) => {
    if (!onBatchTransactionsSubmit || isClosed) return;
    const targetCustId = explicitCustomerId || order.customerId;
    const customer = customers.find((c) => c.id === targetCustId);
    if (!customer) {
      setPickingCustomerOrderId(order.id);
      setPickedCustomerId('');
      return;
    }

    setConvertingDueId(order.id);
    try {
      const dateStr = getTodayDateLabel(fmt);
      const payloads: TransactionSubmitPayload[] = order.items
        .filter((item) => item.amount > 0)
        .map((item) => ({
          customer,
          type: 'due_added' as const,
          amount: Math.round(item.amount),
          dateStr,
          material: item.material,
          quantity: item.quantity || undefined,
          unit: item.unit || undefined,
          unitPrice: item.rate > 0 ? item.rate : undefined,
          stockItemId: item.stockItemId || undefined,
          note: `অর্ডার #${order.orderNo}${order.note ? ` · ${order.note}` : ''}`.slice(0, 200),
        }));

      if (payloads.length === 0 && order.totalAmount > 0) {
        payloads.push({
          customer,
          type: 'due_added',
          amount: Math.round(order.totalAmount),
          dateStr,
          note: `অর্ডার #${order.orderNo}${order.note ? ` · ${order.note}` : ''}`.slice(0, 200),
        });
      }

      if (order.advancePaid > 0) {
        payloads.push({
          customer,
          type: 'cash',
          amount: Math.round(order.advancePaid),
          dateStr,
          note: `অর্ডার #${order.orderNo} বায়না / অগ্রিম জমা`.slice(0, 200),
        });
      }

      if (payloads.length > 0) {
        await onBatchTransactionsSubmit(payloads);
        onUpdateOrderStatus(order.id, 'delivered', `খাতা-${order.orderNo}`);
        setPickingCustomerOrderId(null);
        setPickedCustomerId('');
      }
    } finally {
      setConvertingDueId(null);
    }
  };

  const buildCustomerOrderWaUrl = (order: MaterialOrder): string | null => {
    const digits = toEnDigits(order.customerMobile).replace(/\D/g, '');
    if (digits.length < 10) return null;
    const phone = digits.startsWith('01') && digits.length === 11 ? `88${digits}` : digits;
    const msg =
      `আসসালামু আলাইকুম ${order.customerName},\n` +
      `${shop.shopName} — মালের অর্ডার কনফার্মেশন (${order.orderNo})\n` +
      `ডেলিভারির তারিখ: ${formatIsoDateDisplay(order.deliveryIsoDate, 'bn')}\n` +
      `মালামাল: ${order.items.map((i) => `${i.material} ${i.quantity} ${i.unit}`).join(', ')}\n` +
      `মোট মূল্য: ${formatAmount(order.totalAmount, 'bn')} টাকা\n` +
      `অগ্রিম জমা: ${formatAmount(order.advancePaid, 'bn')} টাকা\n` +
      `অবশিষ্ট: ${formatAmount(Math.max(0, order.totalAmount - order.advancePaid), 'bn')} টাকা\nধন্যবাদ।`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  };

  const loadLowStockIntoPo = () => {
    if (lowStockItems.length === 0) return;
    setPoRows(
      lowStockItems.map((item) => ({
        material: item.label,
        qty: String(Math.max(item.minThreshold * 2, 20)),
        unit: item.unit,
      }))
    );
  };

  const selectedSupplier = suppliers.find((s) => s.id === selectedSupplierId) ?? null;

  const supplierPoWaUrl = useMemo(() => {
    const valid = poRows.filter((r) => r.material.trim() && r.qty.trim());
    if (valid.length === 0) return null;
    const greeting = selectedSupplier ? `আসসালামু আলাইকুম ${selectedSupplier.name},` : 'আসসালামু আলাইকুম,';
    const body =
      `${greeting}\n` +
      `${shop.shopName} (${shop.shopAddress}) থেকে নতুন মালের অর্ডার (${getTodayDateLabel('bn')}):\n` +
      valid.map((r, i) => `${i + 1}. ${r.material}: ${r.qty} ${r.unit}`).join('\n') +
      (poNote.trim() ? `\nনোট: ${poNote.trim()}` : '') +
      `\nদয়া করে রেট ও গাড়ি পাঠানোর সময় জানাবেন। ধন্যবাদ।`;

    if (selectedSupplier?.mobile) {
      const digits = toEnDigits(selectedSupplier.mobile).replace(/\D/g, '');
      if (digits.length >= 10) {
        const phone = digits.startsWith('01') && digits.length === 11 ? `88${digits}` : digits;
        return `https://wa.me/${phone}?text=${encodeURIComponent(body)}`;
      }
    }
    return `https://wa.me/?text=${encodeURIComponent(body)}`;
  }, [poRows, selectedSupplier, shop.shopName, shop.shopAddress, poNote]);

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <section className="glass-panel rounded-[28px] overflow-hidden">
        <div className="pro-brand-gradient px-5 py-4 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center">
              <ClipboardList className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h2 className="font-display-bn text-base sm:text-lg font-bold">
                মালের অর্ডার ও ডেলিভারি বুক
              </h2>
              <p className="text-[11px] text-white/80">
                ক্রেতার বায়না/বুকিং ট্র্যাক করুন এবং ১ ক্লিকে চালান ও খাতায় যোগ করুন
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 text-right font-mono-num">
            <div>
              <p className="text-[10px] text-white/75">চলমান অর্ডার</p>
              <p className="text-lg font-extrabold text-amber-300">
                {formatNumberText(pendingStats.activeCount, fmt)} টি (৳{' '}
                {formatAmount(pendingStats.totalVal, fmt)})
              </p>
            </div>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="p-3 bg-slate-50/85 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-full text-xs font-bold">
            <button
              type="button"
              onClick={() => setSubTab('customer_orders')}
              className={`px-4 py-1.5 rounded-full cursor-pointer transition-all ${
                subTab === 'customer_orders' ? 'glass-btn-crimson text-white' : 'text-slate-700'
              }`}
            >
              ক্রেতার অর্ডার ({formatNumberText(orders.length, fmt)})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('supplier_po')}
              className={`px-4 py-1.5 rounded-full cursor-pointer transition-all ${
                subTab === 'supplier_po' ? 'glass-btn-crimson text-white' : 'text-slate-700'
              }`}
            >
              মহাজনকে অর্ডার ({formatNumberText(lowStockItems.length, fmt)} লো-স্টক)
            </button>
          </div>

          {subTab === 'customer_orders' && (
            <button
              type="button"
              onClick={() => setFormOpen((v) => !v)}
              className="px-4 py-2 rounded-full glass-btn-crimson text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{formOpen ? 'ফর্ম বন্ধ করুন' : 'নতুন অর্ডার নিন'}</span>
            </button>
          )}
        </div>
      </section>

      {subTab === 'customer_orders' ? (
        <>
          {formOpen && (
            <form onSubmit={handleCreateOrder} className="glass-card rounded-[28px] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display-bn text-base font-bold text-slate-900">
                  নতুন মালের অর্ডার ({formatNumberText(nextOrderNo, fmt)})
                </h3>
                {pendingStats.dueToday > 0 && (
                  <span className="text-xs font-bold text-amber-800 bg-amber-100 px-2.5 py-1 rounded-full">
                    আজ ডেলিভারি: {formatNumberText(pendingStats.dueToday, fmt)} টি
                  </span>
                )}
              </div>

              {error && (
                <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
                  {error}
                </div>
              )}

              {customers.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-600">খাতার কাস্টমার:</span>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => handleSelectCustomer(e.target.value)}
                    className="px-3 py-1.5 text-xs font-semibold glass-input rounded-xl max-w-xs"
                  >
                    <option value="">-- নতুন / নগদ ক্রেতা --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.address ? `(${c.address})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="ক্রেতার নাম *"
                  required
                  className="px-3.5 py-2.5 text-sm glass-input rounded-xl"
                />
                <input
                  type="text"
                  value={customerMobile}
                  onChange={(e) => setCustomerMobile(e.target.value)}
                  placeholder="মোবাইল নম্বর"
                  className="px-3.5 py-2.5 text-sm glass-input rounded-xl font-mono-num"
                />
                <input
                  type="text"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="ডেলিভারি সাইট / ঠিকানা"
                  className="px-3.5 py-2.5 text-sm glass-input rounded-xl"
                />
                <div>
                  <input
                    type="date"
                    value={deliveryIsoDate}
                    onChange={(e) => setDeliveryIsoDate(e.target.value)}
                    title="ডেলিভারির সম্ভাব্য তারিখ"
                    className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl font-mono-num"
                  />
                </div>
              </div>

              {/* Materials Table */}
              <div className="border border-slate-200/90 rounded-2xl overflow-hidden bg-white/85">
                <div className="grid grid-cols-[minmax(86px,1.15fr)_minmax(54px,0.85fr)_minmax(60px,0.9fr)_minmax(76px,1fr)] gap-1.5 px-3 py-2 bg-slate-100/90 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                  <span>মালামাল</span>
                  <span className="text-center">পরিমাণ</span>
                  <span className="text-center">দর (৳)</span>
                  <span className="text-right pr-1">মোট (৳)</span>
                </div>
                <div className="divide-y divide-slate-200/70">
                  {CONSTRUCTION_MATERIALS.map((preset) => {
                    const row = rows.find((r) => r.id === preset.id)!;
                    const active = parseFlexibleNumber(row.amount) > 0 || row.quantity.trim() !== '';
                    return (
                      <div key={preset.id} className={`px-3 py-2 ${active ? 'bg-rose-50/50' : ''}`}>
                        <div className="grid grid-cols-[minmax(86px,1.15fr)_minmax(54px,0.85fr)_minmax(60px,0.9fr)_minmax(76px,1fr)] gap-1.5 items-center">
                          <div className="min-w-0">
                            <span className="text-xs sm:text-sm font-bold text-slate-900 block truncate">
                              {preset.label}
                            </span>
                            <select
                              value={row.unit}
                              onChange={(e) => updateRow(preset.id, 'unit', e.target.value)}
                              aria-label={`${preset.label} একক`}
                              className="mt-0.5 text-[10px] font-medium text-slate-700 glass-input rounded-md px-1 py-0.5 focus:outline-none focus:border-[var(--accent-600)]"
                            >
                              {getUnitOptionsForMaterial(preset.id, row.unit).map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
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
                        {preset.id === 'অন্যান্য' && active && (
                          <input
                            type="text"
                            value={row.customName}
                            onChange={(e) => updateRow(preset.id, 'customName', e.target.value)}
                            placeholder="মালামালের নাম লিখুন..."
                            className="mt-1.5 w-full px-3 py-1.5 text-xs glass-input rounded-xl"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-sm font-bold">
                  <span className="text-slate-700">অর্ডার মোট মূল্য:</span>
                  <span className="text-lg accent-text font-mono-num">
                    ৳ {formatAmount(totalAmount, fmt)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  inputMode="numeric"
                  value={advanceText}
                  onChange={(e) => setAdvanceText(e.target.value)}
                  placeholder="অগ্রিম / বায়না জমা (৳)"
                  className="px-3.5 py-2.5 text-sm glass-input rounded-xl font-mono-num"
                />
                <input
                  type="text"
                  value={vehicleInfo}
                  onChange={(e) => setVehicleInfo(e.target.value)}
                  placeholder="গাড়ি / ট্রলি নম্বর (ঐচ্ছিক)"
                  className="px-3.5 py-2.5 text-sm glass-input rounded-xl"
                />
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="বিশেষ নির্দেশনা / নোট"
                  className="px-3.5 py-2.5 text-sm glass-input rounded-xl"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-full glass-btn-crimson text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>অর্ডার সেভ করুন</span>
              </button>
            </form>
          )}

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'সব অর্ডার'],
                ['pending', 'অপেক্ষমাণ'],
                ['dispatched', 'পথে আছে'],
                ['delivered', 'সম্পন্ন'],
              ] as Array<['all' | MaterialOrderStatus, string]>
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer transition-all ${
                  statusFilter === k ? 'glass-btn-crimson text-white' : 'glass-btn-frosted text-slate-700'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Orders List */}
          <section className="glass-card rounded-[28px] overflow-hidden">
            {filteredOrders.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                কোনো মালের অর্ডার পাওয়া যায়নি। &ldquo;নতুন অর্ডার নিন&rdquo; বাটনে ক্লিক করে বুকিং শুরু করুন।
              </div>
            ) : (
              <div className="divide-y divide-slate-200/75">
                {filteredOrders.map((order) => {
                  const meta = STATUS_META[order.status];
                  const waUrl = buildCustomerOrderWaUrl(order);
                  const remaining = Math.max(0, order.totalAmount - order.advancePaid);
                  return (
                    <div key={order.id} className="p-4 sm:p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 font-mono-num">
                              {formatNumberText(order.orderNo, fmt)}
                            </span>
                            <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${meta.badge}`}>
                              {meta.label}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 font-mono-num">
                              <CalendarClock className="w-3 h-3" />
                              ডেলিভারি: {formatIsoDateDisplay(order.deliveryIsoDate, fmt)}
                            </span>
                          </div>
                          <h4 className="font-display-bn text-base font-bold text-slate-900 mt-1">
                            {order.customerName}
                            {order.customerAddress ? ` · ${order.customerAddress}` : ''}
                          </h4>
                          <p className="text-xs text-slate-600 font-mono-num mt-0.5">
                            {order.items
                              .map((i) => `${i.material}${i.quantity ? ` (${i.quantity} ${i.unit})` : ''}`)
                              .join(', ')}
                          </p>
                          {order.note && (
                            <p className="text-[11px] text-amber-800 font-medium mt-0.5">{order.note}</p>
                          )}
                        </div>

                        <div className="text-right font-mono-num shrink-0">
                          <p className="text-base font-extrabold text-slate-900">
                            ৳ {formatAmount(order.totalAmount, fmt)}
                          </p>
                          <p className="text-[11px] text-emerald-700 font-bold">
                            বায়না: ৳ {formatAmount(order.advancePaid, fmt)}
                          </p>
                          {remaining > 0 && (
                            <p className="text-[11px] text-rose-700 font-bold">
                              বাকি: ৳ {formatAmount(remaining, fmt)}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {order.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => onUpdateOrderStatus(order.id, 'dispatched')}
                              className="px-3 py-1.5 rounded-full bg-sky-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Truck className="w-3.5 h-3.5" />
                              <span>গাড়ি ছাড়ুন</span>
                            </button>
                          )}
                          {order.status !== 'delivered' && order.status !== 'cancelled' && (
                            <button
                              type="button"
                              disabled={convertingId === order.id || convertingDueId === order.id}
                              onClick={() => void handleConvertOrderToChallan(order)}
                              className="px-3 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              <span>
                                {convertingId === order.id
                                  ? 'চালান তৈরি হচ্ছে...'
                                  : 'ডেলিভারি সম্পন্ন ও চালান বানান'}
                              </span>
                            </button>
                          )}
                          {order.status !== 'delivered' &&
                            order.status !== 'cancelled' &&
                            !isClosed &&
                            onBatchTransactionsSubmit &&
                            customers.length > 0 && (
                              <button
                                type="button"
                                disabled={convertingId === order.id || convertingDueId === order.id}
                                onClick={() => void handleConvertOrderToDue(order)}
                                className="px-3 py-1.5 rounded-full bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <BookOpen className="w-3.5 h-3.5" />
                                <span>
                                  {convertingDueId === order.id
                                    ? 'খাতায় যোগ হচ্ছে...'
                                    : 'কাস্টমার বাকিতে যোগ করুন'}
                                </span>
                              </button>
                            )}
                          {order.convertedMemoNo && (
                            <span className="text-[11px] font-bold text-emerald-700">
                              ✓{' '}
                              {order.convertedMemoNo.startsWith('খাতা-')
                                ? `কাস্টমার বাকিতে যোগ হয়েছে (${order.convertedMemoNo})`
                                : `চালান #${order.convertedMemoNo} তৈরি হয়েছে`}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 rounded-full bg-green-50 text-green-700 border border-green-200"
                              title="WhatsApp-এ অর্ডার পাঠান"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {confirmDeleteOrderId === order.id ? (
                            <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-full px-2 py-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteOrderId(null);
                                  onDeleteOrder(order.id);
                                }}
                                className="px-2 py-0.5 text-[11px] font-bold text-white bg-[var(--accent-700)] rounded-full cursor-pointer"
                              >
                                মুছুন
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteOrderId(null)}
                                className="px-1.5 py-0.5 text-[11px] font-bold text-slate-600 cursor-pointer"
                              >
                                না
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteOrderId(order.id)}
                              className="p-2 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="মুছে ফেলুন"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {pickingCustomerOrderId === order.id && (
                        <div className="p-3 rounded-2xl bg-indigo-50/90 border border-indigo-200 flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-indigo-950">
                            কোন কাস্টমারের খাতায় বাকি যোগ করবেন?
                          </span>
                          <select
                            value={pickedCustomerId}
                            onChange={(e) => setPickedCustomerId(e.target.value)}
                            className="px-3 py-1.5 text-xs font-bold bg-white border border-indigo-200 rounded-xl flex-1 min-w-[180px]"
                          >
                            <option value="">-- কাস্টমার বাছুন --</option>
                            {customers.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} {c.address ? `(${c.address})` : ''}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!pickedCustomerId || convertingDueId === order.id}
                            onClick={() => void handleConvertOrderToDue(order, pickedCustomerId)}
                            className="px-3.5 py-1.5 text-xs font-bold text-white bg-indigo-700 disabled:opacity-50 rounded-full cursor-pointer"
                          >
                            যোগ করুন
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPickingCustomerOrderId(null);
                              setPickedCustomerId('');
                            }}
                            className="px-2.5 py-1.5 text-xs font-bold text-slate-600 bg-white border border-slate-200 rounded-full cursor-pointer"
                          >
                            বাতিল
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      ) : (
        /* Supplier Purchase Order Builder */
        <section className="glass-card rounded-[28px] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display-bn text-base font-bold text-slate-900">
                মহাজনের কাছে মালের অর্ডার (Purchase Order)
              </h3>
              <p className="text-xs text-slate-500">
                গোডাউনের কম স্টক বা প্রয়োজনীয় মালামাল বেছে সরাসরি WhatsApp-এ অর্ডার দিন
              </p>
            </div>
            {lowStockItems.length > 0 && (
              <button
                type="button"
                onClick={loadLowStockIntoPo}
                className="px-3.5 py-2 rounded-full bg-amber-100 text-amber-950 border border-amber-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>কম স্টক লোড করুন ({formatNumberText(lowStockItems.length, fmt)})</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={selectedSupplierId}
              onChange={(e) => setSelectedSupplierId(e.target.value)}
              className="px-3.5 py-2.5 text-sm font-semibold glass-input rounded-xl"
            >
              <option value="">-- মহাজন নির্বাচন করুন (ঐচ্ছিক) --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.company || s.category})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={poNote}
              onChange={(e) => setPoNote(e.target.value)}
              placeholder="ডেলিভারি সময় বা গাড়ি সংক্রান্ত নোট..."
              className="px-3.5 py-2.5 text-sm glass-input rounded-xl"
            />
          </div>

          <div className="space-y-2">
            {poRows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-[1.5fr_1fr_1fr_auto] gap-2 items-center">
                <input
                  type="text"
                  value={row.material}
                  onChange={(e) =>
                    setPoRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, material: e.target.value } : r))
                    )
                  }
                  placeholder="মালামাল (যেমন: সিমেন্ট)"
                  className="px-3 py-2 text-xs sm:text-sm glass-input rounded-xl"
                />
                <input
                  type="text"
                  value={row.qty}
                  onChange={(e) =>
                    setPoRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r))
                    )
                  }
                  placeholder="পরিমাণ"
                  className="px-3 py-2 text-xs sm:text-sm glass-input rounded-xl font-mono-num"
                />
                <select
                  value={row.unit}
                  onChange={(e) =>
                    setPoRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, unit: e.target.value } : r))
                    )
                  }
                  className="px-2.5 py-2 text-xs sm:text-sm font-semibold glass-input rounded-xl"
                >
                  {getUnitOptionsForMaterial(row.material, row.unit).map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setPoRows((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-2 text-rose-600 hover:bg-rose-50 rounded-full cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setPoRows((prev) => [...prev, { material: '', qty: '', unit: 'বস্তা' }])}
              className="px-3.5 py-1.5 rounded-full glass-btn-frosted text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>আরো আইটেম যোগ করুন</span>
            </button>
          </div>

          {supplierPoWaUrl && (
            <a
              href={supplierPoWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
            >
              <Send className="w-4 h-4" />
              <span>WhatsApp-এ মহাজনকে অর্ডার পাঠান</span>
            </a>
          )}
        </section>
      )}
    </div>
  );
}
