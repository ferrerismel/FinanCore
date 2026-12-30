import type {
  Account,
  Category,
  ChartAccount,
  Currency,
  CurrencyCode,
  Debt,
  DebtPayment,
  JournalEntry,
  JournalLine,
  Transaction,
  Transfer,
} from './types';
import {
  convertMinorWithRate,
  generateId,
  getCurrencyDecimals,
} from './money';

export class AccountingInvariantError extends Error {
  public readonly entryId: string;
  public readonly debitTotal: number;
  public readonly creditTotal: number;

  constructor(message: string, entryId: string, debitTotal: number, creditTotal: number) {
    super(message);
    this.name = 'AccountingInvariantError';
    this.entryId = entryId;
    this.debitTotal = debitTotal;
    this.creditTotal = creditTotal;
  }
}

export const DEFAULT_CHART_OF_ACCOUNTS: ChartAccount[] = [
  { code: '1010', name: 'Efectivo', category: 'asset', normalSide: 'debit', isSystem: true },
  { code: '1020', name: 'Bancos y Cuentas Corrientes', category: 'asset', normalSide: 'debit', isSystem: true },
  { code: '1030', name: 'Cuentas de Ahorro', category: 'asset', normalSide: 'debit', isSystem: true },
  { code: '1040', name: 'Billeteras Digitales', category: 'asset', normalSide: 'debit', isSystem: true },
  { code: '1050', name: 'Cuentas de Inversión', category: 'asset', normalSide: 'debit', isSystem: true },
  { code: '1060', name: 'Préstamos por Cobrar', category: 'asset', normalSide: 'debit', isSystem: true },
  { code: '1090', name: 'Otros Activos Financieros', category: 'asset', normalSide: 'debit', isSystem: true },
  { code: '2010', name: 'Tarjetas de Crédito', category: 'liability', normalSide: 'credit', isSystem: true },
  { code: '2020', name: 'Deudas y Préstamos por Pagar', category: 'liability', normalSide: 'credit', isSystem: true },
  { code: '3010', name: 'Patrimonio Inicial', category: 'equity', normalSide: 'credit', isSystem: true },
  { code: '3090', name: 'Contrapartida de Conversión FX', category: 'equity', normalSide: 'credit', isSystem: true },
  { code: '4010', name: 'Ingresos por Salario', category: 'income', normalSide: 'credit', isSystem: true },
  { code: '4020', name: 'Ingresos Profesionales y Freelance', category: 'income', normalSide: 'credit', isSystem: true },
  { code: '4030', name: 'Rendimientos e Intereses', category: 'income', normalSide: 'credit', isSystem: true },
  { code: '4090', name: 'Otros Ingresos', category: 'income', normalSide: 'credit', isSystem: true },
  { code: '5010', name: 'Vivienda y Servicios', category: 'expense', normalSide: 'debit', isSystem: true },
  { code: '5020', name: 'Alimentación', category: 'expense', normalSide: 'debit', isSystem: true },
  { code: '5030', name: 'Transporte y Movilidad', category: 'expense', normalSide: 'debit', isSystem: true },
  { code: '5040', name: 'Salud y Bienestar', category: 'expense', normalSide: 'debit', isSystem: true },
  { code: '5050', name: 'Ocio y Suscripciones', category: 'expense', normalSide: 'debit', isSystem: true },
  { code: '5060', name: 'Educación', category: 'expense', normalSide: 'debit', isSystem: true },
  { code: '5080', name: 'Intereses Financieros', category: 'expense', normalSide: 'debit', isSystem: true },
  { code: '5090', name: 'Comisiones Bancarias', category: 'expense', normalSide: 'debit', isSystem: true },
  { code: '5099', name: 'Otros Gastos', category: 'expense', normalSide: 'debit', isSystem: true },
];

export function chartCodeForAccountType(type: Account['type']): string {
  switch (type) {
    case 'cash':
      return '1010';
    case 'bank':
    case 'debit_card':
      return '1020';
    case 'savings':
      return '1030';
    case 'wallet':
      return '1040';
    case 'investment':
      return '1050';
    case 'credit_card':
      return '2010';
    case 'custom':
    default:
      return '1090';
  }
}

export interface EntryBalanceCheck {
  balanced: boolean;
  debitTotalMinor: number;
  creditTotalMinor: number;
  differenceMinor: number;
  sameCurrency: boolean;
  originalDebitMinor: number;
  originalCreditMinor: number;
  errors: string[];
}

/**
 * Validates that a JournalEntry strictly complies with double-entry accounting rules.
 */
