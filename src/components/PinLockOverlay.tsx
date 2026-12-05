import { useState } from 'react';
import { Delete, Lock, LogOut, ShieldCheck } from 'lucide-react';
import { toBnDigits, verifyPin } from '../utils/bengali.ts';

interface PinLockOverlayProps {
  shopName: string;
  pinHash: string;
  pinSalt: string;
  onUnlocked: () => void;
  onSignOut: () => void;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

export function PinLockOverlay({
  shopName,
  pinHash,
  pinSalt,
  onUnlocked,
  onSignOut,
}: PinLockOverlayProps) {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const handleDigit = async (key: string) => {
    if (verifying) return;
    setError(null);

    if (key === 'del') {
      setDigits((prev) => prev.slice(0, -1));
      return;
    }
    if (!key || digits.length >= 4) return;

    const next = digits + key;
    setDigits(next);

    if (next.length === 4) {
      setVerifying(true);
      try {
        const ok = await verifyPin(next, pinSalt, pinHash);
        if (ok) {
          onUnlocked();
        } else {
          setError('ভুল পিন দিয়েছেন! আবার চেষ্টা করুন।');
          setDigits('');
        }
      } catch {
        setError('পিন যাচাই করা যায়নি।');
        setDigits('');
      } finally {
        setVerifying(false);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-md flex items-center justify-center p-4">
      <div className="glass-modal rounded-3xl w-full max-w-sm p-6 sm:p-7 text-center space-y-5 animate-modal-rise">
        <div className="space-y-2">
          <div className="w-14 h-14 rounded-2xl pro-brand-gradient text-white flex items-center justify-center mx-auto shadow-md">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="font-display-bn text-xl font-bold text-slate-900 truncate">
            {shopName}
          </h2>
          <p className="text-xs text-slate-500">
            হালখাতা খোলার জন্য আপনার ৪-ডিজিটের গোপন পিন দিন
          </p>
        </div>

        {/* 4 PIN Dots */}
        <div className="flex items-center justify-center gap-3.5 py-2">
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < digits.length;
            return (
              <div
                key={idx}
                className={`w-3.5 h-3.5 rounded-full border-2 transition-all ${
                  filled
                    ? 'bg-[var(--accent-600)] border-[var(--accent-600)] scale-115'
                    : 'bg-transparent border-slate-300'
                }`}
              />
            );
          })}
        </div>

        {error && (
          <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl py-2 px-3">
            {error}
          </p>
        )}

        {/* Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2.5 pt-1">
          {KEYS.map((key, idx) => {
            if (key === '') {
              return <div key={idx} className="h-13" aria-hidden="true" />;
            }
            if (key === 'del') {
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => void handleDigit('del')}
                  aria-label="মুছুন"
                  className="h-13 rounded-xl btn-secondary flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                >
                  <Delete className="w-5 h-5" />
                </button>
              );
            }
            return (
              <button
                key={key}
                type="button"
                onClick={() => void handleDigit(key)}
                className="h-13 rounded-xl btn-secondary text-xl font-bold font-mono-num active:scale-95 transition-all cursor-pointer"
              >
                {toBnDigits(key)}
              </button>
            );
          })}
        </div>

        <div className="pt-3 border-t border-slate-200/80 flex items-center justify-between text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
            <ShieldCheck className="w-3.5 h-3.5" />
            পিন সুরক্ষিত
          </span>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1 font-bold text-slate-600 hover:underline cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>পিন ভুলে গেছেন? লগআউট</span>
          </button>
        </div>
      </div>
    </div>
  );
}
