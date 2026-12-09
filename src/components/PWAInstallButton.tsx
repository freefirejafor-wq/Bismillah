import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  variant?: 'header' | 'light';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const buttonClass =
    variant === 'light'
      ? 'px-3.5 py-2 glass-btn-frosted text-slate-800 rounded-full inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer whitespace-nowrap transition-all'
      : 'px-3.5 py-2 glass-btn-header text-white rounded-full inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer whitespace-nowrap transition-all';

  const iconClass =
    variant === 'light' ? 'w-3.5 h-3.5 text-emerald-700' : 'w-3.5 h-3.5 text-emerald-200';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={buttonClass}
      >
        <Smartphone className={iconClass} />
        <span>অ্যাপ ইনস্টল</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={buttonClass}
        >
          <Smartphone className={iconClass} />
          <span>অ্যাপ ইনস্টল</span>
        </button>

        {showIOSGuide &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-4"
              onClick={(e) => {
                if (e.target === e.currentTarget) setShowIOSGuide(false);
              }}
            >
              <div className="w-full max-w-sm rounded-3xl glass-modal p-6 space-y-4 animate-modal-rise">
                <h3 className="font-display-bn text-base font-bold text-slate-900">
                  iPhone / iPad-এ অ্যাপ ইনস্টল
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  ১. Safari-এর নিচে থাকা <strong className="text-slate-900">Share</strong> আইকনে ট্যাপ করুন।<br />
                  ২. নিচে স্ক্রল করে <strong className="text-slate-900">Add to Home Screen</strong>-এ ট্যাপ করুন।
                </p>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="w-full py-2.5 rounded-full glass-btn-crimson text-white text-sm font-bold cursor-pointer"
                >
                  বুঝেছি
                </button>
              </div>
            </div>,
            document.body
          )}
      </>
    );
  }

  return null;
}
