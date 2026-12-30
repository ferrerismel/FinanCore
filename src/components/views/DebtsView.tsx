import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useFinance } from '../../application/FinanceContext';
import { computeDebtSummary } from '../../domain/analytics';
import { formatMoney, getCurrencyDecimals, parseAmountToMinor, todayISO } from '../../domain/money';
import type { Debt } from '../../domain/types';
import { Modal } from '../ui/Modal';

export const DebtsView: React.FC = () => {
  const { state, addDebt, recordDebtPayment, notify } = useFinance();
  const [newOpen, setNewOpen] = useState(false);
  const [payDebt, setPayDebt] = useState<Debt | null>(null);

  const [name, setName] = useState('');
  const [direction, setDirection] = useState<Debt['direction']>('owed_by_me');
  const [counterparty, setCounterparty] = useState('');
  const [principal, setPrincipal] = useState('');
  const [currency, setCurrency] = useState(state.settings.baseCurrency);
  const [rate, setRate] = useState('0');
  const [installments, setInstallments] = useState('12');
  const [installmentAmt, setInstallmentAmt] = useState('');
  const [nextDue, setNextDue] = useState(todayISO());

  const [payAccountId, setPayAccountId] = useState(
    state.accounts.find((a) => !a.isArchived && a.type !== 'credit_card')?.id ?? ''
  );
  const [payPrincipal, setPayPrincipal] = useState('');
  const [payInterest, setPayInterest] = useState('0');
  const [payFee, setPayFee] = useState('0');
  const [payDate, setPayDate] = useState(todayISO());
  const [payNote, setPayNote] = useState('');

  const base = state.settings.baseCurrency;
  const locale = state.settings.numberFormat;

  const summary = useMemo(
    () => computeDebtSummary(state.debts, base, state.exchangeRates, state.currencies),
    [state.debts, base, state.exchangeRates, state.currencies]
  );

  const handleAddDebt = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const dec = getCurrencyDecimals(state.currencies, currency);
      const principalMinor = parseAmountToMinor(principal, dec);
      if (principalMinor <= 0) throw new Error('El capital debe ser mayor que cero.');
      const instMinor = installmentAmt.trim() ? parseAmountToMinor(installmentAmt, dec) : 0;
      addDebt({
        name: name.trim(),
        direction,
        counterparty: counterparty.trim(),
        principalMinor,
        currency,
        annualInterestRatePct: rate.trim() || '0',
        installmentCount: Math.max(1, Number(installments) || 1),
        installmentAmountMinor: instMinor,
        startDate: todayISO(),
        nextDueDate: nextDue,
        dueDayOfMonth: Number(nextDue.slice(8, 10)) || 1,
        notes: '',
      });
      setNewOpen(false);
      setName('');
      setCounterparty('');
      setPrincipal('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al registrar deuda.', 'error');
    }
  };

  const handlePay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payDebt) return;
    const acc = state.accounts.find((a) => a.id === payAccountId);
    if (!acc) return;
    try {
      const dec = getCurrencyDecimals(state.currencies, acc.currency);
      recordDebtPayment({
        debtId: payDebt.id,
        accountId: acc.id,
        principalMinor: payPrincipal.trim() ? parseAmountToMinor(payPrincipal, dec) : 0,
        interestMinor: payInterest.trim() ? parseAmountToMinor(payInterest, dec) : 0,
        feeMinor: payFee.trim() ? parseAmountToMinor(payFee, dec) : 0,
        date: payDate,
        note: payNote.trim(),
      });
      setPayDebt(null);
      setPayPrincipal('');
      setPayInterest('0');
      setPayFee('0');
      setPayNote('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al registrar pago.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--text-muted)]">
          Cada pago separa contablemente amortización de capital (2020/1060), intereses (5080/4030) y comisiones (5090).
        </p>
        <button
          type="button"
          onClick={() => setNewOpen(true)}
          className="h-9 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold hover:opacity-90"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nueva deuda / préstamo</span>
        </button>
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card rounded-xl p-4">
          <span className="text-xs text-[var(--text-muted)]">Capital por pagar</span>
          <p className="mt-1 text-lg font-semibold num text-[var(--color-expense)]">
            {formatMoney(summary.totalOwedByMeMinor, base, state.currencies, locale)}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <span className="text-xs text-[var(--text-muted)]">Préstamos por cobrar</span>
          <p className="mt-1 text-lg font-semibold num text-[var(--color-income)]">
            {formatMoney(summary.totalOwedToMeMinor, base, state.currencies, locale)}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <span className="text-xs text-[var(--text-muted)]">Capital amortizado</span>
          <p className="mt-1 text-lg font-semibold num text-[var(--text-primary)]">
            {formatMoney(summary.totalPrincipalPaidMinor, base, state.currencies, locale)}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <span className="text-xs text-[var(--text-muted)]">Intereses acumulados</span>
          <p className="mt-1 text-lg font-semibold num text-[var(--color-warning)]">
            {formatMoney(summary.totalInterestPaidMinor, base, state.currencies, locale)}
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {state.debts.map((debt) => {
          const paidPrincipal = debt.principalMinor - debt.remainingPrincipalMinor;
          const pct =
            debt.principalMinor > 0
              ? Math.min(100, Math.round((paidPrincipal / debt.principalMinor) * 1000) / 10)
              : 0;
          const isOwed = debt.direction === 'owed_by_me';
          return (
            <div key={debt.id} className="surface-card rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">{debt.name}</h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    {isOwed ? 'Deuda contraída' : 'Préstamo concedido'} · {debt.counterparty || '—'} · Tasa {debt.annualInterestRatePct}%
                  </p>
                </div>
                <span className="text-xs text-[var(--text-muted)]">
                  {debt.status === 'settled' ? 'Liquidado' : `Vence ${debt.nextDueDate}`}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-[var(--text-muted)]">Capital pendiente</span>
                  <span className={`text-lg font-bold num ${isOwed ? 'text-[var(--color-expense)]' : 'text-[var(--color-income)]'}`}>
                    {formatMoney(debt.remainingPrincipalMinor, debt.currency, state.currencies, locale, { showCode: true })}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: isOwed ? 'var(--accent-primary)' : 'var(--color-income)',
                    }}
                  />
                </div>
                <div className="flex justify-between text-xs text-[var(--text-muted)] num">
                  <span>Original: {formatMoney(debt.principalMinor, debt.currency, state.currencies, locale)}</span>
                  <span>{pct}% amortizado</span>
                </div>
              </div>

              {debt.payments.length > 0 && (
                <div className="border-t border-[var(--border-subtle)] pt-3 space-y-1.5 max-h-32 overflow-y-auto">
                  {debt.payments.slice(0, 4).map((p) => (
                    <div key={p.id} className="flex justify-between text-xs">
                      <span className="text-[var(--text-muted)] num">{p.date}</span>
                      <span className="text-[var(--text-secondary)] num">
                        Cap {formatMoney(p.principalMinor, p.currency, state.currencies, locale)} · Int {formatMoney(p.interestMinor, p.currency, state.currencies, locale)}
                        {p.feeMinor > 0 ? ` · Com ${formatMoney(p.feeMinor, p.currency, state.currencies, locale)}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {debt.status === 'active' && (
                <div className="pt-2 border-t border-[var(--border-subtle)] flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setPayDebt(debt);
                      setPayDate(todayISO());
                    }}
                    className="h-8 px-3 rounded-lg bg-[var(--bg-elevated)] text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    {isOwed ? 'Registrar pago' : 'Registrar cobro'}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Nueva deuda o préstamo">
        <form onSubmit={handleAddDebt} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="db-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Nombre</label>
              <input id="db-name" required value={name} onChange={(e) => setName(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]" />
            </div>
            <div>
              <label htmlFor="db-dir" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Tipo</label>
              <select id="db-dir" value={direction} onChange={(e) => setDirection(e.target.value as Debt['direction'])} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]">
                <option value="owed_by_me">Deuda contraída (por pagar)</option>
                <option value="owed_to_me">Préstamo concedido (por cobrar)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="db-prin" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Capital</label>
              <input id="db-prin" type="text" inputMode="decimal" required value={principal} onChange={(e) => setPrincipal(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
            <div>
              <label htmlFor="db-cur" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Moneda</label>
              <select id="db-cur" value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]">
                {state.currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="db-rate" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Interés anual %</label>
              <input id="db-rate" type="text" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="db-cp" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Entidad / Persona</label>
              <input id="db-cp" value={counterparty} onChange={(e) => setCounterparty(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]" />
            </div>
            <div>
              <label htmlFor="db-inst" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Cuotas</label>
              <input id="db-inst" type="number" min={1} value={installments} onChange={(e) => setInstallments(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
            <div>
              <label htmlFor="db-due" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Próximo vencimiento</label>
              <input id="db-due" type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
          </div>
          <div>
            <label htmlFor="db-iamt" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Cuota referencial (opcional)</label>
            <input id="db-iamt" type="text" inputMode="decimal" value={installmentAmt} onChange={(e) => setInstallmentAmt(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setNewOpen(false)} className="h-9 px-4 text-xs text-[var(--text-secondary)]">Cancelar</button>
            <button type="submit" className="h-9 px-4 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold">Guardar</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(payDebt)} onClose={() => setPayDebt(null)} title={payDebt?.direction === 'owed_by_me' ? 'Registrar pago de deuda' : 'Registrar cobro de préstamo'} subtitle={payDebt?.name}>
        <form onSubmit={handlePay} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pd-acc" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Cuenta</label>
              <select id="pd-acc" value={payAccountId} onChange={(e) => setPayAccountId(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]">
                {state.accounts.filter((a) => !a.isArchived && a.type !== 'credit_card').map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pd-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Fecha</label>
              <input id="pd-date" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="pd-prin" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Capital</label>
              <input id="pd-prin" type="text" inputMode="decimal" required value={payPrincipal} onChange={(e) => setPayPrincipal(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
            <div>
              <label htmlFor="pd-int" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Intereses</label>
              <input id="pd-int" type="text" inputMode="decimal" value={payInterest} onChange={(e) => setPayInterest(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
            <div>
              <label htmlFor="pd-fee" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Comisión</label>
              <input id="pd-fee" type="text" inputMode="decimal" value={payFee} onChange={(e) => setPayFee(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
          </div>
          <div>
            <label htmlFor="pd-note" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Nota</label>
            <input id="pd-note" value={payNote} onChange={(e) => setPayNote(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPayDebt(null)} className="h-9 px-4 text-xs text-[var(--text-secondary)]">Cancelar</button>
            <button type="submit" className="h-9 px-4 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold">Contabilizar</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
