import {
  BookOpen,
  Boxes,
  Building2,
  Calculator,
  Camera,
  ChevronRight,
  ClipboardList,
  Crown,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Inbox,
  Languages,
  LayoutDashboard,
  Lock,
  LogOut,
  Moon,
  Receipt,
  ReceiptText,
  Settings,
  Sun,
  Tag,
  Trash2,
  TrendingDown,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  ColorMode,
  HalkhataSession,
  ShopProfile,
  ThemeAccent,
} from '../types.ts';
import { formatNumberText } from '../utils/bengali.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface MenuDrawerProps {
  open: boolean;
  shop: ShopProfile;
  activeHalkhata: HalkhataSession;
  userEmail?: string;
  trashCount?: number;
  lowStockCount?: number;
  pinEnabled?: boolean;
  themeAccent?: ThemeAccent;
  colorMode?: ColorMode;
  hideBalances?: boolean;
  onClose: () => void;
  onNavigate: (tab: ActiveTab) => void;
  onOpenMarketRates: () => void;
  onOpenSettings: () => void;
  onOpenScanner?: () => void;
  onOpenTrash?: () => void;
  onLockApp?: () => void;
  onExportCsv: () => void;
  onExportJsonBackup?: () => void;
  onToggleNumeral: () => void;
  onChangeAccent?: (accent: ThemeAccent) => void;
  onToggleColorMode?: () => void;
  onToggleHideBalances?: () => void;
  onSignOut: () => void;
}

