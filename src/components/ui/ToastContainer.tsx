import React from 'react';
import { X } from 'lucide-react';
import { useFinance } from '../../application/FinanceContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useFinance();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="no-print fixed bottom-20 lg:bottom-5 right-4 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]"
    >
      {toasts.map((t) => {
        const toneColor =
          t.tone === 'error'
            ? 'text-[var(--color-expense)]'
            : t.tone === 'warning'
              ? 'text-[var(--color-warning)]'
              : t.tone === 'info'
                ? 'text-[var(--accent-primary)]'
                : 'text-[var(--color-income)]';
        const toneLabel =
          t.tone === 'error'
            ? 'Error'
            : t.tone === 'warning'
              ? 'Aviso'
              : t.tone === 'info'
                ? 'Info'
                : 'Confirmado';
        return (
          <div
            key={t.id}
            className="flex items-start justify-between gap-3 px-4 py-3 rounded-lg surface-elevated shadow-lg text-sm"
          >
            <div className="min-w-0">
              <span className={`font-semibold text-xs ${toneColor}`}>{toneLabel}</span>
              <p className="text-[var(--text-primary)] leading-snug mt-0.5">{t.text}</p>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Cerrar notificación"
              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
