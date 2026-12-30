import type {
  Account,
  ExchangeRate,
  FinanCoreState,
  JournalEntry,
  SyncConflict,
  SyncPackage,
  SyncSession,
  Transaction,
  Transfer,
} from './types';
import { generateId } from './money';
import { validateJournalEntry } from './accounting';

/**
 * Deterministic lightweight integrity checksum (FNV-1a 32-bit hex) for offline sync packages.
 */
export function computePackageChecksum(payload: unknown): string {
  const str = JSON.stringify(payload);
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function createSyncPackage(state: FinanCoreState): SyncPackage {
  const payload = {
    currencies: state.currencies,
    exchangeRates: state.exchangeRates,
    accounts: state.accounts,
    transactions: state.transactions,
    transfers: state.transfers,
    journalEntries: state.journalEntries,
  };
  return {
    schemaVersion: state.schemaVersion,
    exportedAt: new Date().toISOString(),
    sourceDeviceId: state.settings.deviceId,
    sourceDeviceName: state.settings.deviceName,
    baseCurrency: state.settings.baseCurrency,
    checksum: computePackageChecksum(payload),
    payload,
  };
}

export interface MergeResult {
  nextState: FinanCoreState;
  session: SyncSession;
  newConflicts: SyncConflict[];
}

function stableComparable<T extends Record<string, unknown>>(obj: T): string {
  const { syncStatus: _s, updatedAt: _u, ...rest } = obj as Record<string, unknown>;
  return JSON.stringify(rest);
}

/**
 * Idempotent offline delta merge with explicit version & content conflict detection.
 * Never overwrites concurrently modified financial records silently.
 * Rejects unbalanced imported JournalEntries before applying.
 */
export function mergeSyncPackage(state: FinanCoreState, pkg: SyncPackage): MergeResult {
  const startedAt = new Date().toISOString();

  if (!pkg || !pkg.payload || typeof pkg.checksum !== 'string') {
    throw new Error('Paquete de sincronización inválido o corrupto.');
  }

  const expected = computePackageChecksum(pkg.payload);
  if (expected !== pkg.checksum) {
    throw new Error('La verificación de integridad del paquete falló (checksum no coincide).');
  }

  // Validate all incoming journal entries before accepting anything
  for (const entry of pkg.payload.journalEntries) {
    const check = validateJournalEntry(entry);
    if (!check.balanced) {
      throw new Error(
        `Se rechazó el paquete: el asiento ${entry.id} no cuadra (${check.errors.join(' ')})`
      );
    }
  }

  let recordsImported = 0;
  let recordsSkipped = 0;
  const newConflicts: SyncConflict[] = [];

  // 1. Merge Currencies (additive)
  const currencyMap = new Map(state.currencies.map((c) => [c.code, c]));
  for (const c of pkg.payload.currencies) {
    if (!currencyMap.has(c.code)) {
      currencyMap.set(c.code, c);
      recordsImported++;
    } else {
      recordsSkipped++;
    }
  }

  // 2. Merge Exchange Rates (conflict if same id, different rate & concurrent version)
  const rateMap = new Map<string, ExchangeRate>(state.exchangeRates.map((r) => [r.id, r]));
  for (const remote of pkg.payload.exchangeRates) {
    const local = rateMap.get(remote.id);
    if (!local) {
      rateMap.set(remote.id, remote);
      recordsImported++;
    } else if (local.rate === remote.rate && local.effectiveDate === remote.effectiveDate) {
      recordsSkipped++;
    } else if (remote.version > local.version && remote.deviceId === local.deviceId) {
      rateMap.set(remote.id, remote);
      recordsImported++;
    } else if (remote.rate !== local.rate || remote.effectiveDate !== local.effectiveDate) {
      newConflicts.push({
        id: generateId(),
        entityType: 'exchange_rate',
        entityId: local.id,
        detectedAt: startedAt,
        reason: `Tasa ${local.fromCurrency}/${local.toCurrency} modificada concurrentemente`,
        localRecord: local,
        remoteRecord: remote,
        status: 'open',
      });
    }
  }

  // 3. Merge Accounts
  const accountMap = new Map<string, Account>(state.accounts.map((a) => [a.id, a]));
  for (const remote of pkg.payload.accounts) {
    const local = accountMap.get(remote.id);
    if (!local) {
      accountMap.set(remote.id, { ...remote, syncStatus: 'synced' });
      recordsImported++;
    } else if (stableComparable(local as unknown as Record<string, unknown>) === stableComparable(remote as unknown as Record<string, unknown>)) {
      recordsSkipped++;
    } else if (remote.version === local.version || remote.deviceId !== local.deviceId) {
      newConflicts.push({
        id: generateId(),
        entityType: 'account',
        entityId: local.id,
        detectedAt: startedAt,
        reason: `La cuenta "${local.name}" tiene cambios en ambos dispositivos`,
        localRecord: local,
        remoteRecord: remote,
        status: 'open',
      });
    } else if (remote.version > local.version) {
      accountMap.set(remote.id, { ...remote, syncStatus: 'synced' });
      recordsImported++;
    } else {
      recordsSkipped++;
    }
  }

  // 4. Merge Journal Entries (append-only immutable ledger; skip existing UUID)
  const entryMap = new Map<string, JournalEntry>(state.journalEntries.map((e) => [e.id, e]));
  for (const remote of pkg.payload.journalEntries) {
    if (!entryMap.has(remote.id)) {
      entryMap.set(remote.id, { ...remote, syncStatus: 'synced' });
      recordsImported++;
    } else {
      recordsSkipped++;
    }
  }

  // 5. Merge Transfers (idempotent by UUID)
  const transferMap = new Map<string, Transfer>(state.transfers.map((t) => [t.id, t]));
  for (const remote of pkg.payload.transfers) {
    if (!transferMap.has(remote.id)) {
      transferMap.set(remote.id, { ...remote, syncStatus: 'synced' });
      recordsImported++;
    } else {
      recordsSkipped++;
    }
  }

  // 6. Merge Transactions (idempotent + concurrent conflict detection)
  const txMap = new Map<string, Transaction>(state.transactions.map((t) => [t.id, t]));
  for (const remote of pkg.payload.transactions) {
    const local = txMap.get(remote.id);
    if (!local) {
      txMap.set(remote.id, { ...remote, syncStatus: 'synced' });
      recordsImported++;
    } else if (stableComparable(local as unknown as Record<string, unknown>) === stableComparable(remote as unknown as Record<string, unknown>)) {
      recordsSkipped++;
    } else if (
      remote.amountMinor !== local.amountMinor ||
      remote.description !== local.description ||
      remote.status !== local.status ||
      remote.effectiveDate !== local.effectiveDate
    ) {
      newConflicts.push({
        id: generateId(),
        entityType: 'transaction',
        entityId: local.id,
        detectedAt: startedAt,
        reason: `Movimiento "${local.description}" modificado en ambos dispositivos`,
        localRecord: local,
        remoteRecord: remote,
        status: 'open',
      });
    } else {
      recordsSkipped++;
    }
  }

  const completedAt = new Date().toISOString();
  const session: SyncSession = {
    id: generateId(),
    channel: 'local_package',
    direction: 'import',
    startedAt,
    completedAt,
    peerDeviceId: pkg.sourceDeviceId,
    peerDeviceName: pkg.sourceDeviceName,
    recordsImported,
    recordsSkipped,
    conflictsDetected: newConflicts.length,
    summary: `Importados: ${recordsImported}, Omitidos: ${recordsSkipped}, Conflictos: ${newConflicts.length}`,
  };

  // Update authorized peer device list
  const deviceMap = new Map(state.syncDevices.map((d) => [d.id, d]));
  deviceMap.set(pkg.sourceDeviceId, {
    id: pkg.sourceDeviceId,
    name: pkg.sourceDeviceName,
    platform: pkg.sourceDeviceName.toLowerCase().includes('android')
      ? 'android'
      : pkg.sourceDeviceName.toLowerCase().includes('windows')
        ? 'windows'
        : 'web',
    lastSeenAt: completedAt,
    lastSyncAt: completedAt,
    isAuthorized: true,
  });

  return {
    nextState: {
      ...state,
      currencies: Array.from(currencyMap.values()),
      exchangeRates: Array.from(rateMap.values()),
      accounts: Array.from(accountMap.values()),
      transactions: Array.from(txMap.values()),
      transfers: Array.from(transferMap.values()),
      journalEntries: Array.from(entryMap.values()),
      syncDevices: Array.from(deviceMap.values()),
      syncConflicts: [...newConflicts, ...state.syncConflicts],
      syncSessions: [session, ...state.syncSessions].slice(0, 50),
    },
    session,
    newConflicts,
  };
}

export function resolveSyncConflict(
  state: FinanCoreState,
  conflictId: string,
  resolution: 'local' | 'remote'
): FinanCoreState {
  const conflict = state.syncConflicts.find((c) => c.id === conflictId);
  if (!conflict || conflict.status !== 'open') return state;

  let accounts = state.accounts;
  let transactions = state.transactions;
  let exchangeRates = state.exchangeRates;

  if (resolution === 'remote') {
    if (conflict.entityType === 'account') {
      const rem = conflict.remoteRecord as Account;
      accounts = state.accounts.map((a) =>
        a.id === rem.id ? { ...rem, version: Math.max(a.version, rem.version) + 1, syncStatus: 'synced' } : a
      );
    } else if (conflict.entityType === 'transaction') {
      const rem = conflict.remoteRecord as Transaction;
      transactions = state.transactions.map((t) =>
        t.id === rem.id ? { ...rem, version: Math.max(t.version, rem.version) + 1, syncStatus: 'synced' } : t
      );
    } else if (conflict.entityType === 'exchange_rate') {
      const rem = conflict.remoteRecord as ExchangeRate;
      exchangeRates = state.exchangeRates.map((r) =>
        r.id === rem.id ? { ...rem, version: Math.max(r.version, rem.version) + 1 } : r
      );
    }
  }

  return {
    ...state,
    accounts,
    transactions,
    exchangeRates,
    syncConflicts: state.syncConflicts.map((c) =>
      c.id === conflictId
        ? { ...c, status: resolution === 'local' ? 'resolved_local' : 'resolved_remote' }
        : c
    ),
  };
}
