import React, { useMemo } from 'react';
import { ArrowRight, Plus, RotateCcw } from 'lucide-react';
import { useFinance } from '../../application/FinanceContext';
import { formatMoney } from '../../domain/money';

export const TransfersView: React.FC = () => {
  const { state, setQuickAddMode, reverseTransaction, notify } = useFinance();
  const accMap = useMemo(() => new Map(state.accounts.map((a) => [a.id, a])), [state.accounts]);
  const locale = state.settings.numberFormat;

  const handleReverseTransfer = (journalEntryId: string) => {
    const linkedTx = state.transactions.find((t) => t.journalEntryId === journalEntryId);
    if (!linkedTx) return;
    try {
      reverseTransaction(linkedTx.id, 'Reversión manual de transferencia');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al revertir.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--text-muted)]">
          Las transferencias mueven saldo de forma atómica sin alterar ingresos ni gastos. Las diferencias cambiarias se contabilizan en 3090 y las comisiones en 5090.
        </p>
        <button
          type="button"
          onClick={() => setQuickAddMode('transfer')}
          className="h-9 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold hover:opacity-90"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nueva transferencia</span>
        </button>
      </div>

      <div className="surface-card rounded-xl overflow-hidden">
        {state.transfers.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm text-[var(--text-secondary)]">
              Aún no se han registrado transferencias entre cuentas.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-muted)]">
                  <th className="py-3 px-4">Fecha</th>
                  <th className="py-3 px-4">Ruta</th>
                  <th className="py-3 px-4 text-right">Salida</th>
                  <th className="py-3 px-4 text-right">Entrada</th>
                  <th className="py-3 px-4 text-right hidden md:table-cell">Comisión</th>
                  <th className="py-3 px-4 text-right hidden lg:table-cell">Tasa</th>
                  <th className="py-3 px-4 text-right">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                {state.transfers.map((tr) => {
                  const fromAcc = accMap.get(tr.fromAccountId);
                  const toAcc = accMap.get(tr.toAccountId);
                  const isRev = tr.status === 'reversed';
                  return (
                    <tr key={tr.id} className={`hover:bg-[var(--bg-hover)]/50 ${isRev ? 'opacity-60' : ''}`}>
                      <td className="py-3 px-4 text-xs num text-[var(--text-secondary)] whitespace-nowrap">
                        {tr.effectiveDate}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[var(--text-primary)]">{tr.description}</p>
                        <p className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1">
                          <span>{fromAcc?.name ?? '—'}</span>
                          <ArrowRight className="w-3 h-3" />
                          <span>{toAcc?.name ?? '—'}</span>
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right num text-[var(--color-expense)] whitespace-nowrap">
                        {formatMoney(tr.fromAmountMinor, tr.fromCurrency, state.currencies, locale, { showCode: true })}
                      </td>
                      <td className="py-3 px-4 text-right num text-[var(--color-income)] whitespace-nowrap">
                        {formatMoney(tr.toAmountMinor, tr.toCurrency, state.currencies, locale, { showCode: true })}
                      </td>
                      <td className="py-3 px-4 text-right num text-xs text-[var(--text-secondary)] hidden md:table-cell whitespace-nowrap">
                        {tr.feeMinor > 0
                          ? formatMoney(tr.feeMinor, tr.feeCurrency, state.currencies, locale, { showCode: true })
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-right num text-xs text-[var(--text-muted)] hidden lg:table-cell whitespace-nowrap">
                        {tr.appliedRate}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {isRev ? (
                          <span className="text-xs text-[var(--text-muted)]">Revertida</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleReverseTransfer(tr.journalEntryId)}
                            className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--color-expense)]"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Revertir</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
