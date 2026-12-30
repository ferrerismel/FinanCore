import React, { useMemo, useState } from 'react';
import { Archive, CheckCircle2, Plus, RefreshCw } from 'lucide-react';
import { useFinance } from '../../application/FinanceContext';
import { rebuildAccountBalances, reconcileLedger } from '../../domain/accounting';
import { convertToBase } from '../../domain/analytics';
import { formatMoney, todayISO } from '../../domain/money';
import type { Account } from '../../domain/types';
import { Modal } from '../ui/Modal';

const TYPE_LABELS: Record<Account['type'], string> = {
  cash: 'Efectivo',
  bank: 'Cuenta bancaria',
  debit_card: 'Tarjeta débito',
  credit_card: 'Tarjeta crédito',
  wallet: 'Billetera digital',
  savings: 'Cuenta de ahorro',
  investment: 'Cuenta inversión',
  custom: 'Personalizada',
};

const LIQ_LABELS: Record<Account['liquidity'], string> = {
  liquid: 'Líquido',
  restricted: 'Restringido',
  invested: 'Invertido',
  liability: 'Pasivo',
};

export const AccountsView: React.FC = () => {
  const { state, setQuickAddMode, toggleArchiveAccount, setActiveView } = useFinance();
  const [showArchived, setShowArchived] = useState(false);
  const [detailAccount, setDetailAccount] = useState<Account | null>(null);

  const balances = useMemo(
    () => rebuildAccountBalances(state.accounts, state.journalEntries),
    [state.accounts, state.journalEntries]
  );

  const recon = useMemo(() => reconcileLedger(state.journalEntries), [state.journalEntries]);

  const visibleAccounts = state.accounts.filter((a) => (showArchived ? true : !a.isArchived));
  const base = state.settings.baseCurrency;
  const locale = state.settings.numberFormat;

  const accountTxs = useMemo(() => {
    if (!detailAccount) return [];
    return state.transactions
      .filter((t) => !t.isDeleted && t.accountId === detailAccount.id)
      .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  }, [detailAccount, state.transactions]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5 text-[var(--color-income)] font-medium">
            <CheckCircle2 className="w-4 h-4" />
            Conciliación: {recon.balancedEntries}/{recon.totalEntries} asientos cuadrados
          </span>
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-[var(--text-muted)]">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="accent-[var(--accent-primary)]"
            />
            <span>Mostrar archivadas</span>
          </label>
        </div>

        <button
          type="button"
          onClick={() => setQuickAddMode('account')}
          className="h-9 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold hover:opacity-90"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nueva cuenta</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {visibleAccounts.map((acc) => {
          const nativeBal = balances[acc.id] ?? 0;
          const baseBal = convertToBase(
            nativeBal,
            acc.currency,
            base,
            todayISO(),
            state.exchangeRates,
            state.currencies
          );
          const isCC = acc.type === 'credit_card';
          const availableCredit =
            isCC && acc.creditLimitMinor !== undefined
              ? Math.max(0, acc.creditLimitMinor - Math.max(0, nativeBal))
              : null;
          const utilizationPct =
            isCC && acc.creditLimitMinor && acc.creditLimitMinor > 0
              ? Math.min(100, Math.round((Math.max(0, nativeBal) / acc.creditLimitMinor) * 100))
              : 0;

          return (
            <div
              key={acc.id}
              className={`surface-card rounded-xl p-5 flex flex-col justify-between gap-4 ${
                acc.isArchived ? 'opacity-65' : ''
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {acc.name}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      {TYPE_LABELS[acc.type]} · {LIQ_LABELS[acc.liquidity]} · {acc.currency}
                    </p>
                  </div>
                  <span className="text-[11px] num text-[var(--text-muted)] shrink-0">
                    {acc.chartCode}
                  </span>
                </div>
                {acc.institution && (
                  <p className="text-xs text-[var(--text-secondary)]">{acc.institution}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs text-[var(--text-muted)]">
                    {isCC ? 'Deuda actual' : 'Saldo contable'}
                  </span>
                  <span
                    className={`text-xl font-bold num ${
                      isCC && nativeBal > 0
                        ? 'text-[var(--color-expense)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {formatMoney(nativeBal, acc.currency, state.currencies, locale, { showCode: true })}
                  </span>
                </div>

                {acc.currency !== base && (
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="text-[var(--text-muted)]">Equivalente {base}</span>
                    <span className="num text-[var(--text-secondary)]">
                      {baseBal !== null
                        ? formatMoney(baseBal, base, state.currencies, locale, { showCode: true })
                        : 'Sin tasa histórica'}
                    </span>
                  </div>
                )}

                {isCC && availableCredit !== null && acc.creditLimitMinor !== undefined && (
                  <div className="pt-2 space-y-1.5">
                    <div className="flex justify-between text-xs text-[var(--text-secondary)]">
                      <span>Crédito disponible</span>
                      <span className="num">
                        {formatMoney(availableCredit, acc.currency, state.currencies, locale)} ({utilizationPct}% uso)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${utilizationPct}%`,
                          backgroundColor:
                            utilizationPct >= 80 ? 'var(--color-expense)' : 'var(--accent-primary)',
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setDetailAccount(acc)}
                  className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
                >
                  Ver movimientos
                </button>
                <button
                  type="button"
                  onClick={() => toggleArchiveAccount(acc.id)}
                  className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  {acc.isArchived ? (
                    <>
                      <RefreshCw className="w-3 h-3" />
                      <span>Reactivar</span>
                    </>
                  ) : (
                    <>
                      <Archive className="w-3 h-3" />
                      <span>Archivar</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Account Movements Detail Modal */}
      <Modal
        open={Boolean(detailAccount)}
        onClose={() => setDetailAccount(null)}
        title={detailAccount?.name ?? 'Cuenta'}
        subtitle={
          detailAccount
            ? `${TYPE_LABELS[detailAccount.type]} · Apertura ${detailAccount.openingDate} · Plan contable ${detailAccount.chartCode}`
            : ''
        }
        maxWidth="lg"
      >
        {detailAccount && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>{accountTxs.length} movimientos contabilizados</span>
              <button
                type="button"
                onClick={() => {
                  setDetailAccount(null);
                  setActiveView('transfers');
                }}
                className="text-[var(--accent-primary)] hover:underline"
              >
                Realizar transferencia
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-lg">
              {accountTxs.length === 0 ? (
                <p className="p-6 text-center text-xs text-[var(--text-muted)]">
                  Sin movimientos en esta cuenta.
                </p>
              ) : (
                accountTxs.map((tx) => (
                  <div key={tx.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--text-primary)] truncate">{tx.description}</p>
                      <p className="text-[var(--text-muted)]">
                        {tx.effectiveDate} · {tx.status === 'reversed' ? 'Revertido' : 'Confirmado'}
                      </p>
                    </div>
                    <span className="num font-semibold text-[var(--text-primary)] shrink-0">
                      {formatMoney(tx.amountMinor, tx.currency, state.currencies, locale, { showCode: true })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
