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
      className="fixed inset-0 z-50 bg-zinc-950/55 backdrop-blur-xs flex justify-end"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-[85%] max-w-sm h-full flex flex-col overflow-hidden shadow-2xl">
        {/* Royal Crimson Digital Visiting Card Header */}
        <div className="px-5 py-5 bg-gradient-to-br from-[#B91C1C] via-[#9E1019] to-[#7F0B13] bg-heritage-grid text-white flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <img
              src="./halkhata-icon-192.png"
              alt={shop.shopName}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-2xl ring-2 ring-white/25 shadow-sm shrink-0 object-cover bg-[#8b0c14]"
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
                <p className="text-[11px] font-semibold text-red-100 font-mono-num truncate mt-0.5">
                  {formatNumberText(shop.shopPhone, fmt)}
                </p>
              )}
              <p className="text-[11px] text-red-100/80 truncate mt-0.5">{shop.shopAddress}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="মেনু বন্ধ করুন"
            className="p-2 -mr-1 text-red-100 hover:text-white hover:bg-white/15 rounded-full cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Golden Active Halkhata Banner (Screenshot 3 Gold Strip) */}
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenSettings();
          }}
          className="w-full px-5 py-3.5 bg-gradient-to-r from-[#E6C98A] via-[#DFBC73] to-[#D4AC5D] text-zinc-950 flex items-center justify-between gap-3 text-left cursor-pointer hover:brightness-95 transition"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-full bg-white flex items-center justify-center shrink-0">
              <Crown className="w-4 h-4 text-amber-600" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">
                {formatNumberText(activeHalkhata.title, fmt)}
              </p>
              <p className="text-[11px] font-medium text-zinc-800">
                {activeHalkhata.status === 'closed' ? 'আর্কাইভ করা খাতা' : 'চলমান খাতা · নতুন খাতা খুলুন'}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-zinc-800 shrink-0" />
        </button>

        {/* Scrollable Menu List */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          <div className="space-y-1">
            <p className="text-xs font-bold text-[#B91C1C] px-2 pb-1.5">হালখাতা হিসাব</p>

            <button
              type="button"
              onClick={() => handleGo('ledger')}
              className="w-full px-2 py-2.5 rounded-xl hover:bg-zinc-100 flex items-center gap-3.5 text-sm font-semibold text-zinc-800 cursor-pointer text-left"
            >
              <BookOpen className="w-4 h-4 text-zinc-600" />
              <span>বাকি ও কাস্টমার খাতা</span>
            </button>

            <button
              type="button"
              onClick={() => handleGo('insights')}
              className="w-full px-2 py-2.5 rounded-xl hover:bg-zinc-100 flex items-center gap-3.5 text-sm font-semibold text-zinc-800 cursor-pointer text-left"
            >
              <Inbox className="w-4 h-4 text-zinc-600" />
              <span>ক্যাশবক্স, মালামাল ও বিশ্লেষণ</span>
            </button>

            <button
              type="button"
              onClick={() => handleGo('transactions')}
              className="w-full px-2 py-2.5 rounded-xl hover:bg-zinc-100 flex items-center gap-3.5 text-sm font-semibold text-zinc-800 cursor-pointer text-left"
            >
              <ReceiptText className="w-4 h-4 text-zinc-600" />
              <span>দৈনিক লেনদেন ইতিহাস</span>
            </button>

            <button
              type="button"
              onClick={() => handleGo('pdf')}
              className="w-full px-2 py-2.5 rounded-xl hover:bg-zinc-100 flex items-center gap-3.5 text-sm font-semibold text-zinc-800 cursor-pointer text-left"
            >
              <FileText className="w-4 h-4 text-zinc-600" />
              <span>রঙিন A4 PDF ও প্রিন্ট</span>
            </button>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-bold text-[#B91C1C] px-2 pb-1.5">অন্যান্য</p>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMarketRates();
              }}
              className="w-full px-2 py-2.5 rounded-xl hover:bg-zinc-100 flex items-center gap-3.5 text-sm font-semibold text-zinc-800 cursor-pointer text-left"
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
              className="w-full px-2 py-2.5 rounded-xl hover:bg-zinc-100 flex items-center gap-3.5 text-sm font-semibold text-zinc-800 cursor-pointer text-left"
            >
              <Download className="w-4 h-4 text-zinc-600" />
              <span>Excel ব্যাকআপ ডাউনলোড</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleNumeral();
                onClose();
              }}
              className="w-full px-2 py-2.5 rounded-xl hover:bg-zinc-100 flex items-center gap-3.5 text-sm font-semibold text-zinc-800 cursor-pointer text-left"
            >
              <Languages className="w-4 h-4 text-zinc-600" />
              <span>{fmt === 'bn' ? 'সংখ্যা পরিবর্তন (123 করুন)' : 'সংখ্যা পরিবর্তন (১২৩ করুন)'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="w-full px-2 py-2.5 rounded-xl hover:bg-zinc-100 flex items-center gap-3.5 text-sm font-semibold text-zinc-800 cursor-pointer text-left"
            >
              <Settings className="w-4 h-4 text-zinc-600" />
              <span>দোকান সেটিংস ও নতুন হালখাতা</span>
            </button>

            <div className="px-2 pt-2">
              <PWAInstallButton />
            </div>
          </div>
        </div>

        {/* Footer Brand + Logout */}
        <div className="px-5 py-4 border-t border-zinc-200 flex items-center justify-between gap-3 bg-[#FAFAFB]">
          <div className="min-w-0">
            <p className="font-display-bn text-sm font-bold text-[#B91C1C] truncate">
              {shop.shopName}
            </p>
            <p className="text-[11px] text-zinc-500">স্মার্ট ডিজিটাল হালখাতা</p>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="px-3.5 py-2 text-xs font-bold text-[#B91C1C] bg-red-50 hover:bg-red-100 rounded-xl inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>লগআউট</span>
          </button>
        </div>
      </div>
    </div>
  );
}