export function validateJournalEntry(entry: JournalEntry): EntryBalanceCheck {
  const errors: string[] = [];

  if (!entry.lines || entry.lines.length < 2) {
    errors.push('Todo asiento contable debe contener al menos 2 líneas.');
  }

  let debitTotalMinor = 0;
  let creditTotalMinor = 0;
  let originalDebitMinor = 0;
  let originalCreditMinor = 0;
  const originalCurrencies = new Set<string>();

  for (const line of entry.lines) {
    if (!Number.isInteger(line.originalAmountMinor) || line.originalAmountMinor <= 0) {
      errors.push(`Importe original inválido en línea ${line.chartCode}: debe ser entero positivo.`);
    }
    if (!Number.isInteger(line.valuationAmountMinor) || line.valuationAmountMinor <= 0) {
      errors.push(`Importe de valoración inválido en línea ${line.chartCode}: debe ser entero positivo.`);
    }
    if (line.valuationCurrency !== entry.valuationCurrency) {
      errors.push(
        `Moneda de valoración inconsistente (${line.valuationCurrency} != ${entry.valuationCurrency}).`
      );
    }
    originalCurrencies.add(line.originalCurrency);

    if (line.side === 'debit') {
      debitTotalMinor += line.valuationAmountMinor;
      originalDebitMinor += line.originalAmountMinor;
    } else if (line.side === 'credit') {
      creditTotalMinor += line.valuationAmountMinor;
      originalCreditMinor += line.originalAmountMinor;
    } else {
      errors.push(`Lado contable inválido: ${String(line.side)}`);
    }
  }

  const differenceMinor = debitTotalMinor - creditTotalMinor;
  if (differenceMinor !== 0) {
    errors.push(
      `El asiento no cuadra: débito (${debitTotalMinor}) != crédito (${creditTotalMinor}), diferencia = ${differenceMinor}.`
    );
  }

  const sameCurrency = originalCurrencies.size <= 1;
  if (sameCurrency && originalDebitMinor !== originalCreditMinor) {
    errors.push(
      `Descuadre nominal en moneda única: débito (${originalDebitMinor}) != crédito (${originalCreditMinor}).`
    );
  }

  return {
    balanced: errors.length === 0,
    debitTotalMinor,
    creditTotalMinor,
    differenceMinor,
    sameCurrency,
    originalDebitMinor,
    originalCreditMinor,
    errors,
  };
}

/**
 * Hard pre-persistence gate: throws AccountingInvariantError if an entry is unbalanced or invalid.
 */
export function assertJournalEntryBalanced(entry: JournalEntry): void {
  const check = validateJournalEntry(entry);
  if (!check.balanced) {
    throw new AccountingInvariantError(
      check.errors.join(' '),
      entry.id,
      check.debitTotalMinor,
      check.creditTotalMinor
    );
  }
}

export interface CreateTransactionInput {
  type: 'income' | 'expense';
  account: Account;
  category: Category;
  amountMinor: number;
  effectiveDate: string;
  description: string;
  notes?: string;
  tags?: string[];
  receiptRef?: string;
  appliedRate: string; // account.currency -> valuationCurrency
  rateDate: string;
  valuationCurrency: CurrencyCode;
  currencies: Currency[];
  deviceId: string;
}

