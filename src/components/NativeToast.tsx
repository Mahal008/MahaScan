import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, Share2, X } from 'lucide-react';
import { NativeToastDetail, shareNativeFileUri } from '../services/nativeBridge';

export const NativeToast: React.FC = () => {
  const [toast, setToast] = useState<NativeToastDetail | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handler = (e: Event) => {
      const customEvent = e as CustomEvent<NativeToastDetail>;
      if (!customEvent.detail) return;
      setToast(customEvent.detail);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setToast(null), customEvent.detail.shareUri ? 6500 : 3200);
    };

    window.addEventListener('mahal-native-toast', handler);
    return () => {
      window.removeEventListener('mahal-native-toast', handler);
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (!toast) return null;

  return (
    <div className="fixed bottom-4 inset-x-4 z-[80] flex justify-center pointer-events-none no-print">
      <div
        className={`pointer-events-auto max-w-md w-full rounded-2xl shadow-2xl border px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm ${
          toast.type === 'error'
            ? 'bg-rose-950 border-rose-700 text-rose-100'
            : toast.type === 'info'
            ? 'bg-navy-900 border-navy-700 text-white'
            : 'bg-navy-900 border-emerald-500/60 text-white'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : toast.type === 'info' ? (
            <Info className="w-4 h-4 text-brandCyan-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span className="font-medium leading-snug break-words">{toast.message}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {toast.shareUri && toast.fileName && (
            <button
              type="button"
              onClick={() => shareNativeFileUri(toast.shareUri!, toast.fileName!)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brandCyan-500 hover:bg-brandCyan-400 text-navy-950 font-bold text-xs transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 rounded-lg text-slate-400 hover:text-white"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
