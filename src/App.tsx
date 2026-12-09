import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  Boxes,
  Building2,
  Calculator,
  CalendarClock,
  Camera,
  ChevronDown,
  ClipboardList,
  Download,
  Eye,
  EyeOff,
  FileText,
  LayoutDashboard,
  LayoutList,
  Menu,
  MessageCircle,
  Moon,
  Phone,
  Plus,
  Receipt,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
  Table2,
  Tag,
  TrendingDown,
  Wallet,
  X,
} from 'lucide-react';
import { AppShellHeader } from './components/AppShellHeader.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { CustomerModal } from './components/CustomerModal.tsx';
import { LedgerTable } from './components/LedgerTable.tsx';
import { MenuDrawer } from './components/MenuDrawer.tsx';
import { MobileBottomNav } from './components/MobileBottomNav.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { PaymentModal } from './components/PaymentModal.tsx';
import { QuickActionModal } from './components/QuickActionModal.tsx';
import { SidebarNav } from './components/SidebarNav.tsx';
import {
  CONSTRUCTION_MATERIALS,
  findMatchingStockItem,
  isExtraChargeMaterial,
  sanitizeMaterialUnitsMap,
} from './constants/materials.ts';
import { useToast } from './context/ToastContext.tsx';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';
import type {
  ActiveTab,
  CashMemo,
  Customer,
  Expense,
  FilterStatus,
  HalkhataSession,
  MaterialOrder,
  MaterialOrderStatus,
  NumeralFormat,
  Quotation,
  ScannedCustomerDraft,
  ShopPaymentAccounts,
  ShopProfile,
  StaffAttendanceLog,
  StaffMember,
  StockItem,
  StockManualNote,
  StockSyncPrefs,
  Supplier,
  SupplierTransaction,
  SupplierTransactionType,
  ThemeAccent,
  Transaction,
  TransactionSubmitPayload,
  TransactionType,
  TrashItem,
  UiPreferences,
} from './types.ts';
import {
  buildWhatsAppReminderUrl,
  formatIsoDateDisplay,
  formatMaskedAmount,
  formatNumberText,
  getAdvanceBalance,
  getCustomerStatus,
  getPromiseDateStatus,
  getRemainingBalance,
  getTelHref,
  getTodayDateLabel,
  getTodayIsoDate,
  isTodayDateStr,
  parseFlexibleNumber,
  toEnDigits,
} from './utils/bengali.ts';
import {
  isPermissionDeniedError,
  loadLocalList,
  loadLocalMap,
  loadLocalPinConfig,
  saveLocalList,
  saveLocalMap,
  saveLocalPinConfig,
} from './utils/localFallback.ts';
import {
  loadAutoBackupSnapshots,
  saveAutoBackupSnapshot,
  type AutoBackupSnapshot,
} from './utils/backupVault.ts';

const CustomerDetailModal = lazy(() =>
  import('./components/CustomerDetailModal.tsx').then((m) => ({ default: m.CustomerDetailModal }))
);
const InsightsView = lazy(() =>
  import('./components/InsightsView.tsx').then((m) => ({ default: m.InsightsView }))
);
const MarketRatesModal = lazy(() =>
  import('./components/MarketRatesModal.tsx').then((m) => ({ default: m.MarketRatesModal }))
);
const PrintPdfView = lazy(() =>
  import('./components/PrintPdfView.tsx').then((m) => ({ default: m.PrintPdfView }))
);
const ReceiptModal = lazy(() =>
  import('./components/ReceiptModal.tsx').then((m) => ({ default: m.ReceiptModal }))
);
const ShopOnboarding = lazy(() =>
  import('./components/ShopOnboarding.tsx').then((m) => ({ default: m.ShopOnboarding }))
);
const ShopSettingsModal = lazy(() =>
  import('./components/ShopSettingsModal.tsx').then((m) => ({ default: m.ShopSettingsModal }))
);
const TransactionsView = lazy(() =>
  import('./components/TransactionsView.tsx').then((m) => ({ default: m.TransactionsView }))
);
const ExpensesView = lazy(() =>
  import('./components/ExpensesView.tsx').then((m) => ({ default: m.ExpensesView }))
);
const SuppliersView = lazy(() =>
  import('./components/SuppliersView.tsx').then((m) => ({ default: m.SuppliersView }))
);
const CashMemoChallanView = lazy(() =>
  import('./components/CashMemoChallanView.tsx').then((m) => ({ default: m.CashMemoChallanView }))
);
const StockView = lazy(() =>
  import('./components/StockView.tsx').then((m) => ({ default: m.StockView }))
);
const LedgerScannerModal = lazy(() =>
  import('./components/LedgerScannerModal.tsx').then((m) => ({ default: m.LedgerScannerModal }))
);
const TrashModal = lazy(() =>
  import('./components/TrashModal.tsx').then((m) => ({ default: m.TrashModal }))
);
const PinLockOverlay = lazy(() =>
  import('./components/PinLockOverlay.tsx').then((m) => ({ default: m.PinLockOverlay }))
);
const OverviewView = lazy(() =>
  import('./components/OverviewView.tsx').then((m) => ({ default: m.OverviewView }))
);
const OrdersView = lazy(() =>
  import('./components/OrdersView.tsx').then((m) => ({ default: m.OrdersView }))
);
const CalculatorView = lazy(() =>
  import('./components/CalculatorView.tsx').then((m) => ({ default: m.CalculatorView }))
);

type CustomerSortBy = 'serial' | 'due_desc' | 'due_asc' | 'name';

const OWNER_EMAILS = new Set(['jesiamoriom@gmail.com', 'claudeai100ss@gmail.com']);
const isOwnerEmail = (email?: string | null) =>
  Boolean(email && OWNER_EMAILS.has(email.toLowerCase()));
const DEFAULT_STOCK_SYNC_PREFS: StockSyncPrefs = {
  autoAddOnPurchase: false,
  autoDeductOnSale: true,
};

function createClientId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getTimestampSeconds(val: unknown): number {
  if (val && typeof val === 'object' && 'seconds' in val) {
    const s = (val as { seconds?: unknown }).seconds;
    if (typeof s === 'number') return s;
  }
  if (typeof val === 'number') return val;
  return 0;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined) out[k] = v;
  });
  return out;
}

