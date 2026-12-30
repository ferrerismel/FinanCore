import test from 'node:test';
import assert from 'node:assert/strict';
import {
  convertMinorWithRate,
  getHistoricalRate,
  multiplyQuantityByMinor,
  parseAmountToMinor,
} from './money';
import {
  AccountingInvariantError,
  assertJournalEntryBalanced,
  buildDebtPaymentEntry,
  buildReversalEntry,
  buildTransactionWithEntry,
  buildTransferWithEntry,
  rebuildAccountBalances,
  reconcileLedger,
} from './accounting';
import { computeDashboardMetrics } from './analytics';
import { createSeedState } from './seed';
import { createSyncPackage, mergeSyncPackage, resolveSyncConflict } from './sync';

test('exact minor-unit parsing avoids floating-point drift', () => {
  assert.equal(parseAmountToMinor('0.1', 2) + parseAmountToMinor('0.2', 2), 30);
  assert.equal(parseAmountToMinor('1.234,56', 2), 123456);
  assert.equal(parseAmountToMinor('1,234.56', 2), 123456);
  assert.equal(parseAmountToMinor('-42.5', 2), -4250);
  assert.equal(parseAmountToMinor('1500.7', 0), 1501);
  assert.equal(convertMinorWithRate(10000, '0.9250', 2, 2), 9250);
  assert.equal(multiplyQuantityByMinor('2.5', 50000), 125000);
});

test('historical exchange rate never uses future rates and returns null when missing', () => {
  const rates = [
    {
      id: 'r1',
      fromCurrency: 'EUR',
      toCurrency: 'USD',
      rate: '1.1000',
      effectiveDate: '2026-06-01',
      source: 'Manual',
      createdAt: '2026-06-01T00:00:00Z',
      updatedAt: '2026-06-01T00:00:00Z',
      deviceId: 'd1',
      version: 1,
    },
  ];

  // Before the rate date: must return null (do NOT use future rate!)
  assert.equal(getHistoricalRate(rates, 'EUR', 'USD', '2026-05-15'), null);
  // On or after: returns exact direct rate
  assert.equal(getHistoricalRate(rates, 'EUR', 'USD', '2026-06-15')?.rate, '1.1000');
  // Missing currency pair: must return null
  assert.equal(getHistoricalRate(rates, 'JPY', 'USD', '2026-06-15'), null);
  // Inverse lookup works cleanly
  const inv = getHistoricalRate(rates, 'USD', 'EUR', '2026-06-15');
  assert.ok(inv !== null && !inv.isDirect);
});

test('seed ledger passes full double-entry reconciliation invariant', () => {
  const state = createSeedState();
  const report = reconcileLedger(state.journalEntries);
  assert.equal(report.isLedgerBalanced, true);
  assert.equal(report.unbalancedEntries.length, 0);
  assert.ok(report.totalEntries > 20);
  for (const diff of Object.values(report.differencesByCurrency)) {
    assert.equal(diff, 0);
  }
});

test('unbalanced journal entry is strictly rejected before persistence', () => {
  assert.throws(() => {
    assertJournalEntryBalanced({
      id: 'bad-entry',
      referenceType: 'transaction',
      referenceId: 'tx-1',
      entryDate: '2026-06-01',
      recordedAt: '2026-06-01T00:00:00Z',
      description: 'Descuadre intencional',
      valuationCurrency: 'USD',
      isReversal: false,
      status: 'posted',
      createdAt: '2026-06-01T00:00:00Z',
      updatedAt: '2026-06-01T00:00:00Z',
      deviceId: 'd1',
      version: 1,
      operationId: 'op-1',
      syncStatus: 'local',
      lines: [
        {
          id: 'l1',
          entryId: 'bad-entry',
          chartCode: '1020',
          side: 'debit',
          originalAmountMinor: 10000,
          originalCurrency: 'USD',
          valuationAmountMinor: 10000,
          valuationCurrency: 'USD',
          exchangeRate: '1',
          rateDate: '2026-06-01',
          memo: 'Debe',
        },
        {
          id: 'l2',
          entryId: 'bad-entry',
          chartCode: '4010',
          side: 'credit',
          originalAmountMinor: 9999,
          originalCurrency: 'USD',
          valuationAmountMinor: 9999,
          valuationCurrency: 'USD',
          exchangeRate: '1',
          rateDate: '2026-06-01',
          memo: 'Haber',
        },
      ],
    });
  }, AccountingInvariantError);
});

test('transfers never inflate income or expenses and handle multi-currency + fees cleanly', () => {
  const state = createSeedState();
  const usdAcc = state.accounts.find((a) => a.id === 'acc-bank-usd')!;
  const eurAcc = state.accounts.find((a) => a.id === 'acc-savings-eur')!;

  const before = computeDashboardMetrics(state, {
    period: 'all',
    accountId: 'all',
    currency: 'all',
    categoryId: 'all',
  });

  const xfer = buildTransferWithEntry({
    fromAccount: usdAcc,
    toAccount: eurAcc,
    fromAmountMinor: 110000, // $1,100
    toAmountMinor: 100000, // €1,000
    feeMinor: 1500, // $15 fee
    appliedRate: '0.909091',
    fromToValuationRate: '1',
    toToValuationRate: '1.0920',
    rateDate: '2026-12-01',
    effectiveDate: '2026-12-20',
    description: 'Prueba transferencia FX',
    valuationCurrency: 'USD',
    currencies: state.currencies,
    deviceId: 'test',
  });

  const nextState = {
    ...state,
    transfers: [...state.transfers, xfer.transfer],
    transactions: [...state.transactions, ...xfer.transactions],
    journalEntries: [...state.journalEntries, xfer.journalEntry],
  };

  assert.equal(reconcileLedger(nextState.journalEntries).isLedgerBalanced, true);

  const after = computeDashboardMetrics(nextState, {
    period: 'all',
    accountId: 'all',
    currency: 'all',
    categoryId: 'all',
  });

  // Income must be completely unchanged by transfers!
  assert.equal(after.incomeMinor, before.incomeMinor);
  // Expenses increase ONLY by the explicit $15.00 bank fee (1500 minor units)
  assert.equal(after.expenseMinor, before.expenseMinor + 1500);
});

