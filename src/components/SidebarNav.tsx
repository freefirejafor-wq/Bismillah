import {
  BellRing,
  BookOpen,
  Boxes,
  Building2,
  Calculator,
  Camera,
  ChevronDown,
  ClipboardList,
  Eye,
  EyeOff,
  FileText,
  LayoutDashboard,
  Lock,
  Moon,
  Plus,
  Receipt,
  ReceiptText,
  Settings,
  Sun,
  Tag,
  Trash2,
  TrendingDown,
} from 'lucide-react';
import type {
  ActiveTab,
  ColorMode,
  HalkhataSession,
  ShopProfile,
  ThemeAccent,
} from '../types.ts';
import { formatNumberText } from '../utils/bengali.ts';

interface SidebarNavProps {
  shop: ShopProfile;
  activeHalkhata: HalkhataSession;
  activeTab: ActiveTab;
  isClosed: boolean;
  dueRemindersCount: number;
  lowStockCount: number;
  pendingOrdersCount?: number;
  trashCount: number;
  pinEnabled: boolean;
  themeAccent: ThemeAccent;
  colorMode: ColorMode;
  hideBalances: boolean;
  onNavigate: (tab: ActiveTab) => void;
  onOpenQuickAction: () => void;
  onOpenScanner: () => void;
  onOpenMarketRates: () => void;
  onOpenTrash: () => void;
  onOpenSettings: () => void;
  onLockApp?: () => void;
  onChangeAccent: (accent: ThemeAccent) => void;
  onToggleColorMode: () => void;
  onToggleHideBalances: () => void;
}

