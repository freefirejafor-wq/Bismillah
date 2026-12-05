import React, { useEffect, useRef, useState } from 'react';
import { EmailAuthProvider, linkWithCredential } from 'firebase/auth';
import {
  Download,
  HardDriveDownload,
  History,
  KeyRound,
  Lock,
  Plus,
  RotateCcw,
  Share2,
  ShieldCheck,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { auth } from '../firebase.ts';
import type {
  HalkhataSession,
  NumeralFormat,
  ShopPaymentAccounts,
  ShopProfile,
} from '../types.ts';
import type { AutoBackupSnapshot } from '../utils/backupVault.ts';
import {
  formatNumberText,
  generatePinSalt,
  getTodayDateLabel,
  hashPin,
  toEnDigits,
} from '../utils/bengali.ts';

interface ShopSettingsModalProps {
  open: boolean;
  shop: ShopProfile;
  activeHalkhata: HalkhataSession | null;
  halkhatas: HalkhataSession[];
  pinEnabled?: boolean;
  onClose: () => void;
  onSaveShop: (updates: {
    shopName: string;
    shopAddress: string;
    shopPhone: string;
    shopProprietor: string;
    shopTagline: string;
    numeralFormat: NumeralFormat;
    activeHalkhataTitle: string;
    activeHalkhataDateLabel: string;
  }) => Promise<void>;
  onCreateNewHalkhata: (title: string, dateLabel: string, carryForwardUnpaid: boolean) => Promise<void>;
  onCloseCurrentHalkhata: () => Promise<void>;
  onSelectHalkhata: (halkhataId: string) => Promise<void>;
  onSavePinConfig?: (config: { pinEnabled: boolean; pinHash: string; pinSalt: string }) => Promise<void>;
  onExportJsonBackup?: () => void;
  onShareJsonBackup?: () => Promise<void>;
  onImportJsonBackup?: (fileContent: string) => Promise<string>;
  autoBackups?: AutoBackupSnapshot[];
  onCreateManualBackup?: () => Promise<void>;
  onDownloadAutoBackup?: (snapshot: AutoBackupSnapshot) => void;
  paymentAccounts?: ShopPaymentAccounts;
  onSavePaymentAccounts?: (accounts: ShopPaymentAccounts) => void;
}

export function ShopSettingsModal({
  open,
  shop,
  activeHalkhata,
  halkhatas,
  pinEnabled = false,
  onClose,
  onSaveShop,
  onCreateNewHalkhata,
  onCloseCurrentHalkhata,
  onSelectHalkhata,
  onSavePinConfig,
  onExportJsonBackup,
  onShareJsonBackup,
  onImportJsonBackup,
  autoBackups = [],
  onCreateManualBackup,
  onDownloadAutoBackup,
  paymentAccounts,
  onSavePaymentAccounts,
}: ShopSettingsModalProps) {
  const [shopName, setShopName] = useState(shop.shopName);
  const [shopAddress, setShopAddress] = useState(shop.shopAddress);
  const [shopPhone, setShopPhone] = useState(shop.shopPhone);
  const [shopProprietor, setShopProprietor] = useState(shop.shopProprietor ?? '');
  const [shopTagline, setShopTagline] = useState(shop.shopTagline ?? '');
  const [numeralFormat, setNumeralFormat] = useState<NumeralFormat>(shop.numeralFormat);
  const [hTitle, setHTitle] = useState(activeHalkhata?.title ?? 'হালখাতা');
  const [hDate, setHDate] = useState(
    activeHalkhata?.dateLabel ?? getTodayDateLabel(shop.numeralFormat)
  );

  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState('');
  const [carryForward, setCarryForward] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [linkPassword, setLinkPassword] = useState('');
  const [linkingPwd, setLinkingPwd] = useState(false);
  const [linkSuccess, setLinkSuccess] = useState<string | null>(null);

  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [pinMsg, setPinMsg] = useState<string | null>(null);

  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [importingBackup, setImportingBackup] = useState(false);
  const [sharingBackup, setSharingBackup] = useState(false);
  const [savingVault, setSavingVault] = useState(false);
  const [restoringSnapshotId, setRestoringSnapshotId] = useState<string | null>(null);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  const [bkash, setBkash] = useState(paymentAccounts?.bkash ?? '');
  const [nagad, setNagad] = useState(paymentAccounts?.nagad ?? '');
  const [rocket, setRocket] = useState(paymentAccounts?.rocket ?? '');
  const [bankDetails, setBankDetails] = useState(paymentAccounts?.bankDetails ?? '');
  const [paySavedMsg, setPaySavedMsg] = useState(false);

  useEffect(() => {
    if (!open) return;
    setShopName(shop.shopName);
    setShopAddress(shop.shopAddress);
    setShopPhone(shop.shopPhone);
    setShopProprietor(shop.shopProprietor ?? '');
    setShopTagline(shop.shopTagline ?? '');
    setNumeralFormat(shop.numeralFormat);
    setHTitle(activeHalkhata?.title ?? 'হালখাতা');
    setHDate(activeHalkhata?.dateLabel ?? getTodayDateLabel(shop.numeralFormat));
    setNewTitle('');
    setNewDate(getTodayDateLabel(shop.numeralFormat));
    setError(null);
    setLinkPassword('');
    setLinkSuccess(null);
    setNewPin('');
    setConfirmPin('');
    setPinMsg(null);
    setBackupMsg(null);
    setConfirmRestoreId(null);
    setBkash(paymentAccounts?.bkash ?? '');
    setNagad(paymentAccounts?.nagad ?? '');
    setRocket(paymentAccounts?.rocket ?? '');
    setBankDetails(paymentAccounts?.bankDetails ?? '');
    setPaySavedMsg(false);
  }, [open, shop, activeHalkhata, paymentAccounts]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopName.trim()) {
      setError('দোকানের নাম ফাঁকা রাখা যাবে না।');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSaveShop({
        shopName: shopName.trim().slice(0, 120),
        shopAddress: shopAddress.trim().slice(0, 200),
        shopPhone: shopPhone.trim().slice(0, 60),
        shopProprietor: shopProprietor.trim().slice(0, 100),
        shopTagline: shopTagline.trim().slice(0, 200),
        numeralFormat,
        activeHalkhataTitle: hTitle.trim().slice(0, 120) || 'হালখাতা',
        activeHalkhataDateLabel: hDate.trim().slice(0, 40) || getTodayDateLabel(numeralFormat),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSession = async () => {
    const t = newTitle.trim();
    const d = newDate.trim() || getTodayDateLabel(numeralFormat);
    if (!t) {
      setError('নতুন হালখাতার নাম লিখুন (যেমন: হালখাতা ২০২৬)');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onCreateNewHalkhata(t.slice(0, 120), d.slice(0, 40), carryForward);
      setNewTitle('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'নতুন হালখাতা খোলা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleCloseArchive = async () => {
    setSaving(true);
    setError(null);
    try {
      await onCloseCurrentHalkhata();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'হালখাতা বন্ধ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const currentUser = auth.currentUser;
  const hasPasswordProvider = Boolean(
    currentUser?.providerData.some((p) => p.providerId === 'password')
  );

  const handleLinkPassword = async () => {
    if (!currentUser || !currentUser.email) return;
    if (linkPassword.length < 6) {
      setError('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
      return;
    }
    setLinkingPwd(true);
    setError(null);
    setLinkSuccess(null);
    try {
      const credential = EmailAuthProvider.credential(currentUser.email, linkPassword);
      await linkWithCredential(currentUser, credential);
      setLinkPassword('');
      setLinkSuccess('পাসওয়ার্ড যুক্ত হয়েছে! এখন এই ইমেইল ও পাসওয়ার্ড দিয়েও লগইন করলে আগের সব ডাটা পাবেন।');
    } catch (err) {
      const code = (err as { code?: string } | null)?.code ?? '';
      if (code === 'auth/requires-recent-login') {
        setError('নিরাপত্তার জন্য একবার লগআউট করে আবার Google দিয়ে লগইন করে পাসওয়ার্ড সেট করুন।');
      } else if (code === 'auth/operation-not-allowed') {
        setError('Firebase Console থেকে আগে Email/Password চালু করতে হবে।');
      } else {
        setError(err instanceof Error ? err.message : 'পাসওয়ার্ড সেট করা যায়নি।');
      }
    } finally {
      setLinkingPwd(false);
    }
  };

  const handleEnablePin = async () => {
    if (!onSavePinConfig) return;
    const cleanPin = toEnDigits(newPin).replace(/\D/g, '');
    const cleanConfirm = toEnDigits(confirmPin).replace(/\D/g, '');
    if (cleanPin.length !== 4) {
      setError('পিন অবশ্যই ঠিক ৪ সংখ্যার (যেমন: 1234) হতে হবে।');
      return;
    }
    if (cleanPin !== cleanConfirm) {
      setError('দুই ঘরের পিন মিলছে না। আবার সঠিকভাবে লিখুন।');
      return;
    }
    setSavingPin(true);
    setError(null);
    setPinMsg(null);
    try {
      const salt = generatePinSalt();
      const hash = await hashPin(cleanPin, salt);
      await onSavePinConfig({ pinEnabled: true, pinHash: hash, pinSalt: salt });
      setNewPin('');
      setConfirmPin('');
      setPinMsg('৪-ডিজিট অ্যাপ পিন লক চালু হয়েছে!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'পিন সংরক্ষণ করা যায়নি।');
    } finally {
      setSavingPin(false);
    }
  };

  const handleDisablePin = async () => {
    if (!onSavePinConfig) return;
    setSavingPin(true);
    setError(null);
    setPinMsg(null);
    try {
      await onSavePinConfig({ pinEnabled: false, pinHash: '', pinSalt: '' });
      setPinMsg('অ্যাপ পিন লক বন্ধ করা হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'পিন বন্ধ করা যায়নি।');
    } finally {
      setSavingPin(false);
    }
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportJsonBackup) return;
    setImportingBackup(true);
    setError(null);
    setBackupMsg(null);
    try {
      const text = await file.text();
      const summary = await onImportJsonBackup(text);
      setBackupMsg(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ব্যাকআপ ফাইল রিস্টোর করা যায়নি।');
    } finally {
      setImportingBackup(false);
    }
  };

  const handleShareBackup = async () => {
    if (!onShareJsonBackup) return;
    setSharingBackup(true);
    setError(null);
    setBackupMsg(null);
    try {
      await onShareJsonBackup();
      setBackupMsg('ব্যাকআপ ফাইল শেয়ার / সেভের জন্য প্রস্তুত হয়েছে।');
    } catch (err) {
      const name = (err as { name?: string } | null)?.name ?? '';
      if (name !== 'AbortError') {
        setError(err instanceof Error ? err.message : 'ব্যাকআপ শেয়ার করা যায়নি।');
      }
    } finally {
      setSharingBackup(false);
    }
  };

  const handleCreateSnapshot = async () => {
    if (!onCreateManualBackup) return;
    setSavingVault(true);
    setError(null);
    setBackupMsg(null);
    try {
      await onCreateManualBackup();
      setBackupMsg('অটো ডিভাইস ভল্টে নতুন ব্যাকআপ স্ন্যাপশট সেভ হয়েছে!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ডিভাইস ভল্টে ব্যাকআপ সেভ করা যায়নি।');
    } finally {
      setSavingVault(false);
    }
  };

  const handleRestoreVaultSnapshot = async (snapshot: AutoBackupSnapshot) => {
    if (!onImportJsonBackup) return;
    if (confirmRestoreId !== snapshot.id) {
      setConfirmRestoreId(snapshot.id);
      return;
    }
    setConfirmRestoreId(null);
    setRestoringSnapshotId(snapshot.id);
    setError(null);
    setBackupMsg(null);
    try {
      const summary = await onImportJsonBackup(snapshot.payloadJson);
      setBackupMsg(`${snapshot.label} থেকে রিস্টোর সম্পন্ন: ${summary}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'স্ন্যাপশট রিস্টোর করা যায়নি।');
    } finally {
      setRestoringSnapshotId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-modal rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden animate-modal-rise">
        <div className="flex items-center justify-between px-6 py-4 bg-white/95 border-b border-slate-200/80 shrink-0">
          <div>
            <h2 className="font-display-bn text-base sm:text-lg font-bold text-slate-900">
              দোকানের তথ্য ও হালখাতা সেটিংস
            </h2>
            <p className="text-[11px] text-slate-500">
              আপনার দোকানের কার্ড, প্যাড, PDF ও হালখাতা পরিচালনা করুন
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-full hover:bg-slate-100 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-7 overflow-y-auto flex-1">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold accent-text">
              {error}
            </div>
          )}

          {/* Live Digital Visiting Card Preview */}
          <div className="rounded-2xl overflow-hidden border border-slate-200/90 shadow-lg">
            <div className="bg-gradient-to-r from-[var(--accent-700)] via-[var(--accent-800)] to-[var(--accent-900)] px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-display-bn text-xl font-bold truncate">
                  {shopName || 'দোকানের নাম'}
                </p>
                {shopTagline && (
                  <p className="text-[11px] text-rose-100/90 mt-0.5 leading-snug">
                    {shopTagline}
                  </p>
                )}
              </div>
              {shopProprietor && (
                <div className="text-right shrink-0">
                  <p className="text-xs font-bold text-[#FCE89C]">{shopProprietor}</p>
                  {shopPhone && (
                    <p className="text-[11px] text-white/95 font-mono-num">{shopPhone}</p>
                  )}
                </div>
              )}
            </div>
            <div className="px-5 py-2.5 bg-white border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
              <span className="font-semibold text-slate-800">{shopAddress || 'দোকানের ঠিকানা'}</span>
              {!shopProprietor && shopPhone && (
                <span className="font-semibold accent-text font-mono-num">{shopPhone}</span>
              )}
            </div>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <h3 className="text-sm font-bold accent-text border-b border-slate-200/80 pb-2">
              ১. দোকান ও বর্তমান হালখাতার শিরোনাম (PDF ও স্টেটমেন্টে দেখাবে)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">দোকানের নাম</label>
                <input
                  type="text"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  maxLength={120}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">প্রোপ্রাইটর / মালিক</label>
                <input
                  type="text"
                  value={shopProprietor}
                  onChange={(e) => setShopProprietor(e.target.value)}
                  placeholder="প্রোঃ মোঃ আব্দুল জব্বার"
                  maxLength={100}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  দোকানের মোবাইল (একাধিক নম্বর কমা দিয়ে)
                </label>
                <input
                  type="text"
                  value={shopPhone}
                  onChange={(e) => setShopPhone(e.target.value)}
                  placeholder="01306-866334, 01646-542094"
                  maxLength={60}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)] font-mono-num"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ব্যবসার বিবরণ / ট্যাগলাইন
                </label>
                <input
                  type="text"
                  value={shopTagline}
                  onChange={(e) => setShopTagline(e.target.value)}
                  placeholder="এখানে ইট, বালু, রড, সিমেন্ট, কংক্রিট ইত্যাদি বিক্রয় করা হয়।"
                  maxLength={200}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">দোকানের ঠিকানা</label>
                <input
                  type="text"
                  value={shopAddress}
                  onChange={(e) => setShopAddress(e.target.value)}
                  maxLength={200}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">চলমান হালখাতার নাম</label>
                <input
                  type="text"
                  value={hTitle}
                  onChange={(e) => setHTitle(e.target.value)}
                  disabled={activeHalkhata?.status === 'closed'}
                  maxLength={120}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)] disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  হালখাতার তারিখ (PDF শিরোনাম)
                </label>
                <input
                  type="text"
                  value={hDate}
                  onChange={(e) => setHDate(e.target.value)}
                  disabled={activeHalkhata?.status === 'closed'}
                  maxLength={40}
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[var(--accent-600)] disabled:opacity-50 font-mono-num"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-slate-700">সংখ্যার ধরন:</span>
                <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-full">
                  <button
                    type="button"
                    onClick={() => setNumeralFormat('bn')}
                    className={`px-3.5 py-1.5 text-xs font-bold rounded-full cursor-pointer transition-all ${
                      numeralFormat === 'bn' ? 'glass-btn-crimson text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    বাংলা (১২৩)
                  </button>
                  <button
                    type="button"
                    onClick={() => setNumeralFormat('en')}
                    className={`px-3.5 py-1.5 text-xs font-bold rounded-full cursor-pointer transition-all ${
                      numeralFormat === 'en' ? 'glass-btn-crimson text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    ইংরেজি (123)
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 text-sm font-bold text-white glass-btn-crimson rounded-full cursor-pointer transition-all"
              >
                {saving ? 'সেভ হচ্ছে...' : 'তথ্য সংরক্ষণ করুন'}
              </button>
            </div>
          </form>

          <div className="space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-200/80 pb-2">
              ২. সকল হালখাতা খাতা পরিবর্তন বা নতুন হালখাতা খুলুন
            </h3>

            <div className="space-y-2">
              {halkhatas.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between px-4 py-2.5 border border-slate-200/85 rounded-2xl bg-white/80"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{h.title}</p>
                    <p className="text-xs text-slate-500">
                      তারিখ: {h.dateLabel} · {h.status === 'closed' ? 'আর্কাইভ করা (ক্লোজড)' : 'চলমান'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {h.id === activeHalkhata?.id ? (
                      <>
                        <span className="text-xs font-bold text-emerald-700">বর্তমান</span>
                        {h.status === 'active' && (
                          <button
                            type="button"
                            onClick={handleCloseArchive}
                            disabled={saving}
                            className="px-2.5 py-1 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-full hover:bg-amber-100 flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Lock className="w-3 h-3" />
                            <span>খাতা ক্লোজ করুন</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectHalkhata(h.id)}
                        className="px-3 py-1 text-xs font-semibold text-slate-800 glass-btn-frosted rounded-full cursor-pointer"
                      >
                        চালু করুন
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="p-4 border border-slate-200/85 rounded-2xl bg-slate-50/85 space-y-3">
              <p className="text-xs font-bold text-slate-900">নতুন হালখাতা শুরু করুন</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="নতুন খাতার নাম (যেমন: হালখাতা ২০২৬)"
                  className="px-3 py-2 text-sm glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)]"
                />
                <input
                  type="text"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  placeholder="তারিখ (যেমন: ০১.০১.২৬)"
                  className="px-3 py-2 text-sm glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent-600)] font-mono-num"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={carryForward}
                  onChange={(e) => setCarryForward(e.target.checked)}
                  className="rounded border-slate-300 accent-[var(--accent-700)]"
                />
                <span>বর্তমান হালখাতার যাদের বকেয়া বাকি বা অগ্রিম জের আছে, তাদের হিসাব নতুন খাতায় নিয়ে যান</span>
              </label>
              <button
                type="button"
                onClick={handleCreateSession}
                disabled={saving}
                className="px-4 py-2 text-xs font-bold text-slate-800 glass-btn-frosted rounded-full flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 accent-text" />
                <span>নতুন হালখাতা খুলুন</span>
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-200/80 pb-2">
              ৩. অ্যাকাউন্ট ও ডাটা নিরাপত্তা
            </h3>
            <div className="p-4 border border-emerald-200 rounded-2xl bg-emerald-50/80 space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-700 leading-relaxed space-y-1">
                  <p>
                    আপনার বর্তমান অ্যাকাউন্ট:{' '}
                    <strong className="text-slate-900">{currentUser?.email || 'লগইন করা'}</strong>
                  </p>
                  <p>
                    এই অ্যাকাউন্ট দিয়ে লগআউট করে আবার লগইন করলে বা অন্য ফোনে ঢুকলেও কোনো ডাটা হারাবে না—সব হিসাব ক্লাউড ডাটাবেসে সুরক্ষিত থাকে।
                  </p>
                </div>
              </div>

              {currentUser?.email && !hasPasswordProvider && (
                <div className="pt-2 border-t border-emerald-200/80 space-y-2">
                  <p className="text-xs font-semibold text-slate-800">
                    এই ইমেইলে আলাদা পাসওয়ার্ড সেট করুন (যাতে Gmail বাটন ছাড়াও শুধু ইমেইল-পাসওয়ার্ড দিয়ে ঢুকতে পারেন):
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        value={linkPassword}
                        onChange={(e) => setLinkPassword(e.target.value)}
                        placeholder="নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)"
                        className="w-full pl-8 pr-3 py-2 text-xs glass-input rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleLinkPassword}
                      disabled={linkingPwd}
                      className="px-3.5 py-2 text-xs font-bold text-white glass-btn-crimson disabled:opacity-60 rounded-full cursor-pointer whitespace-nowrap"
                    >
                      {linkingPwd ? 'সেট হচ্ছে...' : 'পাসওয়ার্ড সেট করুন'}
                    </button>
                  </div>
                  {linkSuccess && (
                    <p className="text-xs font-semibold text-emerald-800">{linkSuccess}</p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Section 4: 4-Digit App PIN Lock & Full JSON Backup/Restore */}
          {(onSavePinConfig || onExportJsonBackup) && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-slate-900 border-b border-slate-200/80 pb-2">
                ৪. ৪-ডিজিট অ্যাপ পিন লক ও সম্পূর্ণ JSON ব্যাকআপ
              </h3>

              {onSavePinConfig && (
                <div className="p-4 border border-slate-200/90 rounded-2xl bg-slate-50/85 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Lock className="w-4 h-4 accent-text" />
                      <span className="text-xs sm:text-sm font-bold text-slate-900">
                        অ্যাপ পিন লক {pinEnabled ? '(চালু আছে)' : '(বন্ধ আছে)'}
                      </span>
                    </div>
                    {pinEnabled && (
                      <button
                        type="button"
                        disabled={savingPin}
                        onClick={() => void handleDisablePin()}
                        className="px-3 py-1 text-xs font-bold accent-text bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-full inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Unlock className="w-3 h-3" />
                        <span>পিন বন্ধ করুন</span>
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    কর্মচারী বা অন্য কেউ ফোন হাতে নিলেও ৪-ডিজিট পিন ছাড়া দোকানের হিসাব দেখতে পারবে না।
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value)}
                      placeholder={pinEnabled ? 'নতুন ৪-ডিজিট পিন' : '৪-ডিজিট পিন দিন'}
                      className="px-3 py-2 text-xs font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-[var(--accent-600)]"
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value)}
                      placeholder="আবার ৪-ডিজিট পিন দিন"
                      className="px-3 py-2 text-xs font-bold glass-input rounded-xl font-mono-num focus:outline-none focus:border-[var(--accent-600)]"
                    />
                    <button
                      type="button"
                      disabled={savingPin}
                      onClick={() => void handleEnablePin()}
                      className="px-4 py-2 text-xs font-bold text-white glass-btn-crimson rounded-full cursor-pointer disabled:opacity-50"
                    >
                      {savingPin ? 'সেভ হচ্ছে...' : pinEnabled ? 'পিন পরিবর্তন করুন' : 'পিন চালু করুন'}
                    </button>
                  </div>
                  {pinMsg && (
                    <p className="text-xs font-semibold text-emerald-700">{pinMsg}</p>
                  )}
                </div>
              )}

              {(onExportJsonBackup || onShareJsonBackup || onCreateManualBackup) && (
                <div className="p-4 border border-slate-200/90 rounded-2xl bg-white/85 space-y-4">
                  <div className="space-y-1">
                    <p className="text-xs sm:text-sm font-bold text-slate-900">
                      মাল্টি-লেয়ার ব্যাকআপ (ফায়ারবেস + Drive/WhatsApp + অফলাইন ভল্ট)
                    </p>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      কাস্টমার, লেনদেন, দোকানের খরচ, মহাজন, নগদ মেমো, স্টক ও একক—সবকিছুর পূর্ণ ব্যাকআপ ডাউনলোড বা সরাসরি Google Drive / WhatsApp-এ পাঠিয়ে রাখুন।
                    </p>
                  </div>
                  <input
                    ref={backupInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleBackupFileSelected}
                    className="hidden"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    {onShareJsonBackup && (
                      <button
                        type="button"
                        disabled={sharingBackup}
                        onClick={() => void handleShareBackup()}
                        className="px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-full inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>{sharingBackup ? 'প্রস্তুত হচ্ছে...' : 'Drive / WhatsApp-এ পাঠান'}</span>
                      </button>
                    )}
                    {onExportJsonBackup && (
                      <button
                        type="button"
                        onClick={onExportJsonBackup}
                        className="px-4 py-2 text-xs font-bold text-white glass-btn-crimson rounded-full inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>সম্পূর্ণ ব্যাকআপ ডাউনলোড (JSON)</span>
                      </button>
                    )}
                    {onImportJsonBackup && (
                      <button
                        type="button"
                        disabled={importingBackup || Boolean(restoringSnapshotId)}
                        onClick={() => backupInputRef.current?.click()}
                        className="px-4 py-2 text-xs font-bold text-slate-800 glass-btn-frosted rounded-full inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Upload className="w-3.5 h-3.5 accent-text" />
                        <span>{importingBackup ? 'রিস্টোর হচ্ছে...' : 'ব্যাকআপ ফাইল রিস্টোর করুন'}</span>
                      </button>
                    )}
                  </div>

                  {/* Auto Device Backup Vault Sub-Card */}
                  <div className="p-3.5 rounded-2xl border border-amber-200/80 bg-amber-50/50 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <History className="w-4 h-4 text-amber-800 shrink-0" />
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            অটো ডিভাইস ব্যাকআপ ভল্ট (ফায়ারবেসের পাশাপাশি অফলাইন সুরক্ষা)
                          </p>
                          <p className="text-[11px] text-slate-600">
                            ফায়ারবেসের পাশাপাশি ব্রাউজার/ফোনের নিরাপদ ভল্টে সর্বশেষ ৭ দিনের অটো স্ন্যাপশট জমা থাকে।
                          </p>
                        </div>
                      </div>
                      {onCreateManualBackup && (
                        <button
                          type="button"
                          disabled={savingVault}
                          onClick={() => void handleCreateSnapshot()}
                          className="px-3 py-1.5 text-[11px] font-bold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-full inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          <HardDriveDownload className="w-3.5 h-3.5" />
                          <span>{savingVault ? 'সেভ হচ্ছে...' : 'এখনই স্ন্যাপশট সেভ করুন'}</span>
                        </button>
                      )}
                    </div>

                    {autoBackups.length === 0 ? (
                      <p className="text-[11px] text-slate-500 italic">
                        এখনও কোনো স্ন্যাপশট নেই—ডাটা থাকলে স্বয়ংক্রিয়ভাবে প্রতিদিন সেভ হবে অথবা উপরের বাটনে ক্লিক করে সেভ করুন।
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                        {autoBackups.map((snap) => {
                          const isConfirming = confirmRestoreId === snap.id;
                          const isRestoring = restoringSnapshotId === snap.id;
                          return (
                            <div
                              key={snap.id}
                              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/90 border border-slate-200/80"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-800 truncate">
                                  {snap.label}
                                </p>
                                <p className="text-[11px] text-slate-500 font-mono-num">
                                  কাস্টমার {formatNumberText(snap.customerCount, shop.numeralFormat)} · লেনদেন{' '}
                                  {formatNumberText(snap.transactionCount, shop.numeralFormat)} · মহাজন{' '}
                                  {formatNumberText(snap.supplierCount, shop.numeralFormat)} · মেমো{' '}
                                  {formatNumberText(snap.memoCount, shop.numeralFormat)}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {onImportJsonBackup && (
                                  <button
                                    type="button"
                                    disabled={isRestoring || importingBackup}
                                    onClick={() => void handleRestoreVaultSnapshot(snap)}
                                    className={`px-2.5 py-1 text-[11px] font-bold rounded-full inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${
                                      isConfirming
                                        ? 'bg-[var(--accent-700)] text-white'
                                        : 'accent-text bg-rose-50 hover:bg-rose-100 border border-rose-200'
                                    }`}
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>
                                      {isRestoring
                                        ? 'রিস্টোর হচ্ছে...'
                                        : isConfirming
                                          ? 'নিশ্চিত রিস্টোর?'
                                          : 'রিস্টোর'}
                                    </span>
                                  </button>
                                )}
                                {onDownloadAutoBackup && (
                                  <button
                                    type="button"
                                    onClick={() => onDownloadAutoBackup(snap)}
                                    className="px-2.5 py-1 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-full inline-flex items-center gap-1 cursor-pointer transition-colors"
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>ডাউনলোড</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {backupMsg && (
                    <p className="text-xs font-semibold text-emerald-700">{backupMsg}</p>
                  )}
                </div>
              )}

              {onSavePaymentAccounts && (
                <div className="p-4 border border-slate-200/90 rounded-2xl bg-white/85 space-y-3">
                  <p className="text-xs sm:text-sm font-bold text-slate-900">
                    বিকাশ / নগদ / ব্যাংক পেমেন্ট নম্বর (রসিদ ও WhatsApp-এ দেখাবে)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={bkash}
                      onChange={(e) => setBkash(e.target.value)}
                      placeholder="বিকাশ নম্বর (যেমন: 01306-866334)"
                      className="px-3 py-2 text-xs glass-input rounded-xl font-mono-num"
                    />
                    <input
                      type="text"
                      value={nagad}
                      onChange={(e) => setNagad(e.target.value)}
                      placeholder="নগদ নম্বর"
                      className="px-3 py-2 text-xs glass-input rounded-xl font-mono-num"
                    />
                    <input
                      type="text"
                      value={rocket}
                      onChange={(e) => setRocket(e.target.value)}
                      placeholder="রকেট নম্বর (ঐচ্ছিক)"
                      className="px-3 py-2 text-xs glass-input rounded-xl font-mono-num"
                    />
                    <input
                      type="text"
                      value={bankDetails}
                      onChange={(e) => setBankDetails(e.target.value)}
                      placeholder="ব্যাংক হিসাব (ঐচ্ছিক)"
                      className="px-3 py-2 text-xs glass-input rounded-xl"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSavePaymentAccounts({
                          bkash: bkash.trim(),
                          nagad: nagad.trim(),
                          rocket: rocket.trim(),
                          bankDetails: bankDetails.trim(),
                        });
                        setPaySavedMsg(true);
                      }}
                      className="px-4 py-2 text-xs font-bold text-white glass-btn-crimson rounded-full cursor-pointer"
                    >
                      পেমেন্ট নম্বর সেভ করুন
                    </button>
                    {paySavedMsg && (
                      <span className="text-xs font-bold text-emerald-700">✓ সেভ হয়েছে</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
