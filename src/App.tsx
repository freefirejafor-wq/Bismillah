import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowUpDown,
  BellRing,
  BookCopy,
  BookOpen,
  ChevronDown,
  CloudUpload,
  Download,
  FileText,
  Inbox,
  Languages,
  LayoutList,
  Menu,
  Package,
  ReceiptText,
  Search,
  Settings,
  SlidersHorizontal,
  Table2,
  Tag,
  UserPlus,
  X,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate.tsx';
import { CustomerModal } from './components/CustomerModal.tsx';
import { LedgerTable } from './components/LedgerTable.tsx';
import { MenuDrawer } from './components/MenuDrawer.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { PaymentModal } from './components/PaymentModal.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';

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
import type {
  Customer,
  FilterStatus,
  HalkhataSession,
  NumeralFormat,
  ShopProfile,
  Transaction,
  TransactionSubmitPayload,
} from './types.ts';
import {
  formatAmount,
  formatNumberText,
  getCustomerStatus,
  getRemainingBalance,
  isTodayDateStr,
  toEnDigits,
} from './utils/bengali.ts';

type ActiveTab = 'ledger' | 'insights' | 'pdf' | 'transactions';
type CustomerSortBy = 'serial' | 'due_desc' | 'due_asc' | 'name';

const OWNER_EMAIL = 'claudeai100ss@gmail.com';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  const [shop, setShop] = useState<ShopProfile | null>(null);
  const [halkhatas, setHalkhatas] = useState<HalkhataSession[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('ledger');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [areaFilter, setAreaFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<CustomerSortBy>('serial');
  const [viewMode, setViewMode] = useState<'tally' | 'table'>('tally');
  const [showFilters, setShowFilters] = useState(false);
  const [menuDrawerOpen, setMenuDrawerOpen] = useState(false);

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [payingCustomer, setPayingCustomer] = useState<Customer | null>(null);
  const [receiptCustomer, setReceiptCustomer] = useState<Customer | null>(null);
  const [deletingCustomer, setDeletingCustomer] = useState<Customer | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [marketRatesOpen, setMarketRatesOpen] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setEmailVerified(Boolean(currentUser?.emailVerified));
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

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
      const isOwner = currentUser.email?.toLowerCase() === OWNER_EMAIL;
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

  // Listen to halkhatas list
  useEffect(() => {
    if (!authReady || !user || !emailVerified) return;
    const path = `shops/${user.uid}/halkhatas`;
    const q = query(
      collection(db, 'shops', user.uid, 'halkhatas'),
      where('ownerId', '==', user.uid)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: HalkhataSession[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<HalkhataSession, 'id'>),
          }))
          .sort((a, b) => {
            const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return bSec - aSec;
          });
        setHalkhatas(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return () => unsub();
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
      where('ownerId', '==', user.uid)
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
      where('ownerId', '==', user.uid)
    );
    const unsubTx = onSnapshot(
      txQ,
      (snap) => {
        const list: Transaction[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Transaction, 'id'>),
          }))
          .sort((a, b) => {
            const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return bSec - aSec;
          });
        setTransactions(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, txPath)
    );

    return () => {
      unsubCust();
      unsubTx();
    };
  }, [authReady, user, emailVerified, activeHalkhataId]);

  const uniqueAreas = useMemo(() => {
    const set = new Set<string>();
    customers.forEach((c) => {
      if (c.address.trim()) set.add(c.address.trim());
    });
    return Array.from(set);
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qEn = toEnDigits(q);

    const list = customers.filter((c) => {
      if (statusFilter !== 'all' && getCustomerStatus(c) !== statusFilter) return false;
      if (areaFilter !== 'all' && c.address.trim() !== areaFilter) return false;
      if (q) {
        const matches =
          c.name.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q) ||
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
  }, [customers, statusFilter, areaFilter, searchQuery, sortBy]);

  const kpi = useMemo(() => {
    const totals = customers.reduce(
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
  }, [customers]);

  const todayCollected = useMemo(() => {
    return transactions.reduce((sum, tx) => {
      if ((tx.type === 'cash' || tx.type === 'bank') && isTodayDateStr(tx.dateStr)) {
        return sum + tx.amount;
      }
      return sum;
    }, 0);
  }, [transactions]);

  const nextSerialNo = useMemo(() => {
    if (customers.length === 0) return 1;
    return Math.max(...customers.map((c) => c.serialNo)) + 1;
  }, [customers]);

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
  const isOwnerAccount = user.email?.toLowerCase() === OWNER_EMAIL;

  const handleSaveCustomer = async (data: {
    serialNo: number;
    pageNo: string;
    name: string;
    address: string;
    mobile: string;
    totalDue: number;
    cashPaid: number;
    bankPaid: number;
    notes: string;
  }) => {
    const path = `shops/${user.uid}/halkhatas/${activeHalkhata.id}/customers`;
    try {
      if (editingCustomer) {
        await updateDoc(
          doc(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'customers', editingCustomer.id),
          {
            ...data,
            updatedAt: serverTimestamp(),
          }
        );
      } else {
        const newRef = doc(collection(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'customers'));
        await setDoc(newRef, {
          ownerId: user.uid,
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, editingCustomer ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const handleDeleteCustomer = async () => {
    if (!deletingCustomer) return;
    const targetId = deletingCustomer.id;
    const path = `shops/${user.uid}/halkhatas/${activeHalkhata.id}/customers/${targetId}`;
    try {
      // Cascade-delete all associated transactions in safe chunks so no orphan docs bloat Firestore
      const orphanTxs = transactions.filter((t) => t.customerId === targetId);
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

      const updateFields: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (type === 'cash') {
        updateFields.cashPaid = customer.cashPaid + amount;
      } else if (type === 'bank') {
        updateFields.bankPaid = customer.bankPaid + amount;
      } else {
        updateFields.totalDue = customer.totalDue + amount;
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
        note: note.slice(0, 200),
        createdAt: serverTimestamp(),
      };
      if (material && material.trim()) {
        txPayload.material = material.trim().slice(0, 40);
      }
      if (quantity && quantity.trim()) {
        txPayload.quantity = quantity.trim().slice(0, 30);
      }
      if (unit && unit.trim()) {
        txPayload.unit = unit.trim().slice(0, 20);
      }
      if (typeof unitPrice === 'number' && Number.isFinite(unitPrice) && unitPrice > 0) {
        txPayload.unitPrice = unitPrice;
      }
      batch.set(txRef, txPayload);

      await batch.commit();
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

      let cashDelta = 0;
      let bankDelta = 0;
      let dueDelta = 0;

      for (const item of payloads) {
        if (item.type === 'cash') {
          cashDelta += item.amount;
        } else if (item.type === 'bank') {
          bankDelta += item.amount;
        } else {
          dueDelta += item.amount;
        }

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
          note: item.note.slice(0, 200),
          createdAt: serverTimestamp(),
        };
        if (item.material && item.material.trim()) {
          txPayload.material = item.material.trim().slice(0, 40);
        }
        if (item.quantity && item.quantity.trim()) {
          txPayload.quantity = item.quantity.trim().slice(0, 30);
        }
        if (item.unit && item.unit.trim()) {
          txPayload.unit = item.unit.trim().slice(0, 20);
        }
        if (typeof item.unitPrice === 'number' && Number.isFinite(item.unitPrice) && item.unitPrice > 0) {
          txPayload.unitPrice = item.unitPrice;
        }
        batch.set(txRef, txPayload);
      }

      const updateFields: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (cashDelta > 0) updateFields.cashPaid = firstCustomer.cashPaid + cashDelta;
      if (bankDelta > 0) updateFields.bankPaid = firstCustomer.bankPaid + bankDelta;
      if (dueDelta > 0) updateFields.totalDue = firstCustomer.totalDue + dueDelta;

      batch.update(custRef, updateFields);
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const handleDeleteTransaction = async (tx: Transaction, customer: Customer) => {
    const path = `shops/${user.uid}/halkhatas/${activeHalkhata.id}/transactions/${tx.id}`;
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
      const updateFields: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (tx.type === 'cash') {
        updateFields.cashPaid = Math.max(0, customer.cashPaid - tx.amount);
      } else if (tx.type === 'bank') {
        updateFields.bankPaid = Math.max(0, customer.bankPaid - tx.amount);
      } else {
        updateFields.totalDue = Math.max(0, customer.totalDue - tx.amount);
      }
      batch.update(custRef, updateFields);
      batch.delete(
        doc(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id, 'transactions', tx.id)
      );
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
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
        shopName: updates.shopName,
        shopAddress: updates.shopAddress,
        shopPhone: updates.shopPhone,
        shopProprietor: updates.shopProprietor,
        shopTagline: updates.shopTagline,
        numeralFormat: updates.numeralFormat,
        updatedAt: serverTimestamp(),
      });
      if (activeHalkhata.status === 'active') {
        await updateDoc(
          doc(db, 'shops', user.uid, 'halkhatas', activeHalkhata.id),
          {
            title: updates.activeHalkhataTitle,
            dateLabel: updates.activeHalkhataDateLabel,
            updatedAt: serverTimestamp(),
          }
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, shopPath);
    }
  };

  const handleSaveMaterialRates = async (rates: Record<string, number>) => {
    const shopPath = `shops/${user.uid}`;
    const allowedKeys = ['ইট', 'বালু', 'রড', 'সিমেন্ট', 'কনক্রিট', 'রিং', 'অন্যান্য'];
    const sanitized: Record<string, number> = {};
    for (const key of allowedKeys) {
      const val = rates[key];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0 && val <= 1000000000) {
        sanitized[key] = val;
      }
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
        const unpaidList = customers.filter((c) => getRemainingBalance(c) > 0);
        const CHUNK_SIZE = 450;
        for (let offset = 0; offset < unpaidList.length; offset += CHUNK_SIZE) {
          const batch = writeBatch(db);
          unpaidList.slice(offset, offset + CHUNK_SIZE).forEach((c, localIdx) => {
            const remaining = getRemainingBalance(c);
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
              totalDue: remaining,
              cashPaid: 0,
              bankPaid: 0,
              notes: `পূর্বের খাতা (${activeHalkhata.dateLabel}) থেকে জের`,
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
    const headers = ['নং', 'পৃষ্ঠা', 'নাম', 'ঠিকানা', 'মোবাইল', 'টাকা', 'জমা নগদ', 'জমা ব্যাংক', 'অবশিষ্ট বাকি', 'নোট'];
    const rows = customers.map((c) => [
      c.serialNo,
      c.pageNo,
      `"${c.name.replace(/"/g, '""')}"`,
      `"${c.address.replace(/"/g, '""')}"`,
      c.mobile,
      c.totalDue,
      c.cashPaid,
      c.bankPaid,
      getRemainingBalance(c),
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

  return (
    <div className="min-h-screen relative text-slate-900 pb-28 md:pb-12">
      {/* Ambient Light Liquid Glass Backdrop (Pure CSS, 0 KB) */}
      <div className="glass-backdrop no-print" aria-hidden="true" />

      {/* Floating Liquid Glass Capsule Top Bar */}
      <header className="no-print sticky top-2.5 sm:top-3 z-30 px-3 sm:px-6">
        <div className="max-w-6xl mx-auto glass-header-bar rounded-full px-3 sm:px-4 py-2 flex items-center justify-between gap-2.5 sm:gap-4">
          {/* Left: Brand Emblem + Shop Selector */}
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex items-center gap-2.5 min-w-0 text-left group cursor-pointer"
          >
            <img
              src="./halkhata-icon-192.png"
              alt={shop.shopName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full ring-2 ring-white/35 shadow-md shrink-0 object-cover bg-[#8b0c14]"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="font-display-bn text-sm sm:text-base font-bold text-white truncate max-w-[150px] sm:max-w-[230px]">
                  {shop.shopName}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-white/75 group-hover:text-white shrink-0" />
              </div>
              <p className="text-[10px] sm:text-[11px] font-medium text-rose-100/80 truncate max-w-[165px] sm:max-w-xs leading-tight">
                {formatNumberText(activeHalkhata.title, fmt)} ·{' '}
                {isClosed ? 'আর্কাইভ' : 'চলমান'}
              </p>
            </div>
          </button>

          {/* Center: Desktop Single-Line Navigation */}
          <nav className="hidden md:flex items-center gap-5 text-sm font-semibold text-white/75">
            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              className={`py-1 whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'ledger'
                  ? 'text-white font-bold border-b-2 border-[#FCE89C]'
                  : 'hover:text-white'
              }`}
            >
              টালি খাতা
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('insights')}
              className={`py-1 whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'insights'
                  ? 'text-white font-bold border-b-2 border-[#FCE89C]'
                  : 'hover:text-white'
              }`}
            >
              ক্যাশবক্স ও বিশ্লেষণ
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pdf')}
              className={`py-1 whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'pdf'
                  ? 'text-white font-bold border-b-2 border-[#FCE89C]'
                  : 'hover:text-white'
              }`}
            >
              PDF ও প্রিন্ট
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('transactions')}
              className={`py-1 whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'transactions'
                  ? 'text-white font-bold border-b-2 border-[#FCE89C]'
                  : 'hover:text-white'
              }`}
            >
              লেনদেন ইতিহাস
            </button>
          </nav>

          {/* Right: Segmented বাং/EN Glass Pill + Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleNumeralFormat}
              title="সংখ্যা ফরম্যাট পরিবর্তন (বাংলা / ইংরেজি)"
              className="p-0.5 rounded-full bg-black/30 border border-white/25 inline-flex items-center text-[11px] font-bold cursor-pointer"
            >
              <span
                className={`px-2 py-1 rounded-full transition-colors ${
                  fmt === 'bn' ? 'bg-white text-zinc-950 shadow-xs' : 'text-white/75'
                }`}
              >
                বাং
              </span>
              <span
                className={`px-2 py-1 rounded-full transition-colors ${
                  fmt === 'en' ? 'bg-white text-zinc-950 shadow-xs' : 'text-white/75'
                }`}
              >
                EN
              </span>
            </button>

            <div className="hidden md:flex items-center gap-2">
              <PWAInstallButton />
              <button
                type="button"
                disabled={isClosed}
                onClick={() => {
                  setEditingCustomer(null);
                  setCustomerModalOpen(true);
                }}
                className="px-4 py-2 text-xs sm:text-sm font-bold text-white glass-btn-crimson disabled:opacity-50 rounded-full inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all"
              >
                <UserPlus className="w-4 h-4" />
                <span>নতুন কাস্টমার</span>
              </button>
              <button
                type="button"
                onClick={() => setMenuDrawerOpen(true)}
                aria-label="মেনু খুলুন"
                className="p-2 text-white/90 hover:text-white hover:bg-white/15 rounded-full cursor-pointer transition-colors"
              >
                <Menu className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="সেটিংস"
              className="md:hidden w-8 h-8 rounded-full glass-btn-header text-white flex items-center justify-center cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-6xl mx-auto px-3 sm:px-6 pt-5 sm:pt-6 relative z-10 space-y-4">
        {activeTab === 'ledger' && (
          <>
            {/* Signature Split Balance Light Glass Card */}
            <section className="no-print glass-panel rounded-[28px] overflow-hidden">
              <div className="grid grid-cols-2 divide-x divide-slate-200/80 py-5 px-4 text-center">
                <div className="px-2">
                  <p className="font-display-bn text-2xl sm:text-4xl font-extrabold text-[#B91C1C] font-mono-num tracking-tight">
                    ৳ {formatAmount(kpi.remaining, fmt)}
                  </p>
                  <p className="mt-1 text-xs sm:text-sm font-semibold text-slate-600">
                    মোট পাবো (বাকি)
                  </p>
                </div>
                <div className="px-2">
                  <p className="font-display-bn text-2xl sm:text-4xl font-extrabold text-emerald-700 font-mono-num tracking-tight">
                    ৳ {formatAmount(kpi.totalCollected, fmt)}
                  </p>
                  <p className="mt-1 text-xs sm:text-sm font-semibold text-slate-600">
                    মোট আদায় ({formatNumberText(kpi.collectionPct, fmt)}%)
                  </p>
                </div>
              </div>

              {/* Crisp Collection Progress Track */}
              <div className="px-5 pb-3.5">
                <div className="h-2 w-full bg-slate-200/80 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-500 rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(0, kpi.collectionPct))}%` }}
                  />
                </div>
              </div>

              <div className="px-4 sm:px-5 py-3 bg-slate-50/85 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-600 font-mono-num">
                <span>
                  মোট পাওনা <strong className="text-slate-900">{formatAmount(kpi.totalDue, fmt)} ৳</strong>{' '}
                  · নগদ <strong className="text-emerald-700">{formatAmount(kpi.cashPaid, fmt)} ৳</strong>{' '}
                  · ব্যাংক <strong className="text-sky-700">{formatAmount(kpi.bankPaid, fmt)} ৳</strong>
                </span>
                {todayCollected > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('insights')}
                    className="font-bold text-[#991B1B] hover:underline cursor-pointer"
                  >
                    আজ আদায়: ৳ {formatAmount(todayCollected, fmt)}
                  </button>
                )}
              </div>
            </section>

            {/* 8-Tile Quick Tool Frosted White Glass Grid */}
            <section className="no-print glass-card rounded-[28px] px-3 py-4 sm:px-5 sm:py-5">
              <div className="grid grid-cols-4 md:grid-cols-8 gap-y-4 gap-x-2 text-center">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-95 transition-transform"
                >
                  <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200/90 text-emerald-700 group-hover:bg-emerald-100 group-hover:-translate-y-0.5 flex items-center justify-center transition-all shadow-xs">
                    <BookCopy className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight">
                    হালখাতা
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setMarketRatesOpen(true)}
                  className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-95 transition-transform"
                >
                  <div className="w-11 h-11 rounded-2xl bg-rose-50 border border-rose-200/90 text-[#B91C1C] group-hover:bg-rose-100 group-hover:-translate-y-0.5 flex items-center justify-center transition-all shadow-xs">
                    <Tag className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight">
                    বাজার দর
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('pdf')}
                  className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-95 transition-transform"
                >
                  <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-200/90 text-amber-700 group-hover:bg-amber-100 group-hover:-translate-y-0.5 flex items-center justify-center transition-all shadow-xs">
                    <FileText className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight">
                    A4 PDF
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('insights')}
                  className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-95 transition-transform"
                >
                  <div className="w-11 h-11 rounded-2xl bg-green-50 border border-green-200/90 text-green-700 group-hover:bg-green-100 group-hover:-translate-y-0.5 flex items-center justify-center transition-all shadow-xs">
                    <BellRing className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight">
                    গ্রুপ তাগাদা
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-95 transition-transform"
                >
                  <div className="w-11 h-11 rounded-2xl bg-teal-50 border border-teal-200/90 text-teal-700 group-hover:bg-teal-100 group-hover:-translate-y-0.5 flex items-center justify-center transition-all shadow-xs">
                    <CloudUpload className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight">
                    Excel ব্যাকআপ
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('transactions')}
                  className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-95 transition-transform"
                >
                  <div className="w-11 h-11 rounded-2xl bg-pink-50 border border-pink-200/90 text-pink-700 group-hover:bg-pink-100 group-hover:-translate-y-0.5 flex items-center justify-center transition-all shadow-xs">
                    <ReceiptText className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight">
                    লেনদেন
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleNumeralFormat}
                  className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-95 transition-transform"
                >
                  <div className="w-11 h-11 rounded-2xl bg-sky-50 border border-sky-200/90 text-sky-700 group-hover:bg-sky-100 group-hover:-translate-y-0.5 flex items-center justify-center transition-all shadow-xs">
                    <Languages className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight">
                    {fmt === 'bn' ? 'সংখ্যা: ১২৩' : 'Digits: 123'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('insights')}
                  className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-95 transition-transform"
                >
                  <div className="w-11 h-11 rounded-2xl bg-orange-50 border border-orange-200/90 text-orange-700 group-hover:bg-orange-100 group-hover:-translate-y-0.5 flex items-center justify-center transition-all shadow-xs">
                    <Inbox className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight">
                    ক্যাশবক্স
                  </span>
                </button>
              </div>
            </section>

            {/* Frosted White Glass Search Pill + Action Circles */}
            <section className="no-print space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="খোঁজ (নাম, পৃষ্ঠা নং, মোবাইল বা এলাকা)..."
                    className="w-full pl-11 pr-10 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 glass-input rounded-full focus:outline-none focus:border-[#B91C1C] focus:ring-2 focus:ring-rose-500/20 transition-all"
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
                  title="এলাকা ও সাজানো ফিল্টার"
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-all ${
                    showFilters || areaFilter !== 'all' || sortBy !== 'serial'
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
                      <Table2 className="w-4 h-4 text-[#991B1B]" />
                      <span className="hidden sm:inline">খাতা টেবিল</span>
                    </>
                  ) : (
                    <>
                      <LayoutList className="w-4 h-4 text-[#991B1B]" />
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
                    সবাই ({formatNumberText(customers.length, fmt)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('unpaid')}
                    className={`px-3 py-1.5 rounded-full cursor-pointer transition-all ${
                      statusFilter === 'unpaid'
                        ? 'glass-btn-crimson text-white'
                        : 'text-[#B91C1C] hover:bg-rose-50'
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
                </div>

                {(searchQuery || areaFilter !== 'all' || statusFilter !== 'all' || sortBy !== 'serial') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setAreaFilter('all');
                      setStatusFilter('all');
                      setSortBy('serial');
                    }}
                    className="text-xs font-bold text-[#991B1B] hover:underline cursor-pointer px-2"
                  >
                    ফিল্টার রিসেট
                  </button>
                )}
              </div>

              {/* Expandable Area & Sort Controls */}
              {showFilters && (
                <div className="glass-card rounded-2xl p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
              totalCustomersCount={customers.length}
              shop={shop}
              halkhata={activeHalkhata}
              viewMode={viewMode}
              isClosed={isClosed}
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
          <Suspense
            fallback={
              <div className="glass-card rounded-3xl p-8 text-center text-sm font-semibold text-slate-600">
                লোড হচ্ছে...
              </div>
            }
          >
            {activeTab === 'insights' && (
              <InsightsView
                customers={customers}
                transactions={transactions}
                shop={shop}
                halkhata={activeHalkhata}
                isClosed={isClosed}
                onSelectCustomer={(c) => setSelectedCustomerId(c.id)}
                onQuickPay={(c) => setPayingCustomer(c)}
                onFilterByArea={(area) => {
                  setAreaFilter(area);
                  setStatusFilter('all');
                  setSearchQuery('');
                  setShowFilters(true);
                  setActiveTab('ledger');
                }}
                onGoToPdf={() => setActiveTab('pdf')}
                onGoToTransactions={() => setActiveTab('transactions')}
              />
            )}

            {activeTab === 'pdf' && (
              <PrintPdfView customers={customers} shop={shop} halkhata={activeHalkhata} />
            )}

            {activeTab === 'transactions' && (
              <TransactionsView
                transactions={transactions}
                numeralFormat={fmt}
                onSelectCustomerId={(customerId) => setSelectedCustomerId(customerId)}
              />
            )}
          </Suspense>
        )}
      </main>

      {/* Signature Floating Frosted White Liquid Glass Mobile Dock */}
      <nav className="no-print md:hidden fixed bottom-3 inset-x-3 z-30 max-w-md mx-auto glass-dock rounded-full p-1.5 flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('ledger')}
          className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-2 px-2 rounded-full cursor-pointer transition-all ${
            activeTab === 'ledger'
              ? 'bg-rose-50 border border-rose-200 text-[#991B1B] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span className="text-[10px] font-bold leading-none">টালি</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('insights')}
          className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-2 px-2 rounded-full cursor-pointer transition-all ${
            activeTab === 'insights'
              ? 'bg-rose-50 border border-rose-200 text-[#991B1B] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Inbox className="w-4 h-4" />
          <span className="text-[10px] font-bold leading-none">ক্যাশবক্স</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('pdf')}
          className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-2 px-2 rounded-full cursor-pointer transition-all ${
            activeTab === 'pdf'
              ? 'bg-rose-50 border border-rose-200 text-[#991B1B] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span className="text-[10px] font-bold leading-none">PDF</span>
        </button>

        <button
          type="button"
          onClick={() => setMenuDrawerOpen(true)}
          className="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 px-2 rounded-full text-slate-600 hover:text-slate-900 cursor-pointer transition-all"
        >
          <Menu className="w-4 h-4" />
          <span className="text-[10px] font-bold leading-none">মেনু</span>
        </button>

        {!isClosed && (
          <button
            type="button"
            onClick={() => {
              setEditingCustomer(null);
              setCustomerModalOpen(true);
            }}
            aria-label="নতুন কাস্টমার যোগ করুন"
            title="নতুন কাস্টমার যোগ করুন"
            className="w-12 h-12 rounded-full glass-btn-crimson text-white flex items-center justify-center shrink-0 active:scale-95 transition-transform cursor-pointer"
          >
            <UserPlus className="w-5 h-5" />
          </button>
        )}
      </nav>

      {/* Slide-out Menu Drawer (Screenshot 3) */}
      <MenuDrawer
        open={menuDrawerOpen}
        shop={shop}
        activeHalkhata={activeHalkhata}
        onClose={() => setMenuDrawerOpen(false)}
        onNavigate={(tab) => setActiveTab(tab)}
        onOpenMarketRates={() => setMarketRatesOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onExportCsv={handleExportCsv}
        onToggleNumeral={handleToggleNumeralFormat}
        onSignOut={() => void signOut(auth)}
      />

      {/* Modals */}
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

      <Suspense fallback={null}>
        {selectedCustomerId && (
          <CustomerDetailModal
            customer={customers.find((c) => c.id === selectedCustomerId) ?? null}
            transactions={transactions}
            shop={shop}
            halkhata={activeHalkhata}
            isClosed={isClosed}
            onClose={() => setSelectedCustomerId(null)}
            onSubmitTransaction={handlePaymentSubmit}
            onSubmitTransactions={handleBatchTransactionsSubmit}
            onDeleteTransaction={handleDeleteTransaction}
            onEditCustomer={(c) => {
              setEditingCustomer(c);
              setCustomerModalOpen(true);
            }}
            onShowReceipt={(c) => setReceiptCustomer(c)}
            onOpenMarketRates={() => setMarketRatesOpen(true)}
          />
        )}

        {receiptCustomer && (
          <ReceiptModal
            customer={
              customers.find((c) => c.id === receiptCustomer.id) ?? receiptCustomer
            }
            transactions={transactions}
            shop={shop}
            halkhata={activeHalkhata}
            onClose={() => setReceiptCustomer(null)}
          />
        )}

        {marketRatesOpen && (
          <MarketRatesModal
            open={marketRatesOpen}
            materialRates={shop.materialRates}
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
            onClose={() => setSettingsOpen(false)}
            onSaveShop={handleSaveShopSettings}
            onCreateNewHalkhata={handleCreateNewHalkhata}
            onCloseCurrentHalkhata={handleCloseCurrentHalkhata}
            onSelectHalkhata={handleSelectHalkhata}
          />
        )}
      </Suspense>

      <PaymentModal
        open={Boolean(payingCustomer)}
        customer={
          payingCustomer
            ? customers.find((c) => c.id === payingCustomer.id) ?? payingCustomer
            : null
        }
        numeralFormat={fmt}
        materialRates={shop.materialRates}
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
              আপনি কি নিশ্চিতভাবে <strong className="text-slate-900">{deletingCustomer.name}</strong>-এর হিসাব ও লেনদেন তালিকা থেকে মুছে ফেলতে চান?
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
