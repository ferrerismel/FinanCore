import React, { useMemo, useState } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { useFinance } from '../../application/FinanceContext';
import { computeBudgetUsage } from '../../domain/analytics';
import { formatMoney, getCurrencyDecimals, parseAmountToMinor, todayISO } from '../../domain/money';
import type { Budget } from '../../domain/types';
import { Modal } from '../ui/Modal';

export const BudgetsView: React.FC = () => {
  const { state, addBudget, deleteBudget, duplicateBudgetsToNextMonth, notify } = useFinance();
  const [modalOpen, setModalOpen] = useState(false);
  const [monthFilter, setMonthFilter] = useState(todayISO().slice(0, 7));

  const [name, setName] = useState('');
  const [scope, setScope] = useState<Budget['scope']>('category');
  const [categoryId, setCategoryId] = useState(
    state.categories.find((c) => c.kind === 'expense')?.id ?? ''
  );
  const [accountId, setAccountId] = useState(state.accounts[0]?.id ?? '');
  const [limit, setLimit] = useState('');
  const [currency, setCurrency] = useState(state.settings.baseCurrency);
  const [alertPct, setAlertPct] = useState('80');

  const locale = state.settings.numberFormat;

  const monthOptions = useMemo(() => {
    const keys = new Set<string>([todayISO().slice(0, 7)]);
    for (const b of state.budgets) keys.add(b.monthKey);
    return Array.from(keys).sort().reverse();
  }, [state.budgets]);

  const usages = useMemo(() => {
    return state.budgets
      .filter((b) => b.monthKey === monthFilter)
      .map((b) => computeBudgetUsage(b, state.transactions, state.exchangeRates, state.currencies));
  }, [state.budgets, state.transactions, state.exchangeRates, state.currencies, monthFilter]);

  const catMap = useMemo(() => new Map(state.categories.map((c) => [c.id, c.name])), [state.categories]);
  const accMap = useMemo(() => new Map(state.accounts.map((a) => [a.id, a.name])), [state.accounts]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const dec = getCurrencyDecimals(state.currencies, currency);
      const limitMinor = parseAmountToMinor(limit, dec);
      if (limitMinor <= 0) throw new Error('El límite debe ser mayor que cero.');
      const [y, m] = monthFilter.split('-').map(Number);
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      addBudget({
        name: name.trim() || (scope === 'category' ? catMap.get(categoryId) ?? 'Presupuesto' : 'Límite'),
        period: 'monthly',
        monthKey: monthFilter,
        startDate: `${monthFilter}-01`,
        endDate: `${monthFilter}-${String(lastDay).padStart(2, '0')}`,
        scope,
        categoryId: scope === 'category' ? categoryId : undefined,
        accountId: scope === 'account' ? accountId : undefined,
        limitMinor,
        currency,
        alertThresholdPct: Math.max(1, Math.min(100, Number(alertPct) || 80)),
        notes: '',
      });
      setModalOpen(false);
      setName('');
      setLimit('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al crear presupuesto.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <select
            aria-label="Mes de presupuesto"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="h-9 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs num text-[var(--text-primary)]"
          >
            {monthOptions.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <span className="text-xs text-[var(--text-muted)] hidden sm:inline">
            Los presupuestos nunca modifican saldos contables.
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={duplicateBudgetsToNextMonth}
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copiar al mes siguiente</span>
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="h-9 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold hover:opacity-90"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nuevo presupuesto</span>
          </button>
        </div>
      </div>

      {usages.length === 0 ? (
        <div className="surface-card rounded-xl p-10 text-center">
          <p className="text-sm text-[var(--text-secondary)]">
            No hay presupuestos configurados para {monthFilter}.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {usages.map(({ budget, spentMinor, remainingMinor, pct, status, missingRate }) => {
            const scopeLabel =
              budget.scope === 'general'
                ? 'Límite global'
                : budget.scope === 'category'
                  ? catMap.get(budget.categoryId ?? '') ?? 'Categoría'
                  : accMap.get(budget.accountId ?? '') ?? 'Cuenta';
            const barColor =
              status === 'exceeded'
                ? 'var(--color-expense)'
                : status === 'warning'
                  ? 'var(--color-warning)'
                  : 'var(--color-income)';
            const statusText =
              status === 'exceeded'
                ? 'Excedido'
                : status === 'warning'
                  ? 'Cerca del límite'
                  : 'En control';
            return (
              <div key={budget.id} className="surface-card rounded-xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {budget.name}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      {scopeLabel} · {budget.currency} · Alerta al {budget.alertThresholdPct}%
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteBudget(budget.id)}
                    aria-label={`Eliminar ${budget.name}`}
                    className="p-1.5 text-[var(--text-muted)] hover:text-[var(--color-expense)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="num text-[var(--text-primary)] font-semibold">
                    {formatMoney(spentMinor, budget.currency, state.currencies, locale)}{' '}
                    <span className="text-[var(--text-muted)] font-normal">
                      de {formatMoney(budget.limitMinor, budget.currency, state.currencies, locale)}
                    </span>
                  </span>
                  <span style={{ color: barColor }} className="font-semibold num">
                    {pct}% · {statusText}
                  </span>
                </div>

                <div className="h-2 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${Math.min(100, pct)}%`, backgroundColor: barColor }}
                  />
                </div>

                <div className="flex justify-between text-xs text-[var(--text-muted)]">
                  <span>
                    {remainingMinor >= 0 ? 'Disponible' : 'Exceso'}:{' '}
                    <span className="num text-[var(--text-secondary)]">
                      {formatMoney(Math.abs(remainingMinor), budget.currency, state.currencies, locale, { showCode: true })}
                    </span>
                  </span>
                  {missingRate && <span className="text-[var(--color-warning)]">Falta tasa histórica</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Nuevo presupuesto mensual">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="bud-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Nombre
            </label>
            <input
              id="bud-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Alimentación"
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="bud-scope" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Alcance
              </label>
              <select
                id="bud-scope"
                value={scope}
                onChange={(e) => setScope(e.target.value as Budget['scope'])}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              >
                <option value="category">Por categoría</option>
                <option value="account">Por cuenta</option>
                <option value="general">Global</option>
              </select>
            </div>
            {scope === 'category' && (
              <div>
                <label htmlFor="bud-cat" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Categoría
                </label>
                <select
                  id="bud-cat"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                >
                  {state.categories.filter((c) => c.kind === 'expense').map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            )}
            {scope === 'account' && (
              <div>
                <label htmlFor="bud-acc" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Cuenta
                </label>
                <select
                  id="bud-acc"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                >
                  {state.accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="bud-limit" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Límite
              </label>
              <input
                id="bud-limit"
                type="text"
                inputMode="decimal"
                required
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] num"
              />
            </div>
            <div>
              <label htmlFor="bud-cur" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Moneda
              </label>
              <select
                id="bud-cur"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              >
                {state.currencies.map((c) => (
                  <option key={c.code} value={c.code}>{c.code}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="bud-alert" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Alerta %
              </label>
              <input
                id="bud-alert"
                type="number"
                min={1}
                max={100}
                value={alertPct}
                onChange={(e) => setAlertPct(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] num"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="h-9 px-4 text-xs text-[var(--text-secondary)]">
              Cancelar
            </button>
            <button type="submit" className="h-9 px-4 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold">
              Guardar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