export function buildTransactionWithEntry(
  input: CreateTransactionInput
): { transaction: Transaction; journalEntry: JournalEntry } {
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new Error('El importe debe ser un entero positivo en unidades mínimas.');
  }

  const now = new Date().toISOString();
  const txId = generateId();
  const entryId = generateId();
  const operationId = generateId();

  const fromDec = getCurrencyDecimals(input.currencies, input.account.currency);
  const valDec = getCurrencyDecimals(input.currencies, input.valuationCurrency);
  const valuationAmountMinor =
    input.account.currency === input.valuationCurrency
      ? input.amountMinor
      : convertMinorWithRate(input.amountMinor, input.appliedRate, fromDec, valDec);

  if (valuationAmountMinor <= 0) {
    throw new Error('El importe equivalente en la moneda de valoración debe ser mayor que cero.');
  }

  const lines: JournalLine[] = [];

  if (input.type === 'income') {
    // Debit Asset/Bank (or Credit Card reduces debt), Credit Income
    lines.push({
      id: generateId(),
      entryId,
      chartCode: input.account.chartCode,
      accountId: input.account.id,
      side: 'debit',
      originalAmountMinor: input.amountMinor,
      originalCurrency: input.account.currency,
      valuationAmountMinor,
      valuationCurrency: input.valuationCurrency,
      exchangeRate: input.appliedRate,
      rateDate: input.rateDate,
      memo: input.description,
    });
    lines.push({
      id: generateId(),
      entryId,
      chartCode: input.category.chartCode || '4090',
      side: 'credit',
      originalAmountMinor: input.amountMinor,
      originalCurrency: input.account.currency,
      valuationAmountMinor,
      valuationCurrency: input.valuationCurrency,
      exchangeRate: input.appliedRate,
      rateDate: input.rateDate,
      memo: input.category.name,
    });
  } else {
    // Expense: Debit Expense, Credit Asset (or Credit Liability for credit card)
    lines.push({
      id: generateId(),
      entryId,
      chartCode: input.category.chartCode || '5099',
      side: 'debit',
      originalAmountMinor: input.amountMinor,
      originalCurrency: input.account.currency,
      valuationAmountMinor,
      valuationCurrency: input.valuationCurrency,
      exchangeRate: input.appliedRate,
      rateDate: input.rateDate,
      memo: input.category.name,
    });
    lines.push({
      id: generateId(),
      entryId,
      chartCode: input.account.chartCode,
      accountId: input.account.id,
      side: 'credit',
      originalAmountMinor: input.amountMinor,
      originalCurrency: input.account.currency,
      valuationAmountMinor,
      valuationCurrency: input.valuationCurrency,
      exchangeRate: input.appliedRate,
      rateDate: input.rateDate,
      memo: input.description,
    });
  }

  const journalEntry: JournalEntry = {
    id: entryId,
    referenceType: 'transaction',
    referenceId: txId,
    entryDate: input.effectiveDate,
    recordedAt: now,
    description: input.description,
    valuationCurrency: input.valuationCurrency,
    lines,
    isReversal: false,
    status: 'posted',
    createdAt: now,
    updatedAt: now,
    deviceId: input.deviceId,
    version: 1,
    operationId,
    syncStatus: 'local',
  };

  assertJournalEntryBalanced(journalEntry);

  const transaction: Transaction = {
    id: txId,
    type: input.type,
    accountId: input.account.id,
    categoryId: input.category.id,
    amountMinor: input.amountMinor,
    currency: input.account.currency,
    appliedRate: input.appliedRate,
    rateDate: input.rateDate,
    valuationAmountMinor,
    valuationCurrency: input.valuationCurrency,
    effectiveDate: input.effectiveDate,
    recordedAt: now,
    description: input.description,
    notes: input.notes ?? '',
    tags: input.tags ?? [],
    receiptRef: input.receiptRef,
    status: 'confirmed',
    journalEntryId: entryId,
    createdAt: now,
    updatedAt: now,
    deviceId: input.deviceId,
    version: 1,
    operationId,
    syncStatus: 'local',
    isDeleted: false,
  };

  return { transaction, journalEntry };
}

export interface CreateOpeningBalanceInput {
  account: Account;
  amountMinor: number; // positive or negative (negative for initial credit card debt)
  appliedRate: string;
  rateDate: string;
  valuationCurrency: CurrencyCode;
  currencies: Currency[];
  deviceId: string;
}

export function buildOpeningBalanceEntry(
  input: CreateOpeningBalanceInput
): { transaction: Transaction; journalEntry: JournalEntry } | null {
  if (input.amountMinor === 0) return null;

  const now = new Date().toISOString();
  const txId = generateId();
  const entryId = generateId();
  const operationId = generateId();
  const absMinor = Math.abs(input.amountMinor);
  const fromDec = getCurrencyDecimals(input.currencies, input.account.currency);
  const valDec = getCurrencyDecimals(input.currencies, input.valuationCurrency);
  const valMinor =
    input.account.currency === input.valuationCurrency
      ? absMinor
      : convertMinorWithRate(absMinor, input.appliedRate, fromDec, valDec);

  const isAssetPositive = input.amountMinor > 0 && input.account.type !== 'credit_card';
  const accountSide: 'debit' | 'credit' = isAssetPositive ? 'debit' : 'credit';
  const equitySide: 'debit' | 'credit' = accountSide === 'debit' ? 'credit' : 'debit';

  const journalEntry: JournalEntry = {
    id: entryId,
    referenceType: 'opening_balance',
    referenceId: input.account.id,
    entryDate: input.account.openingDate,
    recordedAt: now,
    description: `Saldo inicial · ${input.account.name}`,
    valuationCurrency: input.valuationCurrency,
    lines: [
      {
        id: generateId(),
        entryId,
        chartCode: input.account.chartCode,
        accountId: input.account.id,
        side: accountSide,
        originalAmountMinor: absMinor,
        originalCurrency: input.account.currency,
        valuationAmountMinor: valMinor,
        valuationCurrency: input.valuationCurrency,
        exchangeRate: input.appliedRate,
        rateDate: input.rateDate,
        memo: `Apertura de ${input.account.name}`,
      },
      {
        id: generateId(),
        entryId,
        chartCode: '3010',
        side: equitySide,
        originalAmountMinor: absMinor,
        originalCurrency: input.account.currency,
        valuationAmountMinor: valMinor,
        valuationCurrency: input.valuationCurrency,
        exchangeRate: input.appliedRate,
        rateDate: input.rateDate,
        memo: 'Patrimonio inicial',
      },
    ],
    isReversal: false,
    status: 'posted',
    createdAt: now,
    updatedAt: now,
    deviceId: input.deviceId,
    version: 1,
    operationId,
    syncStatus: 'local',
  };

  assertJournalEntryBalanced(journalEntry);

  const transaction: Transaction = {
    id: txId,
    type: 'opening_balance',
    accountId: input.account.id,
    categoryId: 'cat-opening',
    amountMinor: absMinor,
    currency: input.account.currency,
    appliedRate: input.appliedRate,
    rateDate: input.rateDate,
    valuationAmountMinor: valMinor,
    valuationCurrency: input.valuationCurrency,
    effectiveDate: input.account.openingDate,
    recordedAt: now,
    description: `Saldo inicial · ${input.account.name}`,
    notes: 'Asiento de apertura patrimonial',
    tags: ['apertura'],
    status: 'confirmed',
    journalEntryId: entryId,
    createdAt: now,
    updatedAt: now,
    deviceId: input.deviceId,
    version: 1,
    operationId,
    syncStatus: 'local',
    isDeleted: false,
  };

  return { transaction, journalEntry };
}