export function MenuDrawer({
  open,
  shop,
  activeHalkhata,
  userEmail,
  trashCount = 0,
  lowStockCount = 0,
  pinEnabled = false,
  themeAccent = 'crimson',
  colorMode = 'light',
  hideBalances = false,
  onClose,
  onNavigate,
  onOpenMarketRates,
  onOpenSettings,
  onOpenScanner,
  onOpenTrash,
  onLockApp,
  onExportCsv,
  onExportJsonBackup,
  onToggleNumeral,
  onChangeAccent,
  onToggleColorMode,
  onToggleHideBalances,
  onSignOut,
}: MenuDrawerProps) {
  if (!open) return null;

  const fmt = shop.numeralFormat;

  const handleGo = (tab: ActiveTab) => {
    onNavigate(tab);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex justify-end"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-modal w-[86%] max-w-sm h-full flex flex-col overflow-hidden border-l border-slate-200/90">
        {/* Royal Brand Digital Visiting Card Header */}
        <div className="px-5 py-5 pro-brand-gradient border-b border-white/15 text-white flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <img
              src="./halkhata-icon-192.png"
              alt={shop.shopName}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-2xl ring-2 ring-white/35 shadow-md shrink-0 object-cover bg-[#8b0c14]"
            />
            <div className="min-w-0">
              <p className="font-display-bn text-base font-bold text-white truncate">
                {shop.shopName}
              </p>
              {shop.shopProprietor && (
                <p className="text-xs font-semibold text-[#FCE89C] truncate mt-0.5">
                  {shop.shopProprietor}
                </p>
              )}
              {shop.shopPhone && (
                <p className="text-[11px] font-semibold text-white/90 font-mono-num truncate mt-0.5">
                  {formatNumberText(shop.shopPhone, fmt)}
                </p>
              )}
              <p className="text-[11px] text-rose-100/85 truncate mt-0.5">{shop.shopAddress}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="মেনু বন্ধ করুন"
            className="p-2 -mr-1 text-white/85 hover:text-white hover:bg-white/15 rounded-full cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Warm Amber-Gold Active Halkhata Banner */}
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenSettings();
          }}
          className="w-full px-5 py-3.5 bg-amber-50/95 border-b border-amber-200/80 text-amber-950 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-amber-100/80 transition"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-full bg-amber-100 border border-amber-300 flex items-center justify-center shrink-0">
              <Crown className="w-4 h-4 text-amber-700" />
            </div>
            <div className="min-w-0">
              <p className="font-display-bn text-sm font-bold text-amber-950 truncate">
                {formatNumberText(activeHalkhata.title, fmt)}
              </p>
              <p className="text-[11px] font-medium text-amber-800">
                {activeHalkhata.status === 'closed' ? 'আর্কাইভ করা খাতা' : 'চলমান খাতা · নতুন খাতা খুলুন'}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-amber-700 shrink-0" />
        </button>

        {/* Scrollable Frosted White Menu List */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          <div className="space-y-1">
            <p className="text-xs font-bold accent-text px-2 pb-1.5">হালখাতা ও ব্যবসা পরিচালনা</p>

            <button
              type="button"
              onClick={() => handleGo('overview')}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <LayoutDashboard className="w-4 h-4 accent-text" />
              <span>বিজনেস ড্যাশবোর্ড ও গল্লা</span>
            </button>

            <button
              type="button"
              onClick={() => handleGo('ledger')}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <BookOpen className="w-4 h-4 text-slate-500" />
              <span>বাকি ও কাস্টমার খাতা</span>
            </button>

            <button
              type="button"
              onClick={() => handleGo('orders')}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <ClipboardList className="w-4 h-4 text-amber-600" />
              <span>মালের অর্ডার ও ডেলিভারি বুক</span>
            </button>

            <button
              type="button"
              onClick={() => handleGo('calculator')}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <Calculator className="w-4 h-4 text-sky-600" />
              <span>CFT/রড ক্যালকুলেটর ও দরপত্র</span>
            </button>

            <button
              type="button"
              onClick={() => handleGo('cashmemo')}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <Receipt className="w-4 h-4 text-[#B91C1C]" />
              <span>নগদ মেমো ও ডেলিভারি চালান</span>
            </button>

            <button
              type="button"
              onClick={() => handleGo('suppliers')}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <Building2 className="w-4 h-4 text-indigo-600" />
              <span>মহাজন / সাপ্লায়ার খাতা</span>
            </button>

            <button
              type="button"
              onClick={() => handleGo('expenses')}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <TrendingDown className="w-4 h-4 text-amber-600" />
              <span>দোকানের খরচ ও ক্যাশবক্স</span>
            </button>

            <button
              type="button"
              onClick={() => handleGo('stock')}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center justify-between gap-2 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <span className="flex items-center gap-3.5">
                <Boxes className="w-4 h-4 text-emerald-600" />
                <span>গোডাউন স্টক ও মালামাল</span>
              </span>
              {lowStockCount > 0 && (
                <span className="px-2 py-0.5 text-[10px] font-bold bg-rose-100 text-[#991B1B] rounded-full font-mono-num">
                  {formatNumberText(lowStockCount, fmt)} কম
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleGo('insights')}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <Inbox className="w-4 h-4 text-slate-500" />
              <span>বিশ্লেষণ ও গ্রুপ তাগাদা</span>
            </button>

            <button
              type="button"
              onClick={() => handleGo('transactions')}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <ReceiptText className="w-4 h-4 text-slate-500" />
              <span>দৈনিক লেনদেন ইতিহাস</span>
            </button>

            <button
              type="button"
              onClick={() => handleGo('pdf')}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <FileText className="w-4 h-4 text-slate-500" />
              <span>রঙিন A4 PDF ও প্রিন্ট</span>
            </button>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-bold accent-text px-2">ডিজাইন ও প্রদর্শন সেটিংস</p>
            {onChangeAccent && (
              <div className="px-3 py-2.5 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">অ্যাপ থিম</span>
                <div className="flex items-center gap-2">
                  {(
                    [
                      ['crimson', 'bg-[#b91c1c]', 'লাল'],
                      ['emerald', 'bg-[#047857]', 'সবুজ'],
                      ['indigo', 'bg-[#4338ca]', 'নেভি'],
                    ] as Array<[ThemeAccent, string, string]>
                  ).map(([key, cls, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onChangeAccent(key)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold text-white ${cls} cursor-pointer transition-transform ${
                        themeAccent === key ? 'ring-2 ring-offset-1 ring-slate-400 scale-105' : 'opacity-70'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              {onToggleColorMode && (
                <button
                  type="button"
                  onClick={onToggleColorMode}
                  className="px-3 py-2 rounded-2xl glass-btn-frosted text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {colorMode === 'dark' ? (
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <Moon className="w-3.5 h-3.5" />
                  )}
                  <span>{colorMode === 'dark' ? 'লাইট মোড' : 'ডার্ক মোড'}</span>
                </button>
              )}
              {onToggleHideBalances && (
                <button
                  type="button"
                  onClick={onToggleHideBalances}
                  className="px-3 py-2 rounded-2xl glass-btn-frosted text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {hideBalances ? (
                    <EyeOff className="w-3.5 h-3.5 text-rose-600" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                  <span>{hideBalances ? 'অঙ্ক দেখান' : 'অঙ্ক লুকান'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-bold accent-text px-2 pb-1.5">স্মার্ট টুলস ও নিরাপত্তা</p>

            {onOpenScanner && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenScanner();
                }}
                className="w-full px-3 py-2.5 rounded-2xl hover:bg-rose-50/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
              >
                <Camera className="w-4 h-4 text-[#B91C1C]" />
                <span>AI খাতার ছবি স্ক্যান করুন</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMarketRates();
              }}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <Tag className="w-4 h-4 text-amber-600" />
              <span>আজকের বাজার দর (ডিফল্ট রেট)</span>
            </button>

            {onOpenTrash && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTrash();
                }}
                className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center justify-between gap-2 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
              >
                <span className="flex items-center gap-3.5">
                  <Trash2 className="w-4 h-4 text-slate-500" />
                  <span>রিসাইকেল বিন / ট্র্যাশ</span>
                </span>
                {trashCount > 0 && (
                  <span className="px-2 py-0.5 text-[10px] font-bold bg-slate-200 text-slate-800 rounded-full font-mono-num">
                    {formatNumberText(trashCount, fmt)}
                  </span>
                )}
              </button>
            )}

            {pinEnabled && onLockApp && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLockApp();
                }}
                className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
              >
                <Lock className="w-4 h-4 text-[#991B1B]" />
                <span>এখনই অ্যাপ লক করুন</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onExportCsv();
                onClose();
              }}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>Excel (CSV) ডাউনলোড</span>
            </button>

            {onExportJsonBackup && (
              <button
                type="button"
                onClick={() => {
                  onExportJsonBackup();
                  onClose();
                }}
                className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
              >
                <Download className="w-4 h-4 text-sky-700" />
                <span>সম্পূর্ণ ব্যাকআপ (JSON)</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onToggleNumeral();
                onClose();
              }}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <Languages className="w-4 h-4 text-slate-500" />
              <span>{fmt === 'bn' ? 'সংখ্যা পরিবর্তন (123 করুন)' : 'সংখ্যা পরিবর্তন (১২৩ করুন)'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <Settings className="w-4 h-4 text-slate-500" />
              <span>দোকান সেটিংস, পিন ও নতুন হালখাতা</span>
            </button>

            <div className="px-2 pt-2">
              <PWAInstallButton variant="light" />
            </div>
          </div>
        </div>

        {/* Footer Brand + Logout */}
        <div className="px-5 py-4 border-t border-slate-200/80 flex items-center justify-between gap-3 bg-slate-50/90">
          <div className="min-w-0">
            <p className="font-display-bn text-sm font-bold text-slate-900 truncate">
              {shop.shopName}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {userEmail || 'স্মার্ট ডিজিটাল হালখাতা'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="px-3.5 py-2 text-xs font-bold text-white glass-btn-crimson rounded-full inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>লগআউট</span>
          </button>
        </div>
      </div>
    </div>
  );
}
