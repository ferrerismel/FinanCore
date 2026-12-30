import React, { useMemo, useState } from 'react';
import { Modal } from '../ui/Modal';
import { useFinance } from '../../application/FinanceContext';
import {
  getCurrencyDecimals,
  getHistoricalRate,
  parseAmountToMinor,
  todayISO,
} from '../../domain/money';
import type { Account } from '../../domain/types';

export const QuickModals: React.FC = () => {
  const { quickAddMode, setQuickAddMode } = useFinance();

  return (
    <>
      <TransactionQuickModal
        open={quickAddMode === 'income' || quickAddMode === 'expense'}
        initialType={quickAddMode === 'income' ? 'income' : 'expense'}
        onClose={() => setQuickAddMode(null)}
      />
      <TransferQuickModal
        open={quickAddMode === 'transfer'}
        onClose={() => setQuickAddMode(null)}
      />
      <AccountQuickModal
        open={quickAddMode === 'account'}
        onClose={() => setQuickAddMode(null)}
      />
    </>
  );
};

export const TransactionQuickModal: React.FC<{
  open: boolean;
  initialType: 'income' | 'expense';
  onClose: () => void;
}> = ({ open, initialType, onClose }) => {
  const { state, addTransaction, setQuickAddMode, notify } = useFinance();
  const activeAccounts = useMemo(
    () => state.accounts.filter((a) => !a.isArchived),
    [state.accounts]
  );

  const [type, setType] = useState<'income' | 'expense'>(initialType);
  const [accountId, setAccountId] = useState(activeAccounts[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(todayISO());
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [tags, setTags] = useState('');
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (open) {
      setType(initialType);
      setAccountId((prev) => prev || activeAccounts[0]?.id || '');
      const cats = state.categories.filter((c) => c.kind === initialType && !c.isArchived);
      setCategoryId(cats[0]?.id ?? '');
      setAmount('');
      setEffectiveDate(todayISO());
      setDescription('');
      setNotes('');
      setTags('');
      setError('');
    }
  }, [open, initialType, activeAccounts, state.categories]);

  const filteredCategories = state.categories.filter((c) => c.kind === type && !c.isArchived);
  const selectedAccount = activeAccounts.find((a) => a.id === accountId);

  const handleTypeSwitch = (next: 'income' | 'expense') => {
    setType(next);
    const cats = state.categories.filter((c) => c.kind === next && !c.isArchived);
    setCategoryId(cats[0]?.id ?? '');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!selectedAccount) {
      setError('Seleccione una cuenta válida.');
      return;
    }
    if (!description.trim()) {
      setError('Ingrese una descripción para el movimiento.');
      return;
    }
    const decimals = getCurrencyDecimals(state.currencies, selectedAccount.currency);
    let minor = 0;
    try {
      minor = parseAmountToMinor(amount, decimals);
    } catch {
      setError('Ingrese un importe válido.');
      return;
    }
    if (minor <= 0) {
      setError('El importe debe ser mayor que cero.');
      return;
    }

    try {
      addTransaction({
        type,
        accountId: selectedAccount.id,
        categoryId: categoryId || filteredCategories[0]?.id || '',
        amountMinor: minor,
        effectiveDate,
        description: description.trim(),
        notes: notes.trim(),
        tags: tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo registrar.';
      setError(msg);
      notify(msg, 'error');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={type === 'income' ? 'Registrar ingreso' : 'Registrar gasto'}
      subtitle="Se contabiliza automáticamente en el libro de doble entrada"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => handleTypeSwitch('expense')}
            className={`py-2 text-xs font-semibold rounded-md transition-colors ${
              type === 'expense'
                ? 'bg-[var(--color-expense-soft)] text-[var(--color-expense)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Gasto
          </button>
          <button
            type="button"
            onClick={() => handleTypeSwitch('income')}
            className={`py-2 text-xs font-semibold rounded-md transition-colors ${
              type === 'income'
                ? 'bg-[var(--color-income-soft)] text-[var(--color-income)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Ingreso
          </button>
          <button
            type="button"
            onClick={() => setQuickAddMode('transfer')}
            className="py-2 text-xs font-semibold rounded-md text-[var(--text-secondary)] hover:text-[var(--accent-primary)] transition-colors"
          >
            Transferencia
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="tx-amount" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Importe {selectedAccount ? `(${selectedAccount.currency})` : ''}
            </label>
            <input
              id="tx-amount"
              type="text"
              inputMode="decimal"
              required
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] num"
            />
          </div>
          <div>
            <label htmlFor="tx-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Fecha efectiva
            </label>
            <input
              id="tx-date"
              type="date"
              required
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] num"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="tx-account" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Cuenta
            </label>
            <select
              id="tx-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            >
              {activeAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tx-category" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Categoría
            </label>
            <select
              id="tx-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            >
              {filteredCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="tx-desc" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            Descripción
          </label>
          <input
            id="tx-desc"
            type="text"
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={type === 'income' ? 'Ej. Pago proyecto diseño' : 'Ej. Compra supermercado'}
            className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="tx-tags" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Etiquetas (separadas por coma)
            </label>
            <input
              id="tx-tags"
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="fijo, personal"
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label htmlFor="tx-notes" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Notas opcionales
            </label>
            <input
              id="tx-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Referencia o comprobante"
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            />
          </div>
        </div>

        {error && <p className="text-xs text-[var(--color-expense)]">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="h-10 px-5 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold hover:opacity-90"
          >
            Guardar asiento
          </button>
        </div>
      </form>
    </Modal>
  );
};

export const TransferQuickModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const { state, addTransfer, notify } = useFinance();
  const activeAccounts = useMemo(
    () => state.accounts.filter((a) => !a.isArchived),
    [state.accounts]
  );

  const [fromId, setFromId] = useState(activeAccounts[0]?.id ?? '');
  const [toId, setToId] = useState(activeAccounts[1]?.id ?? activeAccounts[0]?.id ?? '');
  const [fromAmount, setFromAmount] = useState('');
  const [toAmount, setToAmount] = useState('');
  const [fee, setFee] = useState('0');
  const [effectiveDate, setEffectiveDate] = useState(todayISO());
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (open) {
      setFromId(activeAccounts[0]?.id ?? '');
      setToId(activeAccounts[1]?.id ?? activeAccounts[0]?.id ?? '');
      setFromAmount('');
      setToAmount('');
      setFee('0');
      setEffectiveDate(todayISO());
      setDescription('');
      setError('');
    }
  }, [open, activeAccounts]);

  const fromAcc = activeAccounts.find((a) => a.id === fromId);
  const toAcc = activeAccounts.find((a) => a.id === toId);
  const isCrossCurrency = Boolean(fromAcc && toAcc && fromAcc.currency !== toAcc.currency);

  const suggestedRate = useMemo(() => {
    if (!fromAcc || !toAcc || fromAcc.currency === toAcc.currency) return '1';
    return (
      getHistoricalRate(state.exchangeRates, fromAcc.currency, toAcc.currency, effectiveDate)?.rate ??
      ''
    );
  }, [fromAcc, toAcc, effectiveDate, state.exchangeRates]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!fromAcc || !toAcc) {
      setError('Seleccione ambas cuentas.');
      return;
    }
    if (fromAcc.id === toAcc.id) {
      setError('Origen y destino deben ser cuentas distintas.');
      return;
    }

    const fromDec = getCurrencyDecimals(state.currencies, fromAcc.currency);
    const toDec = getCurrencyDecimals(state.currencies, toAcc.currency);
    let fromMinor = 0;
    let toMinor = 0;
    let feeMinor = 0;
    try {
      fromMinor = parseAmountToMinor(fromAmount, fromDec);
      toMinor = isCrossCurrency
        ? parseAmountToMinor(toAmount, toDec)
        : fromMinor;
      feeMinor = fee.trim() ? parseAmountToMinor(fee, fromDec) : 0;
    } catch {
      setError('Verifique los importes ingresados.');
      return;
    }
    if (fromMinor <= 0 || toMinor <= 0) {
      setError('Los importes deben ser mayores que cero.');
      return;
    }

    const impliedRate =
      fromMinor > 0
        ? ((toMinor / 10 ** toDec) / (fromMinor / 10 ** fromDec)).toFixed(6)
        : '1';

    try {
      addTransfer({
        fromAccountId: fromAcc.id,
        toAccountId: toAcc.id,
        fromAmountMinor: fromMinor,
        toAmountMinor: toMinor,
        feeMinor,
        appliedRate: isCrossCurrency ? impliedRate : '1',
        effectiveDate,
        description: description.trim() || `Transferencia ${fromAcc.name} → ${toAcc.name}`,
      });
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al transferir.';
      setError(msg);
      notify(msg, 'error');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nueva transferencia"
      subtitle="No se contabiliza como ingreso ni gasto; las comisiones se separan en la cuenta 5090"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="tr-from" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Cuenta origen
            </label>
            <select
              id="tr-from"
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            >
              {activeAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tr-to" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Cuenta destino
            </label>
            <select
              id="tr-to"
              value={toId}
              onChange={(e) => setToId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            >
              {activeAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="tr-from-amt" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Monto enviado {fromAcc ? `(${fromAcc.currency})` : ''}
            </label>
            <input
              id="tr-from-amt"
              type="text"
              inputMode="decimal"
              required
              value={fromAmount}
              onChange={(e) => {
                setFromAmount(e.target.value);
                if (!isCrossCurrency) setToAmount(e.target.value);
              }}
              placeholder="0.00"
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] num"
            />
          </div>

          {isCrossCurrency ? (
            <div>
              <label htmlFor="tr-to-amt" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Monto recibido ({toAcc?.currency})
              </label>
              <input
                id="tr-to-amt"
                type="text"
                inputMode="decimal"
                required
                value={toAmount}
                onChange={(e) => setToAmount(e.target.value)}
                placeholder="0.00"
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] num"
              />
            </div>
          ) : (
            <div>
              <label htmlFor="tr-fee" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Comisión bancaria ({fromAcc?.currency})
              </label>
              <input
                id="tr-fee"
                type="text"
                inputMode="decimal"
                value={fee}
                onChange={(e) => setFee(e.target.value)}
                placeholder="0.00"
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] num"
              />
            </div>
          )}
        </div>

        {isCrossCurrency && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="tr-fee-fx" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Comisión bancaria ({fromAcc?.currency})
              </label>
              <input
                id="tr-fee-fx"
                type="text"
                inputMode="decimal"
                value={fee}
                onChange={(e) => setFee(e.target.value)}
                placeholder="0.00"
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] num"
              />
            </div>
            <div className="flex flex-col justify-end pb-1">
              <p className="text-xs text-[var(--text-muted)]">
                {suggestedRate
                  ? `Tasa histórica ref.: 1 ${fromAcc?.currency} = ${suggestedRate} ${toAcc?.currency}`
                  : `Sin tasa histórica registrada para ${fromAcc?.currency}/${toAcc?.currency}.`}
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="tr-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Fecha efectiva
            </label>
            <input
              id="tr-date"
              type="date"
              required
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] num"
            />
          </div>
          <div>
            <label htmlFor="tr-desc" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Concepto
            </label>
            <input
              id="tr-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ej. Traspaso a reserva"
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            />
          </div>
        </div>

        {error && <p className="text-xs text-[var(--color-expense)]">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="h-10 px-5 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold hover:opacity-90"
          >
            Registrar transferencia
          </button>
        </div>
      </form>
    </Modal>
  );
};

export const AccountQuickModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const { state, addAccount, notify } = useFinance();
  const [name, setName] = useState('');
  const [type, setType] = useState<Account['type']>('bank');
  const [liquidity, setLiquidity] = useState<Account['liquidity']>('liquid');
  const [currency, setCurrency] = useState(state.settings.baseCurrency);
  const [institution, setInstitution] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingDate, setOpeningDate] = useState(todayISO());
  const [creditLimit, setCreditLimit] = useState('');
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (open) {
      setName('');
      setType('bank');
      setLiquidity('liquid');
      setCurrency(state.settings.baseCurrency);
      setInstitution('');
      setOpeningBalance('0');
      setOpeningDate(todayISO());
      setCreditLimit('');
      setError('');
    }
  }, [open, state.settings.baseCurrency]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Ingrese el nombre de la cuenta.');
      return;
    }
    const dec = getCurrencyDecimals(state.currencies, currency);
    let openingMinor = 0;
    let limitMinor: number | undefined;
    try {
      openingMinor = parseAmountToMinor(openingBalance || '0', dec);
      if (type === 'credit_card' && creditLimit.trim()) {
        limitMinor = parseAmountToMinor(creditLimit, dec);
      }
    } catch {
      setError('Importe inválido.');
      return;
    }

    try {
      addAccount({
        name,
        type,
        liquidity: type === 'credit_card' ? 'liability' : liquidity,
        currency,
        institution,
        openingBalanceMinor: type === 'credit_card' ? -Math.abs(openingMinor) : openingMinor,
        openingDate,
        creditLimitMinor: limitMinor,
      });
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo crear la cuenta.';
      setError(msg);
      notify(msg, 'error');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nueva cuenta financiera"
      subtitle="El saldo inicial genera automáticamente un asiento contra Patrimonio Inicial (3010)"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="acc-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Nombre
            </label>
            <input
              id="acc-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Cuenta ahorro EUR"
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label htmlFor="acc-type" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Tipo de cuenta
            </label>
            <select
              id="acc-type"
              value={type}
              onChange={(e) => setType(e.target.value as Account['type'])}
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            >
              <option value="cash">Efectivo</option>
              <option value="bank">Cuenta bancaria</option>
              <option value="debit_card">Tarjeta de débito</option>
              <option value="credit_card">Tarjeta de crédito</option>
              <option value="wallet">Billetera digital</option>
              <option value="savings">Cuenta de ahorro</option>
              <option value="investment">Cuenta de inversión</option>
              <option value="custom">Personalizada</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="acc-currency" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Moneda
            </label>
            <select
              id="acc-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            >
              {state.currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="acc-opening" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              {type === 'credit_card' ? 'Deuda inicial' : 'Saldo inicial'}
            </label>
            <input
              id="acc-opening"
              type="text"
              inputMode="decimal"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] num"
            />
          </div>
          <div>
            <label htmlFor="acc-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Fecha apertura
            </label>
            <input
              id="acc-date"
              type="date"
              required
              value={openingDate}
              onChange={(e) => setOpeningDate(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] num"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="acc-inst" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Institución financiera (opcional)
            </label>
            <input
              id="acc-inst"
              type="text"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              placeholder="Ej. Banco Internacional"
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            />
          </div>
          {type === 'credit_card' ? (
            <div>
              <label htmlFor="acc-limit" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Límite de crédito
              </label>
              <input
                id="acc-limit"
                type="text"
                inputMode="decimal"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                placeholder="0.00"
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] num"
              />
            </div>
          ) : (
            <div>
              <label htmlFor="acc-liq" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Liquidez patrimonial
              </label>
              <select
                id="acc-liq"
                value={liquidity}
                onChange={(e) => setLiquidity(e.target.value as Account['liquidity'])}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              >
                <option value="liquid">Dinero líquido disponible</option>
                <option value="restricted">Fondo restringido</option>
                <option value="invested">Inversión</option>
              </select>
            </div>
          )}
        </div>

        {error && <p className="text-xs text-[var(--color-expense)]">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="h-10 px-5 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold hover:opacity-90"
          >
            Crear cuenta
          </button>
        </div>
      </form>
    </Modal>
  );
};
