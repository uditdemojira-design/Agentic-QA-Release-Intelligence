import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle, X } from 'lucide-react';

export function ToastContainer({ toasts, onDismiss }) {
  if (!toasts.length) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none">
      {toasts.map((t) => {
        const Icon =
          t.type === 'error'
            ? XCircle
            : t.type === 'warning'
            ? AlertTriangle
            : CheckCircle2;
        const borderClass =
          t.type === 'error'
            ? 'border-red-500/40 bg-[#1A0E14]'
            : t.type === 'warning'
            ? 'border-amber-500/40 bg-[#1A150B]'
            : 'border-emerald-500/40 bg-[#0B1915]';
        const iconClass =
          t.type === 'error'
            ? 'text-red-400'
            : t.type === 'warning'
            ? 'text-amber-400'
            : 'text-emerald-400';

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border shadow-xl ${borderClass}`}
          >
            <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconClass}`} />
            <div className="flex-1 text-sm text-slate-100">{t.message}</div>
            <button
              onClick={() => onDismiss(t.id)}
              className="text-slate-400 hover:text-slate-200"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
