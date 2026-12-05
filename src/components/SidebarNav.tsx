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

interface NavGroup {
  title: string;
  items: Array<{
    key: ActiveTab;
    label: string;
    icon: typeof BookOpen;
    badge?: number;
  }>;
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

  const navGroups: NavGroup[] = [
    {
      title: 'দৈনন্দিন কাজ',
      items: [
        { key: 'overview', label: 'ড্যাশবোর্ড ও গল্লা', icon: LayoutDashboard },
        { key: 'ledger', label: 'টালি ও বাকি খাতা', icon: BookOpen, badge: dueRemindersCount },
        { key: 'orders', label: 'মালের অর্ডার বুক', icon: ClipboardList, badge: pendingOrdersCount },
        { key: 'cashmemo', label: 'মেমো ও চালান', icon: Receipt },
      ],
    },
    {
      title: 'হিসাব ও স্টক',
      items: [
        { key: 'stock', label: 'গোডাউন স্টক', icon: Boxes, badge: lowStockCount },
        { key: 'suppliers', label: 'মহাজন খাতা', icon: Building2 },
        { key: 'expenses', label: 'খরচ ও স্টাফ হাজিরা', icon: TrendingDown },
      ],
    },
    {
      title: 'রিপোর্ট ও টুলস',
      items: [
        { key: 'calculator', label: 'ক্যালকুলেটর ও দরপত্র', icon: Calculator },
        { key: 'transactions', label: 'লেনদেন ইতিহাস', icon: ReceiptText },
        { key: 'insights', label: 'বিশ্লেষণ ও তাগাদা', icon: BellRing },
        { key: 'pdf', label: 'A4 PDF ও প্রিন্ট', icon: FileText },
      ],
    },
  ];

  return (
    <aside className="no-print hidden lg:flex flex-col w-64 shrink-0 glass-sidebar sticky top-0 h-screen z-30">
      {/* Brand Switcher & Quick Entry CTA */}
      <div className="p-3.5 border-b border-slate-200/80 space-y-2.5">
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full p-2.5 rounded-xl pro-brand-gradient text-white flex items-center gap-2.5 text-left cursor-pointer shadow-sm hover:brightness-105 transition"
        >
          <img
            src="./halkhata-icon-192.png"
            alt={shop.shopName}
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-lg ring-1 ring-white/30 shrink-0 object-cover"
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
          className="w-full py-2.5 px-3.5 rounded-xl btn-primary text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <Plus className="w-4 h-4" />
            <span>দ্রুত এন্ট্রি</span>
          </span>
          <kbd className="px-1.5 py-0.5 text-[10px] font-semibold bg-white/15 rounded-md text-white/90">
            Ctrl K
          </kbd>
        </button>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {navGroups.map((group) => (
          <div key={group.title} className="space-y-0.5">
            <p className="px-3 pb-1 text-[10px] font-bold text-slate-400 tracking-wider">
              {group.title}
            </p>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onNavigate(item.key)}
                  className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer transition-all ${
                    active
                      ? 'accent-pill-active font-bold'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-rose-100 text-rose-800 font-mono-num">
                      {formatNumberText(item.badge, fmt)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}

        <div className="pt-3 border-t border-slate-200/80 space-y-0.5">
          <p className="px-3 pb-1 text-[10px] font-bold text-slate-400 tracking-wider">
            স্মার্ট ইউটিলিটি
          </p>
          {!isClosed && (
            <button
              type="button"
              onClick={onOpenScanner}
              className="w-full px-3 py-2 rounded-xl flex items-center gap-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <Camera className="w-4 h-4 text-fuchsia-600" />
              <span>AI খাতা স্ক্যান</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenMarketRates}
            className="w-full px-3 py-2 rounded-xl flex items-center gap-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <Tag className="w-4 h-4 text-amber-600" />
            <span>আজকের বাজার দর</span>
          </button>
          <button
            type="button"
            onClick={onOpenTrash}
            className="w-full px-3 py-2 rounded-xl flex items-center justify-between text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Trash2 className="w-4 h-4 text-slate-500" />
              <span>রিসাইকেল বিন</span>
            </span>
            {trashCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-200 text-slate-800 font-mono-num">
                {formatNumberText(trashCount, fmt)}
              </span>
            )}
          </button>
        </div>
      </nav>

      {/* Compact Appearance & Security Footer */}
      <div className="p-3 border-t border-slate-200/80 space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="text-[11px] font-semibold text-slate-500">থিম রঙ</span>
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
                className={`w-4.5 h-4.5 rounded-full ${cls} cursor-pointer transition-transform ${
                  themeAccent === key
                    ? 'ring-2 ring-offset-2 ring-slate-400 scale-110'
                    : 'opacity-65 hover:opacity-100'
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
            className="flex-1 py-1.5 px-2 rounded-lg btn-secondary text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {colorMode === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Moon className="w-3.5 h-3.5" />
            )}
            <span>{colorMode === 'dark' ? 'লাইট' : 'ডার্ক'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleHideBalances}
            title={hideBalances ? 'টাকা দেখান' : 'টাকা লুকান'}
            className="flex-1 py-1.5 px-2 rounded-lg btn-secondary text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {hideBalances ? (
              <EyeOff className="w-3.5 h-3.5 text-rose-500" />
            ) : (
              <Eye className="w-3.5 h-3.5" />
            )}
            <span>{hideBalances ? 'লুকানো' : 'হিসাব'}</span>
          </button>

          {pinEnabled && onLockApp && (
            <button
              type="button"
              onClick={onLockApp}
              title="অ্যাপ লক করুন"
              className="p-1.5 rounded-lg btn-secondary cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 text-rose-600" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            title="সেটিংস"
            className="p-1.5 rounded-lg btn-secondary cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}
