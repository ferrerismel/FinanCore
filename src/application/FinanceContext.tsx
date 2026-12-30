import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Account,
  AppSettings,
  AppView,
  AuditLog,
  Budget,
  Category,
  Currency,
  CurrencyCode,
  Debt,
  ExchangeRate,
  FinancialAsset,
  FinanCoreState,
  RecurringRule,
  SavingsGoal,
  SyncPackage,
  Transaction,
} from '../domain/types';
import {
  buildDebtPaymentEntry,
  buildOpeningBalanceEntry,
  buildReversalEntry,
  buildTransactionWithEntry,
  buildTransferWithEntry,
  chartCodeForAccountType,
  reconcileLedger,
} from '../domain/accounting';
import { computeDashboardMetrics, type DashboardFilter } from '../domain/analytics';
import { generateId, getCurrencyDecimals, getHistoricalRate, todayISO } from '../domain/money';
import { createSeedState } from '../domain/seed';
import {
  computePackageChecksum,
  createSyncPackage,
  mergeSyncPackage,
  resolveSyncConflict,
} from '../domain/sync';
import { clearPersistedState, loadPersistedState, savePersistedState } from '../infrastructure/storage';
import {
  decryptBackupJSON,
  encryptBackupJSON,
  generateSaltHex,
  hashSecretWithSalt,
  type EncryptedBackupEnvelope,
} from '../infrastructure/crypto';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'error' | 'info' | 'warning';
}

interface FinanceContextValue {
  state: FinanCoreState;
  isLoaded: boolean;
  isLocked: boolean;
  activeView: AppView;
  setActiveView: (v: AppView) => void;
  dashboardFilter: DashboardFilter;
  setDashboardFilter: React.Dispatch<React.SetStateAction<DashboardFilter>>;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  // Quick modal triggers
  quickAddMode: null | 'income' | 'expense' | 'transfer' | 'account';
  setQuickAddMode: (m: null | 'income' | 'expense' | 'transfer' | 'account') => void;
  // Security
  unlockWithPin: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  lockApp: () => void;
  enablePinLock: (pin: string, autoLockMinutes: number) => Promise<void>;
  disablePinLock: () => void;
  // Transactions & double-entry
  addTransaction: (input: {
    type: 'income' | 'expense';
    accountId: string;
    categoryId: string;
    amountMinor: number;
    effectiveDate: string;
    description: string;
    notes?: string;
    tags?: string[];
  }) => void;
  updateTransactionMetadata: (txId: string, patch: { description: string; notes: string; tags: string[]; categoryId: string; effectiveDate: string }) => void;
  reverseTransaction: (txId: string, reason: string) => void;
  duplicateTransaction: (txId: string) => void;
  // Transfers
  addTransfer: (input: {
    fromAccountId: string;
    toAccountId: string;
    fromAmountMinor: number;
    toAmountMinor: number;
    feeMinor: number;
    appliedRate: string;
    effectiveDate: string;
    description: string;
    notes?: string;
  }) => void;
  // Accounts
  addAccount: (input: {
    name: string;
    type: Account['type'];
    liquidity: Account['liquidity'];
    currency: CurrencyCode;
    institution: string;
    openingBalanceMinor: number;
    openingDate: string;
    creditLimitMinor?: number;
    notes?: string;
  }) => void;
  updateAccount: (id: string, patch: Partial<Pick<Account, 'name' | 'institution' | 'notes' | 'creditLimitMinor' | 'liquidity'>>) => void;
  toggleArchiveAccount: (id: string) => void;
  // Currencies & FX rates
  addCurrency: (c: Omit<Currency, 'isActive'>) => void;
  addExchangeRate: (r: { fromCurrency: string; toCurrency: string; rate: string; effectiveDate: string; source: string }) => void;
  setBaseCurrency: (code: CurrencyCode) => void;
  // Categories
  addCategory: (c: Omit<Category, 'id' | 'isArchived'>) => void;
  // Budgets
  addBudget: (b: Omit<Budget, 'id' | 'createdAt' | 'updatedAt' | 'version'>) => void;
  deleteBudget: (id: string) => void;
  duplicateBudgetsToNextMonth: () => void;
  // Savings goals
  addSavingsGoal: (g: Omit<SavingsGoal, 'id' | 'contributions' | 'currentAmountMinor' | 'createdAt' | 'updatedAt' | 'version'> & { initialAmountMinor?: number }) => void;
  contributeToGoal: (goalId: string, amountMinor: number, note: string) => void;
  deleteSavingsGoal: (goalId: string) => void;
  // Debts & loans
  addDebt: (d: Omit<Debt, 'id' | 'payments' | 'remainingPrincipalMinor' | 'status' | 'createdAt' | 'updatedAt' | 'version'>) => void;
  recordDebtPayment: (input: {
    debtId: string;
    accountId: string;
    principalMinor: number;
    interestMinor: number;
    feeMinor: number;
    date: string;
    note?: string;
  }) => void;
  // Investments
  addAsset: (a: Omit<FinancialAsset, 'id' | 'valuations' | 'createdAt' | 'updatedAt' | 'version'>) => void;
  updateAssetValuation: (assetId: string, newPriceMinor: number, date: string, source: string) => void;
  updateAssetQuantity: (assetId: string, quantity: string, avgCostMinor: number) => void;
  // Recurring rules
  addRecurringRule: (r: Omit<RecurringRule, 'id' | 'createdAt' | 'updatedAt' | 'version'>) => void;
  toggleRecurringRule: (id: string) => void;
  confirmRecurringRule: (id: string) => void;
  // Settings & theme
  updateSettings: (patch: Partial<Pick<AppSettings, 'ownerName' | 'dateFormat' | 'numberFormat' | 'theme' | 'autoBackupEnabled' | 'deviceName'>>) => void;
  // Backup & offline sync
  buildEncryptedBackup: (passphrase: string) => Promise<EncryptedBackupEnvelope>;
  restoreEncryptedBackup: (envelope: EncryptedBackupEnvelope, passphrase: string) => Promise<void>;
  restorePlainBackup: (rawState: FinanCoreState) => void;
  exportSyncDelta: () => SyncPackage;
  importSyncDelta: (pkg: SyncPackage) => { imported: number; skipped: number; conflicts: number };
  resolveConflict: (conflictId: string, resolution: 'local' | 'remote') => void;
  resetAllData: () => Promise<void>;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

function makeAudit(
  state: FinanCoreState,
  action: AuditLog['action'],
  entityType: string,
  entityId: string,
  summary: string,
  details?: string
): AuditLog {
  return {
    id: generateId(),
    timestamp: new Date().toISOString(),
    action,
    entityType,
    entityId,
    summary,
    deviceId: state.settings.deviceId,
    details,
  };
}

function advanceDateByFrequency(dateStr: string, freq: RecurringRule['frequency']): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  switch (freq) {
    case 'daily':
      dt.setUTCDate(dt.getUTCDate() + 1);
      break;
    case 'weekly':
      dt.setUTCDate(dt.getUTCDate() + 7);
      break;
    case 'monthly':
      dt.setUTCMonth(dt.getUTCMonth() + 1);
      break;
    case 'quarterly':
      dt.setUTCMonth(dt.getUTCMonth() + 3);
      break;
    case 'annual':
      dt.setUTCFullYear(dt.getUTCFullYear() + 1);
      break;
  }
  return dt.toISOString().slice(0, 10);
}

