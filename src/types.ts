export type NumeralFormat = 'bn' | 'en';

export type HalkhataStatus = 'active' | 'closed';

export type TransactionType = 'cash' | 'bank' | 'due_added' | 'return' | 'discount';

export type FilterStatus = 'all' | 'unpaid' | 'partial' | 'paid' | 'overdue';

export type ActiveTab =
  | 'overview'
  | 'ledger'
  | 'orders'
  | 'calculator'
  | 'insights'
  | 'expenses'
  | 'suppliers'
  | 'cashmemo'
  | 'stock'
  | 'pdf'
  | 'transactions';

export type ThemeAccent = 'crimson' | 'emerald' | 'indigo';
export type ColorMode = 'light' | 'dark';

export interface UiPreferences {
  themeAccent: ThemeAccent;
  colorMode: ColorMode;
  hideBalances: boolean;
}

export interface ShopProfile {
  ownerId: string;
  shopName: string;
  shopAddress: string;
  shopPhone: string;
  shopProprietor?: string;
  shopTagline?: string;
  activeHalkhataId: string;
  numeralFormat: NumeralFormat;
  materialRates?: Record<string, number>;
  pinEnabled?: boolean;
  pinHash?: string;
  pinSalt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HalkhataSession {
  id: string;
  ownerId: string;
  title: string;
  dateLabel: string;
  status: HalkhataStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  ownerId: string;
  serialNo: number;
  pageNo: string;
  name: string;
  address: string;
  mobile: string;
  siteName?: string;
  totalDue: number;
  cashPaid: number;
  bankPaid: number;
  notes: string;
  promiseDate?: string; // ISO YYYY-MM-DD for Due Date Tracker
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Transaction {
  id: string;
  ownerId: string;
  customerId: string;
  customerName: string;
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
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TransactionSubmitPayload {
  customer: Customer;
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
  skipStockDeduct?: boolean;
}

export interface ScannedCustomerDraft {
  serialNo: number;
  pageNo: string;
  name: string;
  address: string;
  mobile: string;
  totalDue: number;
  cashPaid: number;
  bankPaid: number;
  notes: string;
  selected: boolean;
}

export interface Expense {
  id: string;
  ownerId: string;
  category: string;
  amount: number;
  dateStr: string;
  isoDate: string;
  note: string;
  createdAt?: unknown;
}

export interface Supplier {
  id: string;
  ownerId: string;
  name: string;
  company: string;
  category: string;
  mobile: string;
  address: string;
  totalPayable: number;
  totalPaid: number;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type SupplierTransactionType = 'purchase' | 'cash_paid' | 'bank_paid';

export interface SupplierTransaction {
  id: string;
  ownerId: string;
  supplierId: string;
  supplierName: string;
  type: SupplierTransactionType;
  amount: number;
  dateStr: string;
  note: string;
  material?: string;
  quantity?: string;
  unit?: string;
  stockItemId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CashMemoItem {
  material: string;
  quantity: string;
  unit: string;
  rate: number;
  amount: number;
  stockItemId?: string;
}

export type CashMemoDocType = 'cash_memo' | 'challan';
export type CashMemoPaymentMethod = 'cash' | 'bank' | 'due';

export interface CashMemo {
  id: string;
  ownerId: string;
  memoNo: string;
  docType: CashMemoDocType;
  customerName: string;
  customerMobile: string;
  customerAddress: string;
  siteName?: string;
  linkedCustomerId?: string;
  linkedTxId?: string;
  dateStr: string;
  isoDate: string;
  vehicleNo: string;
  driverName: string;
  driverMobile: string;
  paymentMethod: CashMemoPaymentMethod;
  items: CashMemoItem[];
  totalAmount: number;
  paidAmount: number;
  note: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StockItem {
  id: string;
  ownerId: string;
  materialId: string;
  label: string;
  unit: string;
  quantity: number;
  minThreshold: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StockSyncPrefs {
  autoAddOnPurchase: boolean;
  autoDeductOnSale: boolean;
}

export interface StockManualNote {
  id: string;
  dateStr: string;
  isoDate: string;
  materialLabel: string;
  actionType: 'note' | 'in' | 'out';
  quantityText: string;
  details: string;
  createdAt: number;
}

export type TrashItemType =
  | 'customer'
  | 'transaction'
  | 'expense'
  | 'supplier'
  | 'cash_memo'
  | 'supplier_transaction';

export interface TrashItem {
  id: string;
  ownerId: string;
  itemType: TrashItemType;
  halkhataId: string;
  title: string;
  subtitle: string;
  amount: number;
  payload: Record<string, unknown>;
  deletedAt?: unknown;
}

export type MaterialOrderStatus = 'pending' | 'dispatched' | 'delivered' | 'cancelled';

export interface MaterialOrder {
  id: string;
  orderNo: string;
  customerId?: string;
  customerName: string;
  customerMobile: string;
  customerAddress: string;
  deliveryIsoDate: string;
  items: CashMemoItem[];
  totalAmount: number;
  advancePaid: number;
  status: MaterialOrderStatus;
  vehicleInfo: string;
  note: string;
  createdIsoDate: string;
  convertedMemoNo?: string;
}

export interface Quotation {
  id: string;
  quoteNo: string;
  customerName: string;
  customerMobile: string;
  customerAddress: string;
  dateStr: string;
  isoDate: string;
  validDays: number;
  items: CashMemoItem[];
  totalAmount: number;
  note: string;
}

export type StaffSalaryType = 'monthly' | 'daily';

export interface StaffMember {
  id: string;
  name: string;
  role: string;
  mobile: string;
  dailyWage: number;
  salaryType?: StaffSalaryType;
  monthlySalary?: number;
}

export type StaffAttendanceStatus = 'present' | 'half' | 'absent';

export interface StaffAttendanceLog {
  id: string;
  staffId: string;
  staffName: string;
  isoDate: string;
  status: StaffAttendanceStatus;
  wageAmount: number;
  advancePaid: number;
  note: string;
  syncedToExpense?: boolean;
  entryType?: 'attendance' | 'payment';
}

export interface ShopPaymentAccounts {
  bkash: string;
  nagad: string;
  rocket: string;
  bankDetails: string;
}
