import {
  BookOpen,
  ChevronRight,
  Crown,
  Download,
  FileText,
  Inbox,
  Languages,
  LogOut,
  ReceiptText,
  Settings,
  Tag,
  X,
} from 'lucide-react';
import type { HalkhataSession, ShopProfile } from '../types.ts';
import { formatNumberText } from '../utils/bengali.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface MenuDrawerProps {
  open: boolean;
  shop: ShopProfile;
  activeHalkhata: HalkhataSession;
  onClose: () => void;
  onNavigate: (tab: 'ledger' | 'insights' | 'pdf' | 'transactions') => void;
  onOpenMarketRates: () => void;
  onOpenSettings: () => void;
  onExportCsv: () => void;
  onToggleNumeral: () => void;
  onSignOut: () => void;
}

export function MenuDrawer({
  open,
  shop,
  activeHalkhata,
  onClose,
  onNavigate,
  onOpenMarketRates,
  onOpenSettings,
  onExportCsv,
  onToggleNumeral,
  onSignOut,
}: MenuDrawerProps) {
  if (!open) return null;

  const fmt = shop.numeralFormat;

  const handleGo = (tab: 'ledger' | 'insights' | 'pdf' | 'transactions') => {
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
        {/* Royal Crimson Digital Visiting Card Header */}
        <div className="px-5 py-5 bg-gradient-to-br from-[#B91C1C] via-[#991B1B] to-[#7F1D1D] border-b border-white/15 text-white flex items-start justify-between gap-3">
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
            <p className="text-xs font-bold text-[#991B1B] px-2 pb-1.5">হালখাতা হিসাব</p>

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
              onClick={() => handleGo('insights')}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <Inbox className="w-4 h-4 text-slate-500" />
              <span>ক্যাশবক্স, মালামাল ও বিশ্লেষণ</span>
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

          <div className="space-y-1">
            <p className="text-xs font-bold text-[#991B1B] px-2 pb-1.5">অন্যান্য</p>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMarketRates();
              }}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <Tag className="w-4 h-4 text-[#B91C1C]" />
              <span>আজকের বাজার দর (ডিফল্ট রেট)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onExportCsv();
                onClose();
              }}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-slate-100/90 flex items-center gap-3.5 text-sm font-semibold text-slate-800 cursor-pointer text-left transition-colors"
            >
              <Download className="w-4 h-4 text-slate-500" />
              <span>Excel ব্যাকআপ ডাউনলোড</span>
            </button>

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
              <span>দোকান সেটিংস ও নতুন হালখাতা</span>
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
            <p className="text-[11px] text-slate-500">স্মার্ট ডিজিটাল হালখাতা</p>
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
