import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useFinance } from '../../application/FinanceContext';
import { formatMoney, getCurrencyDecimals, parseAmountToMinor, todayISO } from '../../domain/money';
import type { SavingsGoal } from '../../domain/types';
import { Modal } from '../ui/Modal';

export const SavingsView: React.FC = () => {
  const { state, addSavingsGoal, contributeToGoal, deleteSavingsGoal, notify } = useFinance();
  const [newOpen, setNewOpen] = useState(false);
  const [contribGoal, setContribGoal] = useState<SavingsGoal | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [target, setTarget] = useState('');
  const [initial, setInitial] = useState('0');
  const [currency, setCurrency] = useState(state.settings.baseCurrency);
  const [targetDate, setTargetDate] = useState(todayISO());
  const [linkedAccountId, setLinkedAccountId] = useState('');

  const [contribAmt, setContribAmt] = useState('');
  const [contribNote, setContribNote] = useState('');

  const accMap = useMemo(() => new Map(state.accounts.map((a) => [a.id, a.name])), [state.accounts]);
  const locale = state.settings.numberFormat;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const dec = getCurrencyDecimals(state.currencies, currency);
      const targetMinor = parseAmountToMinor(target, dec);
      const initMinor = initial.trim() ? parseAmountToMinor(initial, dec) : 0;
      if (targetMinor <= 0) throw new Error('El importe objetivo debe ser positivo.');
      addSavingsGoal({
        name: name.trim(),
        description: description.trim(),
        targetAmountMinor: targetMinor,
        initialAmountMinor: initMinor,
        currency,
        targetDate,
        linkedAccountId: linkedAccountId || undefined,
      });
      setNewOpen(false);
      setName('');
      setDescription('');
      setTarget('');
      setInitial('0');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al crear objetivo.', 'error');
    }
  };

  const handleContribute = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contribGoal) return;
    try {
      const dec = getCurrencyDecimals(state.currencies, contribGoal.currency);
      const minor = parseAmountToMinor(contribAmt, dec);
      contributeToGoal(contribGoal.id, minor, contribNote.trim() || 'Aportación manual');
      setContribGoal(null);
      setContribAmt('');
      setContribNote('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Importe inválido.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--text-muted)]">
          Los objetivos son asignaciones lógicas de ahorro; no duplican activos ni alteran el patrimonio neto.
        </p>
        <button
          type="button"
          onClick={() => setNewOpen(true)}
          className="h-9 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold hover:opacity-90"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nuevo objetivo</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {state.savingsGoals.map((goal) => {
          const pct =
            goal.targetAmountMinor > 0
              ? Math.min(100, Math.round((goal.currentAmountMinor / goal.targetAmountMinor) * 1000) / 10)
              : 0;
          const remaining = Math.max(0, goal.targetAmountMinor - goal.currentAmountMinor);
          return (
            <div key={goal.id} className="surface-card rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-[var(--text-primary)]">{goal.name}</h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Meta {goal.targetDate}
                    {goal.linkedAccountId ? ` · Cuenta: ${accMap.get(goal.linkedAccountId) ?? '—'}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteSavingsGoal(goal.id)}
                  aria-label={`Eliminar ${goal.name}`}
                  className="p-1.5 text-[var(--text-muted)] hover:text-[var(--color-expense)]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {goal.description && (
                <p className="text-xs text-[var(--text-secondary)]">{goal.description}</p>
              )}

              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-lg font-bold num text-[var(--color-income)]">
                    {formatMoney(goal.currentAmountMinor, goal.currency, state.currencies, locale, { showCode: true })}
                  </span>
                  <span className="text-xs num text-[var(--text-secondary)]">{pct}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--color-income)]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex justify-between text-xs text-[var(--text-muted)]">
                  <span>
                    Objetivo: <span className="num">{formatMoney(goal.targetAmountMinor, goal.currency, state.currencies, locale)}</span>
                  </span>
                  <span>
                    Faltan: <span className="num">{formatMoney(remaining, goal.currency, state.currencies, locale)}</span>
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
                <span className="text-xs text-[var(--text-muted)]">
                  {goal.contributions.length} aportaciones registradas
                </span>
                <button
                  type="button"
                  onClick={() => setContribGoal(goal)}
                  className="h-8 px-3 rounded-lg bg-[var(--bg-elevated)] text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-hover)]"
                >
                  + Asignar aportación
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Nuevo objetivo de ahorro">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="sg-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Nombre</label>
            <input id="sg-name" required value={name} onChange={(e) => setName(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]" />
          </div>
          <div>
            <label htmlFor="sg-desc" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Descripción</label>
            <input id="sg-desc" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="sg-target" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Objetivo</label>
              <input id="sg-target" type="text" inputMode="decimal" required value={target} onChange={(e) => setTarget(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
            <div>
              <label htmlFor="sg-init" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Inicial</label>
              <input id="sg-init" type="text" inputMode="decimal" value={initial} onChange={(e) => setInitial(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
            <div>
              <label htmlFor="sg-cur" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Moneda</label>
              <select id="sg-cur" value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]">
                {state.currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sg-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Fecha límite</label>
              <input id="sg-date" type="date" required value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
            <div>
              <label htmlFor="sg-acc" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Cuenta asociada</label>
              <select id="sg-acc" value={linkedAccountId} onChange={(e) => setLinkedAccountId(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]">
                <option value="">Ninguna</option>
                {state.accounts.filter((a) => a.type !== 'credit_card').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setNewOpen(false)} className="h-9 px-4 text-xs text-[var(--text-secondary)]">Cancelar</button>
            <button type="submit" className="h-9 px-4 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold">Crear objetivo</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(contribGoal)} onClose={() => setContribGoal(null)} title="Registrar aportación" subtitle={contribGoal?.name}>
        <form onSubmit={handleContribute} className="space-y-4">
          <div>
            <label htmlFor="ct-amt" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Importe ({contribGoal?.currency})</label>
            <input id="ct-amt" type="text" inputMode="decimal" required autoFocus value={contribAmt} onChange={(e) => setContribAmt(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
          </div>
          <div>
            <label htmlFor="ct-note" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Nota</label>
            <input id="ct-note" value={contribNote} onChange={(e) => setContribNote(e.target.value)} placeholder="Ej. Ahorro de quincena" className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setContribGoal(null)} className="h-9 px-4 text-xs text-[var(--text-secondary)]">Cancelar</button>
            <button type="submit" className="h-9 px-4 rounded-lg bg-[var(--color-income)] text-[#071019] text-xs font-semibold">Asignar</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