export interface CreateTransferInput {
  fromAccount: Account;
  toAccount: Account;
  fromAmountMinor: number;
  toAmountMinor: number;
  feeMinor?: number; // Charged on source account in fromAccount.currency
  appliedRate: string; // fromAccount.currency -> toAccount.currency
  fromToValuationRate: string; // fromAccount.currency -> valuationCurrency
  toToValuationRate: string; // toAccount.currency -> valuationCurrency
  rateDate: string;
  effectiveDate: string;
  description: string;
  notes?: string;
  valuationCurrency: CurrencyCode;
  currencies: Currency[];
  deviceId: string;
}

/**
 * Builds an atomic double-entry transfer across same- or multi-currency accounts.
 * Bank fees are separated into account 5090.
 * Cross-currency valuation spreads are cleanly balanced via equity FX clearing (3090).
 */
export function buildTransferWithEntry(input: CreateTransferInput): {
  transfer: Transfer;
  transactions: Transaction[];
  journalEntry: JournalEntry;
} {
  if (input.fromAccount.id === input.toAccount.id) {
    throw new Error('Las cuentas de origen y destino deben ser diferentes.');
  }
  if (!Number.isInteger(input.fromAmountMinor) || input.fromAmountMinor <= 0) {
    throw new Error('El importe de salida debe ser un entero positivo.');
  }
  if (!Number.isInteger(input.toAmountMinor) || input.toAmountMinor <= 0) {
    throw new Error('El importe de entrada debe ser un entero positivo.');
  }
  const feeMinor = input.feeMinor ?? 0;
  if (!Number.isInteger(feeMinor) || feeMinor < 0) {
    throw new Error('La comisión debe ser un entero mayor o igual a cero.');
  }

  const now = new Date().toISOString();
  const transferId = generateId();
  const entryId = generateId();
  const operationId = generateId();

  const fromDec = getCurrencyDecimals(input.currencies, input.fromAccount.currency);
  const toDec = getCurrencyDecimals(input.currencies, input.toAccount.currency);
  const valDec = getCurrencyDecimals(input.currencies, input.valuationCurrency);

  const fromValMinor =
    input.fromAccount.currency === input.valuationCurrency
      ? input.fromAmountMinor
      : convertMinorWithRate(input.fromAmountMinor, input.fromToValuationRate, fromDec, valDec);

  const feeValMinor =
    feeMinor === 0
      ? 0
      : input.fromAccount.currency === input.valuationCurrency
        ? feeMinor
        : convertMinorWithRate(feeMinor, input.fromToValuationRate, fromDec, valDec);

  const toValMinor =
    input.toAccount.currency === input.valuationCurrency
      ? input.toAmountMinor
      : input.fromAccount.currency === input.toAccount.currency
        ? fromValMinor
        : convertMinorWithRate(input.toAmountMinor, input.toToValuationRate, toDec, valDec);

  const lines: JournalLine[] = [
    // Credit source account for principal sent
    {
      id: generateId(),
      entryId,
      chartCode: input.fromAccount.chartCode,
      accountId: input.fromAccount.id,
      side: 'credit',
      originalAmountMinor: input.fromAmountMinor,
      originalCurrency: input.fromAccount.currency,
      valuationAmountMinor: fromValMinor,
      valuationCurrency: input.valuationCurrency,
      exchangeRate: input.fromToValuationRate,
      rateDate: input.rateDate,
      memo: `Salida hacia ${input.toAccount.name}`,
    },
    // Debit destination account for principal received
    {
      id: generateId(),
      entryId,
      chartCode: input.toAccount.chartCode,
      accountId: input.toAccount.id,
      side: 'debit',
      originalAmountMinor: input.toAmountMinor,
      originalCurrency: input.toAccount.currency,
      valuationAmountMinor: toValMinor,
      valuationCurrency: input.valuationCurrency,
      exchangeRate: input.toToValuationRate,
      rateDate: input.rateDate,
      memo: `Entrada desde ${input.fromAccount.name}`,
    },
  ];

  // Separate bank fee lines if fee > 0
  if (feeMinor > 0 && feeValMinor > 0) {
    lines.push({
      id: generateId(),
      entryId,
      chartCode: '5090',
      side: 'debit',
      originalAmountMinor: feeMinor,
      originalCurrency: input.fromAccount.currency,
      valuationAmountMinor: feeValMinor,
      valuationCurrency: input.valuationCurrency,
      exchangeRate: input.fromToValuationRate,
      rateDate: input.rateDate,
      memo: 'Comisión por transferencia',
    });
    lines.push({
      id: generateId(),
      entryId,
      chartCode: input.fromAccount.chartCode,
      accountId: input.fromAccount.id,
      side: 'credit',
      originalAmountMinor: feeMinor,
      originalCurrency: input.fromAccount.currency,
      valuationAmountMinor: feeValMinor,
      valuationCurrency: input.valuationCurrency,
      exchangeRate: input.fromToValuationRate,
      rateDate: input.rateDate,
      memo: 'Cargo de comisión bancaria',
    });
  }

  // Balance cross-currency spread / rounding difference via FX Clearing account 3090
  const fxDifferenceMinor = toValMinor - fromValMinor;
  if (fxDifferenceMinor !== 0) {
    const absDiff = Math.abs(fxDifferenceMinor);
    lines.push({
      id: generateId(),
      entryId,
      chartCode: '3090',
      side: fxDifferenceMinor > 0 ? 'credit' : 'debit',
      originalAmountMinor: absDiff,
      originalCurrency: input.valuationCurrency,
      valuationAmountMinor: absDiff,
      valuationCurrency: input.valuationCurrency,
      exchangeRate: '1',
      rateDate: input.rateDate,
      memo: 'Diferencia cambiaria de conversión',
    });
  }

  const journalEntry: JournalEntry = {
    id: entryId,
    referenceType: 'transfer',
    referenceId: transferId,
    entryDate: input.effectiveDate,
    recordedAt: now,
    description: input.description,
    valuationCurrency: input.valuationCurrency,
    lines,
    isReversal: false,
    status: 'posted',
    createdAt: now,
    updatedAt: now,
    deviceId: input.deviceId,
    version: 1,
    operationId,
    syncStatus: 'local',
  };

  assertJournalEntryBalanced(journalEntry);

  const transfer: Transfer = {
    id: transferId,
    fromAccountId: input.fromAccount.id,
    toAccountId: input.toAccount.id,
    fromAmountMinor: input.fromAmountMinor,
    fromCurrency: input.fromAccount.currency,
    toAmountMinor: input.toAmountMinor,
    toCurrency: input.toAccount.currency,
    feeMinor,
    feeCurrency: input.fromAccount.currency,
    appliedRate: input.appliedRate,
    rateDate: input.rateDate,
    fxDifferenceMinor,
    effectiveDate: input.effectiveDate,
    description: input.description,
    notes: input.notes ?? '',
    journalEntryId: entryId,
    status: 'confirmed',
    createdAt: now,
    updatedAt: now,
    deviceId: input.deviceId,
    version: 1,
    operationId,
    syncStatus: 'local',
  };

  const outTx: Transaction = {
    id: generateId(),
    type: 'transfer_out',
    accountId: input.fromAccount.id,
    categoryId: 'cat-transfer',
    amountMinor: input.fromAmountMinor,
    currency: input.fromAccount.currency,
    appliedRate: input.fromToValuationRate,
    rateDate: input.rateDate,
    valuationAmountMinor: fromValMinor,
    valuationCurrency: input.valuationCurrency,
    effectiveDate: input.effectiveDate,
    recordedAt: now,
    description: `${input.description} (→ ${input.toAccount.name})`,
    notes: input.notes ?? '',
    tags: ['transferencia'],
    status: 'confirmed',
    transferId,
    journalEntryId: entryId,
    createdAt: now,
    updatedAt: now,
    deviceId: input.deviceId,
    version: 1,
    operationId,
    syncStatus: 'local',
    isDeleted: false,
  };

  const inTx: Transaction = {
    id: generateId(),
    type: 'transfer_in',
    accountId: input.toAccount.id,
    categoryId: 'cat-transfer',
    amountMinor: input.toAmountMinor,
    currency: input.toAccount.currency,
    appliedRate: input.toToValuationRate,
    rateDate: input.rateDate,
    valuationAmountMinor: toValMinor,
    valuationCurrency: input.valuationCurrency,
    effectiveDate: input.effectiveDate,
    recordedAt: now,
    description: `${input.description} (← ${input.fromAccount.name})`,
    notes: input.notes ?? '',
    tags: ['transferencia'],
    status: 'confirmed',
    transferId,
    journalEntryId: entryId,
    createdAt: now,
    updatedAt: now,
    deviceId: input.deviceId,
    version: 1,
    operationId,
    syncStatus: 'local',
    isDeleted: false,
  };

  const transactions: Transaction[] = [outTx, inTx];
  if (feeMinor > 0) {
    transactions.push({
      id: generateId(),
      type: 'fee',
      accountId: input.fromAccount.id,
      categoryId: 'cat-fee',
      amountMinor: feeMinor,
      currency: input.fromAccount.currency,
      appliedRate: input.fromToValuationRate,
      rateDate: input.rateDate,
      valuationAmountMinor: feeValMinor,
      valuationCurrency: input.valuationCurrency,
      effectiveDate: input.effectiveDate,
      recordedAt: now,
      description: `Comisión · ${input.description}`,
      notes: 'Comisión bancaria separada contablemente',
      tags: ['comisión'],
      status: 'confirmed',
      transferId,
      journalEntryId: entryId,
      createdAt: now,
      updatedAt: now,
      deviceId: input.deviceId,
      version: 1,
      operationId,
      syncStatus: 'local',
      isDeleted: false,
    });
  }

  return { transfer, transactions, journalEntry };
}

