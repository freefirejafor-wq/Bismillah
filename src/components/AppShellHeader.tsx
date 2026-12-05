import {
  ArrowLeft,
  ChevronDown,
  Eye,
  EyeOff,
  Menu,
  Moon,
  Plus,
  Settings,
  Sun,
} from 'lucide-react';
import type { ActiveTab, ColorMode, HalkhataSession, ShopProfile } from '../types.ts';
import { formatNumberText } from '../utils/bengali.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

export const ACTIVE_TAB_TITLES: Record<ActiveTab, string> = {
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

interface AppShellHeaderProps {
  shop: ShopProfile;
  activeHalkhata: HalkhataSession;
  activeTab: ActiveTab;
  isClosed: boolean;
  colorMode: ColorMode;
  hideBalances: boolean;
  onGoBack?: () => void;
  onOpenSettings: () => void;
  onOpenQuickAction: () => void;
  onOpenMenu: () => void;
  onToggleHideBalances: () => void;
  onToggleColorMode: () => void;
  onToggleNumeral: () => void;
}

export function AppShellHeader({
  shop,
  activeHalkhata,
  activeTab,
  isClosed,
  colorMode,
  hideBalances,
  onGoBack,
  onOpenSettings,
  onOpenQuickAction,
  onOpenMenu,
  onToggleHideBalances,
  onToggleColorMode,
  onToggleNumeral,
}: AppShellHeaderProps) {
  const fmt = shop.numeralFormat;

  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200/80 glass-header-bar">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2.5">
        {/* Mobile: Back button on sub-tabs OR Brand Switcher on Ledger */}
        {activeTab !== 'ledger' && onGoBack ? (
          <div className="lg:hidden flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onGoBack}
              aria-label="ফিরে যান"
              className="w-8 h-8 rounded-lg btn-secondary flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onGoBack}
              className="min-w-0 text-left cursor-pointer"
            >
              <span className="block font-display-bn text-sm font-bold text-slate-900 truncate max-w-[160px] sm:max-w-[240px]">
                {ACTIVE_TAB_TITLES[activeTab]}
              </span>
              <span className="block text-[10px] font-medium text-slate-500 truncate leading-tight">
                ← ফিরে যান · {shop.shopName}
              </span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenSettings}
            className="lg:hidden flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            <img
              src="./halkhata-icon-192.png"
              alt={shop.shopName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg ring-1 ring-slate-200 shrink-0 object-cover"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="font-display-bn text-sm font-bold text-slate-900 truncate max-w-[140px] sm:max-w-[220px]">
                  {shop.shopName}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </div>
              <p className="text-[10px] font-medium text-slate-500 truncate max-w-[160px] sm:max-w-xs leading-tight">
                {formatNumberText(activeHalkhata.title, fmt)} · {isClosed ? 'আর্কাইভ' : 'চলমান'}
              </p>
            </div>
          </button>
        )}

        {/* Desktop Active Section Title */}
        <div className="hidden lg:flex items-center gap-2.5 min-w-0">
          {activeTab !== 'ledger' && onGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              aria-label="ফিরে যান"
              className="w-8 h-8 rounded-lg btn-secondary flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <h1 className="font-display-bn text-base font-bold text-slate-900 truncate">
            {ACTIVE_TAB_TITLES[activeTab]}
          </h1>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
              isClosed
                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                : 'accent-pill-active'
            }`}
          >
            {formatNumberText(activeHalkhata.title, fmt)}
          </span>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleHideBalances}
            title={hideBalances ? 'টাকা দেখান' : 'টাকা লুকান (প্রাইভেসি)'}
            aria-label="প্রাইভেসি টগল"
            className="w-8 h-8 rounded-lg btn-secondary flex items-center justify-center cursor-pointer"
          >
            {hideBalances ? (
              <EyeOff className="w-4 h-4 text-rose-500" />
            ) : (
              <Eye className="w-4 h-4 text-slate-600" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleColorMode}
            title={colorMode === 'dark' ? 'লাইট মোড' : 'ডার্ক মোড'}
            aria-label="থিম মোড পরিবর্তন"
            className="w-8 h-8 rounded-lg btn-secondary flex items-center justify-center cursor-pointer"
          >
            {colorMode === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-slate-600" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleNumeral}
            title="সংখ্যা ফরম্যাট পরিবর্তন (বাংলা / ইংরেজি)"
            className="p-0.5 rounded-lg bg-slate-100 border border-slate-200 inline-flex items-center text-[11px] font-bold cursor-pointer"
          >
            <span
              className={`px-2 py-0.5 rounded-md transition-colors ${
                fmt === 'bn' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              বাং
            </span>
            <span
              className={`px-2 py-0.5 rounded-md transition-colors ${
                fmt === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              EN
            </span>
          </button>

          <div className="hidden md:flex items-center gap-2">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onOpenQuickAction}
              className="px-3.5 py-1.5 text-xs font-bold btn-primary rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>দ্রুত এন্ট্রি</span>
            </button>
            <button
              type="button"
              onClick={onOpenMenu}
              aria-label="মেনু খুলুন"
              className="lg:hidden w-8 h-8 rounded-lg btn-secondary flex items-center justify-center cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="সেটিংস"
            className="md:hidden w-8 h-8 rounded-lg btn-secondary flex items-center justify-center cursor-pointer"
          >
            <Settings className="w-4 h-4 text-slate-600" />
          </button>
        </div>
      </div>
    </header>
  );
}
