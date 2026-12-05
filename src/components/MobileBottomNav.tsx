import { BookOpen, LayoutDashboard, Menu, Plus, Receipt } from 'lucide-react';
import type { ActiveTab } from '../types.ts';

interface MobileBottomNavProps {
  activeTab: ActiveTab;
  onNavigate: (tab: ActiveTab) => void;
  onOpenQuickAction: () => void;
  onOpenMenu: () => void;
}

export function MobileBottomNav({
  activeTab,
  onNavigate,
  onOpenQuickAction,
  onOpenMenu,
}: MobileBottomNavProps) {
  return (
    <nav className="no-print lg:hidden fixed bottom-3 inset-x-3 z-30 max-w-md mx-auto glass-dock rounded-2xl p-1.5 flex items-center justify-between gap-1">
      <button
        type="button"
        onClick={() => onNavigate('overview')}
        className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-2 px-2 rounded-xl cursor-pointer transition-all ${
          activeTab === 'overview'
            ? 'accent-pill-active font-bold'
            : 'text-slate-500 hover:text-slate-900'
        }`}
      >
        <LayoutDashboard className="w-4 h-4" />
        <span className="text-[10px] font-bold leading-none">ড্যাশবোর্ড</span>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('ledger')}
        className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-2 px-2 rounded-xl cursor-pointer transition-all ${
          activeTab === 'ledger'
            ? 'accent-pill-active font-bold'
            : 'text-slate-500 hover:text-slate-900'
        }`}
      >
        <BookOpen className="w-4 h-4" />
        <span className="text-[10px] font-bold leading-none">টালি</span>
      </button>

      <button
        type="button"
        onClick={onOpenQuickAction}
        aria-label="দ্রুত এন্ট্রি"
        title="দ্রুত এন্ট্রি (জমা / বাকি / খরচ)"
        className="w-11 h-11 rounded-xl btn-primary flex items-center justify-center shrink-0 cursor-pointer"
      >
        <Plus className="w-5 h-5" />
      </button>

      <button
        type="button"
        onClick={() => onNavigate('cashmemo')}
        className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-2 px-2 rounded-xl cursor-pointer transition-all ${
          activeTab === 'cashmemo'
            ? 'accent-pill-active font-bold'
            : 'text-slate-500 hover:text-slate-900'
        }`}
      >
        <Receipt className="w-4 h-4" />
        <span className="text-[10px] font-bold leading-none">মেমো</span>
      </button>

      <button
        type="button"
        onClick={onOpenMenu}
        className="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 px-2 rounded-xl text-slate-500 hover:text-slate-900 cursor-pointer transition-all"
      >
        <Menu className="w-4 h-4" />
        <span className="text-[10px] font-bold leading-none">আরো</span>
      </button>
    </nav>
  );
}