export interface CreateDebtPaymentInput {
  debt: Debt;
  account: Account;
  principalMinor: number;
  interestMinor: number;
  feeMinor: number;
  date: string;
  appliedRate: string;
  rateDate: string;
  valuationCurrency: CurrencyCode;
  currencies: Currency[];
  note?: string;
  deviceId: string;
}

/**
 * Splits a debt payment strictly into principal (2020/1060), interest (5080/4030), and bank fee (5090).
 */
export function buildDebtPaymentEntry(input: CreateDebtPaymentInput): {
  payment: DebtPayment;
  transaction: Transaction;
  journalEntry: JournalEntry;
} {
  const totalMinor = input.principalMinor + input.interestMinor + input.feeMinor;
  if (totalMinor <= 0) {
    throw new Error('El pago de deuda debe ser mayor que cero.');
  }
  const now = new Date().toISOString();
  const txId = generateId();
  const entryId = generateId();
  const paymentId = generateId();
  const operationId = generateId();

  const fromDec = getCurrencyDecimals(input.currencies, input.account.currency);
  const valDec = getCurrencyDecimals(input.currencies, input.valuationCurrency);
  const toVal = (amt: number) =>
    input.account.currency === input.valuationCurrency
      ? amt
      : convertMinorWithRate(amt, input.appliedRate, fromDec, valDec);

  const lines: JournalLine[] = [];
  const totalValMinor = toVal(input.principalMinor) + toVal(input.interestMinor) + toVal(input.feeMinor);

  if (input.debt.direction === 'owed_by_me') {
    // Paying a debt: Credit bank account, Debit liability 2020, interest expense 5080, fee 5090
    if (input.principalMinor > 0) {
      lines.push({
        id: generateId(),
        entryId,
        chartCode: '2020',
        side: 'debit',
        originalAmountMinor: input.principalMinor,
        originalCurrency: input.account.currency,
        valuationAmountMinor: toVal(input.principalMinor),
        valuationCurrency: input.valuationCurrency,
        exchangeRate: input.appliedRate,
        rateDate: input.rateDate,
        memo: `Amortización capital · ${input.debt.name}`,
      });
    }
    if (input.interestMinor > 0) {
      lines.push({
        id: generateId(),
        entryId,
        chartCode: '5080',
        side: 'debit',
        originalAmountMinor: input.interestMinor,
        originalCurrency: input.account.currency,
        valuationAmountMinor: toVal(input.interestMinor),
        valuationCurrency: input.valuationCurrency,
        exchangeRate: input.appliedRate,
        rateDate: input.rateDate,
        memo: `Intereses · ${input.debt.name}`,
      });
    }
    if (input.feeMinor > 0) {
      lines.push({
        id: generateId(),
        entryId,
        chartCode: '5090',
        side: 'debit',
        originalAmountMinor: input.feeMinor,
        originalCurrency: input.account.currency,
        valuationAmountMinor: toVal(input.feeMinor),
        valuationCurrency: input.valuationCurrency,
        exchangeRate: input.appliedRate,
        rateDate: input.rateDate,
        memo: `Comisión · ${input.debt.name}`,
      });
    }
    lines.push({
      id: generateId(),
      entryId,
      chartCode: input.account.chartCode,
      accountId: input.account.id,
      side: 'credit',
      originalAmountMinor: totalMinor,
      originalCurrency: input.account.currency,
      valuationAmountMinor: totalValMinor,
      valuationCurrency: input.valuationCurrency,
      exchangeRate: input.appliedRate,
      rateDate: input.rateDate,
      memo: `Pago deuda · ${input.debt.name}`,
    });
  } else {
    // Receiving loan repayment: Debit bank account, Credit receivable 1060, interest income 4030
    lines.push({
      id: generateId(),
      entryId,
      chartCode: input.account.chartCode,
      accountId: input.account.id,
      side: 'debit',
      originalAmountMinor: totalMinor,
      originalCurrency: input.account.currency,
      valuationAmountMinor: totalValMinor,
      valuationCurrency: input.valuationCurrency,
      exchangeRate: input.appliedRate,
      rateDate: input.rateDate,
      memo: `Cobro préstamo · ${input.debt.name}`,
    });
    if (input.principalMinor > 0) {
      lines.push({
        id: generateId(),
        entryId,
        chartCode: '1060',
        side: 'credit',
        originalAmountMinor: input.principalMinor,
        originalCurrency: input.account.currency,
        valuationAmountMinor: toVal(input.principalMinor),
        valuationCurrency: input.valuationCurrency,
        exchangeRate: input.appliedRate,
        rateDate: input.rateDate,
        memo: `Recuperación capital · ${input.debt.name}`,
      });
    }
    if (input.interestMinor > 0) {
      lines.push({
        id: generateId(),
        entryId,
        chartCode: '4030',
        side: 'credit',
        originalAmountMinor: input.interestMinor,
        originalCurrency: input.account.currency,
        valuationAmountMinor: toVal(input.interestMinor),
        valuationCurrency: input.valuationCurrency,
        exchangeRate: input.appliedRate,
        rateDate: input.rateDate,
        memo: `Intereses ganados · ${input.debt.name}`,
      });
    }
    if (input.feeMinor > 0) {
      lines.push({
        id: generateId(),
        entryId,
        chartCode: '4090',
        side: 'credit',
        originalAmountMinor: input.feeMinor,
        originalCurrency: input.account.currency,
        valuationAmountMinor: toVal(input.feeMinor),
        valuationCurrency: input.valuationCurrency,
        exchangeRate: input.appliedRate,
        rateDate: input.rateDate,
        memo: `Cargo administrativo · ${input.debt.name}`,
      });
    }
  }

  const journalEntry: JournalEntry = {
    id: entryId,
    referenceType: 'debt_payment',
    referenceId: input.debt.id,
    entryDate: input.date,
    recordedAt: now,
    description: `${input.debt.direction === 'owed_by_me' ? 'Pago' : 'Cobro'} · ${input.debt.name}`,
    valuationCurrency: input.valuationCurrency,
    lines,
    isReversal: false,
    status: 'posted',
    createdAt: now,
    updatedAt: now,
    deviceId: input.deviceId,
    version: 1,
    operationId,
    syncStatus: 'local',
  };

  assertJournalEntryBalanced(journalEntry);

  const transaction: Transaction = {
    id: txId,
    type: 'debt_payment',
    accountId: input.account.id,
    categoryId: 'cat-debt',
    amountMinor: totalMinor,
    currency: input.account.currency,
    appliedRate: input.appliedRate,
    rateDate: input.rateDate,
    valuationAmountMinor: totalValMinor,
    valuationCurrency: input.valuationCurrency,
    effectiveDate: input.date,
    recordedAt: now,
    description: `${input.debt.direction === 'owed_by_me' ? 'Pago deuda' : 'Cobro préstamo'} · ${input.debt.name}`,
    notes: input.note ?? '',
    tags: ['deuda'],
    status: 'confirmed',
    debtId: input.debt.id,
    journalEntryId: entryId,
    createdAt: now,
    updatedAt: now,
    deviceId: input.deviceId,
    version: 1,
    operationId,
    syncStatus: 'local',
    isDeleted: false,
  };

  const payment: DebtPayment = {
    id: paymentId,
    debtId: input.debt.id,
    date: input.date,
    principalMinor: input.principalMinor,
    interestMinor: input.interestMinor,
    feeMinor: input.feeMinor,
    currency: input.account.currency,
    accountId: input.account.id,
    transactionId: txId,
    journalEntryId: entryId,
    note: input.note ?? '',
  };

  return { payment, transaction, journalEntry };
}

