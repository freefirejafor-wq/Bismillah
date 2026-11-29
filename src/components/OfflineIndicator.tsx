import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-24 md:bottom-5 left-4 z-50 flex items-center gap-2 rounded-full bg-amber-50/95 backdrop-blur-xl border border-amber-300 px-4 py-2 text-xs font-bold text-amber-900 shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-700" />
      <span>অফলাইন মোড — সংরক্ষিত হিসাব দেখানো হচ্ছে</span>
    </div>
  );
}