export default function App() {
  const toast = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  const [shop, setShop] = useState<ShopProfile | null>(null);
  const [halkhatas, setHalkhatas] = useState<HalkhataSession[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);

  // New module states (Firestore + graceful local fallback)
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierTransactions, setSupplierTransactions] = useState<SupplierTransaction[]>([]);
  const [cashMemos, setCashMemos] = useState<CashMemo[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [trashItems, setTrashItems] = useState<TrashItem[]>([]);
  const [localPromiseDates, setLocalPromiseDates] = useState<Record<string, string>>({});
  const [localSiteNames, setLocalSiteNames] = useState<Record<string, string>>({});
  const [localPinConfig, setLocalPinConfig] = useState<{
    pinEnabled: boolean;
    pinHash: string;
    pinSalt: string;
  } | null>(null);
  const [isAppLocked, setIsAppLocked] = useState(false);
  const pinCheckedRef = useRef(false);

  const [bootstrapping, setBootstrapping] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('ledger');
  const [tabHistory, setTabHistory] = useState<ActiveTab[]>([]);
  const activeTabRef = useRef<ActiveTab>('ledger');
  activeTabRef.current = activeTab;
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [areaFilter, setAreaFilter] = useState<string>('all');
  const [siteFilter, setSiteFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<CustomerSortBy>('serial');
  const [viewMode, setViewMode] = useState<'tally' | 'table'>('tally');
  const [showFilters, setShowFilters] = useState(false);
  const [showAllReminders, setShowAllReminders] = useState(false);
  const [alertsExpanded, setAlertsExpanded] = useState(false);
  const [menuDrawerOpen, setMenuDrawerOpen] = useState(false);
  const [quickActionOpen, setQuickActionOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [uiPrefs, setUiPrefs] = useState<UiPreferences>(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('halkhata_ui_prefs_v2');
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<UiPreferences>;
          return {
            themeAccent:
              parsed.themeAccent === 'emerald' || parsed.themeAccent === 'indigo'
                ? parsed.themeAccent
                : 'crimson',
            colorMode: parsed.colorMode === 'dark' ? 'dark' : 'light',
            hideBalances: Boolean(parsed.hideBalances),
          };
        }
      }
    } catch {
      // Ignore storage errors
    }
    return { themeAccent: 'crimson', colorMode: 'light', hideBalances: false };
  });
  const [cashRegisterMap, setCashRegisterMap] = useState<Record<string, number>>({});
  const [orders, setOrders] = useState<MaterialOrder[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([]);
  const [staffLogs, setStaffLogs] = useState<StaffAttendanceLog[]>([]);
  const [stockCosts, setStockCosts] = useState<Record<string, number>>({});
  const [stockSellRates, setStockSellRates] = useState<Record<string, number>>({});
  const [materialUnits, setMaterialUnits] = useState<Record<string, string>>({});
  const [stockSyncPrefs, setStockSyncPrefs] = useState<StockSyncPrefs>(DEFAULT_STOCK_SYNC_PREFS);
  const [stockManualNotes, setStockManualNotes] = useState<StockManualNote[]>([]);
  const [unSyncedTxIds, setUnSyncedTxIds] = useState<Record<string, true>>({});
  const [creditLimits, setCreditLimits] = useState<Record<string, number>>({});
  const [autoBackups, setAutoBackups] = useState<AutoBackupSnapshot[]>([]);
  const [paymentAccounts, setPaymentAccounts] = useState<ShopPaymentAccounts>({
    bkash: '',
    nagad: '',
    rocket: '',
    bankDetails: '',
  });

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [payingCustomer, setPayingCustomer] = useState<Customer | null>(null);
  const [receiptCustomer, setReceiptCustomer] = useState<Customer | null>(null);
  const [deletingCustomer, setDeletingCustomer] = useState<Customer | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [marketRatesOpen, setMarketRatesOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setEmailVerified(Boolean(currentUser?.emailVerified));
      setAuthReady(true);
      if (!currentUser) {
        pinCheckedRef.current = false;
        setIsAppLocked(false);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('dark', uiPrefs.colorMode === 'dark');
    document.documentElement.setAttribute('data-accent', uiPrefs.themeAccent);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('halkhata_ui_prefs_v2', JSON.stringify(uiPrefs));
      }
    } catch {
      // Ignore storage errors
    }
  }, [uiPrefs]);

  useEffect(() => {
    const onPopState = () => {
      if (activeTabRef.current !== 'ledger') {
        setTabHistory((prev) => {
          const next = [...prev];
          const previousTab = next.pop() ?? 'ledger';
          setActiveTab(previousTab);
          return next;
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickActionOpen(true);
        return;
      }
      if (!inField && e.key === '/' && activeTab === 'ledger') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab]);

  // Load local fallback caches immediately upon login
  useEffect(() => {
    if (!authReady || !user || !emailVerified) {
      setExpenses([]);
      setSuppliers([]);
      setSupplierTransactions([]);
      setCashMemos([]);
      setStockItems([]);
      setTrashItems([]);
      setLocalPromiseDates({});
      setLocalSiteNames({});
      setLocalPinConfig(null);
      setCashRegisterMap({});
      setOrders([]);
      setQuotations([]);
      setStaffMembers([]);
      setStaffLogs([]);
      setStockCosts({});
      setStockSellRates({});
      setMaterialUnits({});
      setStockSyncPrefs(DEFAULT_STOCK_SYNC_PREFS);
      setStockManualNotes([]);
      setUnSyncedTxIds({});
      setCreditLimits({});
      setAutoBackups([]);
      setPaymentAccounts({ bkash: '', nagad: '', rocket: '', bankDetails: '' });
      return;
    }
    const uid = user.uid;
    setLocalPromiseDates(loadLocalMap<string>(uid, 'promiseDates'));
    setLocalSiteNames(loadLocalMap<string>(uid, 'siteNames'));
    setLocalPinConfig(loadLocalPinConfig(uid));
    setCashRegisterMap(loadLocalMap<number>(uid, 'cashRegister'));
    setOrders(loadLocalList<MaterialOrder>(uid, 'orders'));
    setQuotations(loadLocalList<Quotation>(uid, 'quotations'));
    setStaffMembers(loadLocalList<StaffMember>(uid, 'staffMembers'));
    setStaffLogs(loadLocalList<StaffAttendanceLog>(uid, 'staffLogs'));
    setStockCosts(loadLocalMap<number>(uid, 'stockCosts'));
    setStockSellRates(loadLocalMap<number>(uid, 'stockSellRates'));
    setMaterialUnits(sanitizeMaterialUnitsMap(loadLocalMap<string>(uid, 'materialUnits')));
    const savedStockPrefs = loadLocalMap<boolean>(uid, 'stockPreferences');
    setStockSyncPrefs({
      autoAddOnPurchase:
        typeof savedStockPrefs.autoAddOnPurchase === 'boolean'
          ? savedStockPrefs.autoAddOnPurchase
          : false,
      autoDeductOnSale:
        typeof savedStockPrefs.autoDeductOnSale === 'boolean'
          ? savedStockPrefs.autoDeductOnSale
          : true,
    });
    setStockManualNotes(loadLocalList<StockManualNote>(uid, 'stockManualNotes'));
    setUnSyncedTxIds(loadLocalMap<true>(uid, 'stockSyncHistory'));
    setCreditLimits(loadLocalMap<number>(uid, 'creditLimits'));
    void loadAutoBackupSnapshots(uid).then(setAutoBackups);
    const savedPay = loadLocalMap<string>(uid, 'paymentAccounts');
    setPaymentAccounts({
      bkash: savedPay.bkash ?? '',
      nagad: savedPay.nagad ?? '',
      rocket: savedPay.rocket ?? '',
      bankDetails: savedPay.bankDetails ?? '',
    });
  }, [authReady, user, emailVerified]);

  // Bootstrap shop + initial 22 customers from uploaded sheet on first login
  useEffect(() => {
    if (!authReady || !user || !emailVerified) {
      setShop(null);
      setHalkhatas([]);
      setCustomers([]);
      setTransactions([]);
      setNeedsOnboarding(false);
      return;
    }

    let cancelled = false;

    async function ensureShopInitialized(currentUser: User) {
      const uid = currentUser.uid;
      const initKey = `halkhata_init_ok_${uid}`;
      if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(initKey) === '1') {
        return;
      }
      const isOwner = isOwnerEmail(currentUser.email);
      const shopRef = doc(db, 'shops', uid);
      try {
        const snap = await getDoc(shopRef);
        if (!snap.exists()) {
          if (!isOwner) {
            if (!cancelled) setNeedsOnboarding(true);
            return;
          }
          if (!cancelled) setBootstrapping(true);
          const { INITIAL_HALKHATA_CUSTOMERS } = await import('./data/initialLedger.ts');
          const defaultHalkhataId = 'halkhata_14_12_25';
          await setDoc(shopRef, {
            ownerId: uid,
            shopName: 'বিসমিল্লাহ এন্টারপ্রাইজ',
            shopAddress: 'বাদৈর বাজার, কসবা, ব্রাহ্মণবাড়িয়া',
            shopPhone: '01306-866334, 01646-542094',
            shopProprietor: 'প্রোঃ মোঃ আব্দুল জব্বার',
            shopTagline: 'এখানে ইট, বালু, রড, সিমেন্ট, কংক্রিট ইত্যাদি বিক্রয় করা হয়।',
            activeHalkhataId: defaultHalkhataId,
            numeralFormat: 'bn',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const halkhataRef = doc(db, 'shops', uid, 'halkhatas', defaultHalkhataId);
          await setDoc(halkhataRef, {
            ownerId: uid,
            title: 'হালখাতা ১৪.১২.২৬',
            dateLabel: '১৪.১২.২৬',
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const batch = writeBatch(db);
          INITIAL_HALKHATA_CUSTOMERS.forEach((item) => {
            const custId = `cust_${String(item.serialNo).padStart(2, '0')}`;
            const custRef = doc(
              db,
              'shops',
              uid,
              'halkhatas',
              defaultHalkhataId,
              'customers',
              custId
            );
            batch.set(custRef, {
              ownerId: uid,
              serialNo: item.serialNo,
              pageNo: item.pageNo,
              name: item.name,
              address: item.address,
              mobile: item.mobile,
              totalDue: item.totalDue,
              cashPaid: item.cashPaid,
              bankPaid: item.bankPaid,
              notes: item.notes,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });

            if (item.cashPaid > 0) {
              const txRef = doc(
                db,
                'shops',
                uid,
                'halkhatas',
                defaultHalkhataId,
                'transactions',
                `tx_cash_${custId}`
              );
              batch.set(txRef, {
                ownerId: uid,
                customerId: custId,
                customerName: item.name,
                type: 'cash',
                amount: item.cashPaid,
                dateStr: '১৪.১২.২৬',
                note: 'হালখাতা শিট থেকে নগদ জমা',
                createdAt: serverTimestamp(),
              });
            }

            if (item.bankPaid > 0) {
              const txRef = doc(
                db,
                'shops',
                uid,
                'halkhatas',
                defaultHalkhataId,
                'transactions',
                `tx_bank_${custId}`
              );
              batch.set(txRef, {
                ownerId: uid,
                customerId: custId,
                customerName: item.name,
                type: 'bank',
                amount: item.bankPaid,
                dateStr: '১৮/৩/২৬',
                note: item.notes || 'ব্যাংক জমা',
                createdAt: serverTimestamp(),
              });
            }
          });
          await batch.commit();
        } else {
          if (!cancelled) setNeedsOnboarding(false);
          const existingData = snap.data() as Partial<ShopProfile>;
          if (isOwner) {
            const cardPatch: Record<string, unknown> = {};
            if (existingData.shopAddress === 'বাইদের বাজার, কসবা, ব্রাহ্মণবাড়িয়া') {
              cardPatch.shopAddress = 'বাদৈর বাজার, কসবা, ব্রাহ্মণবাড়িয়া';
            }
            if (!existingData.shopPhone) {
              cardPatch.shopPhone = '01306-866334, 01646-542094';
            }
            if (!existingData.shopProprietor) {
              cardPatch.shopProprietor = 'প্রোঃ মোঃ আব্দুল জব্বার';
            }
            if (!existingData.shopTagline) {
              cardPatch.shopTagline =
                'এখানে ইট, বালু, রড, সিমেন্ট, কংক্রিট ইত্যাদি বিক্রয় করা হয়।';
            }
            if (Object.keys(cardPatch).length > 0) {
              await updateDoc(shopRef, {
                ...cardPatch,
                updatedAt: serverTimestamp(),
              });
            }
          }
          const activeHId = existingData.activeHalkhataId;
          if (activeHId) {
            const activeHRef = doc(db, 'shops', uid, 'halkhatas', activeHId);
            const activeHSnap = await getDoc(activeHRef);
            if (activeHSnap.exists()) {
              const hData = activeHSnap.data() as Partial<HalkhataSession>;
              const nextTitle =
                hData.title === 'হালখাতা ১৪.১২.২৫' ? 'হালখাতা ১৪.১২.২৬' : hData.title;
              const nextDate =
                hData.dateLabel === '১৪.১২.২৫' ? '১৪.১২.২৬' : hData.dateLabel;
              if (nextTitle !== hData.title || nextDate !== hData.dateLabel) {
                await updateDoc(activeHRef, {
                  title: nextTitle,
                  dateLabel: nextDate,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }
          if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem(initKey, '1');
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `shops/${uid}`);
      } finally {
        if (!cancelled) setBootstrapping(false);
      }
    }

    void ensureShopInitialized(user);
    return () => {
      cancelled = true;
    };
  }, [authReady, user, emailVerified]);

  // Listen to shop document
  useEffect(() => {
    if (!authReady || !user || !emailVerified) return;
    const path = `shops/${user.uid}`;
    const unsub = onSnapshot(
      doc(db, 'shops', user.uid),
      (snap) => {
        if (snap.exists()) {
          setShop(snap.data() as ShopProfile);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, path)
    );
    return () => unsub();
  }, [authReady, user, emailVerified]);

  // Trigger PIN lock once per login session if PIN is enabled
  const effectivePinConfig = useMemo(() => {
    if (shop?.pinEnabled && shop.pinHash && shop.pinSalt) {
      return { pinEnabled: true, pinHash: shop.pinHash, pinSalt: shop.pinSalt };
    }
    if (localPinConfig?.pinEnabled && localPinConfig.pinHash && localPinConfig.pinSalt) {
      return localPinConfig;
    }
    return { pinEnabled: false, pinHash: '', pinSalt: '' };
  }, [shop?.pinEnabled, shop?.pinHash, shop?.pinSalt, localPinConfig]);

  useEffect(() => {
    if (!shop || pinCheckedRef.current) return;
    pinCheckedRef.current = true;
    if (effectivePinConfig.pinEnabled) {
      setIsAppLocked(true);
    }
  }, [shop, effectivePinConfig.pinEnabled]);

  // Listen to halkhatas list
  useEffect(() => {
    if (!authReady || !user || !emailVerified) return;
    const path = `shops/${user.uid}/halkhatas`;
    const q = query(
      collection(db, 'shops', user.uid, 'halkhatas'),
      where('ownerId', '==', user.uid),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: HalkhataSession[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<HalkhataSession, 'id'>),
          }))
          .sort((a, b) => getTimestampSeconds(b.createdAt) - getTimestampSeconds(a.createdAt));
        setHalkhatas(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return () => unsub();
  }, [authReady, user, emailVerified]);

  // Listen to new shop-level collections (graceful fallback to localStorage if rules aren't deployed yet)
  useEffect(() => {
    if (!authReady || !user || !emailVerified) return;
    const uid = user.uid;

    const unsubExpenses = onSnapshot(
      query(collection(db, 'shops', uid, 'expenses'), where('ownerId', '==', uid), limit(2000)),
      (snap) => {
        const list: Expense[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Expense, 'id'>) }))
          .sort((a, b) => {
            if (b.isoDate !== a.isoDate) return b.isoDate.localeCompare(a.isoDate);
            return getTimestampSeconds(b.createdAt) - getTimestampSeconds(a.createdAt);
          });
        setExpenses(list);
      },
      (err) => {
        if (isPermissionDeniedError(err)) {
          setExpenses(loadLocalList<Expense>(uid, 'expenses'));
        }
      }
    );

    const unsubSuppliers = onSnapshot(
      query(collection(db, 'shops', uid, 'suppliers'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        const list: Supplier[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Supplier, 'id'>) }))
          .sort((a, b) => (b.totalPayable - b.totalPaid) - (a.totalPayable - a.totalPaid));
        setSuppliers(list);
      },
      (err) => {
        if (isPermissionDeniedError(err)) {
          setSuppliers(loadLocalList<Supplier>(uid, 'suppliers'));
        }
      }
    );

    const unsubSupplierTxs = onSnapshot(
      query(collection(db, 'shops', uid, 'supplierTransactions'), where('ownerId', '==', uid), limit(5000)),
      (snap) => {
        const list: SupplierTransaction[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SupplierTransaction, 'id'>) }))
          .sort((a, b) => getTimestampSeconds(b.createdAt) - getTimestampSeconds(a.createdAt));
        setSupplierTransactions(list);
      },
      (err) => {
        if (isPermissionDeniedError(err)) {
          setSupplierTransactions(loadLocalList<SupplierTransaction>(uid, 'supplierTransactions'));
        }
      }
    );

    const unsubCashMemos = onSnapshot(
      query(collection(db, 'shops', uid, 'cashMemos'), where('ownerId', '==', uid), limit(2000)),
      (snap) => {
        const list: CashMemo[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CashMemo, 'id'>) }))
          .sort((a, b) => getTimestampSeconds(b.createdAt) - getTimestampSeconds(a.createdAt));
        setCashMemos(list);
      },
      (err) => {
        if (isPermissionDeniedError(err)) {
          setCashMemos(loadLocalList<CashMemo>(uid, 'cashMemos'));
        }
      }
    );

    const unsubStock = onSnapshot(
      query(collection(db, 'shops', uid, 'stockItems'), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        const list: StockItem[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<StockItem, 'id'>) }))
          .sort((a, b) => a.label.localeCompare(b.label, 'bn'));
        setStockItems(list);
      },
      (err) => {
        if (isPermissionDeniedError(err)) {
          setStockItems(loadLocalList<StockItem>(uid, 'stockItems'));
        }
      }
    );

    const unsubTrash = onSnapshot(
      query(collection(db, 'shops', uid, 'trash'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        const list: TrashItem[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<TrashItem, 'id'>) }))
          .sort((a, b) => getTimestampSeconds(b.deletedAt) - getTimestampSeconds(a.deletedAt));
        setTrashItems(list);
      },
      (err) => {
        if (isPermissionDeniedError(err)) {
          setTrashItems(loadLocalList<TrashItem>(uid, 'trash'));
        }
      }
    );

    const markMigrated = (key: string) => {
      try {
        localStorage.setItem(`halkhata_v3_migrated_${uid}_${key}`, '1');
      } catch {
        // Ignore
      }
    };
    const isMigrated = (key: string) => {
      try {
        return localStorage.getItem(`halkhata_v3_migrated_${uid}_${key}`) === '1';
      } catch {
        return true;
      }
    };

    const unsubOrders = onSnapshot(
      query(collection(db, 'shops', uid, 'orders'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        if (snap.empty && !snap.metadata.fromCache && !isMigrated('orders')) {
          const local = loadLocalList<MaterialOrder>(uid, 'orders');
          if (local.length > 0) {
            void Promise.all(
              local.map((item) => {
                const { id, ...rest } = item;
                return setDoc(
                  doc(db, 'shops', uid, 'orders', id),
                  stripUndefined({ ownerId: uid, ...rest })
                );
              })
            )
              .then(() => markMigrated('orders'))
              .catch(() => {});
            return;
          }
          markMigrated('orders');
        }
        if (!snap.empty) markMigrated('orders');
        const list: MaterialOrder[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<MaterialOrder, 'id'>) }))
          .sort((a, b) => b.createdIsoDate.localeCompare(a.createdIsoDate));
        setOrders(list);
        saveLocalList(uid, 'orders', list);
      },
      (err) => {
        if (isPermissionDeniedError(err)) {
          setOrders(loadLocalList<MaterialOrder>(uid, 'orders'));
        }
      }
    );

    const unsubQuotations = onSnapshot(
      query(collection(db, 'shops', uid, 'quotations'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        if (snap.empty && !snap.metadata.fromCache && !isMigrated('quotations')) {
          const local = loadLocalList<Quotation>(uid, 'quotations');
          if (local.length > 0) {
            void Promise.all(
              local.map((item) => {
                const { id, ...rest } = item;
                return setDoc(
                  doc(db, 'shops', uid, 'quotations', id),
                  stripUndefined({ ownerId: uid, ...rest })
                );
              })
            )
              .then(() => markMigrated('quotations'))
              .catch(() => {});
            return;
          }
          markMigrated('quotations');
        }
        if (!snap.empty) markMigrated('quotations');
        const list: Quotation[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Quotation, 'id'>) }))
          .sort((a, b) => b.isoDate.localeCompare(a.isoDate));
        setQuotations(list);
        saveLocalList(uid, 'quotations', list);
      },
      (err) => {
        if (isPermissionDeniedError(err)) {
          setQuotations(loadLocalList<Quotation>(uid, 'quotations'));
        }
      }
    );

    const unsubStaffMembers = onSnapshot(
      query(collection(db, 'shops', uid, 'staffMembers'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        if (snap.empty && !snap.metadata.fromCache && !isMigrated('staffMembers')) {
          const local = loadLocalList<StaffMember>(uid, 'staffMembers');
          if (local.length > 0) {
            void Promise.all(
              local.map((item) => {
                const { id, ...rest } = item;
                return setDoc(
                  doc(db, 'shops', uid, 'staffMembers', id),
                  stripUndefined({ ownerId: uid, ...rest })
                );
              })
            )
              .then(() => markMigrated('staffMembers'))
              .catch(() => {});
            return;
          }
          markMigrated('staffMembers');
        }
        if (!snap.empty) markMigrated('staffMembers');
        const list: StaffMember[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<StaffMember, 'id'>),
        }));
        setStaffMembers(list);
        saveLocalList(uid, 'staffMembers', list);
      },
      (err) => {
        if (isPermissionDeniedError(err)) {
          setStaffMembers(loadLocalList<StaffMember>(uid, 'staffMembers'));
        }
      }
    );

    const unsubStaffLogs = onSnapshot(
      query(collection(db, 'shops', uid, 'staffLogs'), where('ownerId', '==', uid), limit(2000)),
      (snap) => {
        if (snap.empty && !snap.metadata.fromCache && !isMigrated('staffLogs')) {
          const local = loadLocalList<StaffAttendanceLog>(uid, 'staffLogs');
          if (local.length > 0) {
            void Promise.all(
              local.map((item) => {
                const { id, ...rest } = item;
                return setDoc(
                  doc(db, 'shops', uid, 'staffLogs', id),
                  stripUndefined({ ownerId: uid, ...rest })
                );
              })
            )
              .then(() => markMigrated('staffLogs'))
              .catch(() => {});
            return;
          }
          markMigrated('staffLogs');
        }
        if (!snap.empty) markMigrated('staffLogs');
        const list: StaffAttendanceLog[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<StaffAttendanceLog, 'id'>) }))
          .sort((a, b) => b.isoDate.localeCompare(a.isoDate));
        setStaffLogs(list);
        saveLocalList(uid, 'staffLogs', list);
      },
      (err) => {
        if (isPermissionDeniedError(err)) {
          setStaffLogs(loadLocalList<StaffAttendanceLog>(uid, 'staffLogs'));
        }
      }
    );

    const unsubSettings = onSnapshot(
      query(collection(db, 'shops', uid, 'settings'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        const docsMap = new Map<string, Record<string, unknown>>();
        snap.docs.forEach((d) => {
          const raw = d.data() as { data?: Record<string, unknown> };
          if (raw.data && typeof raw.data === 'object') {
            docsMap.set(d.id, raw.data);
          }
        });

        const syncMap = <T,>(
          key: string,
          setter: (val: Record<string, T>) => void
        ) => {
          const cloud = docsMap.get(key) as Record<string, T> | undefined;
          if (cloud) {
            markMigrated(key);
            setter(cloud);
            saveLocalMap(uid, key, cloud);
          } else if (!snap.metadata.fromCache && !isMigrated(key)) {
            const local = loadLocalMap<T>(uid, key);
            if (Object.keys(local).length > 0) {
              void setDoc(doc(db, 'shops', uid, 'settings', key), {
                ownerId: uid,
                data: local,
                updatedAt: serverTimestamp(),
              })
                .then(() => markMigrated(key))
                .catch(() => {});
            } else {
              markMigrated(key);
            }
          }
        };

        syncMap<number>('cashRegister', setCashRegisterMap);
        syncMap<number>('stockCosts', setStockCosts);
        syncMap<number>('stockSellRates', setStockSellRates);
        syncMap<string>('materialUnits', (val) => {
          const clean = sanitizeMaterialUnitsMap(val);
          setMaterialUnits(clean);
          saveLocalMap(uid, 'materialUnits', clean);
        });
        syncMap<number>('creditLimits', setCreditLimits);
        syncMap<true>('stockSyncHistory', setUnSyncedTxIds);
        syncMap<string>('promiseDates', setLocalPromiseDates);
        syncMap<string>('siteNames', setLocalSiteNames);

        const cloudStockPrefs = docsMap.get('stockPreferences') as
          | Partial<StockSyncPrefs>
          | undefined;
        if (cloudStockPrefs) {
          markMigrated('stockPreferences');
          const normalizedPrefs: StockSyncPrefs = {
            autoAddOnPurchase:
              typeof cloudStockPrefs.autoAddOnPurchase === 'boolean'
                ? cloudStockPrefs.autoAddOnPurchase
                : false,
            autoDeductOnSale:
              typeof cloudStockPrefs.autoDeductOnSale === 'boolean'
                ? cloudStockPrefs.autoDeductOnSale
                : true,
          };
          setStockSyncPrefs(normalizedPrefs);
          saveLocalMap(uid, 'stockPreferences', { ...normalizedPrefs });
        } else if (!snap.metadata.fromCache && !isMigrated('stockPreferences')) {
          const localPrefs = loadLocalMap<boolean>(uid, 'stockPreferences');
          if (Object.keys(localPrefs).length > 0) {
            void setDoc(doc(db, 'shops', uid, 'settings', 'stockPreferences'), {
              ownerId: uid,
              data: localPrefs,
              updatedAt: serverTimestamp(),
            })
              .then(() => markMigrated('stockPreferences'))
              .catch(() => {});
          } else {
            markMigrated('stockPreferences');
          }
        }

        const cloudStockNotes = docsMap.get('stockManualNotes') as
          | { items?: StockManualNote[] }
          | undefined;
        if (cloudStockNotes && Array.isArray(cloudStockNotes.items)) {
          markMigrated('stockManualNotes');
          setStockManualNotes(cloudStockNotes.items);
          saveLocalList(uid, 'stockManualNotes', cloudStockNotes.items);
        } else if (!snap.metadata.fromCache && !isMigrated('stockManualNotes')) {
          const localNotes = loadLocalList<StockManualNote>(uid, 'stockManualNotes');
          if (localNotes.length > 0) {
            void setDoc(doc(db, 'shops', uid, 'settings', 'stockManualNotes'), {
              ownerId: uid,
              data: { items: localNotes },
              updatedAt: serverTimestamp(),
            })
              .then(() => markMigrated('stockManualNotes'))
              .catch(() => {});
          } else {
            markMigrated('stockManualNotes');
          }
        }

        const cloudPay = docsMap.get('paymentAccounts') as Partial<ShopPaymentAccounts> | undefined;
        if (cloudPay) {
          markMigrated('paymentAccounts');
          const normalized: ShopPaymentAccounts = {
            bkash: String(cloudPay.bkash ?? ''),
            nagad: String(cloudPay.nagad ?? ''),
            rocket: String(cloudPay.rocket ?? ''),
            bankDetails: String(cloudPay.bankDetails ?? ''),
          };
          setPaymentAccounts(normalized);
          saveLocalMap(uid, 'paymentAccounts', { ...normalized });
        } else if (!snap.metadata.fromCache && !isMigrated('paymentAccounts')) {
          const localPay = loadLocalMap<string>(uid, 'paymentAccounts');
          if (localPay.bkash || localPay.nagad || localPay.rocket || localPay.bankDetails) {
            void setDoc(doc(db, 'shops', uid, 'settings', 'paymentAccounts'), {
              ownerId: uid,
              data: localPay,
              updatedAt: serverTimestamp(),
            })
              .then(() => markMigrated('paymentAccounts'))
              .catch(() => {});
          } else {
            markMigrated('paymentAccounts');
          }
        }
      },
      () => {
        // Fallback already loaded from localStorage
      }
    );

    return () => {
      unsubExpenses();
      unsubSuppliers();
      unsubSupplierTxs();
      unsubCashMemos();
      unsubStock();
      unsubTrash();
      unsubOrders();
      unsubQuotations();
      unsubStaffMembers();
      unsubStaffLogs();
      unsubSettings();
    };
  }, [authReady, user, emailVerified]);

  const activeHalkhataId = shop?.activeHalkhataId || halkhatas[0]?.id || '';
  const activeHalkhata =
    halkhatas.find((h) => h.id === activeHalkhataId) ?? halkhatas[0] ?? null;

  // Listen to customers & transactions for active Halkhata
  useEffect(() => {
    if (!authReady || !user || !emailVerified || !activeHalkhataId) {
      setCustomers([]);
      setTransactions([]);
      return;
    }

    const custPath = `shops/${user.uid}/halkhatas/${activeHalkhataId}/customers`;
    const custQ = query(
      collection(db, 'shops', user.uid, 'halkhatas', activeHalkhataId, 'customers'),
      where('ownerId', '==', user.uid),
      limit(2500)
    );
    const unsubCust = onSnapshot(
      custQ,
      (snap) => {
        const list: Customer[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Customer, 'id'>),
          }))
          .sort((a, b) => a.serialNo - b.serialNo);
        setCustomers(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, custPath)
    );

    const txPath = `shops/${user.uid}/halkhatas/${activeHalkhataId}/transactions`;
    const txQ = query(
      collection(db, 'shops', user.uid, 'halkhatas', activeHalkhataId, 'transactions'),
      where('ownerId', '==', user.uid),
      limit(5000)
    );
    const unsubTx = onSnapshot(
      txQ,
      (snap) => {
        const list: Transaction[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Transaction, 'id'>),
          }))
          .sort((a, b) => getTimestampSeconds(b.createdAt) - getTimestampSeconds(a.createdAt));
        setTransactions(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, txPath)
    );

    return () => {
      unsubCust();
      unsubTx();
    };
  }, [authReady, user, emailVerified, activeHalkhataId]);

  // Merge local promiseDate & siteName fallbacks onto customers so fields work immediately
  const customersWithDates = useMemo(() => {
    return customers.map((c) => {
      const localDate = localPromiseDates[c.id];
      const localSite = localSiteNames[c.id];
      const mergedPromise = !c.promiseDate && localDate ? localDate : c.promiseDate;
      const mergedSite = !c.siteName && localSite ? localSite : c.siteName;
      if (mergedPromise !== c.promiseDate || mergedSite !== c.siteName) {
        return {
          ...c,
          ...(mergedPromise ? { promiseDate: mergedPromise } : {}),
          ...(mergedSite ? { siteName: mergedSite } : {}),
        };
      }
      return c;
    });
  }, [customers, localPromiseDates, localSiteNames]);

  const dueReminders = useMemo(() => {
    return customersWithDates
      .filter((c) => {
        const st = getPromiseDateStatus(c.promiseDate, getRemainingBalance(c));
        return st === 'overdue' || st === 'today';
      })
      .sort((a, b) => (a.promiseDate || '').localeCompare(b.promiseDate || ''));
  }, [customersWithDates]);

  const lowStockItems = useMemo(
    () => stockItems.filter((item) => item.quantity <= item.minThreshold),
    [stockItems]
  );

  const uniqueAreas = useMemo(() => {
    const set = new Set<string>();
    customersWithDates.forEach((c) => {
      if (c.address.trim()) set.add(c.address.trim());
    });
    return Array.from(set);
  }, [customersWithDates]);

  const uniqueSites = useMemo(() => {
    const set = new Set<string>();
    customersWithDates.forEach((c) => {
      if (c.siteName && c.siteName.trim()) set.add(c.siteName.trim());
    });
    return Array.from(set);
  }, [customersWithDates]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qEn = toEnDigits(q);

    const list = customersWithDates.filter((c) => {
      if (statusFilter === 'overdue') {
        const pst = getPromiseDateStatus(c.promiseDate, getRemainingBalance(c));
        if (pst !== 'overdue' && pst !== 'today') return false;
      } else if (statusFilter !== 'all' && getCustomerStatus(c) !== statusFilter) {
        return false;
      }
      if (areaFilter !== 'all' && c.address.trim() !== areaFilter) return false;
      if (siteFilter !== 'all' && (c.siteName ?? '').trim() !== siteFilter) return false;
      if (q) {
        const matches =
          c.name.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q) ||
          (c.siteName ?? '').toLowerCase().includes(q) ||
          c.notes.toLowerCase().includes(q) ||
          toEnDigits(c.pageNo).toLowerCase().includes(qEn) ||
          toEnDigits(c.mobile).toLowerCase().includes(qEn) ||
          String(c.serialNo).includes(qEn);
        if (!matches) return false;
      }
      return true;
    });

    if (sortBy === 'due_desc') {
      return [...list].sort((a, b) => getRemainingBalance(b) - getRemainingBalance(a));
    }
    if (sortBy === 'due_asc') {
      return [...list].sort((a, b) => getRemainingBalance(a) - getRemainingBalance(b));
    }
    if (sortBy === 'name') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name, 'bn'));
    }
    return list;
  }, [customersWithDates, statusFilter, areaFilter, siteFilter, searchQuery, sortBy]);

  // Automatic daily local device backup vault (IndexedDB) alongside Firebase
  useEffect(() => {
    if (!authReady || !user || !emailVerified || !shop || !activeHalkhata) return;
    const hasData =
      customersWithDates.length > 0 ||
      suppliers.length > 0 ||
      cashMemos.length > 0 ||
      expenses.length > 0;
    if (!hasData) return;

    const timer = window.setTimeout(() => {
      const todayIso = getTodayIsoDate();
      const payloadJson = JSON.stringify({
        version: 4,
        exportedAt: new Date().toISOString(),
        shopName: shop.shopName,
        halkhataTitle: activeHalkhata.title,
        halkhataDateLabel: activeHalkhata.dateLabel,
        customers: customersWithDates,
        transactions,
        expenses,
        suppliers,
        supplierTransactions,
        cashMemos,
        stockItems,
        orders,
        quotations,
        staffMembers,
        staffLogs,
        stockCosts,
        stockSellRates,
        materialUnits,
        creditLimits,
        paymentAccounts,
      });
      void saveAutoBackupSnapshot(
        user.uid,
        {
          id: `auto_${todayIso}`,
          isoDate: todayIso,
          timestamp: Date.now(),
          label: `দৈনিক অটো ব্যাকআপ (${getTodayDateLabel(shop.numeralFormat)})`,
          customerCount: customersWithDates.length,
          transactionCount: transactions.length,
          supplierCount: suppliers.length,
          memoCount: cashMemos.length,
          payloadJson,
        },
        { replaceToday: true }
      ).then(setAutoBackups);
    }, 3500);

    return () => window.clearTimeout(timer);
  }, [
    authReady,
    user,
    emailVerified,
    shop,
    activeHalkhata,
    customersWithDates,
    transactions,
    expenses,
    suppliers,
    supplierTransactions,
    cashMemos,
    stockItems,
    orders,
    quotations,
    staffMembers,
    staffLogs,
    stockCosts,
    stockSellRates,
    materialUnits,
    creditLimits,
    paymentAccounts,
  ]);

  const kpi = useMemo(() => {
    const totals = customersWithDates.reduce(
      (acc, c) => {
        acc.totalDue += c.totalDue;
        acc.cashPaid += c.cashPaid;
        acc.bankPaid += c.bankPaid;
        acc.remaining += getRemainingBalance(c);
        const st = getCustomerStatus(c);
        if (st === 'paid') acc.paidCount += 1;
        else if (st === 'partial') acc.partialCount += 1;
        else acc.unpaidCount += 1;
        return acc;
      },
      {
        totalDue: 0,
        cashPaid: 0,
        bankPaid: 0,
        remaining: 0,
        paidCount: 0,
        partialCount: 0,
        unpaidCount: 0,
      }
    );
    const totalCollected = totals.cashPaid + totals.bankPaid;
    const collectionPct =
      totals.totalDue > 0 ? Math.min(100, Math.round((totalCollected / totals.totalDue) * 100)) : 0;
    return { ...totals, totalCollected, collectionPct };
  }, [customersWithDates]);

  const todayCollected = useMemo(() => {
    return transactions.reduce((sum, tx) => {
      if ((tx.type === 'cash' || tx.type === 'bank') && isTodayDateStr(tx.dateStr)) {
        return sum + tx.amount;
      }
      return sum;
    }, 0);
  }, [transactions]);

  const nextSerialNo = useMemo(() => {
    if (customersWithDates.length === 0) return 1;
    return Math.max(...customersWithDates.map((c) => c.serialNo)) + 1;
  }, [customersWithDates]);

  if (!authReady) {
    return (
      <div className="min-h-screen relative flex items-center justify-center p-6">
        <div className="glass-backdrop" aria-hidden="true" />
        <div className="relative z-10 glass-card rounded-3xl px-6 py-4 text-sm font-semibold text-slate-800">
          লোড হচ্ছে...
        </div>
      </div>
    );
  }

  if (!user || !emailVerified) {
    return (
      <AuthGate
        pendingVerificationUser={user && !emailVerified ? user : null}
        onCheckVerification={async () => {
          if (!auth.currentUser) return false;
          await auth.currentUser.reload();
          await auth.currentUser.getIdToken(true);
          const verified = Boolean(auth.currentUser.emailVerified);
          setEmailVerified(verified);
          return verified;
        }}
      />
    );
  }

  if (needsOnboarding && !shop) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen relative flex items-center justify-center p-6">
            <div className="glass-backdrop" aria-hidden="true" />
            <p className="relative z-10 text-sm font-semibold text-slate-700">লোড হচ্ছে...</p>
          </div>
        }
      >
        <ShopOnboarding
          userEmail={user.email ?? ''}
          onCreateShop={async (data) => {
            const uid = user.uid;
            const halkhataId = 'halkhata_1';
            try {
              await setDoc(doc(db, 'shops', uid), {
                ownerId: uid,
                shopName: data.shopName,
                shopAddress: data.shopAddress,
                shopPhone: data.shopPhone,
                activeHalkhataId: halkhataId,
                numeralFormat: 'bn',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              await setDoc(doc(db, 'shops', uid, 'halkhatas', halkhataId), {
                ownerId: uid,
                title: data.halkhataTitle,
                dateLabel: data.dateLabel,
                status: 'active',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              setNeedsOnboarding(false);
            } catch (err) {
              handleFirestoreError(err, OperationType.WRITE, `shops/${uid}`);
            }
          }}
        />
      </Suspense>
    );
  }

  if (!shop || bootstrapping || !activeHalkhata) {
    return (
      <div className="min-h-screen relative flex items-center justify-center p-6">
        <div className="glass-backdrop" aria-hidden="true" />
        <div className="relative z-10 glass-panel rounded-3xl p-7 text-center space-y-2 max-w-sm w-full">
          <img
            src="./halkhata-icon-192.png"
            alt="হালখাতা"
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-2xl mx-auto ring-2 ring-rose-200 shadow-md mb-2"
          />
          <p className="font-display-bn text-lg font-bold text-slate-900">
            দোকানের হালখাতা প্রস্তুত হচ্ছে...
          </p>
          <p className="text-xs text-slate-500">
            আপনার দোকানের হিসাব লোড করা হচ্ছে।
          </p>
        </div>
      </div>
    );
  }

  const fmt = shop.numeralFormat;
  const isClosed = activeHalkhata.status === 'closed';
  const isOwnerAccount = isOwnerEmail(user.email);

  // --- Helper: Soft-Delete Archive to Trash ---
  const pushToTrash = async (item: Omit<TrashItem, 'id' | 'ownerId' | 'deletedAt'>) => {
    const trashId = createClientId('trash');
    const newItem: TrashItem = {
      id: trashId,
      ownerId: user.uid,
      ...item,
      deletedAt: Math.floor(Date.now() / 1000),
    };
    try {
      await setDoc(doc(db, 'shops', user.uid, 'trash', trashId), {
        ownerId: user.uid,
        itemType: item.itemType,
        halkhataId: (item.halkhataId || '').slice(0, 128),
        title: (item.title || 'হিসাব').trim().slice(0, 140) || 'হিসাব',
        subtitle: (item.subtitle || '').slice(0, 240),
        amount: Math.max(0, Math.min(1000000000, Number(item.amount) || 0)),
        payload: item.payload,
        deletedAt: serverTimestamp(),
      });
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const next = [newItem, ...trashItems].slice(0, 80);
        setTrashItems(next);
        saveLocalList(user.uid, 'trash', next);
      }
    }
  };

  // --- Helper: Warehouse Stock Auto-Adjust ---
  const handleUpsertStockItem = async (payload: {
    id?: string;
    materialId: string;
    label: string;
    unit: string;
    quantity: number;
    minThreshold: number;
  }) => {
    const existing = payload.id
      ? stockItems.find((s) => s.id === payload.id)
      : stockItems.find(
          (s) => s.materialId === payload.materialId || s.label === payload.label
        );
    const id = existing?.id ?? createClientId('stk');
    const record: StockItem = {
      id,
      ownerId: user.uid,
      materialId: (payload.materialId || payload.label || 'item').trim().slice(0, 40) || 'item',
      label: (payload.label || payload.materialId || 'মালামাল').trim().slice(0, 60) || 'মালামাল',
      unit: (payload.unit || 'পিস').trim().slice(0, 20) || 'পিস',
      quantity: Math.max(0, Math.min(1000000000, Number(payload.quantity) || 0)),
      minThreshold: Math.max(0, Math.min(1000000000, Number(payload.minThreshold) || 0)),
    };
    try {
      const stockRef = doc(db, 'shops', user.uid, 'stockItems', id);
      if (existing) {
        await updateDoc(stockRef, {
          label: record.label,
          unit: record.unit,
          quantity: record.quantity,
          minThreshold: record.minThreshold,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(stockRef, {
          ownerId: user.uid,
          materialId: record.materialId,
          label: record.label,
          unit: record.unit,
          quantity: record.quantity,
          minThreshold: record.minThreshold,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const next = existing
          ? stockItems.map((s) => (s.id === id ? record : s))
          : [...stockItems, record].sort((a, b) => a.label.localeCompare(b.label, 'bn'));
        setStockItems(next);
        saveLocalList(user.uid, 'stockItems', next);
      } else {
        throw err;
      }
    }
  };

  const handleAdjustStock = async (item: StockItem, delta: number) => {
    const nextQty = Math.max(0, Math.round((item.quantity + delta) * 100) / 100);
    await handleUpsertStockItem({
      id: item.id,
      materialId: item.materialId,
      label: item.label,
      unit: item.unit,
      quantity: nextQty,
      minThreshold: item.minThreshold,
    });
  };

  const handleDeleteStockItem = async (item: StockItem) => {
    try {
      await deleteDoc(doc(db, 'shops', user.uid, 'stockItems', item.id));
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const next = stockItems.filter((s) => s.id !== item.id);
        setStockItems(next);
        saveLocalList(user.uid, 'stockItems', next);
      }
    }
  };

  const handleInitDefaultStock = async () => {
    const defaults = CONSTRUCTION_MATERIALS.filter((m) => m.id !== 'অন্যান্য').map((m) => ({
      materialId: m.id,
      label: m.label,
      unit: m.defaultUnit,
      quantity: 0,
      minThreshold: m.id === 'সিমেন্ট' ? 50 : m.id === 'রড' ? 200 : 10,
    }));
    for (const def of defaults) {
      await handleUpsertStockItem(def);
    }
  };

  const saveCloudSettingMap = async (key: string, data: Record<string, unknown>) => {
    try {
      await setDoc(doc(db, 'shops', user.uid, 'settings', key), {
        ownerId: user.uid,
        data: stripUndefined(data),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (!isPermissionDeniedError(err)) {
        notifyCloudSyncIssue('সেটিংস');
      }
    }
  };

  const markUnSyncedTxIds = (ids: string[]) => {
    if (ids.length === 0) return;
    setUnSyncedTxIds((prev) => {
      const next: Record<string, true> = { ...prev };
      ids.forEach((id) => {
        if (id) next[id] = true;
      });
      const keys = Object.keys(next);
      if (keys.length > 800) {
        keys.slice(0, keys.length - 800).forEach((k) => {
          delete next[k];
        });
      }
      saveLocalMap(user.uid, 'stockSyncHistory', next);
      void saveCloudSettingMap('stockSyncHistory', next);
      return next;
    });
  };

  const clearUnSyncedTxId = (id: string) => {
    if (!id) return;
    setUnSyncedTxIds((prev) => {
      if (!prev[id]) return prev;
      const next: Record<string, true> = { ...prev };
      delete next[id];
      saveLocalMap(user.uid, 'stockSyncHistory', next);
      void saveCloudSettingMap('stockSyncHistory', next);
      return next;
    });
  };

  const handleUpdateStockSyncPrefs = (updates: Partial<StockSyncPrefs>) => {
    setStockSyncPrefs((prev) => {
      const next: StockSyncPrefs = { ...prev, ...updates };
      saveLocalMap(user.uid, 'stockPreferences', { ...next });
      void saveCloudSettingMap('stockPreferences', { ...next });
      return next;
    });
  };

  const handleAddStockManualNote = (entry: Omit<StockManualNote, 'id' | 'createdAt'>) => {
    const newEntry: StockManualNote = {
      ...entry,
      id: createClientId('stknote'),
      createdAt: Math.floor(Date.now() / 1000),
    };
    setStockManualNotes((prev) => {
      const next = [newEntry, ...prev].slice(0, 300);
      saveLocalList(user.uid, 'stockManualNotes', next);
      void saveCloudSettingMap('stockManualNotes', { items: next });
      return next;
    });
  };

  const handleUpdateStockManualNote = (updated: StockManualNote) => {
    setStockManualNotes((prev) => {
      const next = prev.map((item) => (item.id === updated.id ? updated : item));
      saveLocalList(user.uid, 'stockManualNotes', next);
      void saveCloudSettingMap('stockManualNotes', { items: next });
      return next;
    });
  };

  const handleDeleteStockManualNote = (noteId: string) => {
    setStockManualNotes((prev) => {
      const next = prev.filter((item) => item.id !== noteId);
      saveLocalList(user.uid, 'stockManualNotes', next);
      void saveCloudSettingMap('stockManualNotes', { items: next });
      return next;
    });
  };

  const applyStockDeltasBatch = async (
    entries: Array<{
      materialName?: string;
      qtyStr?: string;
      direction: 1 | -1;
      stockItemId?: string;
    }>
  ) => {
    if (entries.length === 0 || stockItems.length === 0) return;
    const netById = new Map<string, { item: StockItem; delta: number }>();
    for (const entry of entries) {
      if (!entry.qtyStr || isExtraChargeMaterial(entry.materialName)) continue;
      const num = Number(toEnDigits(entry.qtyStr).replace(/[^\d.]/g, ''));
      if (!Number.isFinite(num) || num <= 0) continue;
      const matched = findMatchingStockItem(stockItems, entry.materialName, entry.stockItemId);
      if (!matched) continue;
      const existing = netById.get(matched.id);
      if (existing) {
        existing.delta += entry.direction * num;
      } else {
        netById.set(matched.id, { item: matched, delta: entry.direction * num });
      }
    }
    const updates = Array.from(netById.values()).filter((u) => Math.abs(u.delta) > 1e-6);
    if (updates.length === 0) return;

    const batch = writeBatch(db);
    const updatedMap = new Map<string, StockItem>();
    for (const { item, delta } of updates) {
      const nextQty = Math.max(0, Math.min(1000000000, Math.round((item.quantity + delta) * 100) / 100));
      updatedMap.set(item.id, { ...item, quantity: nextQty });
      batch.update(doc(db, 'shops', user.uid, 'stockItems', item.id), {
        quantity: nextQty,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const next = stockItems.map((s) => updatedMap.get(s.id) ?? s);
        setStockItems(next);
        saveLocalList(user.uid, 'stockItems', next);
      } else {
        throw err;
      }
    }
  };

  const applyStockDeltaByMaterial = async (
    materialName: string | undefined,
    qtyStr: string | undefined,
    direction: 1 | -1,
    stockItemId?: string
  ) => {
    await applyStockDeltasBatch([{ materialName, qtyStr, direction, stockItemId }]);
  };

  // --- Customer CRUD + Promise Date + Site Name ---
  const saveLocalPromiseDate = (customerId: string, promiseDate: string) => {
    const nextMap = { ...localPromiseDates };
    if (promiseDate) nextMap[customerId] = promiseDate;
    else delete nextMap[customerId];
    setLocalPromiseDates(nextMap);
    saveLocalMap(user.uid, 'promiseDates', nextMap);
    void saveCloudSettingMap('promiseDates', nextMap);
  };

  const saveLocalSiteName = (customerId: string, siteName: string) => {
    const nextMap = { ...localSiteNames };
    if (siteName) nextMap[customerId] = siteName;
    else delete nextMap[customerId];
    setLocalSiteNames(nextMap);
    saveLocalMap(user.uid, 'siteNames', nextMap);
    void saveCloudSettingMap('siteNames', nextMap);
  };

  const handleUpdatePromiseDate = async (customer: Customer, promiseDate: string) => {
    const clean = promiseDate.trim().slice(0, 20);
    saveLocalPromiseDate(customer.id, clean);
    try {
      await updateDoc(
        doc(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'customers', customer.id),
        {
          promiseDate: clean,
          updatedAt: serverTimestamp(),
        }
      );
    } catch (err) {
      if (!isPermissionDeniedError(err)) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `shops/${user.uid}/halkhatas/${activeHalkhata.id}/customers/${customer.id}`
        );
      }
    }
  };

  const handleSaveCustomer = async (data: {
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
    promiseDate?: string;
  }) => {
    const path = `shops/${user.uid}/halkhatas/${activeHalkhata.id}/customers`;
    const { promiseDate, siteName, ...baseData } = data;
    const cleanPromise = (promiseDate ?? '').trim().slice(0, 20);
    const cleanSite = (siteName ?? '').trim().slice(0, 80);
    baseData.serialNo = Math.max(1, Math.min(1000000, Math.round(Number(baseData.serialNo) || 1)));
    baseData.pageNo = (baseData.pageNo ?? '').trim().slice(0, 30);
    baseData.name = (baseData.name ?? '').trim().slice(0, 120) || 'কাস্টমার';
    baseData.address = (baseData.address ?? '').trim().slice(0, 120);
    baseData.mobile = (baseData.mobile ?? '').trim().slice(0, 30);
    baseData.totalDue = Math.max(0, Math.min(1000000000, Number(baseData.totalDue) || 0));
    baseData.cashPaid = Math.max(0, Math.min(1000000000, Number(baseData.cashPaid) || 0));
    baseData.bankPaid = Math.max(0, Math.min(1000000000, Number(baseData.bankPaid) || 0));
    baseData.notes = (baseData.notes ?? '').trim().slice(0, 500);

    try {
      if (editingCustomer) {
        const custRef = doc(
          db,
          'shops',
          user.uid,
          'halkhatas',
          activeHalkhata.id,
          'customers',
          editingCustomer.id
        );
        saveLocalPromiseDate(editingCustomer.id, cleanPromise);
        saveLocalSiteName(editingCustomer.id, cleanSite);
        try {
          await updateDoc(custRef, {
            ...baseData,
            promiseDate: cleanPromise,
            siteName: cleanSite,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          if (isPermissionDeniedError(err)) {
            await updateDoc(custRef, {
              ...baseData,
              updatedAt: serverTimestamp(),
            });
          } else {
            throw err;
          }
        }
        toast.success('কাস্টমারের তথ্য আপডেট হয়েছে।');
      } else {
        const newRef = doc(
          collection(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'customers')
        );
        if (cleanPromise) saveLocalPromiseDate(newRef.id, cleanPromise);
        if (cleanSite) saveLocalSiteName(newRef.id, cleanSite);
        try {
          await setDoc(newRef, {
            ownerId: user.uid,
            ...baseData,
            ...(cleanPromise ? { promiseDate: cleanPromise } : {}),
            ...(cleanSite ? { siteName: cleanSite } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          if (isPermissionDeniedError(err)) {
            await setDoc(newRef, {
              ownerId: user.uid,
              ...baseData,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            throw err;
          }
        }
        toast.success('নতুন কাস্টমার যোগ হয়েছে।');
      }
    } catch (err) {
      handleFirestoreError(err, editingCustomer ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const handleDeleteCustomer = async () => {
    if (!deletingCustomer) return;
    const target = deletingCustomer;
    const targetId = target.id;
    const path = `shops/${user.uid}/halkhatas/${activeHalkhata.id}/customers/${targetId}`;
    try {
      const orphanTxs = transactions.filter((t) => t.customerId === targetId);
      await pushToTrash({
        itemType: 'customer',
        halkhataId: activeHalkhata.id,
        title: target.name,
        subtitle: target.address || target.mobile || `নং ${target.serialNo}`,
        amount: getRemainingBalance(target),
        payload: {
          originalId: target.id,
          customer: {
            serialNo: target.serialNo,
            pageNo: target.pageNo,
            name: target.name,
            address: target.address,
            mobile: target.mobile,
            siteName: target.siteName ?? '',
            totalDue: target.totalDue,
            cashPaid: target.cashPaid,
            bankPaid: target.bankPaid,
            notes: target.notes,
            promiseDate: target.promiseDate ?? '',
          },
          transactions: orphanTxs.map((t) => ({
            type: t.type,
            amount: t.amount,
            dateStr: t.dateStr,
            note: t.note,
            material: t.material ?? '',
            quantity: t.quantity ?? '',
            unit: t.unit ?? '',
            unitPrice: t.unitPrice ?? 0,
            stockItemId: t.stockItemId ?? '',
            siteName: t.siteName ?? '',
          })),
        },
      });

      const CHUNK_SIZE = 450;
      for (let i = 0; i < orphanTxs.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        orphanTxs.slice(i, i + CHUNK_SIZE).forEach((tx) => {
          batch.delete(
            doc(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'transactions', tx.id)
          );
        });
        if (i + CHUNK_SIZE >= orphanTxs.length) {
          batch.delete(
            doc(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'customers', targetId)
          );
        }
        await batch.commit();
      }
      if (orphanTxs.length === 0) {
        const batch = writeBatch(db);
        batch.delete(
          doc(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'customers', targetId)
        );
        await batch.commit();
      }
      setDeletingCustomer(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const applyTxEffect = (
    totals: { totalDue: number; cashPaid: number; bankPaid: number },
    txType: TransactionType,
    amount: number,
    sign: 1 | -1
  ) => {
    const delta = amount * sign;
    if (txType === 'cash') {
      totals.cashPaid = Math.max(0, totals.cashPaid + delta);
    } else if (txType === 'bank') {
      totals.bankPaid = Math.max(0, totals.bankPaid + delta);
    } else if (txType === 'due_added') {
      totals.totalDue = Math.max(0, totals.totalDue + delta);
    } else {
      // 'return' or 'discount' reduces totalDue when applied (+1), and increases totalDue when reversed (-1)
      totals.totalDue = Math.max(0, totals.totalDue - delta);
    }
  };

  const handlePaymentSubmit = async ({
    customer,
    type,
    amount,
    dateStr,
    note,
    material,
    quantity,
    unit,
    unitPrice,
    stockItemId,
    siteName,
    skipStockDeduct,
  }: TransactionSubmitPayload) => {
    const path = `shops/${user.uid}/halkhatas/${activeHalkhata.id}`;
    try {
      const batch = writeBatch(db);
      const custRef = doc(
        db,
        'shops',
        user.uid,
        'halkhatas',
        activeHalkhata.id,
        'customers',
        customer.id
      );

      const totals = {
        totalDue: customer.totalDue,
        cashPaid: customer.cashPaid,
        bankPaid: customer.bankPaid,
      };
      applyTxEffect(totals, type, amount, 1);

      const updateFields: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (totals.cashPaid !== customer.cashPaid) updateFields.cashPaid = totals.cashPaid;
      if (totals.bankPaid !== customer.bankPaid) updateFields.bankPaid = totals.bankPaid;
      if (totals.totalDue !== customer.totalDue) updateFields.totalDue = totals.totalDue;

      const settledNow =
        Math.max(0, Math.round(totals.totalDue - totals.cashPaid - totals.bankPaid)) === 0;
      if (settledNow && customer.promiseDate) {
        updateFields.promiseDate = '';
      }
      batch.update(custRef, updateFields);

      const txRef = doc(
        collection(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'transactions')
      );
      const txPayload: Record<string, unknown> = {
        ownerId: user.uid,
        customerId: customer.id,
        customerName: customer.name.slice(0, 120),
        type,
        amount,
        dateStr: dateStr.slice(0, 40),
        note: note.slice(0, 500),
        createdAt: serverTimestamp(),
      };
      if (material && material.trim()) txPayload.material = material.trim().slice(0, 40);
      if (quantity && quantity.trim()) txPayload.quantity = quantity.trim().slice(0, 30);
      if (unit && unit.trim()) txPayload.unit = unit.trim().slice(0, 20);
      if (typeof unitPrice === 'number' && Number.isFinite(unitPrice) && unitPrice > 0) {
        txPayload.unitPrice = unitPrice;
      }
      if (stockItemId && stockItemId.trim()) txPayload.stockItemId = stockItemId.trim().slice(0, 128);
      const resolvedSite = (siteName ?? customer.siteName ?? '').trim();
      if (resolvedSite) txPayload.siteName = resolvedSite.slice(0, 80);
      batch.set(txRef, txPayload);

      try {
        await batch.commit();
      } catch (commitErr) {
        if (isPermissionDeniedError(commitErr)) {
          const legacyBatch = writeBatch(db);
          legacyBatch.update(custRef, updateFields);
          const legacyTxPayload: Record<string, unknown> = {
            ...txPayload,
            note: note.slice(0, 200),
          };
          delete legacyTxPayload.stockItemId;
          delete legacyTxPayload.siteName;
          legacyBatch.set(txRef, legacyTxPayload);
          await legacyBatch.commit();
        } else {
          throw commitErr;
        }
      }

      if (settledNow && localPromiseDates[customer.id]) {
        saveLocalPromiseDate(customer.id, '');
      }

      const shouldSkipStock =
        skipStockDeduct !== undefined ? skipStockDeduct : !stockSyncPrefs.autoDeductOnSale;
      if ((material || stockItemId) && quantity) {
        if (!shouldSkipStock) {
          if (type === 'due_added') {
            await applyStockDeltaByMaterial(material, quantity, -1, stockItemId);
          } else if (type === 'return') {
            await applyStockDeltaByMaterial(material, quantity, 1, stockItemId);
          }
        } else if (type === 'due_added' || type === 'return') {
          markUnSyncedTxIds([txRef.id]);
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const handleBatchTransactionsSubmit = async (payloads: TransactionSubmitPayload[]) => {
    if (payloads.length === 0) return;
    if (payloads.length === 1) {
      await handlePaymentSubmit(payloads[0]);
      return;
    }

    const firstCustomer = payloads[0].customer;
    const path = `shops/${user.uid}/halkhatas/${activeHalkhata.id}`;
    try {
      const batch = writeBatch(db);
      const custRef = doc(
        db,
        'shops',
        user.uid,
        'halkhatas',
        activeHalkhata.id,
        'customers',
        firstCustomer.id
      );

      const totals = {
        totalDue: firstCustomer.totalDue,
        cashPaid: firstCustomer.cashPaid,
        bankPaid: firstCustomer.bankPaid,
      };

      const createdTxItems: Array<{
        id: string;
        ref: ReturnType<typeof doc>;
        payload: Record<string, unknown>;
        item: TransactionSubmitPayload;
      }> = [];
      for (const item of payloads) {
        applyTxEffect(totals, item.type, item.amount, 1);

        const txRef = doc(
          collection(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'transactions')
        );
        const txPayload: Record<string, unknown> = {
          ownerId: user.uid,
          customerId: firstCustomer.id,
          customerName: firstCustomer.name.slice(0, 120),
          type: item.type,
          amount: item.amount,
          dateStr: item.dateStr.slice(0, 40),
          note: item.note.slice(0, 500),
          createdAt: serverTimestamp(),
        };
        if (item.material && item.material.trim()) txPayload.material = item.material.trim().slice(0, 40);
        if (item.quantity && item.quantity.trim()) txPayload.quantity = item.quantity.trim().slice(0, 30);
        if (item.unit && item.unit.trim()) txPayload.unit = item.unit.trim().slice(0, 20);
        if (typeof item.unitPrice === 'number' && Number.isFinite(item.unitPrice) && item.unitPrice > 0) {
          txPayload.unitPrice = item.unitPrice;
        }
        if (item.stockItemId && item.stockItemId.trim()) {
          txPayload.stockItemId = item.stockItemId.trim().slice(0, 128);
        }
        const resolvedSite = (item.siteName ?? firstCustomer.siteName ?? '').trim();
        if (resolvedSite) txPayload.siteName = resolvedSite.slice(0, 80);
        batch.set(txRef, txPayload);
        createdTxItems.push({ id: txRef.id, ref: txRef, payload: txPayload, item });
      }

      const updateFields: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (totals.cashPaid !== firstCustomer.cashPaid) updateFields.cashPaid = totals.cashPaid;
      if (totals.bankPaid !== firstCustomer.bankPaid) updateFields.bankPaid = totals.bankPaid;
      if (totals.totalDue !== firstCustomer.totalDue) updateFields.totalDue = totals.totalDue;

      const settledNow =
        Math.max(0, Math.round(totals.totalDue - totals.cashPaid - totals.bankPaid)) === 0;
      if (settledNow && firstCustomer.promiseDate) {
        updateFields.promiseDate = '';
      }

      batch.update(custRef, updateFields);
      try {
        await batch.commit();
      } catch (commitErr) {
        if (isPermissionDeniedError(commitErr)) {
          const legacyBatch = writeBatch(db);
          for (const entry of createdTxItems) {
            const legacyPayload: Record<string, unknown> = {
              ...entry.payload,
              note: String(entry.payload.note ?? '').slice(0, 200),
            };
            delete legacyPayload.stockItemId;
            delete legacyPayload.siteName;
            legacyBatch.set(entry.ref, legacyPayload);
          }
          legacyBatch.update(custRef, updateFields);
          await legacyBatch.commit();
        } else {
          throw commitErr;
        }
      }

      if (settledNow && localPromiseDates[firstCustomer.id]) {
        saveLocalPromiseDate(firstCustomer.id, '');
      }

      const unsyncedBatchIds: string[] = [];
      const stockDeltaQueue: Array<{
        materialName?: string;
        qtyStr?: string;
        direction: 1 | -1;
        stockItemId?: string;
      }> = [];
      for (const { id: txId, item } of createdTxItems) {
        const shouldSkipStock =
          item.skipStockDeduct !== undefined
            ? item.skipStockDeduct
            : !stockSyncPrefs.autoDeductOnSale;
        if ((item.material || item.stockItemId) && item.quantity) {
          if (!shouldSkipStock) {
            if (item.type === 'due_added') {
              stockDeltaQueue.push({
                materialName: item.material,
                qtyStr: item.quantity,
                direction: -1,
                stockItemId: item.stockItemId,
              });
            } else if (item.type === 'return') {
              stockDeltaQueue.push({
                materialName: item.material,
                qtyStr: item.quantity,
                direction: 1,
                stockItemId: item.stockItemId,
              });
            }
          } else if (item.type === 'due_added' || item.type === 'return') {
            unsyncedBatchIds.push(txId);
          }
        }
      }
      if (stockDeltaQueue.length > 0) {
        await applyStockDeltasBatch(stockDeltaQueue);
      }
      if (unsyncedBatchIds.length > 0) {
        markUnSyncedTxIds(unsyncedBatchIds);
      }
      toast.success(`${formatNumberText(payloads.length, fmt)}টি লেনদেন সংরক্ষণ হয়েছে`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const handleDeleteTransaction = async (tx: Transaction, customer: Customer) => {
    const path = `shops/${user.uid}/halkhatas/${activeHalkhata.id}/transactions/${tx.id}`;
    const typeLabel =
      tx.type === 'cash'
        ? 'নগদ জমা'
        : tx.type === 'bank'
        ? 'ব্যাংক জমা'
        : tx.type === 'return'
        ? 'মাল ফেরত'
        : tx.type === 'discount'
        ? 'ছাড় / মওকুফ'
        : 'বাকি যোগ';
    try {
      await pushToTrash({
        itemType: 'transaction',
        halkhataId: activeHalkhata.id,
        title: `${customer.name} (${typeLabel})`,
        subtitle: `${tx.dateStr}${tx.note ? ` · ${tx.note}` : ''}`,
        amount: tx.amount,
        payload: {
          customerId: customer.id,
          customerName: customer.name,
          type: tx.type,
          amount: tx.amount,
          dateStr: tx.dateStr,
          note: tx.note,
          material: tx.material ?? '',
          quantity: tx.quantity ?? '',
          unit: tx.unit ?? '',
          unitPrice: tx.unitPrice ?? 0,
          stockItemId: tx.stockItemId ?? '',
          siteName: tx.siteName ?? '',
        },
      });

      const batch = writeBatch(db);
      const custRef = doc(
        db,
        'shops',
        user.uid,
        'halkhatas',
        activeHalkhata.id,
        'customers',
        customer.id
      );
      const totals = {
        totalDue: customer.totalDue,
        cashPaid: customer.cashPaid,
        bankPaid: customer.bankPaid,
      };
      applyTxEffect(totals, tx.type, tx.amount, -1);

      const updateFields: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (totals.cashPaid !== customer.cashPaid) updateFields.cashPaid = totals.cashPaid;
      if (totals.bankPaid !== customer.bankPaid) updateFields.bankPaid = totals.bankPaid;
      if (totals.totalDue !== customer.totalDue) updateFields.totalDue = totals.totalDue;

      batch.update(custRef, updateFields);
      batch.delete(
        doc(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'transactions', tx.id)
      );
      await batch.commit();

      if (!unSyncedTxIds[tx.id] && (tx.material || tx.stockItemId) && tx.quantity) {
        if (tx.type === 'due_added') {
          await applyStockDeltaByMaterial(tx.material, tx.quantity, 1, tx.stockItemId);
        } else if (tx.type === 'return') {
          await applyStockDeltaByMaterial(tx.material, tx.quantity, -1, tx.stockItemId);
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleEditTransaction = async (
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
  ) => {
    const path = `shops/${user.uid}/halkhatas/${activeHalkhata.id}/transactions/${oldTx.id}`;
    try {
      const totals = {
        totalDue: customer.totalDue,
        cashPaid: customer.cashPaid,
        bankPaid: customer.bankPaid,
      };
      applyTxEffect(totals, oldTx.type, oldTx.amount, -1);
      applyTxEffect(totals, updates.type, updates.amount, 1);

      const batch = writeBatch(db);
      const custRef = doc(
        db,
        'shops',
        user.uid,
        'halkhatas',
        activeHalkhata.id,
        'customers',
        customer.id
      );
      const custUpdate: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (totals.totalDue !== customer.totalDue) custUpdate.totalDue = totals.totalDue;
      if (totals.cashPaid !== customer.cashPaid) custUpdate.cashPaid = totals.cashPaid;
      if (totals.bankPaid !== customer.bankPaid) custUpdate.bankPaid = totals.bankPaid;
      const settledNow =
        Math.max(0, Math.round(totals.totalDue - totals.cashPaid - totals.bankPaid)) === 0;
      if (settledNow && customer.promiseDate) {
        custUpdate.promiseDate = '';
      }
      batch.update(custRef, custUpdate);

      const txRef = doc(
        db,
        'shops',
        user.uid,
        'halkhatas',
        activeHalkhata.id,
        'transactions',
        oldTx.id
      );
      const txUpdate: Record<string, unknown> = {
        type: updates.type,
        amount: updates.amount,
        dateStr: updates.dateStr.trim().slice(0, 40) || getTodayDateLabel(fmt),
        note: updates.note.slice(0, 500),
        updatedAt: serverTimestamp(),
      };
      txUpdate.material =
        updates.material && updates.material.trim()
          ? updates.material.trim().slice(0, 40)
          : deleteField();
      txUpdate.quantity =
        updates.quantity && updates.quantity.trim()
          ? updates.quantity.trim().slice(0, 30)
          : deleteField();
      txUpdate.unit =
        updates.unit && updates.unit.trim() ? updates.unit.trim().slice(0, 20) : deleteField();
      txUpdate.unitPrice =
        typeof updates.unitPrice === 'number' && Number.isFinite(updates.unitPrice) && updates.unitPrice > 0
          ? updates.unitPrice
          : deleteField();
      txUpdate.stockItemId =
        updates.stockItemId && updates.stockItemId.trim()
          ? updates.stockItemId.trim().slice(0, 128)
          : deleteField();
      txUpdate.siteName =
        updates.siteName && updates.siteName.trim()
          ? updates.siteName.trim().slice(0, 80)
          : deleteField();

      batch.update(txRef, txUpdate);
      try {
        await batch.commit();
      } catch (commitErr) {
        if (isPermissionDeniedError(commitErr)) {
          const legacyBatch = writeBatch(db);
          legacyBatch.update(custRef, custUpdate);
          const legacyTxUpdate: Record<string, unknown> = {
            ...txUpdate,
            note: updates.note.slice(0, 200),
          };
          delete legacyTxUpdate.stockItemId;
          delete legacyTxUpdate.siteName;
          legacyBatch.update(txRef, legacyTxUpdate);
          await legacyBatch.commit();
        } else {
          throw commitErr;
        }
      }

      if (settledNow && localPromiseDates[customer.id]) {
        saveLocalPromiseDate(customer.id, '');
      }

      // Reconcile net stock changes in a single atomic batch
      const stockQueue: Array<{
        materialName?: string;
        qtyStr?: string;
        direction: 1 | -1;
        stockItemId?: string;
      }> = [];
      const oldWasSynced = !unSyncedTxIds[oldTx.id];
      if (oldWasSynced && (oldTx.material || oldTx.stockItemId) && oldTx.quantity) {
        if (oldTx.type === 'due_added') {
          stockQueue.push({
            materialName: oldTx.material,
            qtyStr: oldTx.quantity,
            direction: 1,
            stockItemId: oldTx.stockItemId,
          });
        } else if (oldTx.type === 'return') {
          stockQueue.push({
            materialName: oldTx.material,
            qtyStr: oldTx.quantity,
            direction: -1,
            stockItemId: oldTx.stockItemId,
          });
        }
      }
      if ((oldWasSynced || stockSyncPrefs.autoDeductOnSale) && (updates.material || updates.stockItemId) && updates.quantity) {
        if (updates.type === 'due_added') {
          stockQueue.push({
            materialName: updates.material,
            qtyStr: updates.quantity,
            direction: -1,
            stockItemId: updates.stockItemId,
          });
          if (!oldWasSynced) clearUnSyncedTxId(oldTx.id);
        } else if (updates.type === 'return') {
          stockQueue.push({
            materialName: updates.material,
            qtyStr: updates.quantity,
            direction: 1,
            stockItemId: updates.stockItemId,
          });
          if (!oldWasSynced) clearUnSyncedTxId(oldTx.id);
        }
      }
      if (stockQueue.length > 0) {
        await applyStockDeltasBatch(stockQueue);
      }
      toast.success('লেনদেন আপডেট হয়েছে');
    } catch (err) {
      toast.error('লেনদেন আপডেট করা যায়নি। আবার চেষ্টা করুন।');
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  // --- Expenses Handlers ---
  const handleAddExpense = async (payload: {
    category: string;
    amount: number;
    dateStr: string;
    isoDate: string;
    note: string;
  }) => {
    const id = createClientId('exp');
    const record: Expense = {
      id,
      ownerId: user.uid,
      ...payload,
      createdAt: Math.floor(Date.now() / 1000),
    };
    try {
      await setDoc(doc(db, 'shops', user.uid, 'expenses', id), {
        ownerId: user.uid,
        category: payload.category.slice(0, 50),
        amount: payload.amount,
        dateStr: payload.dateStr.slice(0, 40),
        isoDate: payload.isoDate.slice(0, 20),
        note: payload.note.slice(0, 300),
        createdAt: serverTimestamp(),
      });
      toast.success('দোকানের খরচ যোগ হয়েছে।');
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const next = [record, ...expenses];
        setExpenses(next);
        saveLocalList(user.uid, 'expenses', next);
      } else {
        throw err;
      }
    }
  };

  const handleEditExpense = async (
    expense: Expense,
    updates: {
      category: string;
      amount: number;
      dateStr: string;
      isoDate: string;
      note: string;
    }
  ) => {
    const cleanCategory = updates.category.trim().slice(0, 50) || expense.category;
    const cleanDateStr = updates.dateStr.trim().slice(0, 40) || expense.dateStr;
    const cleanIsoDate = updates.isoDate.trim().slice(0, 20) || expense.isoDate;
    const cleanNote = updates.note.trim().slice(0, 300);
    const cleanAmount = Math.max(1, Math.round(updates.amount));

    try {
      await updateDoc(doc(db, 'shops', user.uid, 'expenses', expense.id), {
        category: cleanCategory,
        amount: cleanAmount,
        dateStr: cleanDateStr,
        isoDate: cleanIsoDate,
        note: cleanNote,
        updatedAt: serverTimestamp(),
      });
      toast.success('খরচের হিসাব আপডেট হয়েছে।');
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const next = expenses.map((item) =>
          item.id === expense.id
            ? {
                ...item,
                category: cleanCategory,
                amount: cleanAmount,
                dateStr: cleanDateStr,
                isoDate: cleanIsoDate,
                note: cleanNote,
              }
            : item
        );
        setExpenses(next);
        saveLocalList(user.uid, 'expenses', next);
        toast.success('খরচ ডিভাইসে আপডেট হয়েছে।');
      } else {
        toast.error('খরচ আপডেট করতে সমস্যা হয়েছে।');
        throw err;
      }
    }
  };

  const handleDeleteExpense = async (expense: Expense) => {
    await pushToTrash({
      itemType: 'expense',
      halkhataId: activeHalkhata.id,
      title: expense.category,
      subtitle: `${expense.dateStr}${expense.note ? ` · ${expense.note}` : ''}`,
      amount: expense.amount,
      payload: {
        category: expense.category,
        amount: expense.amount,
        dateStr: expense.dateStr,
        isoDate: expense.isoDate,
        note: expense.note,
      },
    });
    try {
      await deleteDoc(doc(db, 'shops', user.uid, 'expenses', expense.id));
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const next = expenses.filter((e) => e.id !== expense.id);
        setExpenses(next);
        saveLocalList(user.uid, 'expenses', next);
      }
    }
  };

  // --- Suppliers / Mohajon Handlers ---
  const handleAddSupplier = async (payload: {
    name: string;
    company: string;
    category: string;
    mobile: string;
    address: string;
    totalPayable: number;
    totalPaid: number;
    notes: string;
  }) => {
    const id = createClientId('sup');
    const cleanPayload = {
      name: (payload.name || '').trim().slice(0, 120) || 'মহাজন',
      company: (payload.company || '').trim().slice(0, 120),
      category: (payload.category || 'অন্যান্য মহাজন').trim().slice(0, 50),
      mobile: (payload.mobile || '').trim().slice(0, 30),
      address: (payload.address || '').trim().slice(0, 120),
      totalPayable: Math.max(0, Math.min(1000000000, Number(payload.totalPayable) || 0)),
      totalPaid: Math.max(0, Math.min(1000000000, Number(payload.totalPaid) || 0)),
      notes: (payload.notes || '').trim().slice(0, 300),
    };
    const record: Supplier = {
      id,
      ownerId: user.uid,
      ...cleanPayload,
      createdAt: Math.floor(Date.now() / 1000),
    };
    try {
      await setDoc(doc(db, 'shops', user.uid, 'suppliers', id), {
        ownerId: user.uid,
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      toast.success('নতুন মহাজন যোগ হয়েছে।');
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const next = [record, ...suppliers];
        setSuppliers(next);
        saveLocalList(user.uid, 'suppliers', next);
      } else {
        throw err;
      }
    }
  };

  const handleEditSupplier = async (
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
  ) => {
    const cleanUpdates = {
      name: (updates.name || supplier.name).trim().slice(0, 120) || 'মহাজন',
      company: (updates.company || '').trim().slice(0, 120),
      category: (updates.category || supplier.category || 'অন্যান্য মহাজন').trim().slice(0, 50),
      mobile: (updates.mobile || '').trim().slice(0, 30),
      address: (updates.address || '').trim().slice(0, 120),
      totalPayable: Math.max(0, Math.min(1000000000, Number(updates.totalPayable) || 0)),
      totalPaid: Math.max(0, Math.min(1000000000, Number(updates.totalPaid) || 0)),
      notes: (updates.notes || '').trim().slice(0, 300),
    };
    try {
      await updateDoc(doc(db, 'shops', user.uid, 'suppliers', supplier.id), {
        ...cleanUpdates,
        updatedAt: serverTimestamp(),
      });
      toast.success('মহাজনের তথ্য আপডেট হয়েছে।');
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const next = suppliers.map((s) => (s.id === supplier.id ? { ...s, ...cleanUpdates } : s));
        setSuppliers(next);
        saveLocalList(user.uid, 'suppliers', next);
      } else {
        throw err;
      }
    }
  };

  const handleDeleteSupplier = async (supplier: Supplier) => {
    const supTxs = supplierTransactions.filter((t) => t.supplierId === supplier.id);
    await pushToTrash({
      itemType: 'supplier',
      halkhataId: activeHalkhata.id,
      title: supplier.name,
      subtitle: supplier.company || supplier.category,
      amount: Math.max(0, supplier.totalPayable - supplier.totalPaid),
      payload: {
        supplier: {
          name: supplier.name,
          company: supplier.company,
          category: supplier.category,
          mobile: supplier.mobile,
          address: supplier.address,
          totalPayable: supplier.totalPayable,
          totalPaid: supplier.totalPaid,
          notes: supplier.notes,
        },
        transactions: supTxs.map((t) => ({
          type: t.type,
          amount: t.amount,
          dateStr: t.dateStr,
          note: t.note,
          material: t.material ?? '',
          quantity: t.quantity ?? '',
          unit: t.unit ?? '',
          stockItemId: t.stockItemId ?? '',
        })),
      },
    });
    try {
      const CHUNK = 400;
      for (let i = 0; i < supTxs.length; i += CHUNK) {
        const batch = writeBatch(db);
        supTxs.slice(i, i + CHUNK).forEach((t) => {
          batch.delete(doc(db, 'shops', user.uid, 'supplierTransactions', t.id));
        });
        if (i + CHUNK >= supTxs.length) {
          batch.delete(doc(db, 'shops', user.uid, 'suppliers', supplier.id));
        }
        await batch.commit();
      }
      if (supTxs.length === 0) {
        await deleteDoc(doc(db, 'shops', user.uid, 'suppliers', supplier.id));
      }
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const nextSups = suppliers.filter((s) => s.id !== supplier.id);
        const nextTxs = supplierTransactions.filter((t) => t.supplierId !== supplier.id);
        setSuppliers(nextSups);
        setSupplierTransactions(nextTxs);
        saveLocalList(user.uid, 'suppliers', nextSups);
        saveLocalList(user.uid, 'supplierTransactions', nextTxs);
      }
    }
  };

  const handleAddSupplierTransaction = async (payload: {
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
  }) => {
    const txId = createClientId('suptx');
    const nextPayable =
      payload.type === 'purchase'
        ? payload.supplier.totalPayable + payload.amount
        : payload.supplier.totalPayable;
    const nextPaid =
      payload.type !== 'purchase'
        ? payload.supplier.totalPaid + payload.amount
        : payload.supplier.totalPaid;

    const txRecord: SupplierTransaction = {
      id: txId,
      ownerId: user.uid,
      supplierId: payload.supplier.id,
      supplierName: payload.supplier.name,
      type: payload.type,
      amount: payload.amount,
      dateStr: payload.dateStr,
      note: payload.note,
      material: payload.material,
      quantity: payload.quantity,
      unit: payload.unit,
      stockItemId: payload.stockItemId,
      createdAt: Math.floor(Date.now() / 1000),
    };

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'shops', user.uid, 'suppliers', payload.supplier.id), {
        totalPayable: nextPayable,
        totalPaid: nextPaid,
        updatedAt: serverTimestamp(),
      });
      const txDoc: Record<string, unknown> = {
        ownerId: user.uid,
        supplierId: payload.supplier.id,
        supplierName: payload.supplier.name.slice(0, 120),
        type: payload.type,
        amount: payload.amount,
        dateStr: payload.dateStr.slice(0, 40),
        note: payload.note.slice(0, 200),
        createdAt: serverTimestamp(),
      };
      if (payload.material) txDoc.material = payload.material.slice(0, 40);
      if (payload.quantity) txDoc.quantity = payload.quantity.slice(0, 30);
      if (payload.unit) txDoc.unit = payload.unit.slice(0, 20);
      if (payload.stockItemId) txDoc.stockItemId = payload.stockItemId.slice(0, 60);
      batch.set(doc(db, 'shops', user.uid, 'supplierTransactions', txId), txDoc);
      try {
        await batch.commit();
      } catch (commitErr) {
        if (isPermissionDeniedError(commitErr) && 'stockItemId' in txDoc) {
          const legacyBatch = writeBatch(db);
          legacyBatch.update(doc(db, 'shops', user.uid, 'suppliers', payload.supplier.id), {
            totalPayable: nextPayable,
            totalPaid: nextPaid,
            updatedAt: serverTimestamp(),
          });
          const legacyTxDoc = { ...txDoc };
          delete legacyTxDoc.stockItemId;
          legacyBatch.set(doc(db, 'shops', user.uid, 'supplierTransactions', txId), legacyTxDoc);
          await legacyBatch.commit();
        } else {
          throw commitErr;
        }
      }
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const nextSups = suppliers.map((s) =>
          s.id === payload.supplier.id
            ? { ...s, totalPayable: nextPayable, totalPaid: nextPaid }
            : s
        );
        const nextTxs = [txRecord, ...supplierTransactions];
        setSuppliers(nextSups);
        setSupplierTransactions(nextTxs);
        saveLocalList(user.uid, 'suppliers', nextSups);
        saveLocalList(user.uid, 'supplierTransactions', nextTxs);
      } else {
        throw err;
      }
    }

    if (payload.type === 'purchase' && (payload.material || payload.stockItemId) && payload.quantity) {
      const shouldSync = payload.syncStock ?? stockSyncPrefs.autoAddOnPurchase;
      if (shouldSync) {
        await applyStockDeltaByMaterial(payload.material, payload.quantity, 1, payload.stockItemId);
      } else {
        markUnSyncedTxIds([txId]);
      }
    }
  };

  const handleAddSupplierTransactions = async (
    payloads: Array<{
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
    }>
  ) => {
    if (payloads.length === 0) return;
    const sup = payloads[0].supplier;
    let nextPayable = sup.totalPayable;
    let nextPaid = sup.totalPaid;
    const txRecords: SupplierTransaction[] = [];

    const batchDocs: Array<{ id: string; doc: Record<string, unknown> }> = [];
    const batch = writeBatch(db);
    payloads.forEach((p, idx) => {
      if (p.type === 'purchase') nextPayable += p.amount;
      else nextPaid += p.amount;

      const txId = createClientId(`suptx_${idx}`);
      txRecords.push({
        id: txId,
        ownerId: user.uid,
        supplierId: sup.id,
        supplierName: sup.name,
        type: p.type,
        amount: p.amount,
        dateStr: p.dateStr,
        note: p.note,
        material: p.material,
        quantity: p.quantity,
        unit: p.unit,
        stockItemId: p.stockItemId,
        createdAt: Math.floor(Date.now() / 1000) + idx,
      });

      const txDoc: Record<string, unknown> = {
        ownerId: user.uid,
        supplierId: sup.id,
        supplierName: sup.name.slice(0, 120),
        type: p.type,
        amount: p.amount,
        dateStr: p.dateStr.slice(0, 40),
        note: p.note.slice(0, 200),
        createdAt: serverTimestamp(),
      };
      if (p.material) txDoc.material = p.material.slice(0, 40);
      if (p.quantity) txDoc.quantity = p.quantity.slice(0, 30);
      if (p.unit) txDoc.unit = p.unit.slice(0, 20);
      if (p.stockItemId) txDoc.stockItemId = p.stockItemId.slice(0, 60);
      batchDocs.push({ id: txId, doc: txDoc });
      batch.set(doc(db, 'shops', user.uid, 'supplierTransactions', txId), txDoc);
    });

    batch.update(doc(db, 'shops', user.uid, 'suppliers', sup.id), {
      totalPayable: nextPayable,
      totalPaid: nextPaid,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      if (isPermissionDeniedError(err) && batchDocs.some((d) => 'stockItemId' in d.doc)) {
        try {
          const legacyBatch = writeBatch(db);
          batchDocs.forEach((entry) => {
            const legacyDoc = { ...entry.doc };
            delete legacyDoc.stockItemId;
            legacyBatch.set(doc(db, 'shops', user.uid, 'supplierTransactions', entry.id), legacyDoc);
          });
          legacyBatch.update(doc(db, 'shops', user.uid, 'suppliers', sup.id), {
            totalPayable: nextPayable,
            totalPaid: nextPaid,
            updatedAt: serverTimestamp(),
          });
          await legacyBatch.commit();
        } catch (retryErr) {
          if (isPermissionDeniedError(retryErr)) {
            const nextSups = suppliers.map((s) =>
              s.id === sup.id ? { ...s, totalPayable: nextPayable, totalPaid: nextPaid } : s
            );
            const nextTxs = [...txRecords.slice().reverse(), ...supplierTransactions];
            setSuppliers(nextSups);
            setSupplierTransactions(nextTxs);
            saveLocalList(user.uid, 'suppliers', nextSups);
            saveLocalList(user.uid, 'supplierTransactions', nextTxs);
          } else {
            throw retryErr;
          }
        }
      } else if (isPermissionDeniedError(err)) {
        const nextSups = suppliers.map((s) =>
          s.id === sup.id ? { ...s, totalPayable: nextPayable, totalPaid: nextPaid } : s
        );
        const nextTxs = [...txRecords.slice().reverse(), ...supplierTransactions];
        setSuppliers(nextSups);
        setSupplierTransactions(nextTxs);
        saveLocalList(user.uid, 'suppliers', nextSups);
        saveLocalList(user.uid, 'supplierTransactions', nextTxs);
      } else {
        throw err;
      }
    }

    const unsyncedIds: string[] = [];
    const supStockQueue: Array<{
      materialName?: string;
      qtyStr?: string;
      direction: 1 | -1;
      stockItemId?: string;
    }> = [];
    for (let i = 0; i < payloads.length; i += 1) {
      const p = payloads[i];
      const createdId = txRecords[i]?.id;
      if (p.type === 'purchase' && (p.material || p.stockItemId) && p.quantity) {
        const shouldSync = p.syncStock ?? stockSyncPrefs.autoAddOnPurchase;
        if (shouldSync) {
          supStockQueue.push({
            materialName: p.material,
            qtyStr: p.quantity,
            direction: 1,
            stockItemId: p.stockItemId,
          });
        } else if (createdId) {
          unsyncedIds.push(createdId);
        }
      }
    }
    if (supStockQueue.length > 0) {
      await applyStockDeltasBatch(supStockQueue);
    }
    if (unsyncedIds.length > 0) {
      markUnSyncedTxIds(unsyncedIds);
    }
  };

  const handleDeleteSupplierTransaction = async (
    tx: SupplierTransaction,
    supplier: Supplier
  ) => {
    await pushToTrash({
      itemType: 'supplier_transaction',
      halkhataId: activeHalkhata.id,
      title: `${supplier.name} (${tx.type === 'purchase' ? 'মাল ক্রয়' : tx.type === 'cash_paid' ? 'নগদ পরিশোধ' : 'ব্যাংক পরিশোধ'})`,
      subtitle: `${tx.dateStr}${tx.note ? ` · ${tx.note}` : ''}`,
      amount: tx.amount,
      payload: {
        supplierId: supplier.id,
        supplierName: supplier.name,
        type: tx.type,
        amount: tx.amount,
        dateStr: tx.dateStr,
        note: tx.note,
        material: tx.material ?? '',
        quantity: tx.quantity ?? '',
        unit: tx.unit ?? '',
        stockItemId: tx.stockItemId ?? '',
      },
    });

    const nextPayable =
      tx.type === 'purchase' ? Math.max(0, supplier.totalPayable - tx.amount) : supplier.totalPayable;
    const nextPaid =
      tx.type !== 'purchase' ? Math.max(0, supplier.totalPaid - tx.amount) : supplier.totalPaid;

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'shops', user.uid, 'suppliers', supplier.id), {
        totalPayable: nextPayable,
        totalPaid: nextPaid,
        updatedAt: serverTimestamp(),
      });
      batch.delete(doc(db, 'shops', user.uid, 'supplierTransactions', tx.id));
      await batch.commit();
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const nextSups = suppliers.map((s) =>
          s.id === supplier.id ? { ...s, totalPayable: nextPayable, totalPaid: nextPaid } : s
        );
        const nextTxs = supplierTransactions.filter((t) => t.id !== tx.id);
        setSuppliers(nextSups);
        setSupplierTransactions(nextTxs);
        saveLocalList(user.uid, 'suppliers', nextSups);
        saveLocalList(user.uid, 'supplierTransactions', nextTxs);
      } else {
        throw err;
      }
    }

    if (!unSyncedTxIds[tx.id] && tx.type === 'purchase' && (tx.material || tx.stockItemId) && tx.quantity) {
      await applyStockDeltaByMaterial(tx.material, tx.quantity, -1, tx.stockItemId);
    }
  };

  const handleEditSupplierTransaction = async (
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
  ) => {
    let nextPayable =
      oldTx.type === 'purchase' ? Math.max(0, supplier.totalPayable - oldTx.amount) : supplier.totalPayable;
    let nextPaid =
      oldTx.type !== 'purchase' ? Math.max(0, supplier.totalPaid - oldTx.amount) : supplier.totalPaid;

    if (updates.type === 'purchase') nextPayable += updates.amount;
    else nextPaid += updates.amount;

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'shops', user.uid, 'suppliers', supplier.id), {
        totalPayable: nextPayable,
        totalPaid: nextPaid,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'shops', user.uid, 'supplierTransactions', oldTx.id), {
        type: updates.type,
        amount: updates.amount,
        dateStr: updates.dateStr.slice(0, 40),
        note: updates.note.slice(0, 200),
        material: updates.material ? updates.material.slice(0, 40) : deleteField(),
        quantity: updates.quantity ? updates.quantity.slice(0, 30) : deleteField(),
        unit: updates.unit ? updates.unit.slice(0, 20) : deleteField(),
        stockItemId: updates.stockItemId ? updates.stockItemId.slice(0, 60) : deleteField(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const nextSups = suppliers.map((s) =>
          s.id === supplier.id ? { ...s, totalPayable: nextPayable, totalPaid: nextPaid } : s
        );
        const nextTxs = supplierTransactions.map((t) =>
          t.id === oldTx.id ? { ...t, ...updates } : t
        );
        setSuppliers(nextSups);
        setSupplierTransactions(nextTxs);
        saveLocalList(user.uid, 'suppliers', nextSups);
        saveLocalList(user.uid, 'supplierTransactions', nextTxs);
      } else {
        throw err;
      }
    }

    const oldWasSynced = !unSyncedTxIds[oldTx.id];
    const supEditStockQueue: Array<{
      materialName?: string;
      qtyStr?: string;
      direction: 1 | -1;
      stockItemId?: string;
    }> = [];
    if (oldWasSynced && oldTx.type === 'purchase' && (oldTx.material || oldTx.stockItemId) && oldTx.quantity) {
      supEditStockQueue.push({
        materialName: oldTx.material,
        qtyStr: oldTx.quantity,
        direction: -1,
        stockItemId: oldTx.stockItemId,
      });
    }
    if ((oldWasSynced || stockSyncPrefs.autoAddOnPurchase) && updates.type === 'purchase' && (updates.material || updates.stockItemId) && updates.quantity) {
      supEditStockQueue.push({
        materialName: updates.material,
        qtyStr: updates.quantity,
        direction: 1,
        stockItemId: updates.stockItemId,
      });
      if (!oldWasSynced) clearUnSyncedTxId(oldTx.id);
    }
    if (supEditStockQueue.length > 0) {
      await applyStockDeltasBatch(supEditStockQueue);
    }
  };

  // --- Cash Memo & Delivery Challan Handlers ---
  const sanitizeMemoItems = (items: CashMemo['items']) =>
    items.map((item) => ({
      material: item.material,
      quantity: item.quantity,
      unit: item.unit,
      rate: item.rate,
      amount: item.amount,
      ...(item.stockItemId ? { stockItemId: item.stockItemId } : {}),
    }));

  const sanitizeCashMemoPayload = (
    payload: Omit<CashMemo, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => {
    const cleanItems = sanitizeMemoItems(payload.items).slice(0, 20);
    const safeItems =
      cleanItems.length > 0
        ? cleanItems
        : [{ material: 'মালামাল', quantity: '1', unit: 'পিস', rate: payload.totalAmount, amount: payload.totalAmount }];
    const cleanSite = (payload.siteName ?? '').trim().slice(0, 80);
    return {
      memoNo: (payload.memoNo || 'CM-001').trim().slice(0, 30) || 'CM-001',
      docType: payload.docType === 'challan' ? ('challan' as const) : ('cash_memo' as const),
      customerName: (payload.customerName || 'ক্রেতা').trim().slice(0, 120) || 'ক্রেতা',
      customerMobile: (payload.customerMobile || '').trim().slice(0, 30),
      customerAddress: (payload.customerAddress || '').trim().slice(0, 160),
      ...(cleanSite ? { siteName: cleanSite } : {}),
      dateStr: (payload.dateStr || getTodayDateLabel(fmt)).trim().slice(0, 40) || getTodayDateLabel(fmt),
      isoDate: (payload.isoDate || getTodayIsoDate()).trim().slice(0, 20) || getTodayIsoDate(),
      vehicleNo: (payload.vehicleNo || '').trim().slice(0, 60),
      driverName: (payload.driverName || '').trim().slice(0, 80),
      driverMobile: (payload.driverMobile || '').trim().slice(0, 30),
      paymentMethod:
        payload.paymentMethod === 'bank' || payload.paymentMethod === 'due'
          ? payload.paymentMethod
          : ('cash' as const),
      items: safeItems,
      totalAmount: Math.max(0, Math.min(1000000000, Number(payload.totalAmount) || 0)),
      paidAmount: Math.max(0, Math.min(1000000000, Number(payload.paidAmount) || 0)),
      note: (payload.note || '').trim().slice(0, 250),
    };
  };

  const handleCreateCashMemo = async (
    payload: Omit<CashMemo, 'id' | 'ownerId' | 'createdAt'>,
    options?: { customerId?: string; syncDueToLedger?: boolean; syncStock?: boolean }
  ): Promise<CashMemo> => {
    const id = createClientId('memo');
    const safePayload = sanitizeCashMemoPayload(payload);
    const cleanItems = safePayload.items;
    const dueDelta = Math.max(0, safePayload.totalAmount - safePayload.paidAmount);
    const targetCust =
      options?.syncDueToLedger && options.customerId && dueDelta > 0 && !isClosed
        ? customersWithDates.find((c) => c.id === options.customerId)
        : undefined;
    const preTxRef = targetCust
      ? doc(collection(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'transactions'))
      : null;

    const cleanMemoData = stripUndefined({
      ...safePayload,
      ...(targetCust && preTxRef ? { linkedCustomerId: targetCust.id, linkedTxId: preTxRef.id } : {}),
    });

    const record: CashMemo = {
      id,
      ownerId: user.uid,
      ...(cleanMemoData as Omit<CashMemo, 'id' | 'ownerId' | 'createdAt'>),
      createdAt: Math.floor(Date.now() / 1000),
    };

    try {
      await setDoc(doc(db, 'shops', user.uid, 'cashMemos', id), {
        ownerId: user.uid,
        ...cleanMemoData,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const legacyMemo: Record<string, unknown> = {
          ownerId: user.uid,
          ...cleanMemoData,
          createdAt: serverTimestamp(),
        };
        delete legacyMemo.siteName;
        delete legacyMemo.linkedCustomerId;
        delete legacyMemo.linkedTxId;
        delete legacyMemo.updatedAt;
        try {
          await setDoc(doc(db, 'shops', user.uid, 'cashMemos', id), legacyMemo);
        } catch (retryErr) {
          if (isPermissionDeniedError(retryErr)) {
            const next = [record, ...cashMemos];
            setCashMemos(next);
            saveLocalList(user.uid, 'cashMemos', next);
          } else {
            throw retryErr;
          }
        }
      } else {
        throw err;
      }
    }

    const shouldSyncMemoStock = options?.syncStock ?? stockSyncPrefs.autoDeductOnSale;
    if (shouldSyncMemoStock) {
      await applyStockDeltasBatch(
        cleanItems.map((item) => ({
          materialName: item.material,
          qtyStr: item.quantity,
          direction: -1 as const,
          stockItemId: item.stockItemId,
        }))
      );
    } else {
      markUnSyncedTxIds([id]);
    }

    if (targetCust && preTxRef) {
      const summaryLabel = cleanItems
        .map((i) => (i.quantity ? `${i.material} (${i.quantity} ${i.unit})` : i.material))
        .join(', ')
        .slice(0, 120);
      const batch = writeBatch(db);
      const custRef = doc(
        db,
        'shops',
        user.uid,
        'halkhatas',
        activeHalkhata.id,
        'customers',
        targetCust.id
      );
      batch.update(custRef, {
        totalDue: targetCust.totalDue + dueDelta,
        updatedAt: serverTimestamp(),
      });
      const txBody: Record<string, unknown> = {
        ownerId: user.uid,
        customerId: targetCust.id,
        customerName: targetCust.name.slice(0, 120),
        type: 'due_added',
        amount: dueDelta,
        dateStr: payload.dateStr.slice(0, 40),
        note: `${payload.docType === 'challan' ? 'চালান' : 'মেমো'} ${payload.memoNo}${summaryLabel ? `: ${summaryLabel}` : ''}`.slice(0, 200),
        createdAt: serverTimestamp(),
      };
      if (cleanItems[0]?.material) txBody.material = cleanItems[0].material.slice(0, 40);
      if (payload.siteName) txBody.siteName = payload.siteName.slice(0, 80);
      batch.set(preTxRef, txBody);
      try {
        await batch.commit();
      } catch (commitErr) {
        if (isPermissionDeniedError(commitErr) && 'siteName' in txBody) {
          const legacyBatch = writeBatch(db);
          legacyBatch.update(custRef, {
            totalDue: targetCust.totalDue + dueDelta,
            updatedAt: serverTimestamp(),
          });
          const legacyTxBody = { ...txBody };
          delete legacyTxBody.siteName;
          legacyBatch.set(preTxRef, legacyTxBody);
          await legacyBatch.commit();
        } else {
          throw commitErr;
        }
      }
    }

    return record;
  };

  const handleEditCashMemo = async (
    oldMemo: CashMemo,
    updatedPayload: Omit<CashMemo, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ): Promise<CashMemo> => {
    const safeUpdated = sanitizeCashMemoPayload(updatedPayload);
    const cleanItems = safeUpdated.items;
    const cleanUpdate: Record<string, unknown> = {
      ...safeUpdated,
      updatedAt: serverTimestamp(),
    };
    if (!safeUpdated.siteName) cleanUpdate.siteName = deleteField();

    const updatedRecord: CashMemo = {
      ...oldMemo,
      ...safeUpdated,
      siteName: safeUpdated.siteName,
      items: cleanItems,
      updatedAt: Math.floor(Date.now() / 1000),
    };

    try {
      await updateDoc(doc(db, 'shops', user.uid, 'cashMemos', oldMemo.id), cleanUpdate);
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const next = cashMemos.map((m) => (m.id === oldMemo.id ? updatedRecord : m));
        setCashMemos(next);
        saveLocalList(user.uid, 'cashMemos', next);
      } else {
        throw err;
      }
    }

    // Reconcile net stock changes in a single atomic batch
    const oldMemoSynced = !unSyncedTxIds[oldMemo.id];
    const memoEditStockQueue: Array<{
      materialName?: string;
      qtyStr?: string;
      direction: 1 | -1;
      stockItemId?: string;
    }> = [];
    if (oldMemoSynced) {
      for (const item of oldMemo.items) {
        memoEditStockQueue.push({
          materialName: item.material,
          qtyStr: item.quantity,
          direction: 1,
          stockItemId: item.stockItemId,
        });
      }
    }
    if (oldMemoSynced || stockSyncPrefs.autoDeductOnSale) {
      for (const item of cleanItems) {
        memoEditStockQueue.push({
          materialName: item.material,
          qtyStr: item.quantity,
          direction: -1,
          stockItemId: item.stockItemId,
        });
      }
      if (!oldMemoSynced) clearUnSyncedTxId(oldMemo.id);
    }
    if (memoEditStockQueue.length > 0) {
      await applyStockDeltasBatch(memoEditStockQueue);
    }

    // Reconcile linked customer ledger transaction if this memo was synced to ledger
    if (oldMemo.linkedCustomerId && !isClosed) {
      const targetCust = customersWithDates.find((c) => c.id === oldMemo.linkedCustomerId);
      if (targetCust) {
        const newDueDelta = Math.max(0, safeUpdated.totalAmount - safeUpdated.paidAmount);
        const existingTx = oldMemo.linkedTxId
          ? transactions.find((t) => t.id === oldMemo.linkedTxId)
          : undefined;
        const oldLinkedAmount = existingTx ? existingTx.amount : 0;
        const summaryLabel = cleanItems
          .map((i) => (i.quantity ? `${i.material} (${i.quantity} ${i.unit})` : i.material))
          .join(', ')
          .slice(0, 120);

        const batch = writeBatch(db);
        const custRef = doc(
          db,
          'shops',
          user.uid,
          'halkhatas',
          activeHalkhata.id,
          'customers',
          targetCust.id
        );
        const memoRef = doc(db, 'shops', user.uid, 'cashMemos', oldMemo.id);
        batch.update(custRef, {
          totalDue: Math.max(0, targetCust.totalDue - oldLinkedAmount + newDueDelta),
          updatedAt: serverTimestamp(),
        });

        if (existingTx) {
          const txRef = doc(
            db,
            'shops',
            user.uid,
            'halkhatas',
            activeHalkhata.id,
            'transactions',
            existingTx.id
          );
          if (newDueDelta > 0) {
            batch.update(txRef, {
              amount: newDueDelta,
              dateStr: safeUpdated.dateStr,
              note: `${safeUpdated.docType === 'challan' ? 'চালান' : 'মেমো'} ${safeUpdated.memoNo}${summaryLabel ? `: ${summaryLabel}` : ''}`.slice(0, 500),
              material: cleanItems[0]?.material ? cleanItems[0].material.slice(0, 40) : deleteField(),
              siteName: safeUpdated.siteName ? safeUpdated.siteName.slice(0, 80) : deleteField(),
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.delete(txRef);
            batch.update(memoRef, {
              linkedTxId: deleteField(),
              updatedAt: serverTimestamp(),
            });
          }
        } else if (newDueDelta > 0) {
          const newTxRef = doc(
            collection(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'transactions')
          );
          batch.set(newTxRef, {
            ownerId: user.uid,
            customerId: targetCust.id,
            customerName: targetCust.name.slice(0, 120),
            type: 'due_added',
            amount: newDueDelta,
            dateStr: safeUpdated.dateStr,
            note: `${safeUpdated.docType === 'challan' ? 'চালান' : 'মেমো'} ${safeUpdated.memoNo}${summaryLabel ? `: ${summaryLabel}` : ''}`.slice(0, 500),
            ...(cleanItems[0]?.material ? { material: cleanItems[0].material.slice(0, 40) } : {}),
            ...(safeUpdated.siteName ? { siteName: safeUpdated.siteName.slice(0, 80) } : {}),
            createdAt: serverTimestamp(),
          });
          batch.update(memoRef, {
            linkedTxId: newTxRef.id,
            updatedAt: serverTimestamp(),
          });
          updatedRecord.linkedTxId = newTxRef.id;
        }
        await batch.commit();
      }
    }

    return updatedRecord;
  };

  const handleDeleteCashMemo = async (memo: CashMemo) => {
    await pushToTrash({
      itemType: 'cash_memo',
      halkhataId: activeHalkhata.id,
      title: `${memo.docType === 'challan' ? 'চালান' : 'ক্যাশ মেমো'} ${memo.memoNo}`,
      subtitle: `${memo.customerName} · ${memo.dateStr}`,
      amount: memo.totalAmount,
      payload: {
        memoNo: memo.memoNo,
        docType: memo.docType,
        customerName: memo.customerName,
        customerMobile: memo.customerMobile,
        customerAddress: memo.customerAddress,
        siteName: memo.siteName ?? '',
        linkedCustomerId: memo.linkedCustomerId ?? '',
        linkedTxId: memo.linkedTxId ?? '',
        dateStr: memo.dateStr,
        isoDate: memo.isoDate,
        vehicleNo: memo.vehicleNo,
        driverName: memo.driverName,
        driverMobile: memo.driverMobile,
        paymentMethod: memo.paymentMethod,
        items: sanitizeMemoItems(memo.items),
        totalAmount: memo.totalAmount,
        paidAmount: memo.paidAmount,
        note: memo.note,
      },
    });

    try {
      await deleteDoc(doc(db, 'shops', user.uid, 'cashMemos', memo.id));
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const next = cashMemos.filter((m) => m.id !== memo.id);
        setCashMemos(next);
        saveLocalList(user.uid, 'cashMemos', next);
      }
    }

    if (!unSyncedTxIds[memo.id]) {
      await applyStockDeltasBatch(
        memo.items.map((item) => ({
          materialName: item.material,
          qtyStr: item.quantity,
          direction: 1 as const,
          stockItemId: item.stockItemId,
        }))
      );
    }

    if (memo.linkedCustomerId && memo.linkedTxId && !isClosed) {
      const targetCust = customersWithDates.find((c) => c.id === memo.linkedCustomerId);
      const linkedTx = transactions.find((t) => t.id === memo.linkedTxId);
      if (targetCust && linkedTx) {
        const batch = writeBatch(db);
        batch.update(
          doc(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'customers', targetCust.id),
          {
            totalDue: Math.max(0, targetCust.totalDue - linkedTx.amount),
            updatedAt: serverTimestamp(),
          }
        );
        batch.delete(
          doc(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'transactions', linkedTx.id)
        );
        await batch.commit();
      }
    }
  };

  // --- AI Scanned Customers Batch Import ---
  const handleImportScannedCustomers = async (drafts: ScannedCustomerDraft[]) => {
    if (drafts.length === 0 || isClosed) return;
    const CHUNK = 200;
    for (let i = 0; i < drafts.length; i += CHUNK) {
      const batch = writeBatch(db);
      drafts.slice(i, i + CHUNK).forEach((d, idx) => {
        const custRef = doc(
          collection(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'customers')
        );
        const safeName = d.name.trim().slice(0, 120) || 'কাস্টমার';
        batch.set(custRef, {
          ownerId: user.uid,
          serialNo: Math.max(1, Math.min(1000000, Math.round(Number(d.serialNo) || nextSerialNo + i + idx))),
          pageNo: d.pageNo.slice(0, 30),
          name: safeName,
          address: d.address.trim().slice(0, 120),
          mobile: d.mobile.trim().slice(0, 30),
          totalDue: Math.max(0, Math.min(1000000000, Number(d.totalDue) || 0)),
          cashPaid: Math.max(0, Math.min(1000000000, Number(d.cashPaid) || 0)),
          bankPaid: Math.max(0, Math.min(1000000000, Number(d.bankPaid) || 0)),
          notes: d.notes.trim().slice(0, 300),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (d.cashPaid > 0) {
          const txRef = doc(
            collection(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'transactions')
          );
          batch.set(txRef, {
            ownerId: user.uid,
            customerId: custRef.id,
            customerName: safeName,
            type: 'cash',
            amount: Math.min(1000000000, d.cashPaid),
            dateStr: getTodayDateLabel(fmt),
            note: 'AI ছবি স্ক্যান থেকে নগদ জমা',
            createdAt: serverTimestamp(),
          });
        }

        if (d.bankPaid > 0) {
          const txRef = doc(
            collection(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'transactions')
          );
          batch.set(txRef, {
            ownerId: user.uid,
            customerId: custRef.id,
            customerName: safeName,
            type: 'bank',
            amount: Math.min(1000000000, d.bankPaid),
            dateStr: getTodayDateLabel(fmt),
            note: 'AI ছবি স্ক্যান থেকে ব্যাংক জমা',
            createdAt: serverTimestamp(),
          });
        }
      });
      await batch.commit();
    }
  };

  // --- Recycle Bin Restore & Permanent Delete ---
  const handlePermanentDeleteTrash = async (item: TrashItem) => {
    try {
      await deleteDoc(doc(db, 'shops', user.uid, 'trash', item.id));
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const next = trashItems.filter((t) => t.id !== item.id);
        setTrashItems(next);
        saveLocalList(user.uid, 'trash', next);
      }
    }
  };

  const handleEmptyTrash = async () => {
    for (const item of trashItems) {
      await handlePermanentDeleteTrash(item);
    }
  };

  const handleRestoreTrashItem = async (item: TrashItem) => {
    const p = item.payload;
    if (item.itemType === 'customer' && p.customer && typeof p.customer === 'object') {
      const c = p.customer as Record<string, unknown>;
      const targetHId = item.halkhataId || activeHalkhata.id;
      const origId =
        typeof p.originalId === 'string' &&
        /^[a-zA-Z0-9_-]{1,128}$/.test(p.originalId) &&
        !customers.some((existing) => existing.id === p.originalId)
          ? p.originalId
          : '';
      const newCustRef = origId
        ? doc(db, 'shops', user.uid, 'halkhatas', targetHId, 'customers', origId)
        : doc(collection(db, 'shops', user.uid, 'halkhatas', targetHId, 'customers'));
      const batch = writeBatch(db);
      const restoredSite = typeof c.siteName === 'string' ? c.siteName.trim().slice(0, 80) : '';
      const restoredPromise = typeof c.promiseDate === 'string' ? c.promiseDate.trim().slice(0, 20) : '';
      const restoredName = String(c.name ?? item.title ?? '').trim().slice(0, 120) || 'কাস্টমার';
      batch.set(newCustRef, {
        ownerId: user.uid,
        serialNo: Math.max(1, Math.min(1000000, Math.round(Number(c.serialNo) || nextSerialNo))),
        pageNo: String(c.pageNo ?? '').slice(0, 30),
        name: restoredName,
        address: String(c.address ?? '').slice(0, 120),
        mobile: String(c.mobile ?? '').slice(0, 30),
        ...(restoredSite ? { siteName: restoredSite } : {}),
        ...(restoredPromise ? { promiseDate: restoredPromise } : {}),
        totalDue: Math.max(0, Math.min(1000000000, Number(c.totalDue) || 0)),
        cashPaid: Math.max(0, Math.min(1000000000, Number(c.cashPaid) || 0)),
        bankPaid: Math.max(0, Math.min(1000000000, Number(c.bankPaid) || 0)),
        notes: String(c.notes ?? '').slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const savedTxs = Array.isArray(p.transactions)
        ? (p.transactions as Array<Record<string, unknown>>)
        : [];
      savedTxs.slice(0, 350).forEach((t) => {
        const txRef = doc(
          collection(db, 'shops', user.uid, 'halkhatas', targetHId, 'transactions')
        );
        const validType: TransactionType =
          t.type === 'cash' ||
          t.type === 'bank' ||
          t.type === 'return' ||
          t.type === 'discount'
            ? t.type
            : 'due_added';
        const txObj: Record<string, unknown> = {
          ownerId: user.uid,
          customerId: newCustRef.id,
          customerName: restoredName,
          type: validType,
          amount: Math.max(1, Math.min(1000000000, Number(t.amount) || 1)),
          dateStr: String(t.dateStr ?? getTodayDateLabel(fmt)).slice(0, 40) || getTodayDateLabel(fmt),
          note: String(t.note ?? '').slice(0, 500),
          createdAt: serverTimestamp(),
        };
        if (t.material) txObj.material = String(t.material).slice(0, 40);
        if (t.quantity) txObj.quantity = String(t.quantity).slice(0, 30);
        if (t.unit) txObj.unit = String(t.unit).slice(0, 20);
        if (Number(t.unitPrice) > 0) txObj.unitPrice = Math.min(1000000000, Number(t.unitPrice));
        if (t.stockItemId) txObj.stockItemId = String(t.stockItemId).slice(0, 128);
        if (t.siteName) txObj.siteName = String(t.siteName).slice(0, 80);
        batch.set(txRef, txObj);
      });
      await batch.commit();
      if (restoredPromise) {
        saveLocalPromiseDate(newCustRef.id, restoredPromise);
      }
      if (restoredSite) {
        saveLocalSiteName(newCustRef.id, restoredSite);
      }
    } else if (item.itemType === 'transaction') {
      const custId = String(p.customerId ?? '');
      const matchedCust = customersWithDates.find((c) => c.id === custId);
      if (!matchedCust) {
        toast.error('এই লেনদেনের মূল কাস্টমার খাতায় পাওয়া যায়নি। আগে কাস্টমার রিস্টোর করুন।');
        return;
      }
      const txType: TransactionType =
        p.type === 'cash' ||
        p.type === 'bank' ||
        p.type === 'return' ||
        p.type === 'discount'
          ? p.type
          : 'due_added';
      await handlePaymentSubmit({
        customer: matchedCust,
        type: txType,
        amount: Math.max(1, Number(p.amount) || item.amount || 1),
        dateStr: String(p.dateStr ?? getTodayDateLabel(fmt)),
        note: String(p.note ?? ''),
        material: p.material ? String(p.material) : undefined,
        quantity: p.quantity ? String(p.quantity) : undefined,
        unit: p.unit ? String(p.unit) : undefined,
        unitPrice: Number(p.unitPrice) > 0 ? Number(p.unitPrice) : undefined,
        stockItemId: p.stockItemId ? String(p.stockItemId) : undefined,
        siteName: p.siteName ? String(p.siteName) : undefined,
      });
    } else if (item.itemType === 'expense') {
      await handleAddExpense({
        category: String(p.category ?? item.title).slice(0, 50) || 'অন্যান্য',
        amount: Math.max(1, Number(p.amount) || item.amount || 1),
        dateStr: String(p.dateStr ?? getTodayDateLabel(fmt)).slice(0, 40),
        isoDate: String(p.isoDate ?? getTodayIsoDate()).slice(0, 20),
        note: String(p.note ?? '').slice(0, 300),
      });
    } else if (item.itemType === 'supplier') {
      const supObj =
        p.supplier && typeof p.supplier === 'object'
          ? (p.supplier as Record<string, unknown>)
          : p;
      const supId = createClientId('sup');
      const supData = {
        name: String(supObj.name ?? item.title ?? '').trim().slice(0, 120) || 'মহাজন',
        company: String(supObj.company ?? '').slice(0, 120),
        category: String(supObj.category ?? 'অন্যান্য মহাজন').slice(0, 50),
        mobile: String(supObj.mobile ?? '').slice(0, 30),
        address: String(supObj.address ?? '').slice(0, 120),
        totalPayable: Math.max(0, Math.min(1000000000, Number(supObj.totalPayable) || 0)),
        totalPaid: Math.max(0, Math.min(1000000000, Number(supObj.totalPaid) || 0)),
        notes: String(supObj.notes ?? '').slice(0, 300),
      };
      const savedTxs = Array.isArray(p.transactions)
        ? (p.transactions as Array<Record<string, unknown>>)
        : [];
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'shops', user.uid, 'suppliers', supId), {
          ownerId: user.uid,
          ...supData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        savedTxs.slice(0, 300).forEach((t) => {
          const txId = createClientId('suptx');
          const tType: SupplierTransactionType =
            t.type === 'cash_paid' || t.type === 'bank_paid' ? t.type : 'purchase';
          const txDoc: Record<string, unknown> = {
            ownerId: user.uid,
            supplierId: supId,
            supplierName: supData.name,
            type: tType,
            amount: Math.max(1, Math.min(1000000000, Number(t.amount) || 1)),
            dateStr: String(t.dateStr ?? getTodayDateLabel(fmt)).slice(0, 40) || getTodayDateLabel(fmt),
            note: String(t.note ?? '').slice(0, 200),
            createdAt: serverTimestamp(),
          };
          if (t.material) txDoc.material = String(t.material).slice(0, 40);
          if (t.quantity) txDoc.quantity = String(t.quantity).slice(0, 30);
          if (t.unit) txDoc.unit = String(t.unit).slice(0, 20);
          if (t.stockItemId) txDoc.stockItemId = String(t.stockItemId).slice(0, 60);
          batch.set(doc(db, 'shops', user.uid, 'supplierTransactions', txId), txDoc);
        });
        await batch.commit();
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          const nextSups = [{ id: supId, ownerId: user.uid, ...supData }, ...suppliers];
          setSuppliers(nextSups);
          saveLocalList(user.uid, 'suppliers', nextSups);
        }
      }
    } else if (item.itemType === 'cash_memo') {
      const rawItems = Array.isArray(p.items) ? (p.items as CashMemo['items']) : [];
      const linkedCustId = typeof p.linkedCustomerId === 'string' ? p.linkedCustomerId : '';
      const hasLinkedCust = Boolean(
        linkedCustId && customersWithDates.some((c) => c.id === linkedCustId)
      );
      await handleCreateCashMemo(
        {
          memoNo: String(p.memoNo ?? item.title).slice(0, 30) || 'CM-001',
          docType: p.docType === 'challan' ? 'challan' : 'cash_memo',
          customerName: String(p.customerName ?? 'ক্রেতা').slice(0, 120) || 'ক্রেতা',
          customerMobile: String(p.customerMobile ?? '').slice(0, 30),
          customerAddress: String(p.customerAddress ?? '').slice(0, 160),
          siteName: p.siteName ? String(p.siteName).slice(0, 80) : undefined,
          dateStr: String(p.dateStr ?? getTodayDateLabel(fmt)).slice(0, 40),
          isoDate: String(p.isoDate ?? getTodayIsoDate()).slice(0, 20),
          vehicleNo: String(p.vehicleNo ?? '').slice(0, 60),
          driverName: String(p.driverName ?? '').slice(0, 80),
          driverMobile: String(p.driverMobile ?? '').slice(0, 30),
          paymentMethod:
            p.paymentMethod === 'bank' || p.paymentMethod === 'due' ? p.paymentMethod : 'cash',
          items: rawItems,
          totalAmount: Math.max(0, Number(p.totalAmount) || item.amount || 0),
          paidAmount: Math.max(0, Number(p.paidAmount) || 0),
          note: String(p.note ?? '').slice(0, 250),
        },
        hasLinkedCust
          ? { customerId: linkedCustId, syncDueToLedger: true }
          : undefined
      );
    } else if (item.itemType === 'supplier_transaction') {
      const supId = String(p.supplierId ?? '');
      const matchedSup = suppliers.find((s) => s.id === supId);
      if (!matchedSup) {
        toast.error('এই লেনদেনের মূল মহাজন পাওয়া যায়নি। আগে মহাজন রিস্টোর করুন।');
        return;
      }
      const sType: SupplierTransactionType =
        p.type === 'cash_paid' || p.type === 'bank_paid' ? p.type : 'purchase';
      await handleAddSupplierTransaction({
        supplier: matchedSup,
        type: sType,
        amount: Math.max(1, Number(p.amount) || item.amount || 1),
        dateStr: String(p.dateStr ?? getTodayDateLabel(fmt)),
        note: String(p.note ?? ''),
        material: p.material ? String(p.material) : undefined,
        quantity: p.quantity ? String(p.quantity) : undefined,
        unit: p.unit ? String(p.unit) : undefined,
        stockItemId: p.stockItemId ? String(p.stockItemId) : undefined,
      });
    }
    await handlePermanentDeleteTrash(item);
    toast.success('রিসাইকেল বিন থেকে রিস্টোর সম্পন্ন হয়েছে');
  };

  // --- PIN Config & Full JSON Backup / Restore ---
  const handleSavePinConfig = async (config: {
    pinEnabled: boolean;
    pinHash: string;
    pinSalt: string;
  }) => {
    setLocalPinConfig(config);
    saveLocalPinConfig(user.uid, config);
    try {
      await updateDoc(doc(db, 'shops', user.uid), {
        pinEnabled: config.pinEnabled,
        pinHash: config.pinHash,
        pinSalt: config.pinSalt,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (!isPermissionDeniedError(err)) {
        throw err;
      }
    }
  };

  const buildBackupJsonString = () =>
    JSON.stringify(
      {
        version: 4,
        exportedAt: new Date().toISOString(),
        shopName: shop.shopName,
        halkhataTitle: activeHalkhata.title,
        halkhataDateLabel: activeHalkhata.dateLabel,
        customers: customersWithDates,
        transactions,
        expenses,
        suppliers,
        supplierTransactions,
        cashMemos,
        stockItems,
        orders,
        quotations,
        staffMembers,
        staffLogs,
        stockCosts,
        stockSellRates,
        materialUnits,
        stockSyncPrefs,
        stockManualNotes,
        creditLimits,
        paymentAccounts,
      },
      null,
      2
    );

  const handleExportJsonBackup = () => {
    const blob = new Blob([buildBackupJsonString()], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${shop.shopName}_ব্যাকআপ_${getTodayIsoDate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleShareJsonBackup = async () => {
    const json = buildBackupJsonString();
    const fileName = `${shop.shopName}_ব্যাকআপ_${getTodayIsoDate()}.json`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const file = new File([json], fileName, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${shop.shopName} — সম্পূর্ণ ব্যাকআপ`,
          text: `${shop.shopName} (${activeHalkhata.title}) ব্যাকআপ ফাইল (${getTodayDateLabel(fmt)})`,
        });
        return;
      }
    }
    handleExportJsonBackup();
  };

  const handleCreateManualVaultBackup = async () => {
    const todayIso = getTodayIsoDate();
    const now = Date.now();
    const timeLabel = new Date(now).toLocaleTimeString('bn-BD', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const updated = await saveAutoBackupSnapshot(user.uid, {
      id: `manual_${now}`,
      isoDate: todayIso,
      timestamp: now,
      label: `ম্যানুয়াল ব্যাকআপ (${getTodayDateLabel(fmt)}, ${timeLabel})`,
      customerCount: customersWithDates.length,
      transactionCount: transactions.length,
      supplierCount: suppliers.length,
      memoCount: cashMemos.length,
      payloadJson: buildBackupJsonString(),
    });
    setAutoBackups(updated);
  };

  const handleDownloadAutoBackup = (snapshot: AutoBackupSnapshot) => {
    const blob = new Blob([snapshot.payloadJson], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${shop.shopName}_ব্যাকআপ_${snapshot.isoDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJsonBackup = async (fileContent: string): Promise<string> => {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(fileContent) as Record<string, unknown>;
    } catch {
      throw new Error('ফাইলটি সঠিক JSON ব্যাকআপ নয়।');
    }

    let restoredCustomers = 0;
    let restoredTransactions = 0;
    let restoredExpenses = 0;
    let restoredSuppliers = 0;
    let restoredSupplierTxs = 0;
    let restoredMemos = 0;
    let restoredStock = 0;

    const customerIdMap = new Map<string, string>();
    customers.forEach((c) => {
      customerIdMap.set(c.name.trim().toLowerCase(), c.id);
    });

    if (Array.isArray(parsed.customers) && !isClosed) {
      const existingByName = new Map(customers.map((c) => [c.name.trim().toLowerCase(), c.id]));
      const rawList = parsed.customers as Array<Record<string, unknown>>;
      rawList.forEach((c) => {
        const nm = String(c.name ?? '').trim().toLowerCase();
        const oldId = typeof c.id === 'string' ? c.id : '';
        if (nm && oldId && existingByName.has(nm)) {
          customerIdMap.set(oldId, existingByName.get(nm)!);
        }
      });

      const newOnes = rawList.filter(
        (c) =>
          typeof c.name === 'string' &&
          c.name.trim().length > 0 &&
          !existingByName.has(c.name.trim().toLowerCase())
      );
      if (newOnes.length > 0) {
        const nextSiteMap = { ...localSiteNames };
        const nextPromiseMap = { ...localPromiseDates };
        let siteMapDirty = false;
        let promiseMapDirty = false;
        const CHUNK = 350;
        for (let i = 0; i < newOnes.length; i += CHUNK) {
          const batch = writeBatch(db);
          newOnes.slice(i, i + CHUNK).forEach((c, idx) => {
            const ref = doc(
              collection(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'customers')
            );
            const oldId = typeof c.id === 'string' ? c.id : '';
            if (oldId) customerIdMap.set(oldId, ref.id);
            customerIdMap.set(String(c.name ?? '').trim().toLowerCase(), ref.id);
            const site = String(c.siteName ?? '').trim().slice(0, 80);
            const promise = String(c.promiseDate ?? '').trim().slice(0, 20);
            batch.set(ref, {
              ownerId: user.uid,
              serialNo: Math.max(1, Math.min(1000000, Math.round(nextSerialNo + i + idx))),
              pageNo: String(c.pageNo ?? '').slice(0, 30),
              name: String(c.name ?? '').trim().slice(0, 120) || 'কাস্টমার',
              address: String(c.address ?? '').trim().slice(0, 120),
              mobile: String(c.mobile ?? '').trim().slice(0, 30),
              ...(site ? { siteName: site } : {}),
              ...(promise ? { promiseDate: promise } : {}),
              totalDue: Math.min(1000000000, parseFlexibleNumber(Number(c.totalDue) || 0)),
              cashPaid: Math.min(1000000000, parseFlexibleNumber(Number(c.cashPaid) || 0)),
              bankPaid: Math.min(1000000000, parseFlexibleNumber(Number(c.bankPaid) || 0)),
              notes: String(c.notes ?? '').trim().slice(0, 500),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            if (site) {
              nextSiteMap[ref.id] = site;
              siteMapDirty = true;
            }
            if (promise) {
              nextPromiseMap[ref.id] = promise;
              promiseMapDirty = true;
            }
            restoredCustomers += 1;
          });
          await batch.commit();
        }
        if (siteMapDirty) {
          setLocalSiteNames(nextSiteMap);
          saveLocalMap(user.uid, 'siteNames', nextSiteMap);
          await saveCloudSettingMap('siteNames', nextSiteMap);
        }
        if (promiseMapDirty) {
          setLocalPromiseDates(nextPromiseMap);
          saveLocalMap(user.uid, 'promiseDates', nextPromiseMap);
          await saveCloudSettingMap('promiseDates', nextPromiseMap);
        }
      }
    }

    if (Array.isArray(parsed.transactions) && !isClosed) {
      const existingTxKeys = new Set(
        transactions.map((t) => `${t.customerId}_${t.type}_${t.amount}_${t.dateStr}_${t.note}`)
      );
      const txsToRestore: Array<Record<string, unknown>> = [];
      for (const raw of parsed.transactions as Array<Record<string, unknown>>) {
        const oldCustId = String(raw.customerId ?? '');
        const cName = String(raw.customerName ?? '').trim();
        const mappedCustId =
          customerIdMap.get(oldCustId) ?? customerIdMap.get(cName.toLowerCase());
        const amt = parseFlexibleNumber(Number(raw.amount) || 0);
        if (!mappedCustId || amt <= 0) continue;
        const txType: TransactionType =
          raw.type === 'cash' ||
          raw.type === 'bank' ||
          raw.type === 'return' ||
          raw.type === 'discount'
            ? raw.type
            : 'due_added';
        const dStr = String(raw.dateStr ?? getTodayDateLabel(fmt)).slice(0, 40);
        const noteStr = String(raw.note ?? '').slice(0, 200);
        const key = `${mappedCustId}_${txType}_${amt}_${dStr}_${noteStr}`;
        if (existingTxKeys.has(key)) continue;
        existingTxKeys.add(key);

        const docBody: Record<string, unknown> = {
          ownerId: user.uid,
          customerId: mappedCustId,
          customerName: (cName || 'কাস্টমার').slice(0, 120),
          type: txType,
          amount: amt,
          dateStr: dStr,
          note: noteStr,
          createdAt: serverTimestamp(),
        };
        if (raw.material) docBody.material = String(raw.material).slice(0, 40);
        if (raw.quantity) docBody.quantity = String(raw.quantity).slice(0, 30);
        if (raw.unit) docBody.unit = String(raw.unit).slice(0, 20);
        if (Number(raw.unitPrice) > 0) docBody.unitPrice = Number(raw.unitPrice);
        if (raw.stockItemId) docBody.stockItemId = String(raw.stockItemId).slice(0, 60);
        if (raw.siteName) docBody.siteName = String(raw.siteName).slice(0, 80);
        txsToRestore.push(docBody);
      }

      const CHUNK = 350;
      for (let i = 0; i < txsToRestore.length; i += CHUNK) {
        const batch = writeBatch(db);
        txsToRestore.slice(i, i + CHUNK).forEach((body) => {
          const ref = doc(
            collection(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'transactions')
          );
          batch.set(ref, body);
          restoredTransactions += 1;
        });
        await batch.commit();
      }
    }

    if (Array.isArray(parsed.expenses)) {
      const existingExpKeys = new Set(
        expenses.map((e) => `${e.isoDate}_${e.category}_${e.amount}`)
      );
      for (const raw of parsed.expenses as Array<Record<string, unknown>>) {
        const cat = String(raw.category ?? '').trim();
        const amt = parseFlexibleNumber(Number(raw.amount) || 0);
        const iso = String(raw.isoDate ?? getTodayIsoDate()).slice(0, 20);
        if (!cat || amt <= 0) continue;
        const key = `${iso}_${cat}_${amt}`;
        if (existingExpKeys.has(key)) continue;
        await handleAddExpense({
          category: cat.slice(0, 50),
          amount: amt,
          dateStr: String(raw.dateStr ?? getTodayDateLabel(fmt)).slice(0, 40),
          isoDate: iso,
          note: String(raw.note ?? '').slice(0, 300),
        });
        restoredExpenses += 1;
      }
    }

    const supplierIdMap = new Map<string, string>();
    suppliers.forEach((s) => {
      supplierIdMap.set(s.name.trim().toLowerCase(), s.id);
    });

    if (Array.isArray(parsed.suppliers)) {
      const existingSupNames = new Map(suppliers.map((s) => [s.name.trim().toLowerCase(), s.id]));
      for (const raw of parsed.suppliers as Array<Record<string, unknown>>) {
        const sName = String(raw.name ?? '').trim();
        const oldId = typeof raw.id === 'string' ? raw.id : '';
        if (!sName) continue;
        if (existingSupNames.has(sName.toLowerCase())) {
          if (oldId) supplierIdMap.set(oldId, existingSupNames.get(sName.toLowerCase())!);
          continue;
        }
        const newSupId = createClientId('sup');
        if (oldId) supplierIdMap.set(oldId, newSupId);
        supplierIdMap.set(sName.toLowerCase(), newSupId);
        const supPayload = {
          name: sName.slice(0, 120),
          company: String(raw.company ?? '').slice(0, 120),
          category: String(raw.category ?? 'অন্যান্য মহাজন').slice(0, 50),
          mobile: String(raw.mobile ?? '').slice(0, 30),
          address: String(raw.address ?? '').slice(0, 120),
          totalPayable: Math.min(1000000000, parseFlexibleNumber(Number(raw.totalPayable) || 0)),
          totalPaid: Math.min(1000000000, parseFlexibleNumber(Number(raw.totalPaid) || 0)),
          notes: String(raw.notes ?? '').slice(0, 300),
        };
        try {
          await setDoc(doc(db, 'shops', user.uid, 'suppliers', newSupId), {
            ownerId: user.uid,
            ...supPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          if (isPermissionDeniedError(err)) {
            const nextSups = [{ id: newSupId, ownerId: user.uid, ...supPayload }, ...suppliers];
            setSuppliers(nextSups);
            saveLocalList(user.uid, 'suppliers', nextSups);
          }
        }
        restoredSuppliers += 1;
      }
    }

    if (Array.isArray(parsed.supplierTransactions)) {
      const existingSupTxKeys = new Set(
        supplierTransactions.map((t) => `${t.supplierId}_${t.type}_${t.amount}_${t.dateStr}_${t.note}`)
      );
      for (const raw of parsed.supplierTransactions as Array<Record<string, unknown>>) {
        const oldSupId = String(raw.supplierId ?? '');
        const sName = String(raw.supplierName ?? '').trim();
        const mappedSupId =
          supplierIdMap.get(oldSupId) ?? supplierIdMap.get(sName.toLowerCase());
        const amt = parseFlexibleNumber(Number(raw.amount) || 0);
        if (!mappedSupId || amt <= 0) continue;
        const sType: SupplierTransactionType =
          raw.type === 'cash_paid' || raw.type === 'bank_paid' ? raw.type : 'purchase';
        const dStr = String(raw.dateStr ?? getTodayDateLabel(fmt)).slice(0, 40);
        const noteStr = String(raw.note ?? '').slice(0, 200);
        const key = `${mappedSupId}_${sType}_${amt}_${dStr}_${noteStr}`;
        if (existingSupTxKeys.has(key)) continue;
        existingSupTxKeys.add(key);

        const txId = createClientId('suptx');
        const txDoc: Record<string, unknown> = {
          ownerId: user.uid,
          supplierId: mappedSupId,
          supplierName: (sName || 'মহাজন').slice(0, 120),
          type: sType,
          amount: amt,
          dateStr: dStr,
          note: noteStr,
          createdAt: serverTimestamp(),
        };
        if (raw.material) txDoc.material = String(raw.material).slice(0, 40);
        if (raw.quantity) txDoc.quantity = String(raw.quantity).slice(0, 30);
        if (raw.unit) txDoc.unit = String(raw.unit).slice(0, 20);
        if (raw.stockItemId) txDoc.stockItemId = String(raw.stockItemId).slice(0, 60);
        try {
          await setDoc(doc(db, 'shops', user.uid, 'supplierTransactions', txId), txDoc);
          restoredSupplierTxs += 1;
        } catch {
          // Local cache fallback if offline/rules restricted
        }
      }
    }

    if (Array.isArray(parsed.cashMemos)) {
      const existingMemoKeys = new Set(
        cashMemos.map((m) => `${m.memoNo}_${m.isoDate}_${m.totalAmount}`)
      );
      const localNewMemos: CashMemo[] = [];
      for (const raw of parsed.cashMemos as Array<Record<string, unknown>>) {
        const memoNo = String(raw.memoNo ?? '').trim();
        const isoDate = String(raw.isoDate ?? getTodayIsoDate());
        const totalAmount = Math.max(0, Number(raw.totalAmount) || 0);
        if (!memoNo) continue;
        const key = `${memoNo}_${isoDate}_${totalAmount}`;
        if (existingMemoKeys.has(key)) continue;
        existingMemoKeys.add(key);

        const memoId = createClientId('memo');
        const rawMemoItems = Array.isArray(raw.items)
          ? sanitizeMemoItems(raw.items as CashMemo['items']).slice(0, 20)
          : [];
        const safeMemoItems =
          rawMemoItems.length > 0
            ? rawMemoItems
            : [{ material: 'মালামাল', quantity: '1', unit: 'পিস', rate: totalAmount, amount: totalAmount }];
        const cleanMemo = stripUndefined({
          memoNo: memoNo.slice(0, 30) || 'CM-001',
          docType: raw.docType === 'challan' ? 'challan' : 'cash_memo',
          customerName: String(raw.customerName ?? '').trim().slice(0, 120) || 'ক্রেতা',
          customerMobile: String(raw.customerMobile ?? '').slice(0, 30),
          customerAddress: String(raw.customerAddress ?? '').slice(0, 160),
          siteName: raw.siteName ? String(raw.siteName).trim().slice(0, 80) : undefined,
          dateStr: String(raw.dateStr ?? getTodayDateLabel(fmt)).slice(0, 40) || getTodayDateLabel(fmt),
          isoDate: isoDate.slice(0, 20) || getTodayIsoDate(),
          vehicleNo: String(raw.vehicleNo ?? '').slice(0, 60),
          driverName: String(raw.driverName ?? '').slice(0, 80),
          driverMobile: String(raw.driverMobile ?? '').slice(0, 30),
          paymentMethod:
            raw.paymentMethod === 'bank' || raw.paymentMethod === 'due'
              ? raw.paymentMethod
              : 'cash',
          items: safeMemoItems,
          totalAmount: Math.min(1000000000, totalAmount),
          paidAmount: Math.max(0, Math.min(1000000000, Number(raw.paidAmount) || 0)),
          note: String(raw.note ?? '').slice(0, 250),
        });
        try {
          await setDoc(doc(db, 'shops', user.uid, 'cashMemos', memoId), {
            ownerId: user.uid,
            ...cleanMemo,
            createdAt: serverTimestamp(),
          });
        } catch {
          localNewMemos.push({
            id: memoId,
            ownerId: user.uid,
            ...(cleanMemo as Omit<CashMemo, 'id' | 'ownerId' | 'createdAt'>),
          });
        }
        restoredMemos += 1;
      }
      if (localNewMemos.length > 0) {
        const merged = [...localNewMemos, ...cashMemos];
        setCashMemos(merged);
        saveLocalList(user.uid, 'cashMemos', merged);
      }
    }

    if (Array.isArray(parsed.stockItems)) {
      for (const raw of parsed.stockItems as Array<Record<string, unknown>>) {
        const label = String(raw.label ?? raw.materialId ?? '').trim();
        if (!label) continue;
        await handleUpsertStockItem({
          materialId: String(raw.materialId ?? label).slice(0, 40),
          label: label.slice(0, 60),
          unit: String(raw.unit ?? 'পিস').slice(0, 20),
          quantity: Math.max(0, Number(raw.quantity) || 0),
          minThreshold: Math.max(0, Number(raw.minThreshold) || 10),
        });
        restoredStock += 1;
      }
    }

    const syncListToCloud = async <T extends { id: string }>(
      colName: string,
      items: T[],
      setter: (v: T[]) => void
    ) => {
      setter(items);
      saveLocalList(user.uid, colName, items);
      await Promise.all(
        items.map((item) => {
          const { id, ...rest } = item;
          return setDoc(
            doc(db, 'shops', user.uid, colName, id),
            stripUndefined({ ownerId: user.uid, ...rest })
          ).catch(() => {});
        })
      );
    };

    if (Array.isArray(parsed.orders)) {
      await syncListToCloud('orders', parsed.orders as MaterialOrder[], setOrders);
    }
    if (Array.isArray(parsed.quotations)) {
      await syncListToCloud('quotations', parsed.quotations as Quotation[], setQuotations);
    }
    if (Array.isArray(parsed.staffMembers)) {
      await syncListToCloud('staffMembers', parsed.staffMembers as StaffMember[], setStaffMembers);
    }
    if (Array.isArray(parsed.staffLogs)) {
      await syncListToCloud('staffLogs', parsed.staffLogs as StaffAttendanceLog[], setStaffLogs);
    }
    if (parsed.stockCosts && typeof parsed.stockCosts === 'object') {
      const next = parsed.stockCosts as Record<string, number>;
      setStockCosts(next);
      saveLocalMap(user.uid, 'stockCosts', next);
      await saveCloudSettingMap('stockCosts', next);
    }
    if (parsed.stockSellRates && typeof parsed.stockSellRates === 'object') {
      const next = parsed.stockSellRates as Record<string, number>;
      setStockSellRates(next);
      saveLocalMap(user.uid, 'stockSellRates', next);
      await saveCloudSettingMap('stockSellRates', next);
    }
    if (parsed.materialUnits && typeof parsed.materialUnits === 'object') {
      const next = sanitizeMaterialUnitsMap(parsed.materialUnits as Record<string, string>);
      setMaterialUnits(next);
      saveLocalMap(user.uid, 'materialUnits', next);
      await saveCloudSettingMap('materialUnits', next);
    }
    if (parsed.stockSyncPrefs && typeof parsed.stockSyncPrefs === 'object') {
      const rawPrefs = parsed.stockSyncPrefs as Partial<StockSyncPrefs>;
      const next: StockSyncPrefs = {
        autoAddOnPurchase: Boolean(rawPrefs.autoAddOnPurchase),
        autoDeductOnSale:
          typeof rawPrefs.autoDeductOnSale === 'boolean' ? rawPrefs.autoDeductOnSale : true,
      };
      setStockSyncPrefs(next);
      saveLocalMap(user.uid, 'stockPreferences', { ...next });
      await saveCloudSettingMap('stockPreferences', { ...next });
    }
    if (Array.isArray(parsed.stockManualNotes)) {
      const nextNotes = parsed.stockManualNotes as StockManualNote[];
      setStockManualNotes(nextNotes);
      saveLocalList(user.uid, 'stockManualNotes', nextNotes);
      await saveCloudSettingMap('stockManualNotes', { items: nextNotes });
    }
    if (parsed.creditLimits && typeof parsed.creditLimits === 'object') {
      const next = parsed.creditLimits as Record<string, number>;
      setCreditLimits(next);
      saveLocalMap(user.uid, 'creditLimits', next);
      await saveCloudSettingMap('creditLimits', next);
    }
    if (parsed.paymentAccounts && typeof parsed.paymentAccounts === 'object') {
      const p = parsed.paymentAccounts as Partial<ShopPaymentAccounts>;
      const next: ShopPaymentAccounts = {
        bkash: String(p.bkash ?? ''),
        nagad: String(p.nagad ?? ''),
        rocket: String(p.rocket ?? ''),
        bankDetails: String(p.bankDetails ?? ''),
      };
      setPaymentAccounts(next);
      saveLocalMap(user.uid, 'paymentAccounts', { ...next });
      await saveCloudSettingMap('paymentAccounts', { ...next });
    }

    return `রিস্টোর সম্পন্ন: কাস্টমার ${formatNumberText(restoredCustomers, fmt)} জন, লেনদেন ${formatNumberText(restoredTransactions, fmt)}টি, মেমো ${formatNumberText(restoredMemos, fmt)}টি, খরচ ${formatNumberText(restoredExpenses, fmt)}টি, মহাজন ${formatNumberText(restoredSuppliers, fmt)} জন (${formatNumberText(restoredSupplierTxs, fmt)}টি এন্ট্রি), স্টক ${formatNumberText(restoredStock, fmt)}টি।`;
  };

  const handleSaveShopSettings = async (updates: {
    shopName: string;
    shopAddress: string;
    shopPhone: string;
    shopProprietor: string;
    shopTagline: string;
    numeralFormat: NumeralFormat;
    activeHalkhataTitle: string;
    activeHalkhataDateLabel: string;
  }) => {
    const shopPath = `shops/${user.uid}`;
    try {
      await updateDoc(doc(db, 'shops', user.uid), {
        shopName: updates.shopName.trim().slice(0, 120) || shop.shopName,
        shopAddress: updates.shopAddress.trim().slice(0, 200),
        shopPhone: updates.shopPhone.trim().slice(0, 60),
        shopProprietor: updates.shopProprietor.trim().slice(0, 100),
        shopTagline: updates.shopTagline.trim().slice(0, 200),
        numeralFormat: updates.numeralFormat,
        updatedAt: serverTimestamp(),
      });
      if (activeHalkhata.status === 'active') {
        await updateDoc(
          doc(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id),
          {
            title: updates.activeHalkhataTitle.trim().slice(0, 120) || activeHalkhata.title,
            dateLabel: updates.activeHalkhataDateLabel.trim().slice(0, 40) || activeHalkhata.dateLabel,
            updatedAt: serverTimestamp(),
          }
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, shopPath);
    }
  };

  const handleSaveMaterialRates = async (
    rates: Record<string, number>,
    units?: Record<string, string>
  ) => {
    const shopPath = `shops/${user.uid}`;
    const allowedKeys = ['ইট', 'বালু', 'রড', 'সিমেন্ট', 'কনক্রিট', 'রিং', 'অন্যান্য'];
    const sanitized: Record<string, number> = {};
    for (const key of allowedKeys) {
      const val = rates[key];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0 && val <= 1000000000) {
        sanitized[key] = val;
      }
    }
    if (units) {
      const sanitizedUnits: Record<string, string> = {};
      for (const key of allowedKeys) {
        const u = typeof units[key] === 'string' ? units[key].trim().slice(0, 20) : '';
        if (u) sanitizedUnits[key] = u;
      }
      const normalizedUnits = sanitizeMaterialUnitsMap(sanitizedUnits);
      setMaterialUnits(normalizedUnits);
      saveLocalMap(user.uid, 'materialUnits', normalizedUnits);
      void saveCloudSettingMap('materialUnits', normalizedUnits);
    }
    try {
      await updateDoc(doc(db, 'shops', user.uid), {
        materialRates: sanitized,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, shopPath);
    }
  };

  const handleCreateNewHalkhata = async (
    title: string,
    dateLabel: string,
    carryForwardUnpaid: boolean
  ) => {
    const newHalkhataRef = doc(collection(db, 'shops', user.uid, 'halkhatas'));
    try {
      await setDoc(newHalkhataRef, {
        ownerId: user.uid,
        title,
        dateLabel,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (carryForwardUnpaid) {
        const carryList = customersWithDates.filter(
          (c) => getRemainingBalance(c) > 0 || getAdvanceBalance(c) > 0
        );
        const CHUNK_SIZE = 450;
        for (let offset = 0; offset < carryList.length; offset += CHUNK_SIZE) {
          const batch = writeBatch(db);
          carryList.slice(offset, offset + CHUNK_SIZE).forEach((c, localIdx) => {
            const remaining = getRemainingBalance(c);
            const advance = getAdvanceBalance(c);
            const custRef = doc(
              collection(db, 'shops', user.uid, 'halkhatas', newHalkhataRef.id, 'customers')
            );
            batch.set(custRef, {
              ownerId: user.uid,
              serialNo: offset + localIdx + 1,
              pageNo: c.pageNo,
              name: c.name,
              address: c.address,
              mobile: c.mobile,
              ...(c.siteName ? { siteName: c.siteName } : {}),
              totalDue: remaining > 0 ? remaining : 0,
              cashPaid: advance > 0 ? advance : 0,
              bankPaid: 0,
              notes:
                advance > 0
                  ? `পূর্বের খাতা (${activeHalkhata.dateLabel}) থেকে অগ্রিম জের`
                  : `পূর্বের খাতা (${activeHalkhata.dateLabel}) থেকে জের`,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          });
          await batch.commit();
        }
      }

      await updateDoc(doc(db, 'shops', user.uid), {
        activeHalkhataId: newHalkhataRef.id,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shops/${user.uid}/halkhatas`);
    }
  };

  const handleCloseCurrentHalkhata = async () => {
    if (activeHalkhata.status === 'closed') return;
    const path = `shops/${user.uid}/halkhatas/${activeHalkhata.id}`;
    try {
      await updateDoc(doc(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id), {
        status: 'closed',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleSelectHalkhata = async (halkhataId: string) => {
    try {
      await updateDoc(doc(db, 'shops', user.uid), {
        activeHalkhataId: halkhataId,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shops/${user.uid}`);
    }
  };

  const handleToggleNumeralFormat = async () => {
    const nextFmt: NumeralFormat = shop.numeralFormat === 'bn' ? 'en' : 'bn';
    try {
      await updateDoc(doc(db, 'shops', user.uid), {
        numeralFormat: nextFmt,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shops/${user.uid}`);
    }
  };

  const handleExportCsv = () => {
    const headers = ['নং', 'পৃষ্ঠা', 'নাম', 'ঠিকানা', 'মোবাইল', 'টাকা', 'জমা নগদ', 'জমা ব্যাংক', 'অবশিষ্ট বাকি', 'তাগাদার তারিখ', 'নোট'];
    const rows = customersWithDates.map((c) => [
      c.serialNo,
      c.pageNo,
      `"${c.name.replace(/"/g, '""')}"`,
      `"${c.address.replace(/"/g, '""')}"`,
      c.mobile,
      c.totalDue,
      c.cashPaid,
      c.bankPaid,
      getRemainingBalance(c),
      c.promiseDate || '',
      `"${c.notes.replace(/"/g, '""')}"`,
    ]);
    const csv = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${shop.shopName}_হালখাতা_${activeHalkhata.dateLabel}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSeedInitialCustomers = async () => {
    if (isClosed) return;
    setSeeding(true);
    const path = `shops/${user.uid}/halkhatas/${activeHalkhata.id}/customers`;
    try {
      const { INITIAL_HALKHATA_CUSTOMERS } = await import('./data/initialLedger.ts');
      const batch = writeBatch(db);
      INITIAL_HALKHATA_CUSTOMERS.forEach((item) => {
        const custId = `cust_${String(item.serialNo).padStart(2, '0')}`;
        const custRef = doc(
          db,
          'shops',
          user.uid,
          'halkhatas',
          activeHalkhata.id,
          'customers',
          custId
        );
        batch.set(custRef, {
          ownerId: user.uid,
          serialNo: item.serialNo,
          pageNo: item.pageNo,
          name: item.name,
          address: item.address,
          mobile: item.mobile,
          totalDue: item.totalDue,
          cashPaid: item.cashPaid,
          bankPaid: item.bankPaid,
          notes: item.notes,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (item.cashPaid > 0) {
          const txRef = doc(
            db,
            'shops',
            user.uid,
            'halkhatas',
            activeHalkhata.id,
            'transactions',
            `tx_cash_${custId}`
          );
          batch.set(txRef, {
            ownerId: user.uid,
            customerId: custId,
            customerName: item.name,
            type: 'cash',
            amount: item.cashPaid,
            dateStr: activeHalkhata.dateLabel || '১৪.১২.২৬',
            note: 'হালখাতা শিট থেকে নগদ জমা',
            createdAt: serverTimestamp(),
          });
        }

        if (item.bankPaid > 0) {
          const txRef = doc(
            db,
            'shops',
            user.uid,
            'halkhatas',
            activeHalkhata.id,
            'transactions',
            `tx_bank_${custId}`
          );
          batch.set(txRef, {
            ownerId: user.uid,
            customerId: custId,
            customerName: item.name,
            type: 'bank',
            amount: item.bankPaid,
            dateStr: '১৮/৩/২৬',
            note: item.notes || 'ব্যাংক জমা',
            createdAt: serverTimestamp(),
          });
        }
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    } finally {
      setSeeding(false);
    }
  };

  const visibleReminders = showAllReminders ? dueReminders : dueReminders.slice(0, 3);
  const todayIso = getTodayIsoDate();
  const todayOpeningCash = cashRegisterMap[todayIso] ?? 0;

  const handleSaveOpeningCash = (amount: number, targetIsoDate?: string) => {
    const keyIso = targetIsoDate || todayIso;
    const next = { ...cashRegisterMap, [keyIso]: Math.max(0, Math.round(amount)) };
    setCashRegisterMap(next);
    saveLocalMap(user.uid, 'cashRegister', next);
    void saveCloudSettingMap('cashRegister', next);
    toast.success('ক্যাশবক্সের সকালের ক্যাশ সেভ ও সিঙ্ক হয়েছে।');
  };

  // --- V3.0 Orders, Quotations, Staff, Stock Cost, Credit Limits & Payment Accounts Handlers (Cloud Sync + Local Fallback) ---
  const notifyCloudSyncIssue = (label: string) => {
    toast.error(`${label} ক্লাউডে সিঙ্ক হয়নি — ডিভাইসে সেভ আছে।`);
  };

  const handleAddOrder = (order: Omit<MaterialOrder, 'id'>) => {
    const id = createClientId('ord');
    const cleanOrder: Omit<MaterialOrder, 'id'> = {
      ...order,
      orderNo: (order.orderNo || 'ORD-001').trim().slice(0, 40) || 'ORD-001',
      customerName: (order.customerName || 'ক্রেতা').trim().slice(0, 120) || 'ক্রেতা',
      customerMobile: (order.customerMobile || '').trim().slice(0, 30),
      customerAddress: (order.customerAddress || '').trim().slice(0, 160),
      deliveryIsoDate: (order.deliveryIsoDate || todayIso).slice(0, 20),
      createdIsoDate: (order.createdIsoDate || todayIso).slice(0, 20),
      items: order.items.slice(0, 30),
      totalAmount: Math.max(0, Math.min(1000000000, Number(order.totalAmount) || 0)),
      advancePaid: Math.max(0, Math.min(1000000000, Number(order.advancePaid) || 0)),
      vehicleInfo: (order.vehicleInfo || '').trim().slice(0, 100),
      note: (order.note || '').trim().slice(0, 400),
    };
    const next = [{ id, ...cleanOrder }, ...orders];
    setOrders(next);
    saveLocalList(user.uid, 'orders', next);
    void setDoc(
      doc(db, 'shops', user.uid, 'orders', id),
      stripUndefined({ ownerId: user.uid, ...cleanOrder })
    ).catch(() => notifyCloudSyncIssue('অর্ডার'));
  };

  const handleUpdateOrderStatus = (
    orderId: string,
    status: MaterialOrderStatus,
    convertedMemoNo?: string
  ) => {
    const safeConverted = convertedMemoNo ? convertedMemoNo.trim().slice(0, 40) : undefined;
    const next = orders.map((o) =>
      o.id === orderId
        ? { ...o, status, ...(safeConverted ? { convertedMemoNo: safeConverted } : {}) }
        : o
    );
    setOrders(next);
    saveLocalList(user.uid, 'orders', next);
    const target = next.find((o) => o.id === orderId);
    if (target) {
      const { id, ...rest } = target;
      void setDoc(
        doc(db, 'shops', user.uid, 'orders', id),
        stripUndefined({ ownerId: user.uid, ...rest })
      ).catch(() => notifyCloudSyncIssue('অর্ডার স্ট্যাটাস'));
    }
  };

  const handleDeleteOrder = (orderId: string) => {
    const next = orders.filter((o) => o.id !== orderId);
    setOrders(next);
    saveLocalList(user.uid, 'orders', next);
    void deleteDoc(doc(db, 'shops', user.uid, 'orders', orderId)).catch(() =>
      notifyCloudSyncIssue('অর্ডার মুছে ফেলা')
    );
  };

  const handleAddQuotation = (quote: Omit<Quotation, 'id'>) => {
    const id = createClientId('qt');
    const cleanQuote: Omit<Quotation, 'id'> = {
      ...quote,
      quoteNo: (quote.quoteNo || 'QT-001').trim().slice(0, 40) || 'QT-001',
      customerName: (quote.customerName || 'ক্রেতা').trim().slice(0, 120) || 'ক্রেতা',
      customerMobile: (quote.customerMobile || '').trim().slice(0, 30),
      customerAddress: (quote.customerAddress || '').trim().slice(0, 160),
      dateStr: (quote.dateStr || getTodayDateLabel(fmt)).slice(0, 40),
      isoDate: (quote.isoDate || todayIso).slice(0, 20),
      validDays: Math.max(0, Math.min(3650, Number(quote.validDays) || 7)),
      items: quote.items.slice(0, 40),
      totalAmount: Math.max(0, Math.min(1000000000, Number(quote.totalAmount) || 0)),
      note: (quote.note || '').trim().slice(0, 400),
    };
    const next = [{ id, ...cleanQuote }, ...quotations];
    setQuotations(next);
    saveLocalList(user.uid, 'quotations', next);
    void setDoc(
      doc(db, 'shops', user.uid, 'quotations', id),
      stripUndefined({ ownerId: user.uid, ...cleanQuote })
    ).catch(() => notifyCloudSyncIssue('দরপত্র'));
  };

  const handleDeleteQuotation = (quoteId: string) => {
    const next = quotations.filter((q) => q.id !== quoteId);
    setQuotations(next);
    saveLocalList(user.uid, 'quotations', next);
    void deleteDoc(doc(db, 'shops', user.uid, 'quotations', quoteId)).catch(() =>
      notifyCloudSyncIssue('দরপত্র মুছে ফেলা')
    );
  };

  const handleAddStaff = (member: Omit<StaffMember, 'id'>) => {
    const id = createClientId('stf');
    const cleanMember: Omit<StaffMember, 'id'> = {
      ...member,
      name: (member.name || 'কর্মচারী').trim().slice(0, 100) || 'কর্মচারী',
      role: (member.role || '').trim().slice(0, 60),
      mobile: (member.mobile || '').trim().slice(0, 30),
      dailyWage: Math.max(0, Math.min(100000000, Number(member.dailyWage) || 0)),
      ...(member.monthlySalary !== undefined
        ? { monthlySalary: Math.max(0, Math.min(100000000, Number(member.monthlySalary) || 0)) }
        : {}),
    };
    const next = [...staffMembers, { id, ...cleanMember }];
    setStaffMembers(next);
    saveLocalList(user.uid, 'staffMembers', next);
    void setDoc(
      doc(db, 'shops', user.uid, 'staffMembers', id),
      stripUndefined({ ownerId: user.uid, ...cleanMember })
    ).catch(() => notifyCloudSyncIssue('স্টাফ তথ্য'));
  };

  const handleUpdateStaff = (updated: StaffMember) => {
    const cleanUpdated: StaffMember = {
      ...updated,
      name: (updated.name || 'কর্মচারী').trim().slice(0, 100) || 'কর্মচারী',
      role: (updated.role || '').trim().slice(0, 60),
      mobile: (updated.mobile || '').trim().slice(0, 30),
      dailyWage: Math.max(0, Math.min(100000000, Number(updated.dailyWage) || 0)),
      ...(updated.monthlySalary !== undefined
        ? { monthlySalary: Math.max(0, Math.min(100000000, Number(updated.monthlySalary) || 0)) }
        : {}),
    };
    const next = staffMembers.map((m) => (m.id === cleanUpdated.id ? cleanUpdated : m));
    setStaffMembers(next);
    saveLocalList(user.uid, 'staffMembers', next);
    const { id, ...rest } = cleanUpdated;
    void setDoc(
      doc(db, 'shops', user.uid, 'staffMembers', id),
      stripUndefined({ ownerId: user.uid, ...rest })
    ).catch(() => notifyCloudSyncIssue('স্টাফ আপডেট'));
  };

  const handleDeleteStaff = (staffId: string) => {
    const next = staffMembers.filter((m) => m.id !== staffId);
    setStaffMembers(next);
    saveLocalList(user.uid, 'staffMembers', next);
    void deleteDoc(doc(db, 'shops', user.uid, 'staffMembers', staffId)).catch(() =>
      notifyCloudSyncIssue('স্টাফ মুছে ফেলা')
    );
  };

  const handleSaveStaffLog = (log: Omit<StaffAttendanceLog, 'id'>) => {
    const cleanLog: Omit<StaffAttendanceLog, 'id'> = {
      ...log,
      staffName: (log.staffName || 'কর্মচারী').trim().slice(0, 100) || 'কর্মচারী',
      isoDate: (log.isoDate || todayIso).slice(0, 20),
      wageAmount: Math.max(0, Math.min(100000000, Number(log.wageAmount) || 0)),
      advancePaid: Math.max(0, Math.min(100000000, Number(log.advancePaid) || 0)),
      note: (log.note || '').trim().slice(0, 300),
    };
    const isPayment = cleanLog.entryType === 'payment';
    const existingAtt = !isPayment
      ? staffLogs.find(
          (l) =>
            l.staffId === cleanLog.staffId &&
            l.isoDate === cleanLog.isoDate &&
            l.entryType !== 'payment'
        )
      : undefined;
    const id = existingAtt?.id ?? createClientId('stflog');
    const base = isPayment
      ? staffLogs
      : staffLogs.filter((l) => l.id !== id);
    const next = [{ id, ...cleanLog }, ...base];
    setStaffLogs(next);
    saveLocalList(user.uid, 'staffLogs', next);
    void setDoc(
      doc(db, 'shops', user.uid, 'staffLogs', id),
      stripUndefined({ ownerId: user.uid, ...cleanLog })
    ).catch(() => notifyCloudSyncIssue('হাজিরা/বেতন'));
  };

  const handleDeleteStaffLog = (logId: string) => {
    const next = staffLogs.filter((l) => l.id !== logId);
    setStaffLogs(next);
    saveLocalList(user.uid, 'staffLogs', next);
    void deleteDoc(doc(db, 'shops', user.uid, 'staffLogs', logId)).catch(() =>
      notifyCloudSyncIssue('হাজিরা মুছে ফেলা')
    );
  };

  const handleSaveStockCost = (materialId: string, cost: number) => {
    const next = { ...stockCosts, [materialId]: cost };
    setStockCosts(next);
    saveLocalMap(user.uid, 'stockCosts', next);
    void saveCloudSettingMap('stockCosts', next);
  };

  const handleSaveStockSellRate = (materialId: string, rate: number) => {
    const next = { ...stockSellRates, [materialId]: rate };
    setStockSellRates(next);
    saveLocalMap(user.uid, 'stockSellRates', next);
    void saveCloudSettingMap('stockSellRates', next);
  };

  const handleUpdateCreditLimit = (customerId: string, limit: number) => {
    const next = { ...creditLimits };
    if (limit > 0) next[customerId] = limit;
    else delete next[customerId];
    setCreditLimits(next);
    saveLocalMap(user.uid, 'creditLimits', next);
    void saveCloudSettingMap('creditLimits', next);
  };

  const handleSavePaymentAccounts = (accounts: ShopPaymentAccounts) => {
    setPaymentAccounts(accounts);
    saveLocalMap(user.uid, 'paymentAccounts', { ...accounts });
    void saveCloudSettingMap('paymentAccounts', { ...accounts });
  };

  const pendingOrdersCount = orders.filter(
    (o) => o.status === 'pending' || o.status === 'dispatched'
  ).length;

  const handleChangeAccent = (themeAccent: ThemeAccent) => {
    setUiPrefs((prev) => ({ ...prev, themeAccent }));
  };

  const handleToggleColorMode = () => {
    setUiPrefs((prev) => ({
      ...prev,
      colorMode: prev.colorMode === 'dark' ? 'light' : 'dark',
    }));
  };

  const handleToggleHideBalances = () => {
    setUiPrefs((prev) => ({ ...prev, hideBalances: !prev.hideBalances }));
  };

  const activeTabTitle: Record<ActiveTab, string> = {
    overview: 'বিজনেস ড্যাশবোর্ড ও দৈনিক গল্লা',
    ledger: 'টালি ও কাস্টমার বাকি খাতা',
    orders: 'মালের অর্ডার ও ডেলিভারি বুক',
    calculator: 'নির্মাণ ক্যালকুলেটর ও দরপত্র',
    cashmemo: 'নগদ ক্যাশ মেমো ও ডেলিভারি চালান',
    suppliers: 'মহাজন / সাপ্লায়ার খাতা',
    expenses: 'দোকান খরচ ও স্টাফ হাজিরা',
    stock: 'গোডাউন স্টক ও মালামাল',
    transactions: 'সকল লেনদেনের ইতিহাস',
    insights: 'বিশ্লেষণ ও গ্রুপ তাগাদা',
    pdf: 'রঙিন A4 PDF ও প্রিন্ট',
  };

  const navigateToTab = (nextTab: ActiveTab) => {
    const current = activeTabRef.current;
    if (nextTab === current) return;
    if (nextTab === 'ledger') {
      setTabHistory([]);
    } else {
      setTabHistory((prev) => [...prev.slice(-14), current]);
      try {
        window.history.pushState({ halkhataTab: nextTab }, '');
      } catch {
        // Ignore history restrictions in embedded frames
      }
    }
    setActiveTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoBack = () => {
    setTabHistory((prev) => {
      const next = [...prev];
      const previousTab = next.pop() ?? 'ledger';
      setActiveTab(previousTab);
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const previousTab = tabHistory.length > 0 ? tabHistory[tabHistory.length - 1] : 'ledger';

  return (
    <div className="min-h-screen relative flex text-slate-900">
      {/* 4-Digit App PIN Lock Overlay */}
      {effectivePinConfig.pinEnabled && isAppLocked && (
        <Suspense fallback={null}>
          <PinLockOverlay
            shopName={shop.shopName}
            pinHash={effectivePinConfig.pinHash}
            pinSalt={effectivePinConfig.pinSalt}
            onUnlocked={() => setIsAppLocked(false)}
            onSignOut={() => void signOut(auth)}
          />
        </Suspense>
      )}

      {/* Ambient Pro Backdrop (Pure CSS, 0 KB) */}
      <div className="glass-backdrop no-print" aria-hidden="true" />

      {/* Desktop Pro Left Sidebar */}
      <SidebarNav
        shop={shop}
        activeHalkhata={activeHalkhata}
        activeTab={activeTab}
        isClosed={isClosed}
        dueRemindersCount={dueReminders.length}
        lowStockCount={lowStockItems.length}
        pendingOrdersCount={pendingOrdersCount}
        trashCount={trashItems.length}
        pinEnabled={effectivePinConfig.pinEnabled}
        themeAccent={uiPrefs.themeAccent}
        colorMode={uiPrefs.colorMode}
        hideBalances={uiPrefs.hideBalances}
        onNavigate={navigateToTab}
        onOpenQuickAction={() => setQuickActionOpen(true)}
        onOpenScanner={() => setScannerOpen(true)}
        onOpenMarketRates={() => setMarketRatesOpen(true)}
        onOpenTrash={() => setTrashOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onLockApp={effectivePinConfig.pinEnabled ? () => setIsAppLocked(true) : undefined}
        onChangeAccent={handleChangeAccent}
        onToggleColorMode={handleToggleColorMode}
        onToggleHideBalances={handleToggleHideBalances}
      />

      <div className="flex-1 min-w-0 flex flex-col pb-24 lg:pb-10 relative z-10">
        <AppShellHeader
          shop={shop}
          activeHalkhata={activeHalkhata}
          activeTab={activeTab}
          isClosed={isClosed}
          colorMode={uiPrefs.colorMode}
          hideBalances={uiPrefs.hideBalances}
          onGoBack={handleGoBack}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenQuickAction={() => setQuickActionOpen(true)}
          onOpenMenu={() => setMenuDrawerOpen(true)}
          onToggleHideBalances={handleToggleHideBalances}
          onToggleColorMode={handleToggleColorMode}
          onToggleNumeral={handleToggleNumeralFormat}
        />

        {/* Main Content Container */}
        <main className="max-w-6xl w-full mx-auto px-3 sm:px-6 pt-4 sm:pt-5 space-y-4">
          {activeTab === 'ledger' && (
            <>
              {/* Fintech Split Balance Card */}
              <section className="no-print glass-panel rounded-2xl overflow-hidden">
                <div className="grid grid-cols-2 divide-x divide-slate-200/80 py-5 px-4 sm:px-6">
                  <div className="pr-3 sm:pr-6">
                    <p className="text-[11px] sm:text-xs font-semibold text-slate-500 mb-1">
                      মোট পাবো (অবশিষ্ট বাকি)
                    </p>
                    <p className="font-display-bn text-2xl sm:text-3xl lg:text-4xl font-extrabold text-rose-600 font-mono-num tracking-tight">
                      ৳ {formatMaskedAmount(kpi.remaining, fmt, uiPrefs.hideBalances)}
                    </p>
                  </div>
                  <div className="pl-3 sm:pl-6">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <p className="text-[11px] sm:text-xs font-semibold text-slate-500">মোট আদায়</p>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold font-mono-num">
                        {formatNumberText(kpi.collectionPct, fmt)}%
                      </span>
                    </div>
                    <p className="font-display-bn text-2xl sm:text-3xl lg:text-4xl font-extrabold text-emerald-600 font-mono-num tracking-tight">
                      ৳ {formatMaskedAmount(kpi.totalCollected, fmt, uiPrefs.hideBalances)}
                    </p>
                  </div>
                </div>

                {/* Crisp Collection Progress Track */}
                <div className="px-4 sm:px-6 pb-3.5">
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(0, kpi.collectionPct))}%` }}
                    />
                  </div>
                </div>

                <div className="px-4 sm:px-6 py-2.5 bg-slate-50 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-600 font-mono-num">
                  <span>
                    মোট পাওনা{' '}
                    <strong className="text-slate-900">
                      {formatMaskedAmount(kpi.totalDue, fmt, uiPrefs.hideBalances)} ৳
                    </strong>{' '}
                    · নগদ{' '}
                    <strong className="text-emerald-700">
                      {formatMaskedAmount(kpi.cashPaid, fmt, uiPrefs.hideBalances)} ৳
                    </strong>{' '}
                    · ব্যাংক{' '}
                    <strong className="text-sky-700">
                      {formatMaskedAmount(kpi.bankPaid, fmt, uiPrefs.hideBalances)} ৳
                    </strong>
                  </span>
                  <div className="flex items-center gap-3">
                    {todayCollected > 0 && (
                      <button
                        type="button"
                        onClick={() => navigateToTab('insights')}
                        className="font-bold text-emerald-700 hover:underline cursor-pointer"
                      >
                        আজ আদায়: ৳ {formatMaskedAmount(todayCollected, fmt, uiPrefs.hideBalances)}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigateToTab('overview')}
                      className="font-bold accent-text hover:underline cursor-pointer"
                    >
                      ড্যাশবোর্ড ও গল্লা →
                    </button>
                  </div>
                </div>
              </section>

              {/* Compact Collapsible Alert Bar (Reminders + Low Stock) */}
              {(dueReminders.length > 0 || lowStockItems.length > 0) && (
                <section className="no-print rounded-2xl bg-gradient-to-r from-rose-50/90 via-white/90 to-amber-50/90 border border-rose-200/80 shadow-xs overflow-hidden">
                  <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      {dueReminders.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setAlertsExpanded((v) => !v)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-100 accent-text text-xs font-bold cursor-pointer"
                        >
                          <CalendarClock className="w-3.5 h-3.5" />
                          <span>
                            আজকের তাগাদা: {formatNumberText(dueReminders.length, fmt)} জন
                          </span>
                        </button>
                      )}
                      {lowStockItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => navigateToTab('stock')}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold cursor-pointer"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>
                            স্টক কম: {formatNumberText(lowStockItems.length, fmt)}টি
                          </span>
                        </button>
                      )}
                    </div>

                    {dueReminders.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAlertsExpanded((v) => !v)}
                        className="text-xs font-bold accent-text hover:underline cursor-pointer shrink-0"
                      >
                        {alertsExpanded ? 'সংকুচিত করুন ▲' : 'তালিকা দেখুন ▼'}
                      </button>
                    )}
                  </div>

                  {alertsExpanded && dueReminders.length > 0 && (
                    <div className="border-t border-rose-200/70 divide-y divide-rose-200/60">
                      {visibleReminders.map((c) => {
                        const rem = getRemainingBalance(c);
                        const pStatus = getPromiseDateStatus(c.promiseDate, rem);
                        const telHref = getTelHref(c.mobile);
                        const waHref = buildWhatsAppReminderUrl(c, shop.shopName, activeHalkhata.dateLabel);
                        return (
                          <div
                            key={c.id}
                            className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedCustomerId(c.id)}
                              className="text-left min-w-0 flex-1 cursor-pointer group"
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-xs sm:text-sm text-slate-900 group-hover:accent-text truncate">
                                  {c.name}
                                </span>
                                <span
                                  className={`px-2 py-0.5 text-[10px] font-bold rounded-full font-mono-num ${
                                    pStatus === 'overdue'
                                      ? 'bg-rose-100 accent-text'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {pStatus === 'overdue'
                                    ? `তারিখ পার (${formatIsoDateDisplay(c.promiseDate || '', fmt)})`
                                    : 'আজ তাগাদা'}
                                </span>
                              </div>
                              <p className="text-[11px] font-bold accent-text font-mono-num">
                                বাকি: ৳ {formatMaskedAmount(rem, fmt, uiPrefs.hideBalances)}
                              </p>
                            </button>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {telHref && (
                                <a
                                  href={telHref}
                                  title="কল করুন"
                                  className="p-2 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-full"
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                </a>
                              )}
                              {waHref && (
                                <a
                                  href={waHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="WhatsApp তাগাদা"
                                  className="p-2 text-green-700 bg-green-50 hover:bg-green-100 border border-green-200 rounded-full"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                </a>
                              )}
                              {!isClosed && (
                                <button
                                  type="button"
                                  onClick={() => setPayingCustomer(c)}
                                  className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-full inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Wallet className="w-3 h-3" />
                                  <span>জমা</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {dueReminders.length > 3 && (
                        <div className="px-4 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => setShowAllReminders((v) => !v)}
                            className="text-xs font-bold accent-text hover:underline cursor-pointer"
                          >
                            {showAllReminders ? 'কম দেখুন' : `আরো ${formatNumberText(dueReminders.length - 3, fmt)} জন দেখুন`}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

            {/* Search & Action Toolbar */}
            <section className="no-print space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="খোঁজ (নাম, পৃষ্ঠা নং, মোবাইল, এলাকা বা সাইট)..."
                    className="w-full pl-11 pr-10 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 glass-input rounded-full focus:outline-none focus:border-[var(--accent-600)] focus:ring-2 focus:ring-rose-500/20 transition-all"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="খোঁজ মুছুন"
                      className="p-1.5 text-slate-400 hover:text-slate-700 rounded-full absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  title="এলাকা, সাইট ও সাজানো ফিল্টার"
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-all ${
                    showFilters || areaFilter !== 'all' || siteFilter !== 'all' || sortBy !== 'serial'
                      ? 'glass-btn-crimson text-white'
                      : 'glass-btn-frosted text-slate-700'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setViewMode((m) => (m === 'tally' ? 'table' : 'tally'))}
                  title={viewMode === 'tally' ? 'সম্পূর্ণ খাতা টেবিল দেখুন' : 'টালি কার্ড তালিকা দেখুন'}
                  className="px-3 h-10 rounded-full glass-btn-frosted text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-all"
                >
                  {viewMode === 'tally' ? (
                    <>
                      <Table2 className="w-4 h-4 accent-text" />
                      <span className="hidden sm:inline">খাতা টেবিল</span>
                    </>
                  ) : (
                    <>
                      <LayoutList className="w-4 h-4 accent-text" />
                      <span className="hidden sm:inline">টালি তালিকা</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  title="Excel ডাউনলোড"
                  className="w-10 h-10 rounded-full glass-btn-frosted text-slate-700 flex items-center justify-center shrink-0 cursor-pointer transition-all"
                >
                  <Download className="w-4 h-4" />
                </button>
              </div>

              {/* Frosted White Glass Status Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 p-1 glass-card rounded-full text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setStatusFilter('all')}
                    className={`px-3 py-1.5 rounded-full cursor-pointer transition-all ${
                      statusFilter === 'all'
                        ? 'glass-btn-crimson text-white'
                        : 'text-slate-700 hover:text-slate-950'
                    }`}
                  >
                    সবাই ({formatNumberText(customersWithDates.length, fmt)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('unpaid')}
                    className={`px-3 py-1.5 rounded-full cursor-pointer transition-all ${
                      statusFilter === 'unpaid'
                        ? 'glass-btn-crimson text-white'
                        : 'accent-text hover:bg-rose-50'
                    }`}
                  >
                    পাবো ({formatNumberText(kpi.unpaidCount, fmt)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('partial')}
                    className={`px-3 py-1.5 rounded-full cursor-pointer transition-all ${
                      statusFilter === 'partial'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-amber-700 hover:bg-amber-50'
                    }`}
                  >
                    আংশিক ({formatNumberText(kpi.partialCount, fmt)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('paid')}
                    className={`px-3 py-1.5 rounded-full cursor-pointer transition-all ${
                      statusFilter === 'paid'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-emerald-700 hover:bg-emerald-50'
                    }`}
                  >
                    পরিশোধ ({formatNumberText(kpi.paidCount, fmt)})
                  </button>
                  {dueReminders.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setStatusFilter('overdue')}
                      className={`px-3 py-1.5 rounded-full cursor-pointer transition-all ${
                        statusFilter === 'overdue'
                          ? 'bg-rose-700 text-white shadow-xs'
                          : 'text-rose-700 hover:bg-rose-50'
                      }`}
                    >
                      তাগাদা ({formatNumberText(dueReminders.length, fmt)})
                    </button>
                  )}
                </div>

                {(searchQuery || areaFilter !== 'all' || siteFilter !== 'all' || statusFilter !== 'all' || sortBy !== 'serial') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setAreaFilter('all');
                      setSiteFilter('all');
                      setStatusFilter('all');
                      setSortBy('serial');
                    }}
                    className="text-xs font-bold accent-text hover:underline cursor-pointer px-2"
                  >
                    ফিল্টার রিসেট
                  </button>
                )}
              </div>

              {/* Expandable Area, Site & Sort Controls */}
              {showFilters && (
                <div className="glass-card rounded-2xl p-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    value={areaFilter}
                    onChange={(e) => setAreaFilter(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-semibold glass-input rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  >
                    <option value="all">সকল এলাকা / পাড়া</option>
                    {uniqueAreas.map((area) => (
                      <option key={area} value={area}>
                        {area}
                      </option>
                    ))}
                  </select>

                  <select
                    value={siteFilter}
                    onChange={(e) => setSiteFilter(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-semibold glass-input rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  >
                    <option value="all">সকল সাইট / রাজমিস্ত্রি</option>
                    {uniqueSites.map((site) => (
                      <option key={site} value={site}>
                        {site}
                      </option>
                    ))}
                  </select>

                  <div className="relative">
                    <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as CustomerSortBy)}
                      className="w-full pl-8 pr-3 py-2 text-sm font-semibold glass-input rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                    >
                      <option value="serial">সাজান: ক্রমিক নং</option>
                      <option value="due_desc">বেশি বাকি আগে</option>
                      <option value="due_asc">কম বাকি আগে</option>
                      <option value="name">নাম অনুযায়ী</option>
                    </select>
                  </div>
                </div>
              )}
            </section>

            {/* Customer List (Tally Cards or Classic Spreadsheet Table) */}
            <LedgerTable
              customers={filteredCustomers}
              transactions={transactions}
              totalCustomersCount={customersWithDates.length}
              shop={shop}
              halkhata={activeHalkhata}
              viewMode={viewMode}
              statusFilter={statusFilter}
              isClosed={isClosed}
              hideBalances={uiPrefs.hideBalances}
              seeding={seeding}
              onAddFirst={() => {
                setEditingCustomer(null);
                setCustomerModalOpen(true);
              }}
              onSeedInitial={isOwnerAccount ? handleSeedInitialCustomers : undefined}
              onQuickPay={(c) => setPayingCustomer(c)}
              onSelectCustomer={(c) => setSelectedCustomerId(c.id)}
              onEditCustomer={(c) => {
                setEditingCustomer(c);
                setCustomerModalOpen(true);
              }}
              onDeleteCustomer={(c) => setDeletingCustomer(c)}
              onShowReceipt={(c) => setReceiptCustomer(c)}
            />
          </>
        )}

        {activeTab !== 'ledger' && (
          <>
            {/* Sub-Page Back Bar */}
            <div className="no-print flex items-center justify-between gap-2 glass-card rounded-2xl px-3.5 py-2.5">
              <button
                type="button"
                onClick={handleGoBack}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full glass-btn-crimson text-white text-xs font-bold cursor-pointer active:scale-95 transition-all shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>ফিরে যান</span>
              </button>
              <span className="font-display-bn text-xs sm:text-sm font-bold text-slate-800 truncate">
                {activeTabTitle[activeTab]}
              </span>
              {previousTab !== 'ledger' ? (
                <button
                  type="button"
                  onClick={() => navigateToTab('ledger')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-btn-frosted text-xs font-bold text-slate-700 cursor-pointer shrink-0 transition-all"
                >
                  <BookOpen className="w-3.5 h-3.5 accent-text" />
                  <span>মূল খাতা</span>
                </button>
              ) : (
                <span className="text-[11px] font-semibold text-slate-400 hidden sm:inline shrink-0">
                  {formatNumberText(activeHalkhata.title, fmt)}
                </span>
              )}
            </div>

            <Suspense
              fallback={
                <div className="glass-card rounded-3xl p-8 text-center text-sm font-semibold text-slate-600">
                  লোড হচ্ছে...
                </div>
              }
            >
              {activeTab === 'overview' && (
                <OverviewView
                  customers={customersWithDates}
                  transactions={transactions}
                  expenses={expenses}
                  suppliers={suppliers}
                  supplierTransactions={supplierTransactions}
                  cashMemos={cashMemos}
                  stockItems={stockItems}
                  shop={shop}
                  halkhata={activeHalkhata}
                  isClosed={isClosed}
                  hideBalances={uiPrefs.hideBalances}
                  openingCash={todayOpeningCash}
                  onSaveOpeningCash={handleSaveOpeningCash}
                  onNavigate={navigateToTab}
                  onSelectCustomer={(c) => setSelectedCustomerId(c.id)}
                  onQuickPay={(c) => setPayingCustomer(c)}
                  onOpenScanner={() => setScannerOpen(true)}
                  onOpenMarketRates={() => setMarketRatesOpen(true)}
                />
              )}

            {activeTab === 'orders' && (
              <OrdersView
                orders={orders}
                customers={customersWithDates}
                suppliers={suppliers}
                stockItems={stockItems}
                shop={shop}
                materialUnits={materialUnits}
                isClosed={isClosed}
                onAddOrder={handleAddOrder}
                onUpdateOrderStatus={handleUpdateOrderStatus}
                onDeleteOrder={handleDeleteOrder}
                onCreateCashMemo={handleCreateCashMemo}
                onBatchTransactionsSubmit={handleBatchTransactionsSubmit}
              />
            )}

            {activeTab === 'calculator' && (
              <CalculatorView
                quotations={quotations}
                customers={customersWithDates}
                shop={shop}
                onAddQuotation={handleAddQuotation}
                onDeleteQuotation={handleDeleteQuotation}
                onCreateCashMemo={handleCreateCashMemo}
              />
            )}

            {activeTab === 'insights' && (
              <InsightsView
                customers={customersWithDates}
                transactions={transactions}
                expenses={expenses}
                suppliers={suppliers}
                supplierTransactions={supplierTransactions}
                cashMemos={cashMemos}
                stockItems={stockItems}
                stockCosts={stockCosts}
                stockSellRates={stockSellRates}
                staffLogs={staffLogs}
                openingCash={todayOpeningCash}
                shop={shop}
                halkhata={activeHalkhata}
                isClosed={isClosed}
                hideBalances={uiPrefs.hideBalances}
                onSelectCustomer={(c) => setSelectedCustomerId(c.id)}
                onQuickPay={(c) => setPayingCustomer(c)}
                onFilterByArea={(area) => {
                  setAreaFilter(area);
                  setStatusFilter('all');
                  setSearchQuery('');
                  setShowFilters(true);
                  navigateToTab('ledger');
                }}
                onGoToPdf={() => navigateToTab('pdf')}
                onGoToTransactions={() => navigateToTab('transactions')}
                onNavigate={navigateToTab}
              />
            )}

            {activeTab === 'expenses' && (
              <ExpensesView
                expenses={expenses}
                transactions={transactions}
                cashMemos={cashMemos}
                supplierTransactions={supplierTransactions}
                openingCash={todayOpeningCash}
                shop={shop}
                staffMembers={staffMembers}
                staffLogs={staffLogs}
                onAddExpense={handleAddExpense}
                onEditExpense={handleEditExpense}
                onDeleteExpense={handleDeleteExpense}
                onAddStaff={handleAddStaff}
                onUpdateStaff={handleUpdateStaff}
                onDeleteStaff={handleDeleteStaff}
                onSaveStaffLog={handleSaveStaffLog}
                onDeleteStaffLog={handleDeleteStaffLog}
              />
            )}

            {activeTab === 'suppliers' && (
              <SuppliersView
                suppliers={suppliers}
                supplierTransactions={supplierTransactions}
                stockItems={stockItems}
                stockCosts={stockCosts}
                materialUnits={materialUnits}
                autoAddStock={stockSyncPrefs.autoAddOnPurchase}
                onToggleAutoAddStock={(val) =>
                  handleUpdateStockSyncPrefs({ autoAddOnPurchase: val })
                }
                shop={shop}
                onAddSupplier={handleAddSupplier}
                onEditSupplier={handleEditSupplier}
                onDeleteSupplier={handleDeleteSupplier}
                onAddSupplierTransaction={handleAddSupplierTransaction}
                onAddSupplierTransactions={handleAddSupplierTransactions}
                onSaveStockCost={handleSaveStockCost}
                onDeleteSupplierTransaction={handleDeleteSupplierTransaction}
                onEditSupplierTransaction={handleEditSupplierTransaction}
              />
            )}

            {activeTab === 'cashmemo' && (
              <CashMemoChallanView
                cashMemos={cashMemos}
                customers={customersWithDates}
                stockItems={stockItems}
                stockSellRates={stockSellRates}
                materialUnits={materialUnits}
                autoDeductStock={stockSyncPrefs.autoDeductOnSale}
                onToggleAutoDeductStock={(val) =>
                  handleUpdateStockSyncPrefs({ autoDeductOnSale: val })
                }
                shop={shop}
                isClosed={isClosed}
                onCreateCashMemo={handleCreateCashMemo}
                onEditCashMemo={handleEditCashMemo}
                onDeleteCashMemo={handleDeleteCashMemo}
              />
            )}

            {activeTab === 'stock' && (
              <StockView
                stockItems={stockItems}
                suppliers={suppliers}
                shop={shop}
                stockCosts={stockCosts}
                stockSellRates={stockSellRates}
                materialUnits={materialUnits}
                stockSyncPrefs={stockSyncPrefs}
                stockManualNotes={stockManualNotes}
                onUpdateStockSyncPrefs={handleUpdateStockSyncPrefs}
                onAddStockManualNote={handleAddStockManualNote}
                onUpdateStockManualNote={handleUpdateStockManualNote}
                onDeleteStockManualNote={handleDeleteStockManualNote}
                onSaveStockCost={handleSaveStockCost}
                onSaveStockSellRate={handleSaveStockSellRate}
                onUpsertStockItem={handleUpsertStockItem}
                onAdjustStock={handleAdjustStock}
                onDeleteStockItem={handleDeleteStockItem}
                onInitDefaultStock={handleInitDefaultStock}
              />
            )}

            {activeTab === 'pdf' && (
              <PrintPdfView
                customers={customersWithDates}
                transactions={transactions}
                cashMemos={cashMemos}
                expenses={expenses}
                supplierTransactions={supplierTransactions}
                staffLogs={staffLogs}
                stockItems={stockItems}
                stockCosts={stockCosts}
                stockSellRates={stockSellRates}
                shop={shop}
                halkhata={activeHalkhata}
              />
            )}

            {activeTab === 'transactions' && (
              <TransactionsView
                transactions={transactions}
                expenses={expenses}
                cashMemos={cashMemos}
                supplierTransactions={supplierTransactions}
                cashRegisterMap={cashRegisterMap}
                shop={shop}
                numeralFormat={fmt}
                onSaveOpeningCash={handleSaveOpeningCash}
                onSelectCustomerId={(customerId) => setSelectedCustomerId(customerId)}
              />
            )}
            </Suspense>
          </>
        )}
        </main>
      </div>

      {/* Mobile Floating Navigation Dock */}
      <MobileBottomNav
        activeTab={activeTab}
        onNavigate={navigateToTab}
        onOpenQuickAction={() => setQuickActionOpen(true)}
        onOpenMenu={() => setMenuDrawerOpen(true)}
      />

      {/* Unified Quick Action POS Modal */}
      <QuickActionModal
        open={quickActionOpen}
        customers={customersWithDates}
        numeralFormat={fmt}
        materialRates={shop.materialRates}
        materialUnits={materialUnits}
        isClosed={isClosed}
        onClose={() => setQuickActionOpen(false)}
        onSubmitTransaction={handlePaymentSubmit}
        onAddExpense={handleAddExpense}
        onOpenNewCustomer={() => {
          setEditingCustomer(null);
          setCustomerModalOpen(true);
        }}
        onOpenScanner={() => setScannerOpen(true)}
        onNavigate={navigateToTab}
      />

      {/* Slide-out Menu Drawer */}
      <MenuDrawer
        open={menuDrawerOpen}
        shop={shop}
        activeHalkhata={activeHalkhata}
        trashCount={trashItems.length}
        lowStockCount={lowStockItems.length}
        pinEnabled={effectivePinConfig.pinEnabled}
        themeAccent={uiPrefs.themeAccent}
        colorMode={uiPrefs.colorMode}
        hideBalances={uiPrefs.hideBalances}
        userEmail={user.email ?? ''}
        onClose={() => setMenuDrawerOpen(false)}
        onNavigate={navigateToTab}
        onOpenMarketRates={() => setMarketRatesOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenScanner={!isClosed ? () => setScannerOpen(true) : undefined}
        onOpenTrash={() => setTrashOpen(true)}
        onLockApp={effectivePinConfig.pinEnabled ? () => setIsAppLocked(true) : undefined}
        onExportCsv={handleExportCsv}
        onExportJsonBackup={handleExportJsonBackup}
        onToggleNumeral={handleToggleNumeralFormat}
        onChangeAccent={handleChangeAccent}
        onToggleColorMode={handleToggleColorMode}
        onToggleHideBalances={handleToggleHideBalances}
        onSignOut={() => void signOut(auth)}
      />

      {/* Modals */}
      <Suspense fallback={null}>
        {selectedCustomerId && (
          <CustomerDetailModal
            customer={customersWithDates.find((c) => c.id === selectedCustomerId) ?? null}
            transactions={transactions}
            shop={shop}
            halkhata={activeHalkhata}
            stockItems={stockItems}
            stockSellRates={stockSellRates}
            materialUnits={materialUnits}
            defaultDeductStockOnSale={stockSyncPrefs.autoDeductOnSale}
            onToggleDefaultDeductStock={(val) =>
              handleUpdateStockSyncPrefs({ autoDeductOnSale: val })
            }
            isClosed={isClosed}
            creditLimit={creditLimits[selectedCustomerId] ?? 0}
            onUpdateCreditLimit={handleUpdateCreditLimit}
            onClose={() => setSelectedCustomerId(null)}
            onSubmitTransaction={handlePaymentSubmit}
            onSubmitTransactions={handleBatchTransactionsSubmit}
            onEditTransaction={handleEditTransaction}
            onDeleteTransaction={handleDeleteTransaction}
            onEditCustomer={(c) => {
              setEditingCustomer(c);
              setCustomerModalOpen(true);
            }}
            onShowReceipt={(c) => setReceiptCustomer(c)}
            onOpenMarketRates={() => setMarketRatesOpen(true)}
            onUpdatePromiseDate={handleUpdatePromiseDate}
          />
        )}

        <CustomerModal
          open={customerModalOpen}
          customer={editingCustomer}
          nextSerialNo={nextSerialNo}
          numeralFormat={fmt}
          onClose={() => {
            setCustomerModalOpen(false);
            setEditingCustomer(null);
          }}
          onSave={handleSaveCustomer}
        />

        {receiptCustomer && (
          <ReceiptModal
            customer={
              customersWithDates.find((c) => c.id === receiptCustomer.id) ?? receiptCustomer
            }
            transactions={transactions}
            shop={shop}
            halkhata={activeHalkhata}
            paymentAccounts={paymentAccounts}
            onClose={() => setReceiptCustomer(null)}
          />
        )}

        {marketRatesOpen && (
          <MarketRatesModal
            open={marketRatesOpen}
            materialRates={shop.materialRates}
            materialUnits={materialUnits}
            numeralFormat={fmt}
            onClose={() => setMarketRatesOpen(false)}
            onSave={handleSaveMaterialRates}
          />
        )}

        {settingsOpen && (
          <ShopSettingsModal
            open={settingsOpen}
            shop={shop}
            activeHalkhata={activeHalkhata}
            halkhatas={halkhatas}
            pinEnabled={effectivePinConfig.pinEnabled}
            onClose={() => setSettingsOpen(false)}
            onSaveShop={handleSaveShopSettings}
            onCreateNewHalkhata={handleCreateNewHalkhata}
            onCloseCurrentHalkhata={handleCloseCurrentHalkhata}
            onSelectHalkhata={handleSelectHalkhata}
            onSavePinConfig={handleSavePinConfig}
            onExportJsonBackup={handleExportJsonBackup}
            onShareJsonBackup={handleShareJsonBackup}
            onImportJsonBackup={handleImportJsonBackup}
            autoBackups={autoBackups}
            onCreateManualBackup={handleCreateManualVaultBackup}
            onDownloadAutoBackup={handleDownloadAutoBackup}
            paymentAccounts={paymentAccounts}
            onSavePaymentAccounts={handleSavePaymentAccounts}
          />
        )}

        {scannerOpen && (
          <LedgerScannerModal
            open={scannerOpen}
            nextSerialNo={nextSerialNo}
            numeralFormat={fmt}
            onClose={() => setScannerOpen(false)}
            onImportCustomers={handleImportScannedCustomers}
          />
        )}

        {trashOpen && (
          <TrashModal
            open={trashOpen}
            items={trashItems}
            numeralFormat={fmt}
            onClose={() => setTrashOpen(false)}
            onRestore={handleRestoreTrashItem}
            onPermanentDelete={handlePermanentDeleteTrash}
            onEmptyTrash={handleEmptyTrash}
          />
        )}
      </Suspense>

      <PaymentModal
        open={Boolean(payingCustomer)}
        customer={
          payingCustomer
            ? customersWithDates.find((c) => c.id === payingCustomer.id) ?? payingCustomer
            : null
        }
        numeralFormat={fmt}
        materialRates={shop.materialRates}
        materialUnits={materialUnits}
        onClose={() => setPayingCustomer(null)}
        onSubmit={handlePaymentSubmit}
        onSubmitBatch={handleBatchTransactionsSubmit}
      />

      {deletingCustomer && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeletingCustomer(null);
          }}
        >
          <div className="glass-modal rounded-3xl w-full max-w-sm p-6 space-y-4 animate-modal-rise">
            <h3 className="font-display-bn text-lg font-bold text-slate-900">কাস্টমার মুছে ফেলবেন?</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              আপনি কি নিশ্চিতভাবে <strong className="text-slate-900">{deletingCustomer.name}</strong>-এর হিসাব তালিকা থেকে মুছে ফেলতে চান? (রিসাইকেল বিন থেকে পরে ফিরিয়ে আনা যাবে)
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeletingCustomer(null)}
                className="px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-700 glass-btn-frosted rounded-full cursor-pointer transition-all"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleDeleteCustomer}
                className="px-5 py-2.5 text-xs sm:text-sm font-bold text-white glass-btn-crimson rounded-full cursor-pointer transition-all"
              >
                হ্যাঁ, মুছে ফেলুন
              </button>
            </div>
          </div>
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}
