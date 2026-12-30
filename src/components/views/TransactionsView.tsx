import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Copy,
  Edit3,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useFinance } from '../../application/FinanceContext';
import { formatMoney, parseAmountToMinor, getCurrencyDecimals } from '../../domain/money';
import { validateJournalEntry } from '../../domain/accounting';
import type { Transaction } from '../../domain/types';
import { Modal } from '../ui/Modal';

export const TransactionsView: React.FC = () => {
  const {
    state,
    setQuickAddMode,
    reverseTransaction,
    duplicateTransaction,
    updateTransactionMetadata,
    notify,
  } = useFinance();

  const [query, setQuery] = useState('');
  const [accountFilter, setAccountFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [currencyFilter, setCurrencyFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [minAmount, setMinAmount] = useState('');

  const [inspectTx, setInspectTx] = useState<Transaction | null>(null);
  const [editTx, setEditTx] = useState<Transaction | null>(null);
  const [reverseTx, setReverseTx] = useState<Transaction | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const [editDesc, setEditDesc] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editDate, setEditDate] = useState('');

  const accMap = useMemo(() => new Map(state.accounts.map((a) => [a.id, a])), [state.accounts]);
  const catMap = useMemo(() => new Map(state.categories.map((c) => [c.id, c])), [state.categories]);
  const entryMap = useMemo(() => new Map(state.journalEntries.map((e) => [e.id, e])), [state.journalEntries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let minMinor: number | null = null;
    if (minAmount.trim()) {
      try {
        minMinor = parseAmountToMinor(minAmount, 2);
      } catch {
        minMinor = null;
      }
    }

    return state.transactions
      .filter((tx) => {
        if (tx.isDeleted) return false;
        if (accountFilter !== 'all' && tx.accountId !== accountFilter) return false;
        if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) return false;
        if (currencyFilter !== 'all' && tx.currency !== currencyFilter) return false;
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
        if (dateFrom && tx.effectiveDate < dateFrom) return false;
        if (dateTo && tx.effectiveDate > dateTo) return false;
        if (minMinor !== null && tx.amountMinor < minMinor) return false;
        if (q) {
          const hay = [
            tx.description,
            tx.notes,
            tx.tags.join(' '),
            accMap.get(tx.accountId)?.name ?? '',
            catMap.get(tx.categoryId)?.name ?? '',
            tx.currency,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate) || b.recordedAt.localeCompare(a.recordedAt));
  }, [
    state.transactions,
    query,
    accountFilter,
    categoryFilter,
    currencyFilter,
    typeFilter,
    statusFilter,
    dateFrom,
    dateTo,
    minAmount,
    accMap,
    catMap,
  ]);

  const typeLabel = (t: Transaction['type']) => {
    switch (t) {
      case 'income':
        return 'Ingreso';
      case 'expense':
        return 'Gasto';
      case 'transfer_in':
        return 'Transf. entrada';
      case 'transfer_out':
        return 'Transf. salida';
      case 'debt_payment':
        return 'Pago deuda';
      case 'fee':
        return 'Comisión';
      case 'opening_balance':
        return 'Saldo inicial';
      default:
        return t;
    }
  };

  const openEdit = (tx: Transaction) => {
    setEditTx(tx);
    setEditDesc(tx.description);
    setEditNotes(tx.notes);
    setEditTags(tx.tags.join(', '));
    setEditCategory(tx.categoryId);
    setEditDate(tx.effectiveDate);
  };

  const saveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTx) return;
    updateTransactionMetadata(editTx.id, {
      description: editDesc.trim(),
      notes: editNotes.trim(),
      tags: editTags.split(',').map((t) => t.trim()).filter(Boolean),
      categoryId: editCategory,
      effectiveDate: editDate,
    });
    setEditTx(null);
  };

  const confirmReverse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTx) return;
    try {
      reverseTransaction(reverseTx.id, reverseReason.trim());
      setReverseTx(null);
      setReverseReason('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al revertir', 'error');
    }
  };

  const inspectedEntry = inspectTx ? entryMap.get(inspectTx.journalEntryId) : undefined;
  const inspectedCheck = inspectedEntry ? validateJournalEntry(inspectedEntry) : undefined;

  return (
    <div className="space-y-5">
      {/* Header actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-[var(--text-muted)]">
            {filtered.length} registros visibles · Los movimientos confirmados nunca se eliminan físicamente; se neutralizan mediante asientos inversos.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setQuickAddMode('income')}
            className="h-9 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--color-income)] hover:bg-[var(--bg-hover)]"
          >
            + Ingreso
          </button>
          <button
            type="button"
            onClick={() => setQuickAddMode('expense')}
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold hover:opacity-90"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Gasto</span>
          </button>
        </div>
      </div>

      {/* Advanced Search & Filters */}
      <div className="surface-card rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Buscar movimientos"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Descripción, nota, etiqueta, cuenta…"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <select
            aria-label="Cuenta"
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="md:col-span-2 h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="all">Todas las cuentas</option>
            {state.accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <select
            aria-label="Categoría"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="md:col-span-2 h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="all">Todas las categorías</option>
            {state.categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select
            aria-label="Moneda"
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            className="md:col-span-2 h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="all">Todas monedas</option>
            {state.currencies.map((c) => (
              <option key={c.code} value={c.code}>{c.code}</option>
            ))}
          </select>
          <select
            aria-label="Tipo"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="md:col-span-2 h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="all">Todos los tipos</option>
            <option value="income">Ingresos</option>
            <option value="expense">Gastos</option>
            <option value="transfer_out">Transferencias salida</option>
            <option value="transfer_in">Transferencias entrada</option>
            <option value="debt_payment">Pagos de deuda</option>
            <option value="fee">Comisiones</option>
          </select>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <input
            type="date"
            aria-label="Fecha desde"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] num"
          />
          <input
            type="date"
            aria-label="Fecha hasta"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] num"
          />
          <input
            type="text"
            inputMode="decimal"
            aria-label="Importe mínimo"
            placeholder="Importe mín."
            value={minAmount}
            onChange={(e) => setMinAmount(e.target.value)}
            className="h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] num"
          />
          <select
            aria-label="Estado"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="all">Todos los estados</option>
            <option value="confirmed">Confirmado</option>
            <option value="reversed">Revertido</option>
          </select>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="surface-card rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm text-[var(--text-secondary)]">
              No hay movimientos que coincidan con los filtros.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-muted)]">
                  <th className="py-3 px-4">Fecha</th>
                  <th className="py-3 px-4">Descripción</th>
                  <th className="py-3 px-4 hidden md:table-cell">Cuenta</th>
                  <th className="py-3 px-4 hidden lg:table-cell">Tipo · Estado</th>
                  <th className="py-3 px-4 text-right">Importe original</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                {filtered.map((tx) => {
                  const acc = accMap.get(tx.accountId);
                  const cat = catMap.get(tx.categoryId);
                  const isPos = tx.type === 'income' || tx.type === 'transfer_in';
                  const isReversed = tx.status === 'reversed';
                  return (
                    <tr
                      key={tx.id}
                      className={`hover:bg-[var(--bg-hover)]/50 transition-colors ${isReversed ? 'opacity-60' : ''}`}
                    >
                      <td className="py-2.5 px-4 text-xs num text-[var(--text-secondary)] whitespace-nowrap">
                        {tx.effectiveDate}
                      </td>
                      <td className="py-2.5 px-4 min-w-[200px]">
                        <p className={`font-medium text-[var(--text-primary)] ${isReversed ? 'line-through' : ''}`}>
                          {tx.description}
                        </p>
                        <p className="text-xs text-[var(--text-muted)] truncate max-w-xs">
                          {cat?.name ?? '—'}
                          {tx.tags.length > 0 ? ` · ${tx.tags.join(', ')}` : ''}
                        </p>
                      </td>
                      <td className="py-2.5 px-4 hidden md:table-cell text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        {acc?.name ?? '—'}
                      </td>
                      <td className="py-2.5 px-4 hidden lg:table-cell text-xs text-[var(--text-muted)] whitespace-nowrap">
                        {typeLabel(tx.type)} · {isReversed ? 'Revertido' : 'Confirmado'}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <span
                          className={`num font-semibold ${
                            isReversed
                              ? 'text-[var(--text-muted)]'
                              : isPos
                                ? 'text-[var(--color-income)]'
                                : tx.type === 'transfer_out' || tx.type === 'opening_balance'
                                  ? 'text-[var(--text-secondary)]'
                                  : 'text-[var(--color-expense)]'
                          }`}
                        >
                          {formatMoney(tx.amountMinor, tx.currency, state.currencies, state.settings.numberFormat)}
                        </span>
                        <span className="block text-[11px] num text-[var(--text-muted)]">
                          {tx.currency}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setInspectTx(tx)}
                            title="Ver asiento de doble entrada"
                            aria-label={`Ver asiento de ${tx.description}`}
                            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--accent-primary)]"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(tx)}
                            title="Editar detalles"
                            aria-label={`Editar ${tx.description}`}
                            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {(tx.type === 'income' || tx.type === 'expense') && (
                            <button
                              type="button"
                              onClick={() => duplicateTransaction(tx.id)}
                              title="Duplicar"
                              aria-label={`Duplicar ${tx.description}`}
                              className="p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {!isReversed && tx.type !== 'opening_balance' && (
                            <button
                              type="button"
                              onClick={() => {
                                setReverseTx(tx);
                                setReverseReason('');
                              }}
                              title="Revertir asiento"
                              aria-label={`Revertir ${tx.description}`}
                              className="p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--color-expense-soft)] hover:text-[var(--color-expense)]"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Double-Entry Journal Entry Inspector */}
      <Modal
        open={Boolean(inspectTx)}
        onClose={() => setInspectTx(null)}
        title="Asiento de doble entrada"
        subtitle={inspectTx ? `${inspectTx.description} · ${inspectTx.effectiveDate}` : ''}
        maxWidth="lg"
      >
        {inspectTx && inspectedEntry && inspectedCheck && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-[var(--text-muted)] block">UUID Asiento</span>
                <span className="num text-[var(--text-primary)]">{inspectedEntry.id.slice(0, 12)}</span>
              </div>
              <div>
                <span className="text-[var(--text-muted)] block">Tasa aplicada</span>
                <span className="num text-[var(--text-primary)]">{inspectTx.appliedRate}</span>
              </div>
              <div>
                <span className="text-[var(--text-muted)] block">Fecha tasa</span>
                <span className="num text-[var(--text-primary)]">{inspectTx.rateDate}</span>
              </div>
              <div>
                <span className="text-[var(--text-muted)] block">Cuadre</span>
                <span className={inspectedCheck.balanced ? 'text-[var(--color-income)] font-semibold' : 'text-[var(--color-expense)] font-semibold'}>
                  {inspectedCheck.balanced ? 'Cuadrado (Δ = 0)' : 'Descuadrado'}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto border border-[var(--border-subtle)] rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 px-3">Cuenta</th>
                    <th className="py-2 px-3">Concepto</th>
                    <th className="py-2 px-3 text-right">Debe ({inspectedEntry.valuationCurrency})</th>
                    <th className="py-2 px-3 text-right">Haber ({inspectedEntry.valuationCurrency})</th>
                    <th className="py-2 px-3 text-right">Original</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {inspectedEntry.lines.map((line) => (
                    <tr key={line.id}>
                      <td className="py-2 px-3 num text-[var(--text-primary)]">
                        {line.chartCode}
                      </td>
                      <td className="py-2 px-3 text-[var(--text-secondary)]">
                        {line.memo}
                      </td>
                      <td className="py-2 px-3 text-right num text-[var(--color-income)]">
                        {line.side === 'debit'
                          ? formatMoney(line.valuationAmountMinor, line.valuationCurrency, state.currencies, state.settings.numberFormat)
                          : '—'}
                      </td>
                      <td className="py-2 px-3 text-right num text-[var(--color-expense)]">
                        {line.side === 'credit'
                          ? formatMoney(line.valuationAmountMinor, line.valuationCurrency, state.currencies, state.settings.numberFormat)
                          : '—'}
                      </td>
                      <td className="py-2 px-3 text-right num text-[var(--text-muted)]">
                        {formatMoney(line.originalAmountMinor, line.originalCurrency, state.currencies, state.settings.numberFormat)} {line.originalCurrency}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-[var(--bg-elevated)] font-semibold">
                    <td colSpan={2} className="py-2 px-3 text-[var(--text-primary)]">Totales</td>
                    <td className="py-2 px-3 text-right num text-[var(--text-primary)]">
                      {formatMoney(inspectedCheck.debitTotalMinor, inspectedEntry.valuationCurrency, state.currencies, state.settings.numberFormat)}
                    </td>
                    <td className="py-2 px-3 text-right num text-[var(--text-primary)]">
                      {formatMoney(inspectedCheck.creditTotalMinor, inspectedEntry.valuationCurrency, state.currencies, state.settings.numberFormat)}
                    </td>
                    <td className="py-2 px-3 text-right num text-[var(--text-muted)]">
                      Δ {(inspectedCheck.differenceMinor / 10 ** getCurrencyDecimals(state.currencies, inspectedEntry.valuationCurrency)).toFixed(2)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Metadata Modal (does not silently break posted ledger amounts) */}
      <Modal
        open={Boolean(editTx)}
        onClose={() => setEditTx(null)}
        title="Editar detalles del movimiento"
        subtitle="Para cambiar el importe o la cuenta, revierta el asiento y registre uno nuevo para preservar la auditoría."
      >
        <form onSubmit={saveEdit} className="space-y-4">
          <div>
            <label htmlFor="ed-desc" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Descripción
            </label>
            <input
              id="ed-desc"
              required
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ed-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Fecha efectiva
              </label>
              <input
                id="ed-date"
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] num"
              />
            </div>
            <div>
              <label htmlFor="ed-cat" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Categoría
              </label>
              <select
                id="ed-cat"
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              >
                {state.categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="ed-tags" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Etiquetas
            </label>
            <input
              id="ed-tags"
              value={editTags}
              onChange={(e) => setEditTags(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label htmlFor="ed-notes" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Notas
            </label>
            <textarea
              id="ed-notes"
              rows={2}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              className="w-full p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditTx(null)} className="h-9 px-4 text-xs text-[var(--text-secondary)]">
              Cancelar
            </button>
            <button type="submit" className="h-9 px-4 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold">
              Guardar cambios
            </button>
          </div>
        </form>
      </Modal>

      {/* Reverse Confirmation Modal */}
      <Modal
        open={Boolean(reverseTx)}
        onClose={() => setReverseTx(null)}
        title="Revertir operación contable"
        subtitle="Se creará un asiento inverso que neutraliza el efecto exacto sin borrar el registro original."
      >
        <form onSubmit={confirmReverse} className="space-y-4">
          <p className="text-sm text-[var(--text-secondary)]">
            Operación: <strong className="text-[var(--text-primary)]">{reverseTx?.description}</strong>
          </p>
          <div>
            <label htmlFor="rev-reason" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Motivo de la reversión
            </label>
            <input
              id="rev-reason"
              type="text"
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="Ej. Error de captura o devolución"
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReverseTx(null)} className="h-9 px-4 text-xs text-[var(--text-secondary)]">
              Cancelar
            </button>
            <button type="submit" className="h-9 px-4 rounded-lg bg-[var(--color-expense)] text-white text-xs font-semibold">
              Confirmar reversión
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