/**
 * Generates an inverse JournalEntry that neutralizes the original entry completely.
 * Never deletes original entries.
 */
export function buildReversalEntry(
  originalEntry: JournalEntry,
  reason: string,
  deviceId: string
): JournalEntry {
  if (originalEntry.status === 'reversed') {
    throw new Error('Este asiento contable ya fue revertido.');
  }

  const now = new Date().toISOString();
  const entryId = generateId();
  const operationId = generateId();

  const reversedLines: JournalLine[] = originalEntry.lines.map((line) => ({
    ...line,
    id: generateId(),
    entryId,
    side: line.side === 'debit' ? 'credit' : 'debit',
    memo: `Reversión: ${line.memo}`,
  }));

  const reversalEntry: JournalEntry = {
    id: entryId,
    referenceType: 'reversal',
    referenceId: originalEntry.id,
    entryDate: now.slice(0, 10),
    recordedAt: now,
    description: `Reversión · ${originalEntry.description}${reason ? ` (${reason})` : ''}`,
    valuationCurrency: originalEntry.valuationCurrency,
    lines: reversedLines,
    isReversal: true,
    reversalOfEntryId: originalEntry.id,
    status: 'posted',
    createdAt: now,
    updatedAt: now,
    deviceId,
    version: 1,
    operationId,
    syncStatus: 'local',
  };

  assertJournalEntryBalanced(reversalEntry);
  return reversalEntry;
}

