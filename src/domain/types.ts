export type CurrencyCode = string;

export interface Currency {
  code: CurrencyCode;
  name: string;
  symbol: string;
  decimals: number;
  isActive: boolean;
}

export interface ExchangeRate {
  id: string;
  fromCurrency: CurrencyCode;
  toCurrency: CurrencyCode;
  /** Exact decimal string, e.g. "0.923500" meaning 1 from = rate to */
  rate: string;
  effectiveDate: string; // YYYY-MM-DD
  source: string;
  createdAt: string;
  updatedAt: string;
  deviceId: string;
  version: number;
}

export type AccountType =
  | 'cash'
  | 'bank'
  | 'debit_card'
  | 'credit_card'
  | 'wallet'
  | 'savings'
  | 'investment'
  | 'custom';

export type AccountLiquidity = 'liquid' | 'restricted' | 'invested' | 'liability';

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  liquidity: AccountLiquidity;
  currency: CurrencyCode;
  institution: string;
  openingBalanceMinor: number;
  openingDate: string; // YYYY-MM-DD
  creditLimitMinor?: number;
  isArchived: boolean;
  notes: string;
  chartCode: string; // Linked ChartOfAccounts code
  createdAt: string;
  updatedAt: string;
  deviceId: string;
  version: number;
  syncStatus: SyncStatus;
}

export type ChartAccountCategory = 'asset' | 'liability' | 'equity' | 'income' | 'expense';

export interface ChartAccount {
  code: string;
  name: string;
  category: ChartAccountCategory;
  normalSide: 'debit' | 'credit';
  isSystem: boolean;
}

export type CategoryKind = 'income' | 'expense' | 'transfer' | 'debt';

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  color: string;
  parentId?: string;
  chartCode: string;
  isArchived: boolean;
}

export type TransactionType =
  | 'income'
  | 'expense'
  | 'transfer_out'
  | 'transfer_in'
  | 'debt_payment'
  | 'debt_disbursement'
  | 'investment_buy'
  | 'investment_sell'
  | 'opening_balance'
  | 'fee'
  | 'fx_adjustment';

export type TransactionStatus = 'confirmed' | 'pending' | 'reversed';

export type SyncStatus = 'local' | 'pending' | 'synced' | 'conflict';

export interface Transaction {
  id: string;
  type: TransactionType;
  accountId: string;
  categoryId: string;
  /** Always positive integer in minor units of `currency` */
  amountMinor: number;
  currency: CurrencyCode;
  /** Exact rate used at posting time toward valuationCurrency */
  appliedRate: string;
  rateDate: string;
  valuationAmountMinor: number;
  valuationCurrency: CurrencyCode;
  effectiveDate: string; // YYYY-MM-DD
  recordedAt: string; // ISO timestamp
  description: string;
  notes: string;
  tags: string[];
  receiptRef?: string;
  status: TransactionStatus;
  transferId?: string;
  debtId?: string;
  journalEntryId: string;
  reversedByTransactionId?: string;
  reversesTransactionId?: string;
  createdAt: string;
  updatedAt: string;
  deviceId: string;
  version: number;
  operationId: string;
  syncStatus: SyncStatus;
  isDeleted: boolean;
}

export interface JournalLine {
  id: string;
  entryId: string;
  chartCode: string;
  accountId?: string; // Physical financial account when applicable
  side: 'debit' | 'credit';
  originalAmountMinor: number;
  originalCurrency: CurrencyCode;
  valuationAmountMinor: number;
  valuationCurrency: CurrencyCode;
  exchangeRate: string;
  rateDate: string;
  memo: string;
}

