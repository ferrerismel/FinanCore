import React, { useMemo, useState } from 'react';
import { Check, Pause, Play, Plus } from 'lucide-react';
import { useFinance } from '../../application/FinanceContext';
import { formatMoney, getCurrencyDecimals, parseAmountToMinor, todayISO } from '../../domain/money';
import type { RecurringFrequency } from '../../domain/types';
import { Modal } from '../ui/Modal';

const FREQ_LABELS: Record<RecurringFrequency, string> = {
  daily: 'Diaria',
  weekly: 'Semanal',
  monthly: 'Mensual',
  quarterly: 'Trimestral',
  annual: 'Anual',
};

export const RecurringView: React.FC = () => {
  const { state, addRecurringRule, toggleRecurringRule, confirmRecurringRule, notify } = useFinance();
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [accountId, setAccountId] = useState(state.accounts[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState(
    state.categories.find((c) => c.kind === 'expense')?.id ?? ''
  );
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [nextDueDate, setNextDueDate] = useState(todayISO());

  const accMap = useMemo(() => new Map(state.accounts.map((a) => [a.id, a])), [state.accounts]);
  const catMap = useMemo(() => new Map(state.categories.map((c) => [c.id, c.name])), [state.categories]);
  const today = todayISO();
  const locale = state.settings.numberFormat;

  const pendingDue = state.recurringRules.filter((r) => r.isActive && r.nextDueDate <= today);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const acc = accMap.get(accountId);
    if (!acc) return;
    try {
      const dec = getCurrencyDecimals(state.currencies, acc.currency);
      const minor = parseAmountToMinor(amount, dec);
      if (minor <= 0) throw new Error('Importe inválido.');
      addRecurringRule({
        name: name.trim(),
        type,
        accountId: acc.id,
        categoryId,
        amountMinor: minor,
        currency: acc.currency,
        frequency,
        startDate: nextDueDate,
        nextDueDate,
        isActive: true,
        notes: '',
      });
      setModalOpen(false);
      setName('');
      setAmount('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'No se pudo crear la regla.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--text-muted)]">
          Ninguna operación recurrente se contabiliza automáticamente antes de que usted la confirme.
        </p>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="h-9 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold hover:opacity-90"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nueva regla</span>
        </button>
      </div>

      {pendingDue.length > 0 && (
        <section className="surface-elevated rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--color-warning)]">
            Pendientes de confirmación ({pendingDue.length})
          </h2>
          <div className="divide-y divide-[var(--border-subtle)]">
            {pendingDue.map((r) => (
              <div key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">{r.name}</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Vence {r.nextDueDate} · {FREQ_LABELS[r.frequency]} · {accMap.get(r.accountId)?.name ?? '—'}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`num font-semibold text-sm ${
                      r.type === 'income' ? 'text-[var(--color-income)]' : 'text-[var(--color-expense)]'
                    }`}
                  >
                    {formatMoney(r.amountMinor, r.currency, state.currencies, locale, { showCode: true })}
                  </span>
                  <button
                    type="button"
                    onClick={() => confirmRecurringRule(r.id)}
                    className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-income)] text-[#071019] text-xs font-semibold hover:opacity-90"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Confirmar y registrar</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="surface-card rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-muted)]">
                <th className="py-3 px-4">Concepto</th>
                <th className="py-3 px-4">Frecuencia</th>
                <th className="py-3 px-4">Próxima fecha</th>
                <th className="py-3 px-4 hidden md:table-cell">Cuenta</th>
                <th className="py-3 px-4 text-right">Importe</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
              {state.recurringRules.map((r) => (
                <tr key={r.id} className={!r.isActive ? 'opacity-60' : ''}>
                  <td className="py-3 px-4">
                    <p className="font-medium text-[var(--text-primary)]">{r.name}</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {r.type === 'income' ? 'Ingreso' : 'Gasto'} · {catMap.get(r.categoryId) ?? '—'}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-xs text-[var(--text-secondary)]">
                    {FREQ_LABELS[r.frequency]}
                  </td>
                  <td className="py-3 px-4 text-xs num text-[var(--text-secondary)]">
                    {r.nextDueDate}
                  </td>
                  <td className="py-3 px-4 text-xs text-[var(--text-secondary)] hidden md:table-cell">
                    {accMap.get(r.accountId)?.name ?? '—'}
                  </td>
                  <td
                    className={`py-3 px-4 text-right num font-semibold whitespace-nowrap ${
                      r.type === 'income' ? 'text-[var(--color-income)]' : 'text-[var(--color-expense)]'
                    }`}
                  >
                    {formatMoney(r.amountMinor, r.currency, state.currencies, locale, { showCode: true })}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      {r.isActive && (
                        <button
                          type="button"
                          onClick={() => confirmRecurringRule(r.id)}
                          className="text-xs text-[var(--accent-primary)] hover:underline"
                        >
                          Confirmar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleRecurringRule(r.id)}
                        aria-label={r.isActive ? `Pausar ${r.name}` : `Activar ${r.name}`}
                        className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        {r.isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Nueva regla recurrente">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rc-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Concepto</label>
              <input id="rc-name" required value={name} onChange={(e) => setName(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]" />
            </div>
            <div>
              <label htmlFor="rc-type" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Tipo</label>
              <select
                id="rc-type"
                value={type}
                onChange={(e) => {
                  const next = e.target.value as 'income' | 'expense';
                  setType(next);
                  setCategoryId(state.categories.find((c) => c.kind === next)?.id ?? '');
                }}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              >
                <option value="expense">Gasto programado</option>
                <option value="income">Ingreso previsto</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rc-acc" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Cuenta</label>
              <select id="rc-acc" value={accountId} onChange={(e) => setAccountId(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]">
                {state.accounts.filter((a) => !a.isArchived).map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="rc-cat" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Categoría</label>
              <select id="rc-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]">
                {state.categories.filter((c) => c.kind === type).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="rc-amt" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Importe</label>
              <input id="rc-amt" required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
            <div>
              <label htmlFor="rc-freq" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Frecuencia</label>
              <select id="rc-freq" value={frequency} onChange={(e) => setFrequency(e.target.value as RecurringFrequency)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]">
                {Object.entries(FREQ_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="rc-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Próxima fecha</label>
              <input id="rc-date" type="date" value={nextDueDate} onChange={(e) => setNextDueDate(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="h-9 px-4 text-xs text-[var(--text-secondary)]">Cancelar</button>
            <button type="submit" className="h-9 px-4 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold">Guardar</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