/**
 * Reconstructs every account's exact balance strictly from the double-entry JournalLines.
 * Asset accounts: debit increases (+), credit decreases (-).
 * Liability accounts (credit_card): positive balance represents DEBT owed (credit - debit).
 */
export function rebuildAccountBalances(
  accounts: Account[],
  journalEntries: JournalEntry[]
): Record<string, number> {
  const balances: Record<string, number> = {};
  const accountMap = new Map<string, Account>();

  for (const acc of accounts) {
    balances[acc.id] = 0;
    accountMap.set(acc.id, acc);
  }

  for (const entry of journalEntries) {
    for (const line of entry.lines) {
      if (!line.accountId) continue;
      const acc = accountMap.get(line.accountId);
      if (!acc) continue;
      const isLiability = acc.type === 'credit_card';
      if (isLiability) {
        balances[acc.id] += line.side === 'credit' ? line.originalAmountMinor : -line.originalAmountMinor;
      } else {
        balances[acc.id] += line.side === 'debit' ? line.originalAmountMinor : -line.originalAmountMinor;
      }
    }
  }

  return balances;
}

export interface LedgerReconciliationReport {
  totalEntries: number;
  balancedEntries: number;
  unbalancedEntries: JournalEntry[];
  isLedgerBalanced: boolean;
  totalDebitsByCurrency: Record<string, number>;
  totalCreditsByCurrency: Record<string, number>;
  differencesByCurrency: Record<string, number>;
}