export interface JournalEntry {
  id: string;
  referenceType:
    | 'transaction'
    | 'transfer'
    | 'debt_payment'
    | 'opening_balance'
    | 'reversal'
    | 'investment';
  referenceId: string;
  entryDate: string; // YYYY-MM-DD
  recordedAt: string;
  description: string;
  valuationCurrency: CurrencyCode;
  lines: JournalLine[];
  isReversal: boolean;
  reversalOfEntryId?: string;
  status: 'posted' | 'reversed';
  createdAt: string;
  updatedAt: string;
  deviceId: string;
  version: number;
  operationId: string;
  syncStatus: SyncStatus;
}

export interface Transfer {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  fromAmountMinor: number;
  fromCurrency: CurrencyCode;
  toAmountMinor: number;
  toCurrency: CurrencyCode;
  feeMinor: number;
  feeCurrency: CurrencyCode;
  appliedRate: string;
  rateDate: string;
  fxDifferenceMinor: number;
  effectiveDate: string;
  description: string;
  notes: string;
  journalEntryId: string;
  status: 'confirmed' | 'reversed';
  createdAt: string;
  updatedAt: string;
  deviceId: string;
  version: number;
  operationId: string;
  syncStatus: SyncStatus;
}

export type BudgetPeriod = 'monthly' | 'quarterly' | 'annual' | 'custom';

