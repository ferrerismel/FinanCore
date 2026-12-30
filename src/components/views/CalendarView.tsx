import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useFinance } from '../../application/FinanceContext';
import { formatMoney, todayISO } from '../../domain/money';

interface CalendarEvent {
  id: string;
  date: string;
  title: string;
  kind: 'income' | 'expense' | 'debt' | 'goal';
  amountMinor: number;
  currency: string;
}

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export const CalendarView: React.FC = () => {
  const { state } = useFinance();
  const [mode, setMode] = useState<'month' | 'agenda'>('month');
  const today = todayISO();
  const [cursor, setCursor] = useState(() => {
    const [y, m] = today.split('-').map(Number);
    return { year: y, month: m - 1 };
  });

  const events = useMemo<CalendarEvent[]>(() => {
    const list: CalendarEvent[] = [];
    for (const r of state.recurringRules) {
      if (!r.isActive) continue;
      list.push({
        id: `rec-${r.id}`,
        date: r.nextDueDate,
        title: `${r.name} (recurrente)`,
        kind: r.type,
        amountMinor: r.amountMinor,
        currency: r.currency,
      });
    }
    for (const d of state.debts) {
      if (d.status !== 'active') continue;
      list.push({
        id: `debt-${d.id}`,
        date: d.nextDueDate,
        title: `Vencimiento · ${d.name}`,
        kind: 'debt',
        amountMinor: d.installmentAmountMinor || d.remainingPrincipalMinor,
        currency: d.currency,
      });
    }
    for (const g of state.savingsGoals) {
      list.push({
        id: `goal-${g.id}`,
        date: g.targetDate,
        title: `Meta · ${g.name}`,
        kind: 'goal',
        amountMinor: g.targetAmountMinor,
        currency: g.currency,
      });
    }
    for (const tx of state.transactions) {
      if (tx.isDeleted || tx.status !== 'confirmed') continue;
      if (tx.type !== 'income' && tx.type !== 'expense') continue;
      list.push({
        id: `tx-${tx.id}`,
        date: tx.effectiveDate,
        title: tx.description,
        kind: tx.type,
        amountMinor: tx.amountMinor,
        currency: tx.currency,
      });
    }
    return list.sort((a, b) => a.date.localeCompare(b.date));
  }, [state.recurringRules, state.debts, state.savingsGoals, state.transactions]);

  const monthKey = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`;
  const firstOfMonth = new Date(Date.UTC(cursor.year, cursor.month, 1));
  const daysInMonth = new Date(Date.UTC(cursor.year, cursor.month + 1, 0)).getUTCDate();
  // Monday-first grid offset
  const startOffset = (firstOfMonth.getUTCDay() + 6) % 7;

  const cells: Array<number | null> = [
    ...Array.from({ length: startOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      const arr = map.get(ev.date) ?? [];
      arr.push(ev);
      map.set(ev.date, arr);
    }
    return map;
  }, [events]);

  const upcomingAgenda = useMemo(() => {
    return events.filter((e) => e.date >= today || e.date.startsWith(monthKey)).slice(0, 40);
  }, [events, today, monthKey]);

  const shiftMonth = (delta: number) => {
    const dt = new Date(Date.UTC(cursor.year, cursor.month + delta, 1));
    setCursor({ year: dt.getUTCFullYear(), month: dt.getUTCMonth() });
  };

  const kindColor = (k: CalendarEvent['kind']) => {
    switch (k) {
      case 'income':
        return 'text-[var(--color-income)]';
      case 'expense':
        return 'text-[var(--color-expense)]';
      case 'debt':
        return 'text-[var(--color-warning)]';
      case 'goal':
        return 'text-[var(--accent-primary)]';
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Mes anterior"
            className="h-9 w-9 flex items-center justify-center rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <h2 className="text-sm font-semibold text-[var(--text-primary)] min-w-[140px] text-center">
            {MONTH_NAMES[cursor.month]} {cursor.year}
          </h2>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Mes siguiente"
            className="h-9 w-9 flex items-center justify-center rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="inline-flex p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setMode('month')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              mode === 'month' ? 'bg-[var(--bg-elevated)] text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            Mensual
          </button>
          <button
            type="button"
            onClick={() => setMode('agenda')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              mode === 'agenda' ? 'bg-[var(--bg-elevated)] text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            Agenda
          </button>
        </div>
      </div>

      {mode === 'month' ? (
        <div className="surface-card rounded-xl overflow-hidden">
          <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
            {WEEKDAYS.map((d) => (
              <div key={d} className="py-2 text-center text-[11px] font-medium text-[var(--text-muted)]">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-[var(--border-subtle)]">
            {cells.map((day, idx) => {
              if (day === null) {
                return <div key={`empty-${idx}`} className="min-h-[82px] bg-[var(--bg-canvas)]/40" />;
              }
              const iso = `${monthKey}-${String(day).padStart(2, '0')}`;
              const dayEvents = eventsByDate.get(iso) ?? [];
              const isToday = iso === today;
              return (
                <div key={iso} className="min-h-[82px] p-1.5 sm:p-2 space-y-1">
                  <div className={`text-[11px] num font-medium ${isToday ? 'text-[var(--accent-primary)] font-bold' : 'text-[var(--text-secondary)]'}`}>
                    {day}
                  </div>
                  <div className="space-y-0.5">
                    {dayEvents.slice(0, 3).map((ev) => (
                      <p key={ev.id} className={`text-[10px] leading-tight truncate ${kindColor(ev.kind)}`} title={ev.title}>
                        {ev.title}
                      </p>
                    ))}
                    {dayEvents.length > 3 && (
                      <p className="text-[10px] text-[var(--text-muted)]">+{dayEvents.length - 3} más</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="surface-card rounded-xl divide-y divide-[var(--border-subtle)]">
          {upcomingAgenda.length === 0 ? (
            <p className="p-8 text-center text-xs text-[var(--text-muted)]">No hay eventos programados.</p>
          ) : (
            upcomingAgenda.map((ev) => (
              <div key={ev.id} className="px-5 py-3 flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-[var(--text-primary)] truncate">{ev.title}</p>
                  <p className="text-xs num text-[var(--text-muted)]">{ev.date}</p>
                </div>
                <span className={`num font-semibold text-xs shrink-0 ${kindColor(ev.kind)}`}>
                  {formatMoney(ev.amountMinor, ev.currency, state.currencies, state.settings.numberFormat, { showCode: true })}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
