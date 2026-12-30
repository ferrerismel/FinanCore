import type {
  Account,
  Budget,
  Category,
  Currency,
  Debt,
  ExchangeRate,
  FinancialAsset,
  FinanCoreState,
  JournalEntry,
  RecurringRule,
  SavingsGoal,
  Transaction,
  Transfer,
} from './types';
import {
  DEFAULT_CHART_OF_ACCOUNTS,
  buildDebtPaymentEntry,
  buildOpeningBalanceEntry,
  buildTransactionWithEntry,
  buildTransferWithEntry,
  chartCodeForAccountType,
} from './accounting';
import { generateId, getHistoricalRate, todayISO } from './money';

function shiftMonthDate(baseDate: string, monthOffset: number, day: number): string {
  const [y, m] = baseDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + monthOffset, 1));
  const maxDay = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  const safeDay = Math.min(day, maxDay);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

export function createSeedState(): FinanCoreState {
  const today = todayISO();
  const now = new Date().toISOString();
  const deviceId = 'web-local-primary';
  const baseCurrency = 'USD';

  const currencies: Currency[] = [
    { code: 'USD', name: 'Dólar estadounidense', symbol: '$', decimals: 2, isActive: true },
    { code: 'EUR', name: 'Euro', symbol: '€', decimals: 2, isActive: true },
    { code: 'MXN', name: 'Peso mexicano', symbol: '$', decimals: 2, isActive: true },
    { code: 'GBP', name: 'Libra esterlina', symbol: '£', decimals: 2, isActive: true },
  ];

  // Historical manual exchange rates across 6 months (no future leakage)
  const exchangeRates: ExchangeRate[] = [];
  const rateSeries = [
    { offset: -6, eurToUsd: '1.0680', usdToMxn: '17.8500', gbpToUsd: '1.2580' },
    { offset: -4, eurToUsd: '1.0740', usdToMxn: '18.2000', gbpToUsd: '1.2640' },
    { offset: -2, eurToUsd: '1.0815', usdToMxn: '19.1000', gbpToUsd: '1.2710' },
    { offset: -1, eurToUsd: '1.0860', usdToMxn: '19.4500', gbpToUsd: '1.2760' },
    { offset: 0, eurToUsd: '1.0920', usdToMxn: '19.8000', gbpToUsd: '1.2820' },
  ];

  for (const r of rateSeries) {
    const eff = shiftMonthDate(today, r.offset, 1);
    exchangeRates.push(
      {
        id: `rate-eur-usd-${eff}`,
        fromCurrency: 'EUR',
        toCurrency: 'USD',
        rate: r.eurToUsd,
        effectiveDate: eff,
        source: 'Registro manual',
        createdAt: now,
        updatedAt: now,
        deviceId,
        version: 1,
      },
      {
        id: `rate-usd-mxn-${eff}`,
        fromCurrency: 'USD',
        toCurrency: 'MXN',
        rate: r.usdToMxn,
        effectiveDate: eff,
        source: 'Registro manual',
        createdAt: now,
        updatedAt: now,
        deviceId,
        version: 1,
      },
      {
        id: `rate-gbp-usd-${eff}`,
        fromCurrency: 'GBP',
        toCurrency: 'USD',
        rate: r.gbpToUsd,
        effectiveDate: eff,
        source: 'Registro manual',
        createdAt: now,
        updatedAt: now,
        deviceId,
        version: 1,
      }
    );
  }

  const categories: Category[] = [
    { id: 'cat-salary', name: 'Salario', kind: 'income', color: '#22C993', chartCode: '4010', isArchived: false },
    { id: 'cat-freelance', name: 'Consultoría', kind: 'income', color: '#29B6F6', chartCode: '4020', isArchived: false },
    { id: 'cat-yield', name: 'Dividendos e intereses', kind: 'income', color: '#38BDF8', chartCode: '4030', isArchived: false },
    { id: 'cat-housing', name: 'Vivienda y servicios', kind: 'expense', color: '#F06B75', chartCode: '5010', isArchived: false },
    { id: 'cat-food', name: 'Alimentación', kind: 'expense', color: '#F5B942', chartCode: '5020', isArchived: false },
    { id: 'cat-transport', name: 'Transporte', kind: 'expense', color: '#60A5FA', chartCode: '5030', isArchived: false },
    { id: 'cat-health', name: 'Salud', kind: 'expense', color: '#34D399', chartCode: '5040', isArchived: false },
    { id: 'cat-leisure', name: 'Ocio y suscripciones', kind: 'expense', color: '#A78BFA', chartCode: '5050', isArchived: false },
    { id: 'cat-education', name: 'Formación', kind: 'expense', color: '#FB923C', chartCode: '5060', isArchived: false },
    { id: 'cat-fee', name: 'Comisiones bancarias', kind: 'expense', color: '#94A3B8', chartCode: '5090', isArchived: false },
    { id: 'cat-transfer', name: 'Transferencia interna', kind: 'transfer', color: '#64748B', chartCode: '3090', isArchived: false },
    { id: 'cat-debt', name: 'Pago de deuda', kind: 'debt', color: '#F472B6', chartCode: '2020', isArchived: false },
    { id: 'cat-opening', name: 'Saldo inicial', kind: 'transfer', color: '#475569', chartCode: '3010', isArchived: false },
  ];

  const openingDate = shiftMonthDate(today, -6, 1);

  const accounts: Account[] = [
    {
      id: 'acc-bank-usd',
      name: 'Cuenta Corriente USD',
      type: 'bank',
      liquidity: 'liquid',
      currency: 'USD',
      institution: 'Banco Internacional',
      openingBalanceMinor: 1850000, // $18,500.00
      openingDate,
      isArchived: false,
      notes: 'Cuenta operativa principal',
      chartCode: chartCodeForAccountType('bank'),
      createdAt: now,
      updatedAt: now,
      deviceId,
      version: 1,
      syncStatus: 'local',
    },
    {
      id: 'acc-savings-eur',
      name: 'Reserva en Euros',
      type: 'savings',
      liquidity: 'restricted',
      currency: 'EUR',
      institution: 'Banco Atlántico',
      openingBalanceMinor: 920000, // €9,200.00
      openingDate,
      isArchived: false,
      notes: 'Fondo de liquidez en EUR',
      chartCode: chartCodeForAccountType('savings'),
      createdAt: now,
      updatedAt: now,
      deviceId,
      version: 1,
      syncStatus: 'local',
    },
    {
      id: 'acc-cash-mxn',
      name: 'Efectivo MXN',
      type: 'cash',
      liquidity: 'liquid',
      currency: 'MXN',
      institution: 'Caja personal',
      openingBalanceMinor: 1450000, // $14,500.00 MXN
      openingDate,
      isArchived: false,
      notes: 'Gastos cotidianos en efectivo',
      chartCode: chartCodeForAccountType('cash'),
      createdAt: now,
      updatedAt: now,
      deviceId,
      version: 1,
      syncStatus: 'local',
    },
    {
      id: 'acc-wallet-usd',
      name: 'Billetera Digital',
      type: 'wallet',
      liquidity: 'liquid',
      currency: 'USD',
      institution: 'Cuenta Digital',
      openingBalanceMinor: 320000, // $3,200.00
      openingDate,
      isArchived: false,
      notes: 'Suscripciones y pagos rápidos',
      chartCode: chartCodeForAccountType('wallet'),
      createdAt: now,
      updatedAt: now,
      deviceId,
      version: 1,
      syncStatus: 'local',
    },
    {
      id: 'acc-cc-usd',
      name: 'Tarjeta Crédito Platinum',
      type: 'credit_card',
      liquidity: 'liability',
      currency: 'USD',
      institution: 'Banco Internacional',
      openingBalanceMinor: -84000, // $840.00 deuda inicial
      openingDate,
      creditLimitMinor: 1200000, // $12,000.00 límite
      isArchived: false,
      notes: 'Cierre el día 24 de cada mes',
      chartCode: chartCodeForAccountType('credit_card'),
      createdAt: now,
      updatedAt: now,
      deviceId,
      version: 1,
      syncStatus: 'local',
    },
  ];

  const transactions: Transaction[] = [];
  const journalEntries: JournalEntry[] = [];
  const transfers: Transfer[] = [];

  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const catMap = new Map(categories.map((c) => [c.id, c]));

  // 1. Opening balance double-entry postings
  for (const acc of accounts) {
    const rateInfo = getHistoricalRate(exchangeRates, acc.currency, baseCurrency, acc.openingDate);
    const res = buildOpeningBalanceEntry({
      account: acc,
      amountMinor: acc.openingBalanceMinor,
      appliedRate: rateInfo?.rate ?? '1',
      rateDate: rateInfo?.effectiveDate ?? acc.openingDate,
      valuationCurrency: baseCurrency,
      currencies,
      deviceId,
    });
    if (res) {
      transactions.push(res.transaction);
      journalEntries.push(res.journalEntry);
    }
  }

  const postTx = (
    type: 'income' | 'expense',
    accountId: string,
    categoryId: string,
    amountMinor: number,
    effectiveDate: string,
    description: string,
    tags: string[] = []
  ) => {
    const account = accMap.get(accountId)!;
    const category = catMap.get(categoryId)!;
    const rateInfo = getHistoricalRate(exchangeRates, account.currency, baseCurrency, effectiveDate)!;
    const { transaction, journalEntry } = buildTransactionWithEntry({
      type,
      account,
      category,
      amountMinor,
      effectiveDate,
      description,
      tags,
      appliedRate: rateInfo.rate,
      rateDate: rateInfo.effectiveDate,
      valuationCurrency: baseCurrency,
      currencies,
      deviceId,
    });
    transactions.push(transaction);
    journalEntries.push(journalEntry);
  };

  // 2. Six months of realistic personal finance entries
  for (let offset = -5; offset <= 0; offset++) {
    const dayFactor = offset === 0 ? 1 : 1;
    // Monthly Salary
    postTx('income', 'acc-bank-usd', 'cat-salary', 540000, shiftMonthDate(today, offset, 2), 'Nómina mensual', ['nómina']);
    // Freelance consulting every other month or every month
    if (offset % 2 === 0 || offset === -1) {
      postTx(
        'income',
        'acc-savings-eur',
        'cat-freelance',
        offset === 0 ? 135000 : 110000,
        shiftMonthDate(today, offset, 12),
        'Asesoría técnica internacional',
        ['freelance', 'eur']
      );
    }
    // Dividends
    if (offset === -3 || offset === 0) {
      postTx('income', 'acc-bank-usd', 'cat-yield', 24500, shiftMonthDate(today, offset, 15), 'Dividendos trimestrales ETF', ['inversión']);
    }
    // Rent & utilities
    postTx('expense', 'acc-bank-usd', 'cat-housing', 165000, shiftMonthDate(today, offset, 4), 'Renta mensual y mantenimiento', ['fijo']);
    postTx('expense', 'acc-wallet-usd', 'cat-housing', 11800 + Math.abs(offset) * 350, shiftMonthDate(today, offset, 9), 'Internet fibra y energía', ['servicios']);
    // Food
    postTx('expense', 'acc-cc-usd', 'cat-food', 48500 + (offset + 5) * 1800, shiftMonthDate(today, offset, 7), 'Supermercado semanal', ['mercado']);
    postTx('expense', 'acc-cash-mxn', 'cat-food', 265000 * dayFactor, shiftMonthDate(today, offset, 14), 'Restaurantes y cafetería', ['mxn']);
    // Transport
    postTx('expense', 'acc-cc-usd', 'cat-transport', 14200 + Math.abs(offset) * 900, shiftMonthDate(today, offset, 10), 'Combustible y movilidad urbana', ['transporte']);
    // Subscriptions & Leisure
    postTx('expense', 'acc-wallet-usd', 'cat-leisure', 8900, shiftMonthDate(today, offset, 6), 'Suscripciones digitales', ['suscripción']);
    // Health
    if (offset === -4 || offset === -1 || offset === 0) {
      postTx('expense', 'acc-bank-usd', 'cat-health', 12500, shiftMonthDate(today, offset, 11), 'Seguro y farmacia', ['salud']);
    }
    // Education
    if (offset === -2 || offset === 0) {
      postTx('expense', 'acc-cc-usd', 'cat-education', 19900, shiftMonthDate(today, offset, 13), 'Curso especializado de arquitectura', ['formación']);
    }
  }

  // 3. Multi-currency transfer with separate bank fee & FX spread
  const fxTransferDate = shiftMonthDate(today, -1, 18);
  const fromAcc = accMap.get('acc-bank-usd')!;
  const toAcc = accMap.get('acc-savings-eur')!;
  const eurToUsd = getHistoricalRate(exchangeRates, 'EUR', 'USD', fxTransferDate)!;
  const xferRes = buildTransferWithEntry({
    fromAccount: fromAcc,
    toAccount: toAcc,
    fromAmountMinor: 165000, // $1,650.00 USD
    toAmountMinor: 150000, // €1,500.00 EUR
    feeMinor: 1200, // $12.00 USD fee
    appliedRate: '0.909091',
    fromToValuationRate: '1',
    toToValuationRate: eurToUsd.rate,
    rateDate: eurToUsd.effectiveDate,
    effectiveDate: fxTransferDate,
    description: 'Traspaso a reserva en euros',
    notes: 'Conversión manual con comisión bancaria separada',
    valuationCurrency: baseCurrency,
    currencies,
    deviceId,
  });
  transfers.push(xferRes.transfer);
  transactions.push(...xferRes.transactions);
  journalEntries.push(xferRes.journalEntry);

  // Same-currency credit card payment transfer
  const ccPayDate = shiftMonthDate(today, 0, 5);
  const ccPayRes = buildTransferWithEntry({
    fromAccount: accMap.get('acc-bank-usd')!,
    toAccount: accMap.get('acc-cc-usd')!,
    fromAmountMinor: 95000,
    toAmountMinor: 95000,
    feeMinor: 0,
    appliedRate: '1',
    fromToValuationRate: '1',
    toToValuationRate: '1',
    rateDate: ccPayDate,
    effectiveDate: ccPayDate,
    description: 'Abono mensual tarjeta de crédito',
    notes: 'Pago total del corte anterior',
    valuationCurrency: baseCurrency,
    currencies,
    deviceId,
  });
  transfers.push(ccPayRes.transfer);
  transactions.push(...ccPayRes.transactions);
  journalEntries.push(ccPayRes.journalEntry);

  // 4. Debts & Loans with real payment split (capital + interest + fee)
  const debtStart = shiftMonthDate(today, -6, 1);
  const debts: Debt[] = [
    {
      id: 'debt-personal-01',
      name: 'Préstamo consolidación bancaria',
      direction: 'owed_by_me',
      counterparty: 'Banco Internacional',
      principalMinor: 850000,
      remainingPrincipalMinor: 850000,
      currency: 'USD',
      annualInterestRatePct: '8.40',
      installmentCount: 24,
      installmentAmountMinor: 38600,
      startDate: debtStart,
      nextDueDate: shiftMonthDate(today, 1, 20),
      dueDayOfMonth: 20,
      notes: 'Tasa fija anual con opción de abono a capital',
      status: 'active',
      payments: [],
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
    {
      id: 'loan-family-01',
      name: 'Préstamo concedido a socio',
      direction: 'owed_to_me',
      counterparty: 'Andrés Morales',
      principalMinor: 250000,
      remainingPrincipalMinor: 250000,
      currency: 'USD',
      annualInterestRatePct: '0.00',
      installmentCount: 5,
      installmentAmountMinor: 50000,
      startDate: shiftMonthDate(today, -3, 1),
      nextDueDate: shiftMonthDate(today, 1, 5),
      dueDayOfMonth: 5,
      notes: 'Acuerdo sin intereses',
      status: 'active',
      payments: [],
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
  ];

  // Record 2 debt payments to split capital/interest cleanly in the double-entry ledger
  for (const offset of [-2, -1]) {
    const payRes = buildDebtPaymentEntry({
      debt: debts[0],
      account: accMap.get('acc-bank-usd')!,
      principalMinor: 33200,
      interestMinor: 5400,
      feeMinor: 0,
      date: shiftMonthDate(today, offset, 20),
      appliedRate: '1',
      rateDate: shiftMonthDate(today, offset, 20),
      valuationCurrency: baseCurrency,
      currencies,
      note: 'Cuota mensual programada',
      deviceId,
    });
    debts[0].payments.push(payRes.payment);
    debts[0].remainingPrincipalMinor -= payRes.payment.principalMinor;
    transactions.push(payRes.transaction);
    journalEntries.push(payRes.journalEntry);
  }

  // 5. Budgets (current month)
  const monthKey = today.slice(0, 7);
  const monthStart = `${monthKey}-01`;
  const monthEnd = shiftMonthDate(today, 1, 1).slice(0, 7) + '-01';
  const [my, mm] = monthKey.split('-').map(Number);
  const lastDay = new Date(Date.UTC(my, mm, 0)).getUTCDate();
  const safeMonthEnd = `${monthKey}-${String(lastDay).padStart(2, '0')}`;
  void monthEnd;

  const budgets: Budget[] = [
    {
      id: 'bud-housing',
      name: 'Vivienda y servicios',
      period: 'monthly',
      monthKey,
      startDate: monthStart,
      endDate: safeMonthEnd,
      scope: 'category',
      categoryId: 'cat-housing',
      limitMinor: 195000,
      currency: 'USD',
      alertThresholdPct: 85,
      notes: 'Renta, energía e internet',
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
    {
      id: 'bud-food',
      name: 'Alimentación mensual',
      period: 'monthly',
      monthKey,
      startDate: monthStart,
      endDate: safeMonthEnd,
      scope: 'category',
      categoryId: 'cat-food',
      limitMinor: 80000,
      currency: 'USD',
      alertThresholdPct: 80,
      notes: 'Supermercado y salidas',
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
    {
      id: 'bud-transport',
      name: 'Transporte y movilidad',
      period: 'monthly',
      monthKey,
      startDate: monthStart,
      endDate: safeMonthEnd,
      scope: 'category',
      categoryId: 'cat-transport',
      limitMinor: 25000,
      currency: 'USD',
      alertThresholdPct: 80,
      notes: '',
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
    {
      id: 'bud-leisure',
      name: 'Ocio y suscripciones',
      period: 'monthly',
      monthKey,
      startDate: monthStart,
      endDate: safeMonthEnd,
      scope: 'category',
      categoryId: 'cat-leisure',
      limitMinor: 15000,
      currency: 'USD',
      alertThresholdPct: 75,
      notes: '',
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
    {
      id: 'bud-general',
      name: 'Tope global de gastos',
      period: 'monthly',
      monthKey,
      startDate: monthStart,
      endDate: safeMonthEnd,
      scope: 'general',
      limitMinor: 380000,
      currency: 'USD',
      alertThresholdPct: 85,
      notes: 'Límite consolidado mensual',
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
  ];

  // 6. Savings goals (logical allocations, do NOT duplicate assets)
  const savingsGoals: SavingsGoal[] = [
    {
      id: 'goal-emergency',
      name: 'Fondo de emergencia (6 meses)',
      description: 'Reserva intocable para imprevistos operativos',
      targetAmountMinor: 1800000,
      currentAmountMinor: 1120000,
      currency: 'USD',
      targetDate: shiftMonthDate(today, 9, 15),
      linkedAccountId: 'acc-savings-eur',
      contributions: [
        { id: generateId(), goalId: 'goal-emergency', amountMinor: 600000, currency: 'USD', date: shiftMonthDate(today, -3, 1), note: 'Asignación inicial' },
        { id: generateId(), goalId: 'goal-emergency', amountMinor: 520000, currency: 'USD', date: shiftMonthDate(today, -1, 18), note: 'Aportación trimestral' },
      ],
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
    {
      id: 'goal-education',
      name: 'Certificación internacional',
      description: 'Programa ejecutivo financiero',
      targetAmountMinor: 450000,
      currentAmountMinor: 215000,
      currency: 'USD',
      targetDate: shiftMonthDate(today, 5, 30),
      linkedAccountId: 'acc-bank-usd',
      contributions: [
        { id: generateId(), goalId: 'goal-education', amountMinor: 215000, currency: 'USD', date: shiftMonthDate(today, -2, 10), note: 'Ahorro acumulado' },
      ],
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
  ];

  // 7. Financial Assets & Investments ONLY (no real estate, vehicles, or physical goods)
  const assets: FinancialAsset[] = [
    {
      id: 'ast-voo',
      symbol: 'VOO',
      name: 'Vanguard S&P 500 ETF',
      assetClass: 'etf',
      liquidity: 'invested',
      currency: 'USD',
      quantity: '28.5',
      avgCostMinor: 46800,
      currentPriceMinor: 53400,
      notes: 'Posición principal de largo plazo',
      valuations: [
        { id: generateId(), date: shiftMonthDate(today, -4, 1), unitPriceMinor: 48200, currency: 'USD', source: 'Manual' },
        { id: generateId(), date: shiftMonthDate(today, -2, 1), unitPriceMinor: 51100, currency: 'USD', source: 'Manual' },
        { id: generateId(), date: today, unitPriceMinor: 53400, currency: 'USD', source: 'Manual' },
      ],
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
    {
      id: 'ast-vwce',
      symbol: 'VWCE',
      name: 'Vanguard FTSE All-World UCITS',
      assetClass: 'fund',
      liquidity: 'invested',
      currency: 'EUR',
      quantity: '62',
      avgCostMinor: 11200,
      currentPriceMinor: 12950,
      notes: 'Diversificación global en euros',
      valuations: [
        { id: generateId(), date: shiftMonthDate(today, -3, 1), unitPriceMinor: 11900, currency: 'EUR', source: 'Manual' },
        { id: generateId(), date: today, unitPriceMinor: 12950, currency: 'EUR', source: 'Manual' },
      ],
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
    {
      id: 'ast-tbill',
      symbol: 'USTB',
      name: 'Bonos del Tesoro Corto Plazo',
      assetClass: 'bond',
      liquidity: 'restricted',
      currency: 'USD',
      quantity: '50',
      avgCostMinor: 9920,
      currentPriceMinor: 10040,
      notes: 'Renta fija líquida con vencimiento 6 meses',
      valuations: [
        { id: generateId(), date: today, unitPriceMinor: 10040, currency: 'USD', source: 'Manual' },
      ],
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
  ];

  // 8. Recurring rules (require explicit confirmation before posting)
  const recurringRules: RecurringRule[] = [
    {
      id: 'rec-salary',
      name: 'Nómina mensual',
      type: 'income',
      accountId: 'acc-bank-usd',
      categoryId: 'cat-salary',
      amountMinor: 540000,
      currency: 'USD',
      frequency: 'monthly',
      startDate: shiftMonthDate(today, -6, 2),
      nextDueDate: shiftMonthDate(today, 0, 2),
      isActive: true,
      notes: 'Confirmar tras depósito efectivo',
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
    {
      id: 'rec-rent',
      name: 'Renta de vivienda',
      type: 'expense',
      accountId: 'acc-bank-usd',
      categoryId: 'cat-housing',
      amountMinor: 165000,
      currency: 'USD',
      frequency: 'monthly',
      startDate: shiftMonthDate(today, -6, 4),
      nextDueDate: shiftMonthDate(today, 1, 4),
      isActive: true,
      notes: 'Transferencia al arrendador',
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
    {
      id: 'rec-subs',
      name: 'Suite productividad y nube',
      type: 'expense',
      accountId: 'acc-wallet-usd',
      categoryId: 'cat-leisure',
      amountMinor: 8900,
      currency: 'USD',
      frequency: 'monthly',
      startDate: shiftMonthDate(today, -6, 6),
      nextDueDate: today,
      isActive: true,
      notes: 'Cargo automático pendiente de conciliación',
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
  ];

  return {
    schemaVersion: 1,
    settings: {
      ownerName: 'Propietario',
      baseCurrency,
      dateFormat: 'dd/MM/yyyy',
      numberFormat: 'es-ES',
      theme: 'dark',
      language: 'es',
      autoBackupEnabled: false,
      deviceId,
      deviceName: 'Navegador Principal',
      security: {
        isLockEnabled: false,
        autoLockMinutes: 15,
        failedAttempts: 0,
      },
    },
    currencies,
    exchangeRates,
    chartOfAccounts: DEFAULT_CHART_OF_ACCOUNTS,
    categories,
    accounts,
    transactions,
    transfers,
    journalEntries,
    budgets,
    savingsGoals,
    debts,
    assets,
    recurringRules,
    auditLogs: [
      {
        id: generateId(),
        timestamp: now,
        action: 'create',
        entityType: 'ledger',
        entityId: 'init',
        summary: `Libro contable inicializado con ${journalEntries.length} asientos cuadrados`,
        deviceId,
      },
    ],
    syncDevices: [
      {
        id: deviceId,
        name: 'Navegador Principal',
        platform: 'web',
        lastSeenAt: now,
        isAuthorized: true,
      },
    ],
    syncConflicts: [],
    syncSessions: [],
    backupHistory: [],
  };
}