export interface Budget {
  id: string;
  name: string;
  period: BudgetPeriod;
  monthKey: string; // YYYY-MM for monthly, or label
  startDate: string;
  endDate: string;
  scope: 'general' | 'category' | 'account';
  categoryId?: string;
  accountId?: string;
  limitMinor: number;
  currency: CurrencyCode;
  alertThresholdPct: number; // e.g. 80
  notes: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface SavingsContribution {
  id: string;
  goalId: string;
  amountMinor: number;
  currency: CurrencyCode;
  date: string;
  note: string;
}

export interface SavingsGoal {
  id: string;
  name: string;
  description: string;
  targetAmountMinor: number;
  currentAmountMinor: number;
  currency: CurrencyCode;
  targetDate: string;
  linkedAccountId?: string;
  contributions: SavingsContribution[];
  createdAt: string;
  updatedAt: string;
  version: number;
}

export type DebtDirection = 'owed_by_me' | 'owed_to_me';

export interface DebtPayment {
  id: string;
  debtId: string;
  date: string;
  principalMinor: number;
  interestMinor: number;
  feeMinor: number;
  currency: CurrencyCode;
  accountId: string;
  transactionId?: string;
  journalEntryId?: string;
  note: string;
}

export interface Debt {
  id: string;
  name: string;
  direction: DebtDirection;
  counterparty: string;
  principalMinor: number;
  remainingPrincipalMinor: number;
  currency: CurrencyCode;
  annualInterestRatePct: string; // Exact decimal string
  installmentCount: number;
  installmentAmountMinor: number;
  startDate: string;
  nextDueDate: string;
  dueDayOfMonth: number;
  notes: string;
  status: 'active' | 'settled';
  payments: DebtPayment[];
  createdAt: string;
  updatedAt: string;
  version: number;
}

export type AssetClass =
  | 'cash'
  | 'bank_deposit'
  | 'savings_account'
  | 'stock'
  | 'fund'
  | 'etf'
  | 'crypto'
  | 'bond'
  | 'other_financial';

export interface AssetValuation {
  id: string;
  date: string; // YYYY-MM-DD
  unitPriceMinor: number;
  currency: CurrencyCode;
  source: string;
}

export interface FinancialAsset {
  id: string;
  symbol: string;
  name: string;
  assetClass: AssetClass;
  liquidity: AccountLiquidity;
  currency: CurrencyCode;
  /** Quantity scaled as exact decimal string, e.g. "12.5" or "0.250000" */
  quantity: string;
  avgCostMinor: number; // per unit in currency minor units
  currentPriceMinor: number; // per unit in currency minor units
  linkedAccountId?: string;
  notes: string;
  valuations: AssetValuation[];
  createdAt: string;
  updatedAt: string;
  version: number;
}

export type RecurringFrequency = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annual';

export interface RecurringRule {
  id: string;
  name: string;
  type: 'income' | 'expense';
  accountId: string;
  categoryId: string;
  amountMinor: number;
  currency: CurrencyCode;
  frequency: RecurringFrequency;
  startDate: string;
  nextDueDate: string;
  endDate?: string;
  isActive: boolean;
  notes: string;
  lastConfirmedDate?: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  action:
    | 'create'
    | 'update'
    | 'reverse'
    | 'archive'
    | 'restore'
    | 'backup'
    | 'import'
    | 'sync_conflict'
    | 'sync_resolve'
    | 'security'
    | 'settings';
  entityType: string;
  entityId: string;
  summary: string;
  deviceId: string;
  details?: string;
}

export interface SecuritySettings {
  isLockEnabled: boolean;
  pinHash?: string; // salted SHA-256 hex
  pinSalt?: string;
  autoLockMinutes: number;
  failedAttempts: number;
  lockedUntil?: string;
  encryptionHint?: string;
}

export interface AppSettings {
  ownerName: string;
  baseCurrency: CurrencyCode;
  dateFormat: 'dd/MM/yyyy' | 'yyyy-MM-dd' | 'MM/dd/yyyy';
  numberFormat: 'es-ES' | 'en-US' | 'es-MX';
  theme: 'dark' | 'light';
  language: 'es';
  autoBackupEnabled: boolean;
  lastBackupAt?: string;
  deviceId: string;
  deviceName: string;
  security: SecuritySettings;
}

export interface SyncDevice {
  id: string;
  name: string;
  platform: 'web' | 'android' | 'windows';
  lastSeenAt: string;
  lastSyncAt?: string;
  isAuthorized: boolean;
}

export interface SyncConflict {
  id: string;
  entityType: 'transaction' | 'account' | 'exchange_rate';
  entityId: string;
  detectedAt: string;
  reason: string;
  localRecord: unknown;
  remoteRecord: unknown;
  status: 'open' | 'resolved_local' | 'resolved_remote';
}

export interface SyncSession {
  id: string;
  channel: 'local_package' | 'cloud_supabase';
  direction: 'export' | 'import' | 'bidirectional';
  startedAt: string;
  completedAt: string;
  peerDeviceId: string;
  peerDeviceName: string;
  recordsImported: number;
  recordsSkipped: number;
  conflictsDetected: number;
  summary: string;
}

export interface SyncPackage {
  schemaVersion: number;
  exportedAt: string;
  sourceDeviceId: string;
  sourceDeviceName: string;
  baseCurrency: CurrencyCode;
  checksum: string;
  payload: {
    currencies: Currency[];
    exchangeRates: ExchangeRate[];
    accounts: Account[];
    transactions: Transaction[];
    transfers: Transfer[];
    journalEntries: JournalEntry[];
  };
}

export interface BackupMetadata {
  id: string;
  createdAt: string;
  encrypted: boolean;
  schemaVersion: number;
  recordCount: number;
  checksum: string;
  note: string;
}

export interface FinanCoreState {
  schemaVersion: number;
  settings: AppSettings;
  currencies: Currency[];
  exchangeRates: ExchangeRate[];
  chartOfAccounts: ChartAccount[];
  categories: Category[];
  accounts: Account[];
  transactions: Transaction[];
  transfers: Transfer[];
  journalEntries: JournalEntry[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  debts: Debt[];
  assets: FinancialAsset[];
  recurringRules: RecurringRule[];
  auditLogs: AuditLog[];
  syncDevices: SyncDevice[];
  syncConflicts: SyncConflict[];
  syncSessions: SyncSession[];
  backupHistory: BackupMetadata[];
}

export type AppView =
  | 'dashboard'
  | 'transactions'
  | 'accounts'
  | 'transfers'
  | 'budgets'
  | 'savings'
  | 'debts'
  | 'investments'
  | 'recurring'
  | 'calendar'
  | 'reports'
  | 'settings';