test('reversal neutralizes original account balance effect without deleting original entry', () => {
  const state = createSeedState();
  const usdAcc = state.accounts.find((a) => a.id === 'acc-bank-usd')!;
  const salaryCat = state.categories.find((c) => c.id === 'cat-salary')!;

  const balBefore = rebuildAccountBalances(state.accounts, state.journalEntries)[usdAcc.id];

  const txRes = buildTransactionWithEntry({
    type: 'income',
    account: usdAcc,
    category: salaryCat,
    amountMinor: 250000,
    effectiveDate: '2026-12-20',
    description: 'Bono de prueba',
    appliedRate: '1',
    rateDate: '2026-12-20',
    valuationCurrency: 'USD',
    currencies: state.currencies,
    deviceId: 'test',
  });

  const entriesWithTx = [...state.journalEntries, txRes.journalEntry];
  const balWithTx = rebuildAccountBalances(state.accounts, entriesWithTx)[usdAcc.id];
  assert.equal(balWithTx, balBefore + 250000);

  const reversal = buildReversalEntry(txRes.journalEntry, 'Error de captura', 'test');
  const entriesAfterRev = [...entriesWithTx, reversal];
  const balAfterRev = rebuildAccountBalances(state.accounts, entriesAfterRev)[usdAcc.id];
  assert.equal(balAfterRev, balBefore);
  assert.equal(reconcileLedger(entriesAfterRev).isLedgerBalanced, true);
});

test('debt payment splits principal, interest, and fee accurately', () => {
  const state = createSeedState();
  const debt = state.debts[0];
  const usdAcc = state.accounts.find((a) => a.id === 'acc-bank-usd')!;

  const res = buildDebtPaymentEntry({
    debt,
    account: usdAcc,
    principalMinor: 30000,
    interestMinor: 4500,
    feeMinor: 500,
    date: '2026-12-20',
    appliedRate: '1',
    rateDate: '2026-12-20',
    valuationCurrency: 'USD',
    currencies: state.currencies,
    deviceId: 'test',
  });

  assert.equal(res.transaction.amountMinor, 35000);
  assert.equal(res.journalEntry.lines.find((l) => l.chartCode === '2020')?.originalAmountMinor, 30000);
  assert.equal(res.journalEntry.lines.find((l) => l.chartCode === '5080')?.originalAmountMinor, 4500);
  assert.equal(res.journalEntry.lines.find((l) => l.chartCode === '5090')?.originalAmountMinor, 500);
  assert.equal(reconcileLedger([res.journalEntry]).isLedgerBalanced, true);
});

test('changing base currency does not mutate original transactions or journal entries', () => {
  const state = createSeedState();
  const snapshotBefore = JSON.stringify(state.transactions.map((t) => ({ id: t.id, a: t.amountMinor, c: t.currency })));

  const eurState = { ...state, settings: { ...state.settings, baseCurrency: 'EUR' } };
  const metricsEur = computeDashboardMetrics(eurState, {
    period: 'all',
    accountId: 'all',
    currency: 'all',
    categoryId: 'all',
  });

  const snapshotAfter = JSON.stringify(eurState.transactions.map((t) => ({ id: t.id, a: t.amountMinor, c: t.currency })));
  assert.equal(snapshotAfter, snapshotBefore);
  assert.equal(metricsEur.baseCurrency, 'EUR');
  assert.ok(metricsEur.netWorthMinor !== 0);
});

test('offline sync merge is idempotent and detects concurrent edit conflicts', () => {
  const stateA = createSeedState();
  const pkg = createSyncPackage(stateA);

  // Re-importing same package creates zero duplicates
  const merged1 = mergeSyncPackage(stateA, pkg);
  assert.equal(merged1.session.recordsImported, 0);
  assert.equal(merged1.newConflicts.length, 0);
  assert.equal(merged1.nextState.transactions.length, stateA.transactions.length);

  // Simulate concurrent edit on a different device
  const remotePkg = createSyncPackage({
    ...stateA,
    settings: { ...stateA.settings, deviceId: 'android-pixel', deviceName: 'Android Pixel' },
    transactions: stateA.transactions.map((t, idx) =>
      idx === 5 ? { ...t, description: 'Editado en Android', amountMinor: t.amountMinor + 500, deviceId: 'android-pixel' } : t
    ),
  });

  const merged2 = mergeSyncPackage(stateA, remotePkg);
  assert.equal(merged2.newConflicts.length, 1);
  assert.equal(merged2.nextState.syncConflicts[0].status, 'open');

  const resolved = resolveSyncConflict(merged2.nextState, merged2.newConflicts[0].id, 'remote');
  assert.equal(resolved.syncConflicts[0].status, 'resolved_remote');
});