export function SidebarNav({
  shop,
  activeHalkhata,
  activeTab,
  isClosed,
  dueRemindersCount,
  lowStockCount,
  pendingOrdersCount = 0,
  trashCount,
  pinEnabled,
  themeAccent,
  colorMode,
  hideBalances,
  onNavigate,
  onOpenQuickAction,
  onOpenScanner,
  onOpenMarketRates,
  onOpenTrash,
  onOpenSettings,
  onLockApp,
  onChangeAccent,
  onToggleColorMode,
  onToggleHideBalances,
}: SidebarNavProps) {
  const fmt = shop.numeralFormat;

  const navItems: Array<{
    key: ActiveTab;
    label: string;
    icon: typeof BookOpen;
    badge?: number;
  }> = [
    { key: 'overview', label: 'ড্যাশবোর্ড ও গল্লা', icon: LayoutDashboard },
    { key: 'ledger', label: 'টালি ও বাকি খাতা', icon: BookOpen, badge: dueRemindersCount },
    { key: 'orders', label: 'মালের অর্ডার বুক', icon: ClipboardList, badge: pendingOrdersCount },
    { key: 'cashmemo', label: 'মেমো ও চালান', icon: Receipt },
    { key: 'calculator', label: 'ক্যালকুলেটর ও দরপত্র', icon: Calculator },
    { key: 'suppliers', label: 'মহাজন খাতা', icon: Building2 },
    { key: 'expenses', label: 'খরচ ও স্টাফ হাজিরা', icon: TrendingDown },
    { key: 'stock', label: 'গোডাউন স্টক', icon: Boxes, badge: lowStockCount },
    { key: 'transactions', label: 'লেনদেন ইতিহাস', icon: ReceiptText },
    { key: 'insights', label: 'বিশ্লেষণ ও তাগাদা', icon: BellRing },
    { key: 'pdf', label: 'A4 PDF ও প্রিন্ট', icon: FileText },
  ];

  return (
    <aside className="no-print hidden lg:flex flex-col w-64 shrink-0 glass-sidebar sticky top-0 h-screen z-30">
      {/* Shop Brand Card */}
      <div className="p-4 border-b border-slate-200/80">
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full p-2.5 rounded-2xl pro-brand-gradient text-white flex items-center gap-3 text-left cursor-pointer shadow-sm hover:brightness-105 transition"
        >
          <img
            src="./halkhata-icon-192.png"
            alt={shop.shopName}
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-xl ring-2 ring-white/30 shrink-0 object-cover"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <span className="font-display-bn text-sm font-bold truncate">{shop.shopName}</span>
              <ChevronDown className="w-3.5 h-3.5 text-white/75 shrink-0" />
            </div>
            <p className="text-[10px] text-white/80 truncate">
              {formatNumberText(activeHalkhata.title, fmt)} · {isClosed ? 'আর্কাইভ' : 'চলমান'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenQuickAction}
          className="mt-3 w-full py-2.5 px-4 rounded-2xl glass-btn-crimson text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>দ্রুত এন্ট্রি (জমা / বাকি / খরচ)</span>
        </button>
      </div>

      {/* Main Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onNavigate(item.key)}
              className={`w-full px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-2 text-xs font-bold cursor-pointer transition-all ${
                active
                  ? 'accent-pill-active shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 font-mono-num">
                  {formatNumberText(item.badge, fmt)}
                </span>
              )}
            </button>
          );
        })}

        <div className="pt-3 mt-3 border-t border-slate-200/75 space-y-1">
          <p className="px-3 pb-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            স্মার্ট টুলস
          </p>
          {!isClosed && (
            <button
              type="button"
              onClick={onOpenScanner}
              className="w-full px-3.5 py-2 rounded-2xl flex items-center gap-3 text-xs font-semibold text-slate-600 hover:bg-slate-100/80 cursor-pointer"
            >
              <Camera className="w-4 h-4 text-fuchsia-600" />
              <span>AI খাতা স্ক্যান</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenMarketRates}
            className="w-full px-3.5 py-2 rounded-2xl flex items-center gap-3 text-xs font-semibold text-slate-600 hover:bg-slate-100/80 cursor-pointer"
          >
            <Tag className="w-4 h-4 text-amber-600" />
            <span>আজকের বাজার দর</span>
          </button>
          <button
            type="button"
            onClick={onOpenTrash}
            className="w-full px-3.5 py-2 rounded-2xl flex items-center justify-between text-xs font-semibold text-slate-600 hover:bg-slate-100/80 cursor-pointer"
          >
            <span className="flex items-center gap-3">
              <Trash2 className="w-4 h-4 text-slate-500" />
              <span>রিসাইকেল বিন</span>
            </span>
            {trashCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-800 font-mono-num">
                {formatNumberText(trashCount, fmt)}
              </span>
            )}
          </button>
        </div>
      </nav>

      {/* Theme Accent + Dark Mode + Privacy Footer */}
      <div className="p-3.5 border-t border-slate-200/80 space-y-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="text-[11px] font-bold text-slate-500">থিম রঙ</span>
          <div className="flex items-center gap-1.5">
            {(
              [
                ['crimson', 'bg-[#b91c1c]', 'হালখাতা লাল'],
                ['emerald', 'bg-[#047857]', 'বিজনেস গ্রিন'],
                ['indigo', 'bg-[#4338ca]', 'কর্পোরেট নেভি'],
              ] as Array<[ThemeAccent, string, string]>
            ).map(([key, cls, title]) => (
              <button
                key={key}
                type="button"
                title={title}
                onClick={() => onChangeAccent(key)}
                className={`w-5 h-5 rounded-full ${cls} cursor-pointer transition-transform ${
                  themeAccent === key ? 'ring-2 ring-offset-2 ring-slate-400 scale-110' : 'opacity-70 hover:opacity-100'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleColorMode}
            title={colorMode === 'dark' ? 'লাইট মোড' : 'ডার্ক মোড'}
            className="flex-1 py-2 px-2.5 rounded-xl glass-btn-frosted text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {colorMode === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{colorMode === 'dark' ? 'লাইট' : 'ডার্ক'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleHideBalances}
            title={hideBalances ? 'টাকা দেখান' : 'টাকা লুকান'}
            className="flex-1 py-2 px-2.5 rounded-xl glass-btn-frosted text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {hideBalances ? <EyeOff className="w-3.5 h-3.5 text-rose-500" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{hideBalances ? 'লুকানো' : 'হিসাব'}</span>
          </button>

          {pinEnabled && onLockApp && (
            <button
              type="button"
              onClick={onLockApp}
              title="অ্যাপ লক করুন"
              className="p-2 rounded-xl glass-btn-frosted cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 text-rose-600" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            title="সেটিংস"
            className="p-2 rounded-xl glass-btn-frosted cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}