/**
 * Full audit check across every JournalEntry in the ledger.
 */
export function reconcileLedger(journalEntries: JournalEntry[]): LedgerReconciliationReport {
  const unbalancedEntries: JournalEntry[] = [];
  const totalDebitsByCurrency: Record<string, number> = {};
  const totalCreditsByCurrency: Record<string, number> = {};
  const differencesByCurrency: Record<string, number> = {};

  for (const entry of journalEntries) {
    const check = validateJournalEntry(entry);
    if (!check.balanced) {
      unbalancedEntries.push(entry);
    }
    const cur = entry.valuationCurrency;
    totalDebitsByCurrency[cur] = (totalDebitsByCurrency[cur] ?? 0) + check.debitTotalMinor;
    totalCreditsByCurrency[cur] = (totalCreditsByCurrency[cur] ?? 0) + check.creditTotalMinor;
  }

  for (const cur of Object.keys({ ...totalDebitsByCurrency, ...totalCreditsByCurrency })) {
    differencesByCurrency[cur] =
      (totalDebitsByCurrency[cur] ?? 0) - (totalCreditsByCurrency[cur] ?? 0);
  }

  return {
    totalEntries: journalEntries.length,
    balancedEntries: journalEntries.length - unbalancedEntries.length,
    unbalancedEntries,
    isLedgerBalanced: unbalancedEntries.length === 0,
    totalDebitsByCurrency,
    totalCreditsByCurrency,
    differencesByCurrency,
  };
}