export const FinanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<FinanCoreState>(() => createSeedState());
  const [isLoaded, setIsLoaded] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [quickAddMode, setQuickAddMode] = useState<null | 'income' | 'expense' | 'transfer' | 'account'>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [dashboardFilter, setDashboardFilter] = useState<DashboardFilter>({
    period: 'current_month',
    accountId: 'all',
    currency: 'all',
    categoryId: 'all',
  });

  const lastActivityRef = useRef<number>(Date.now());

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    const id = generateId();
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Load persisted offline-first state on boot
  useEffect(() => {
    let active = true;
    loadPersistedState().then((saved) => {
      if (!active) return;
      if (saved) {
        setState(saved);
        if (saved.settings.security.isLockEnabled) {
          setIsLocked(true);
        }
      }
      setIsLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Persist every state mutation after hydration
  useEffect(() => {
    if (!isLoaded) return;
    void savePersistedState(state);
  }, [state, isLoaded]);

  // Apply Tailwind v4 `.dark` class cleanly to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.settings.theme]);

  // Auto-lock timer
  useEffect(() => {
    if (!state.settings.security.isLockEnabled || isLocked) return;
    const onActivity = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener('pointerdown', onActivity);
    window.addEventListener('keydown', onActivity);
    const interval = window.setInterval(() => {
      const idleMs = Date.now() - lastActivityRef.current;
      const limitMs = state.settings.security.autoLockMinutes * 60 * 1000;
      if (limitMs > 0 && idleMs > limitMs) {
        setIsLocked(true);
      }
    }, 15_000);
    return () => {
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.clearInterval(interval);
    };
  }, [state.settings.security.isLockEnabled, state.settings.security.autoLockMinutes, isLocked]);

  const unlockWithPin = useCallback(
    async (pin: string) => {
      const sec = state.settings.security;
      if (sec.lockedUntil && new Date(sec.lockedUntil).getTime() > Date.now()) {
        const secs = Math.ceil((new Date(sec.lockedUntil).getTime() - Date.now()) / 1000);
        return { ok: false, error: `Demasiados intentos. Espere ${secs} s.` };
      }
      if (!sec.pinHash || !sec.pinSalt) {
        setIsLocked(false);
        return { ok: true };
      }
      const computed = await hashSecretWithSalt(pin, sec.pinSalt);
      if (computed === sec.pinHash) {
        setState((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            security: { ...prev.settings.security, failedAttempts: 0, lockedUntil: undefined },
          },
          auditLogs: [makeAudit(prev, 'security', 'security', 'unlock', 'Aplicación desbloqueada'), ...prev.auditLogs].slice(0, 200),
        }));
        lastActivityRef.current = Date.now();
        setIsLocked(false);
        return { ok: true };
      }
      const attempts = sec.failedAttempts + 1;
      const lockout = attempts >= 5 ? new Date(Date.now() + 30_000).toISOString() : undefined;
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          security: {
            ...prev.settings.security,
            failedAttempts: lockout ? 0 : attempts,
            lockedUntil: lockout,
          },
        },
        auditLogs: [makeAudit(prev, 'security', 'security', 'unlock_fail', `Intento fallido de PIN (${attempts})`), ...prev.auditLogs].slice(0, 200),
      }));
      return {
        ok: false,
        error: lockout ? 'Bloqueo temporal de 30 s tras 5 intentos fallidos.' : `PIN incorrecto (${5 - attempts} intentos restantes).`,
      };
    },
    [state.settings.security]
  );

  const lockApp = useCallback(() => {
    if (state.settings.security.isLockEnabled) {
      setIsLocked(true);
    } else {
      notify('Configure primero un PIN en Configuración → Seguridad.', 'warning');
    }
  }, [state.settings.security.isLockEnabled, notify]);

  const enablePinLock = useCallback(
    async (pin: string, autoLockMinutes: number) => {
      if (pin.length < 4) throw new Error('El PIN o contraseña debe tener al menos 4 caracteres.');
      const salt = generateSaltHex();
      const hash = await hashSecretWithSalt(pin, salt);
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          security: {
            isLockEnabled: true,
            pinHash: hash,
            pinSalt: salt,
            autoLockMinutes,
            failedAttempts: 0,
          },
        },
        auditLogs: [makeAudit(prev, 'security', 'security', 'pin_enable', 'Bloqueo con PIN activado'), ...prev.auditLogs].slice(0, 200),
      }));
      notify('Bloqueo de seguridad activado con hash PBKDF2-SHA256.');
    },
    [notify]
  );

  const disablePinLock = useCallback(() => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        security: {
          isLockEnabled: false,
          autoLockMinutes: prev.settings.security.autoLockMinutes,
          failedAttempts: 0,
        },
      },
      auditLogs: [makeAudit(prev, 'security', 'security', 'pin_disable', 'Bloqueo con PIN desactivado'), ...prev.auditLogs].slice(0, 200),
    }));
    setIsLocked(false);
    notify('Bloqueo con PIN desactivado.', 'info');
  }, [notify]);

  const addTransaction = useCallback(
    (input: {
      type: 'income' | 'expense';
      accountId: string;
      categoryId: string;
      amountMinor: number;
      effectiveDate: string;
      description: string;
      notes?: string;
      tags?: string[];
    }) => {
      setState((prev) => {
        const account = prev.accounts.find((a) => a.id === input.accountId);
        const category = prev.categories.find((c) => c.id === input.categoryId);
        if (!account || !category) throw new Error('Cuenta o categoría inválida.');

        const rateInfo = getHistoricalRate(
          prev.exchangeRates,
          account.currency,
          prev.settings.baseCurrency,
          input.effectiveDate
        );
        if (!rateInfo && account.currency !== prev.settings.baseCurrency) {
          throw new Error(
            `Falta tasa de cambio histórica ${account.currency}/${prev.settings.baseCurrency} para el ${input.effectiveDate}. Regístrela en Configuración → Monedas y tasas.`
          );
        }

        const { transaction, journalEntry } = buildTransactionWithEntry({
          type: input.type,
          account,
          category,
          amountMinor: input.amountMinor,
          effectiveDate: input.effectiveDate,
          description: input.description,
          notes: input.notes,
          tags: input.tags,
          appliedRate: rateInfo?.rate ?? '1',
          rateDate: rateInfo?.effectiveDate ?? input.effectiveDate,
          valuationCurrency: prev.settings.baseCurrency,
          currencies: prev.currencies,
          deviceId: prev.settings.deviceId,
        });

        return {
          ...prev,
          transactions: [transaction, ...prev.transactions],
          journalEntries: [journalEntry, ...prev.journalEntries],
          auditLogs: [
            makeAudit(prev, 'create', 'transaction', transaction.id, `Registrado ${input.type === 'income' ? 'ingreso' : 'gasto'}: ${input.description}`),
            ...prev.auditLogs,
          ].slice(0, 200),
        };
      });
      notify('Movimiento registrado y asiento contable cuadrado.');
    },
    [notify]
  );

  const updateTransactionMetadata = useCallback(
    (
      txId: string,
      patch: { description: string; notes: string; tags: string[]; categoryId: string; effectiveDate: string }
    ) => {
      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === txId
            ? {
                ...t,
                ...patch,
                version: t.version + 1,
                updatedAt: new Date().toISOString(),
                syncStatus: 'pending',
              }
            : t
        ),
        auditLogs: [
          makeAudit(prev, 'update', 'transaction', txId, `Editados metadatos de: ${patch.description}`),
          ...prev.auditLogs,
        ].slice(0, 200),
      }));
      notify('Movimiento actualizado.');
    },
    [notify]
  );

  const reverseTransaction = useCallback(
    (txId: string, reason: string) => {
      setState((prev) => {
        const tx = prev.transactions.find((t) => t.id === txId);
        if (!tx || tx.status === 'reversed') {
          throw new Error('El movimiento no existe o ya fue revertido.');
        }
        const entry = prev.journalEntries.find((e) => e.id === tx.journalEntryId);
        if (!entry) throw new Error('No se encontró el asiento contable asociado.');

        const reversalEntry = buildReversalEntry(entry, reason, prev.settings.deviceId);
        const now = new Date().toISOString();

        // Mark all transactions linked to the same journal entry as reversed (e.g. both transfer legs)
        const updatedTxs = prev.transactions.map((t) =>
          t.journalEntryId === entry.id
            ? { ...t, status: 'reversed' as const, updatedAt: now, version: t.version + 1 }
            : t
        );
        const updatedTransfers = prev.transfers.map((tr) =>
          tr.journalEntryId === entry.id
            ? { ...tr, status: 'reversed' as const, updatedAt: now, version: tr.version + 1 }
            : tr
        );
        const updatedEntries = prev.journalEntries.map((e) =>
          e.id === entry.id ? { ...e, status: 'reversed' as const, updatedAt: now } : e
        );

        return {
          ...prev,
          transactions: updatedTxs,
          transfers: updatedTransfers,
          journalEntries: [reversalEntry, ...updatedEntries],
          auditLogs: [
            makeAudit(prev, 'reverse', 'transaction', tx.id, `Asiento revertido: ${tx.description}`, reason),
            ...prev.auditLogs,
          ].slice(0, 200),
        };
      });
      notify('Asiento inverso registrado. Saldo neutralizado sin borrar el historial.', 'info');
    },
    [notify]
  );

  const duplicateTransaction = useCallback(
    (txId: string) => {
      const tx = state.transactions.find((t) => t.id === txId);
      if (!tx || (tx.type !== 'income' && tx.type !== 'expense')) {
        notify('Solo se pueden duplicar ingresos o gastos directos.', 'warning');
        return;
      }
      addTransaction({
        type: tx.type,
        accountId: tx.accountId,
        categoryId: tx.categoryId,
        amountMinor: tx.amountMinor,
        effectiveDate: todayISO(),
        description: `${tx.description} (copia)`,
        notes: tx.notes,
        tags: tx.tags,
      });
    },
    [state.transactions, addTransaction, notify]
  );

  const addTransfer = useCallback(
    (input: {
      fromAccountId: string;
      toAccountId: string;
      fromAmountMinor: number;
      toAmountMinor: number;
      feeMinor: number;
      appliedRate: string;
      effectiveDate: string;
      description: string;
      notes?: string;
    }) => {
      setState((prev) => {
        const fromAcc = prev.accounts.find((a) => a.id === input.fromAccountId);
        const toAcc = prev.accounts.find((a) => a.id === input.toAccountId);
        if (!fromAcc || !toAcc) throw new Error('Seleccione cuentas de origen y destino válidas.');

        const base = prev.settings.baseCurrency;
        const fromRate =
          fromAcc.currency === base
            ? { rate: '1', effectiveDate: input.effectiveDate }
            : getHistoricalRate(prev.exchangeRates, fromAcc.currency, base, input.effectiveDate);
        const toRate =
          toAcc.currency === base
            ? { rate: '1', effectiveDate: input.effectiveDate }
            : getHistoricalRate(prev.exchangeRates, toAcc.currency, base, input.effectiveDate);

        if (!fromRate) {
          throw new Error(`Falta tasa histórica ${fromAcc.currency}/${base} para el ${input.effectiveDate}.`);
        }
        if (!toRate) {
          throw new Error(`Falta tasa histórica ${toAcc.currency}/${base} para el ${input.effectiveDate}.`);
        }

        const { transfer, transactions, journalEntry } = buildTransferWithEntry({
          fromAccount: fromAcc,
          toAccount: toAcc,
          fromAmountMinor: input.fromAmountMinor,
          toAmountMinor: input.toAmountMinor,
          feeMinor: input.feeMinor,
          appliedRate: input.appliedRate,
          fromToValuationRate: fromRate.rate,
          toToValuationRate: toRate.rate,
          rateDate: input.effectiveDate,
          effectiveDate: input.effectiveDate,
          description: input.description,
          notes: input.notes,
          valuationCurrency: base,
          currencies: prev.currencies,
          deviceId: prev.settings.deviceId,
        });

        return {
          ...prev,
          transfers: [transfer, ...prev.transfers],
          transactions: [...transactions, ...prev.transactions],
          journalEntries: [journalEntry, ...prev.journalEntries],
          auditLogs: [
            makeAudit(prev, 'create', 'transfer', transfer.id, `Transferencia: ${fromAcc.name} → ${toAcc.name}`),
            ...prev.auditLogs,
          ].slice(0, 200),
        };
      });
      notify('Transferencia registrada atómicamente en doble entrada.');
    },
    [notify]
  );

  const addAccount = useCallback(
    (input: {
      name: string;
      type: Account['type'];
      liquidity: Account['liquidity'];
      currency: CurrencyCode;
      institution: string;
      openingBalanceMinor: number;
      openingDate: string;
      creditLimitMinor?: number;
      notes?: string;
    }) => {
      setState((prev) => {
        const now = new Date().toISOString();
        const account: Account = {
          id: generateId(),
          name: input.name.trim(),
          type: input.type,
          liquidity: input.type === 'credit_card' ? 'liability' : input.liquidity,
          currency: input.currency,
          institution: input.institution.trim(),
          openingBalanceMinor: input.openingBalanceMinor,
          openingDate: input.openingDate,
          creditLimitMinor: input.creditLimitMinor,
          isArchived: false,
          notes: input.notes ?? '',
          chartCode: chartCodeForAccountType(input.type),
          createdAt: now,
          updatedAt: now,
          deviceId: prev.settings.deviceId,
          version: 1,
          syncStatus: 'local',
        };

        const rateInfo =
          account.currency === prev.settings.baseCurrency
            ? { rate: '1', effectiveDate: account.openingDate }
            : getHistoricalRate(prev.exchangeRates, account.currency, prev.settings.baseCurrency, account.openingDate);

        if (account.openingBalanceMinor !== 0 && !rateInfo) {
          throw new Error(
            `Falta tasa histórica ${account.currency}/${prev.settings.baseCurrency} para la apertura del ${account.openingDate}.`
          );
        }

        const opening = buildOpeningBalanceEntry({
          account,
          amountMinor: account.openingBalanceMinor,
          appliedRate: rateInfo?.rate ?? '1',
          rateDate: rateInfo?.effectiveDate ?? account.openingDate,
          valuationCurrency: prev.settings.baseCurrency,
          currencies: prev.currencies,
          deviceId: prev.settings.deviceId,
        });

        return {
          ...prev,
          accounts: [...prev.accounts, account],
          transactions: opening ? [opening.transaction, ...prev.transactions] : prev.transactions,
          journalEntries: opening ? [opening.journalEntry, ...prev.journalEntries] : prev.journalEntries,
          auditLogs: [
            makeAudit(prev, 'create', 'account', account.id, `Cuenta creada: ${account.name} (${account.currency})`),
            ...prev.auditLogs,
          ].slice(0, 200),
        };
      });
      notify('Cuenta creada correctamente.');
    },
    [notify]
  );

  const updateAccount = useCallback(
    (id: string, patch: Partial<Pick<Account, 'name' | 'institution' | 'notes' | 'creditLimitMinor' | 'liquidity'>>) => {
      setState((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === id ? { ...a, ...patch, version: a.version + 1, updatedAt: new Date().toISOString() } : a
        ),
        auditLogs: [makeAudit(prev, 'update', 'account', id, `Cuenta actualizada`), ...prev.auditLogs].slice(0, 200),
      }));
      notify('Cuenta actualizada.');
    },
    [notify]
  );

  const toggleArchiveAccount = useCallback(
    (id: string) => {
      setState((prev) => {
        const target = prev.accounts.find((a) => a.id === id);
        if (!target) return prev;
        return {
          ...prev,
          accounts: prev.accounts.map((a) =>
            a.id === id ? { ...a, isArchived: !a.isArchived, updatedAt: new Date().toISOString(), version: a.version + 1 } : a
          ),
          auditLogs: [
            makeAudit(prev, 'archive', 'account', id, `${target.isArchived ? 'Reactivada' : 'Archivada'} cuenta: ${target.name}`),
            ...prev.auditLogs,
          ].slice(0, 200),
        };
      });
      notify('Estado de cuenta actualizado.', 'info');
    },
    [notify]
  );

  const addCurrency = useCallback(
    (c: Omit<Currency, 'isActive'>) => {
      const code = c.code.toUpperCase().trim();
      setState((prev) => {
        if (prev.currencies.some((x) => x.code === code)) {
          throw new Error(`La moneda ${code} ya existe.`);
        }
        return {
          ...prev,
          currencies: [...prev.currencies, { ...c, code, isActive: true }],
          auditLogs: [makeAudit(prev, 'create', 'currency', code, `Moneda añadida: ${code}`), ...prev.auditLogs].slice(0, 200),
        };
      });
      notify(`Moneda ${code} añadida.`);
    },
    [notify]
  );

  const addExchangeRate = useCallback(
    (r: { fromCurrency: string; toCurrency: string; rate: string; effectiveDate: string; source: string }) => {
      if (r.fromCurrency === r.toCurrency) throw new Error('Las monedas deben ser distintas.');
      const numericRate = Number(r.rate.replace(',', '.'));
      if (!Number.isFinite(numericRate) || numericRate <= 0) {
        throw new Error('Ingrese una tasa positiva válida.');
      }
      setState((prev) => {
        const now = new Date().toISOString();
        const item: ExchangeRate = {
          id: generateId(),
          fromCurrency: r.fromCurrency,
          toCurrency: r.toCurrency,
          rate: r.rate.replace(',', '.').trim(),
          effectiveDate: r.effectiveDate,
          source: r.source.trim() || 'Registro manual',
          createdAt: now,
          updatedAt: now,
          deviceId: prev.settings.deviceId,
          version: 1,
        };
        return {
          ...prev,
          exchangeRates: [item, ...prev.exchangeRates],
          auditLogs: [
            makeAudit(prev, 'create', 'exchange_rate', item.id, `Tasa ${item.fromCurrency}/${item.toCurrency} = ${item.rate} (${item.effectiveDate})`),
            ...prev.auditLogs,
          ].slice(0, 200),
        };
      });
      notify(`Tasa ${r.fromCurrency}/${r.toCurrency} guardada.`);
    },
    [notify]
  );

  const setBaseCurrency = useCallback(
    (code: CurrencyCode) => {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, baseCurrency: code },
        auditLogs: [
          makeAudit(prev, 'settings', 'settings', 'base_currency', `Moneda base cambiada a ${code} (sin alterar movimientos originales)`),
          ...prev.auditLogs,
        ].slice(0, 200),
      }));
      notify(`Moneda base de visualización: ${code}. Los registros originales no fueron alterados.`, 'info');
    },
    [notify]
  );

  const addCategory = useCallback(
    (c: Omit<Category, 'id' | 'isArchived'>) => {
      setState((prev) => ({
        ...prev,
        categories: [...prev.categories, { ...c, id: generateId(), isArchived: false }],
      }));
      notify(`Categoría "${c.name}" creada.`);
    },
    [notify]
  );

  const addBudget = useCallback(
    (b: Omit<Budget, 'id' | 'createdAt' | 'updatedAt' | 'version'>) => {
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        budgets: [{ ...b, id: generateId(), createdAt: now, updatedAt: now, version: 1 }, ...prev.budgets],
        auditLogs: [makeAudit(prev, 'create', 'budget', b.name, `Presupuesto creado: ${b.name}`), ...prev.auditLogs].slice(0, 200),
      }));
      notify('Presupuesto guardado.');
    },
    [notify]
  );

  const deleteBudget = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        budgets: prev.budgets.filter((b) => b.id !== id),
      }));
      notify('Presupuesto eliminado.', 'info');
    },
    [notify]
  );

  const duplicateBudgetsToNextMonth = useCallback(() => {
    setState((prev) => {
      const currentMonth = todayISO().slice(0, 7);
      const [y, m] = currentMonth.split('-').map(Number);
      const nextDt = new Date(Date.UTC(y, m, 1));
      const nextKey = `${nextDt.getUTCFullYear()}-${String(nextDt.getUTCMonth() + 1).padStart(2, '0')}`;
      const lastDay = new Date(Date.UTC(nextDt.getUTCFullYear(), nextDt.getUTCMonth() + 1, 0)).getUTCDate();
      const source = prev.budgets.filter((b) => b.period === 'monthly' && b.monthKey === currentMonth);
      if (source.length === 0) return prev;
      const now = new Date().toISOString();
      const clones = source.map((b) => ({
        ...b,
        id: generateId(),
        monthKey: nextKey,
        startDate: `${nextKey}-01`,
        endDate: `${nextKey}-${String(lastDay).padStart(2, '0')}`,
        createdAt: now,
        updatedAt: now,
        version: 1,
      }));
      return {
        ...prev,
        budgets: [...clones, ...prev.budgets],
      };
    });
    notify('Presupuestos mensuales reutilizados para el siguiente mes.');
  }, [notify]);

  const addSavingsGoal = useCallback(
    (
      g: Omit<SavingsGoal, 'id' | 'contributions' | 'currentAmountMinor' | 'createdAt' | 'updatedAt' | 'version'> & {
        initialAmountMinor?: number;
      }
    ) => {
      const now = new Date().toISOString();
      const id = generateId();
      const initAmt = g.initialAmountMinor ?? 0;
      const goal: SavingsGoal = {
        id,
        name: g.name,
        description: g.description,
        targetAmountMinor: g.targetAmountMinor,
        currentAmountMinor: initAmt,
        currency: g.currency,
        targetDate: g.targetDate,
        linkedAccountId: g.linkedAccountId,
        contributions:
          initAmt > 0
            ? [{ id: generateId(), goalId: id, amountMinor: initAmt, currency: g.currency, date: todayISO(), note: 'Asignación inicial' }]
            : [],
        createdAt: now,
        updatedAt: now,
        version: 1,
      };
      setState((prev) => ({
        ...prev,
        savingsGoals: [goal, ...prev.savingsGoals],
        auditLogs: [makeAudit(prev, 'create', 'savings_goal', id, `Objetivo creado: ${g.name}`), ...prev.auditLogs].slice(0, 200),
      }));
      notify('Objetivo de ahorro creado (asignación lógica sin duplicar activos).');
    },
    [notify]
  );

  const contributeToGoal = useCallback(
    (goalId: string, amountMinor: number, note: string) => {
      if (amountMinor <= 0) throw new Error('La aportación debe ser mayor que cero.');
      setState((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.map((g) => {
          if (g.id !== goalId) return g;
          return {
            ...g,
            currentAmountMinor: g.currentAmountMinor + amountMinor,
            updatedAt: new Date().toISOString(),
            version: g.version + 1,
            contributions: [
              { id: generateId(), goalId, amountMinor, currency: g.currency, date: todayISO(), note },
              ...g.contributions,
            ],
          };
        }),
      }));
      notify('Aportación asignada al objetivo.');
    },
    [notify]
  );

  const deleteSavingsGoal = useCallback(
    (goalId: string) => {
      setState((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.filter((g) => g.id !== goalId),
      }));
      notify('Objetivo eliminado.', 'info');
    },
    [notify]
  );

  const addDebt = useCallback(
    (d: Omit<Debt, 'id' | 'payments' | 'remainingPrincipalMinor' | 'status' | 'createdAt' | 'updatedAt' | 'version'>) => {
      const now = new Date().toISOString();
      const debt: Debt = {
        ...d,
        id: generateId(),
        remainingPrincipalMinor: d.principalMinor,
        status: 'active',
        payments: [],
        createdAt: now,
        updatedAt: now,
        version: 1,
      };
      setState((prev) => ({
        ...prev,
        debts: [debt, ...prev.debts],
        auditLogs: [makeAudit(prev, 'create', 'debt', debt.id, `Registro de deuda/préstamo: ${debt.name}`), ...prev.auditLogs].slice(0, 200),
      }));
      notify('Deuda/préstamo registrado.');
    },
    [notify]
  );

  const recordDebtPayment = useCallback(
    (input: {
      debtId: string;
      accountId: string;
      principalMinor: number;
      interestMinor: number;
      feeMinor: number;
      date: string;
      note?: string;
    }) => {
      setState((prev) => {
        const debt = prev.debts.find((d) => d.id === input.debtId);
        const account = prev.accounts.find((a) => a.id === input.accountId);
        if (!debt || !account) throw new Error('Deuda o cuenta inválida.');

        const rateInfo =
          account.currency === prev.settings.baseCurrency
            ? { rate: '1', effectiveDate: input.date }
            : getHistoricalRate(prev.exchangeRates, account.currency, prev.settings.baseCurrency, input.date);
        if (!rateInfo) {
          throw new Error(`Falta tasa histórica ${account.currency}/${prev.settings.baseCurrency} para el ${input.date}.`);
        }

        const { payment, transaction, journalEntry } = buildDebtPaymentEntry({
          debt,
          account,
          principalMinor: input.principalMinor,
          interestMinor: input.interestMinor,
          feeMinor: input.feeMinor,
          date: input.date,
          appliedRate: rateInfo.rate,
          rateDate: rateInfo.effectiveDate,
          valuationCurrency: prev.settings.baseCurrency,
          currencies: prev.currencies,
          note: input.note,
          deviceId: prev.settings.deviceId,
        });

        const nextRemaining = Math.max(0, debt.remainingPrincipalMinor - input.principalMinor);
        const nextStatus = nextRemaining === 0 ? 'settled' : 'active';

        return {
          ...prev,
          debts: prev.debts.map((d) =>
            d.id === debt.id
              ? {
                  ...d,
                  remainingPrincipalMinor: nextRemaining,
                  status: nextStatus,
                  nextDueDate: advanceDateByFrequency(d.nextDueDate, 'monthly'),
                  payments: [payment, ...d.payments],
                  updatedAt: new Date().toISOString(),
                  version: d.version + 1,
                }
              : d
          ),
          transactions: [transaction, ...prev.transactions],
          journalEntries: [journalEntry, ...prev.journalEntries],
          auditLogs: [
            makeAudit(prev, 'create', 'debt_payment', payment.id, `Abono registrado en ${debt.name}`),
            ...prev.auditLogs,
          ].slice(0, 200),
        };
      });
      notify('Pago registrado diferenciando capital, intereses y comisiones.');
    },
    [notify]
  );

  const addAsset = useCallback(
    (a: Omit<FinancialAsset, 'id' | 'valuations' | 'createdAt' | 'updatedAt' | 'version'>) => {
      const now = new Date().toISOString();
      const asset: FinancialAsset = {
        ...a,
        id: generateId(),
        valuations: [
          { id: generateId(), date: todayISO(), unitPriceMinor: a.currentPriceMinor, currency: a.currency, source: 'Alta manual' },
        ],
        createdAt: now,
        updatedAt: now,
        version: 1,
      };
      setState((prev) => ({
        ...prev,
        assets: [asset, ...prev.assets],
        auditLogs: [makeAudit(prev, 'create', 'asset', asset.id, `Posición añadida: ${asset.symbol}`), ...prev.auditLogs].slice(0, 200),
      }));
      notify(`Posición ${asset.symbol} agregada al portafolio.`);
    },
    [notify]
  );

  const updateAssetValuation = useCallback(
    (assetId: string, newPriceMinor: number, date: string, source: string) => {
      setState((prev) => ({
        ...prev,
        assets: prev.assets.map((a) =>
          a.id === assetId
            ? {
                ...a,
                currentPriceMinor: newPriceMinor,
                updatedAt: new Date().toISOString(),
                version: a.version + 1,
                valuations: [
                  { id: generateId(), date, unitPriceMinor: newPriceMinor, currency: a.currency, source },
                  ...a.valuations,
                ],
              }
            : a
        ),
      }));
      notify('Valoración histórica actualizada.');
    },
    [notify]
  );

  const updateAssetQuantity = useCallback(
    (assetId: string, quantity: string, avgCostMinor: number) => {
      setState((prev) => ({
        ...prev,
        assets: prev.assets.map((a) =>
          a.id === assetId ? { ...a, quantity, avgCostMinor, updatedAt: new Date().toISOString(), version: a.version + 1 } : a
        ),
      }));
      notify('Posición actualizada.');
    },
    [notify]
  );

  const addRecurringRule = useCallback(
    (r: Omit<RecurringRule, 'id' | 'createdAt' | 'updatedAt' | 'version'>) => {
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        recurringRules: [{ ...r, id: generateId(), createdAt: now, updatedAt: now, version: 1 }, ...prev.recurringRules],
      }));
      notify('Regla recurrente creada (requerirá confirmación antes de contabilizar).');
    },
    [notify]
  );

  const toggleRecurringRule = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.map((r) => (r.id === id ? { ...r, isActive: !r.isActive } : r)),
    }));
  }, []);

  const confirmRecurringRule = useCallback(
    (id: string) => {
      const rule = state.recurringRules.find((r) => r.id === id);
      if (!rule) return;
      addTransaction({
        type: rule.type,
        accountId: rule.accountId,
        categoryId: rule.categoryId,
        amountMinor: rule.amountMinor,
        effectiveDate: rule.nextDueDate,
        description: rule.name,
        notes: `Confirmado desde regla recurrente (${rule.frequency})`,
        tags: ['recurrente'],
      });
      setState((prev) => ({
        ...prev,
        recurringRules: prev.recurringRules.map((r) =>
          r.id === id
            ? {
                ...r,
                lastConfirmedDate: r.nextDueDate,
                nextDueDate: advanceDateByFrequency(r.nextDueDate, r.frequency),
                updatedAt: new Date().toISOString(),
              }
            : r
        ),
      }));
    },
    [state.recurringRules, addTransaction]
  );

  const updateSettings = useCallback(
    (patch: Partial<Pick<AppSettings, 'ownerName' | 'dateFormat' | 'numberFormat' | 'theme' | 'autoBackupEnabled' | 'deviceName'>>) => {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));
    },
    []
  );

  const buildEncryptedBackup = useCallback(
    async (passphrase: string) => {
      const json = JSON.stringify(state);
      const checksum = computePackageChecksum(state);
      const envelope = await encryptBackupJSON(json, passphrase, checksum);
      const recordCount = state.transactions.length + state.accounts.length + state.journalEntries.length;
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, lastBackupAt: envelope.createdAt },
        backupHistory: [
          {
            id: generateId(),
            createdAt: envelope.createdAt,
            encrypted: true,
            schemaVersion: prev.schemaVersion,
            recordCount,
            checksum,
            note: 'Respaldo cifrado AES-256-GCM',
          },
          ...prev.backupHistory,
        ].slice(0, 20),
        auditLogs: [makeAudit(prev, 'backup', 'backup', checksum, 'Respaldo cifrado generado'), ...prev.auditLogs].slice(0, 200),
      }));
      return envelope;
    },
    [state]
  );

  const restoreEncryptedBackup = useCallback(
    async (envelope: EncryptedBackupEnvelope, passphrase: string) => {
      const plain = await decryptBackupJSON(envelope, passphrase);
      const parsed = JSON.parse(plain) as FinanCoreState;
      const checksum = computePackageChecksum(parsed);
      if (envelope.checksum && checksum !== envelope.checksum) {
        throw new Error('La verificación de integridad del respaldo falló.');
      }
      const recon = reconcileLedger(parsed.journalEntries ?? []);
      if (!recon.isLedgerBalanced) {
        throw new Error('El respaldo contiene asientos contables descuadrados.');
      }
      setState({
        ...parsed,
        auditLogs: [makeAudit(parsed, 'restore', 'backup', checksum, 'Respaldo cifrado restaurado'), ...(parsed.auditLogs ?? [])].slice(0, 200),
      });
      notify('Respaldo cifrado verificado y restaurado sin conexión.');
    },
    [notify]
  );

  const restorePlainBackup = useCallback(
    (rawState: FinanCoreState) => {
      if (!rawState || !Array.isArray(rawState.accounts) || !Array.isArray(rawState.journalEntries)) {
        throw new Error('Estructura de respaldo inválida.');
      }
      const recon = reconcileLedger(rawState.journalEntries);
      if (!recon.isLedgerBalanced) {
        throw new Error('El respaldo contiene asientos contables descuadrados.');
      }
      setState(rawState);
      notify('Respaldo restaurado y libro contable conciliado.');
    },
    [notify]
  );

  const exportSyncDelta = useCallback(() => {
    return createSyncPackage(state);
  }, [state]);

  const importSyncDelta = useCallback(
    (pkg: SyncPackage) => {
      const result = mergeSyncPackage(state, pkg);
      setState(result.nextState);
      if (result.newConflicts.length > 0) {
        notify(`Importación con ${result.newConflicts.length} conflicto(s) pendiente(s) de revisión.`, 'warning');
      } else {
        notify(`Sincronización local completada: ${result.session.recordsImported} nuevos, ${result.session.recordsSkipped} omitidos.`);
      }
      return {
        imported: result.session.recordsImported,
        skipped: result.session.recordsSkipped,
        conflicts: result.newConflicts.length,
      };
    },
    [state, notify]
  );

  const resolveConflict = useCallback(
    (conflictId: string, resolution: 'local' | 'remote') => {
      setState((prev) => resolveSyncConflict(prev, conflictId, resolution));
      notify(`Conflicto resuelto conservando versión ${resolution === 'local' ? 'local' : 'remota'}.`, 'info');
    },
    [notify]
  );

  const resetAllData = useCallback(async () => {
    await clearPersistedState();
    const fresh = createSeedState();
    setState(fresh);
    setIsLocked(false);
    notify('Datos reiniciados al estado de demostración inicial.', 'info');
  }, [notify]);

  const value = useMemo<FinanceContextValue>(
    () => ({
      state,
      isLoaded,
      isLocked,
      activeView,
      setActiveView,
      dashboardFilter,
      setDashboardFilter,
      toasts,
      dismissToast,
      notify,
      quickAddMode,
      setQuickAddMode,
      unlockWithPin,
      lockApp,
      enablePinLock,
      disablePinLock,
      addTransaction,
      updateTransactionMetadata,
      reverseTransaction,
      duplicateTransaction,
      addTransfer,
      addAccount,
      updateAccount,
      toggleArchiveAccount,
      addCurrency,
      addExchangeRate,
      setBaseCurrency,
      addCategory,
      addBudget,
      deleteBudget,
      duplicateBudgetsToNextMonth,
      addSavingsGoal,
      contributeToGoal,
      deleteSavingsGoal,
      addDebt,
      recordDebtPayment,
      addAsset,
      updateAssetValuation,
      updateAssetQuantity,
      addRecurringRule,
      toggleRecurringRule,
      confirmRecurringRule,
      updateSettings,
      buildEncryptedBackup,
      restoreEncryptedBackup,
      restorePlainBackup,
      exportSyncDelta,
      importSyncDelta,
      resolveConflict,
      resetAllData,
    }),
    [
      state,
      isLoaded,
      isLocked,
      activeView,
      dashboardFilter,
      toasts,
      dismissToast,
      notify,
      quickAddMode,
      unlockWithPin,
      lockApp,
      enablePinLock,
      disablePinLock,
      addTransaction,
      updateTransactionMetadata,
      reverseTransaction,
      duplicateTransaction,
      addTransfer,
      addAccount,
      updateAccount,
      toggleArchiveAccount,
      addCurrency,
      addExchangeRate,
      setBaseCurrency,
      addCategory,
      addBudget,
      deleteBudget,
      duplicateBudgetsToNextMonth,
      addSavingsGoal,
      contributeToGoal,
      deleteSavingsGoal,
      addDebt,
      recordDebtPayment,
      addAsset,
      updateAssetValuation,
      updateAssetQuantity,
      addRecurringRule,
      toggleRecurringRule,
      confirmRecurringRule,
      updateSettings,
      buildEncryptedBackup,
      restoreEncryptedBackup,
      restorePlainBackup,
      exportSyncDelta,
      importSyncDelta,
      resolveConflict,
      resetAllData,
    ]
  );

  // Silence unused import warning cleanly by exposing helper elsewhere if needed
  void computeDashboardMetrics;
  void getCurrencyDecimals;

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
};

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
