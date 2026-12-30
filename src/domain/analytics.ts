import type {
  Account,
  Budget,
  Category,
  Currency,
  CurrencyCode,
  Debt,
  ExchangeRate,
  FinancialAsset,
  FinanCoreState,
  Transaction,
} from './types';
import {
  convertMinorWithRate,
  getCurrencyDecimals,
  getHistoricalRate,
  multiplyQuantityByMinor,
  todayISO,
} from './money';
import { rebuildAccountBalances } from './accounting';

export interface DashboardFilter {
  period: 'current_month' | 'last_3_months' | 'last_6_months' | 'current_year' | 'all';
  accountId: string; // 'all' or id
  currency: string; // 'all' or ISO code
  categoryId: string; // 'all' or id
}

export interface ValuedAmount {
  amountMinor: number | null; // null if historical rate is missing
  missingRate: boolean;
  missingCurrencies: string[];
}

export function convertToBase(
  amountMinor: number,
  fromCurrency: CurrencyCode,
  baseCurrency: CurrencyCode,
  asOfDate: string,
  rates: ExchangeRate[],
  currencies: Currency[]
): number | null {
  if (fromCurrency === baseCurrency) return amountMinor;
  const lookup = getHistoricalRate(rates, fromCurrency, baseCurrency, asOfDate);
  if (!lookup) return null;
  const fromDec = getCurrencyDecimals(currencies, fromCurrency);
  const toDec = getCurrencyDecimals(currencies, baseCurrency);
  return convertMinorWithRate(amountMinor, lookup.rate, fromDec, toDec);
}

export function getPeriodRange(period: DashboardFilter['period'], referenceDate = todayISO()): {
  startDate: string;
  endDate: string;
} {
  const [y, m, d] = referenceDate.split('-').map(Number);
  const end = new Date(Date.UTC(y, m - 1, d));
  if (period === 'all') {
    return { startDate: '1970-01-01', endDate: '2999-12-31' };
  }
  if (period === 'current_month') {
    return {
      startDate: `${y}-${String(m).padStart(2, '0')}-01`,
      endDate: `${y}-${String(m).padStart(2, '0')}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`,
    };
  }
  if (period === 'current_year') {
    return { startDate: `${y}-01-01`, endDate: `${y}-12-31` };
  }
  const monthsBack = period === 'last_3_months' ? 2 : 5;
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - monthsBack, 1));
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: referenceDate,
  };
}

export function filterTransactions(
  transactions: Transaction[],
  filter: DashboardFilter,
  referenceDate = todayISO()
): Transaction[] {
  const { startDate, endDate } = getPeriodRange(filter.period, referenceDate);
  return transactions.filter((tx) => {
    if (tx.isDeleted) return false;
    if (tx.status !== 'confirmed') return false;
    if (tx.effectiveDate < startDate || tx.effectiveDate > endDate) return false;
    if (filter.accountId !== 'all' && tx.accountId !== filter.accountId) return false;
    if (filter.currency !== 'all' && tx.currency !== filter.currency) return false;
    if (filter.categoryId !== 'all' && tx.categoryId !== filter.categoryId) return false;
    return true;
  });
}

export interface DashboardMetrics {
  baseCurrency: CurrencyCode;
  netWorthMinor: number;
  assetsMinor: number;
  liabilitiesMinor: number;
  availableLiquidMinor: number;
  restrictedMinor: number;
  investedAssetsMinor: number;
  incomeMinor: number;
  expenseMinor: number;
  balanceMinor: number;
  savingsRatePct: number;
  missingRateCurrencies: string[];
  accountBalancesNative: Record<string, number>;
  accountBalancesBase: Record<string, number | null>;
  currencyDistribution: { currency: CurrencyCode; valueMinor: number; pct: number }[];
  expenseByCategory: { categoryId: string; name: string; color: string; valueMinor: number; pct: number }[];
  accountBalanceChart: { id: string; name: string; valueMinor: number; isLiability: boolean }[];
}

export function computeDashboardMetrics(
  state: FinanCoreState,
  filter: DashboardFilter,
  referenceDate = todayISO()
): DashboardMetrics {
  const base = state.settings.baseCurrency;
  const rates = state.exchangeRates;
  const currencies = state.currencies;

  const accountBalancesNative = rebuildAccountBalances(state.accounts, state.journalEntries);
  const accountBalancesBase: Record<string, number | null> = {};
  const missingSet = new Set<string>();

  let assetsAccountsBase = 0;
  let liabilitiesAccountsBase = 0;
  let availableLiquidMinor = 0;
  let restrictedMinor = 0;
  const currencyTotals: Record<string, number> = {};
  const accountBalanceChart: DashboardMetrics['accountBalanceChart'] = [];

  for (const acc of state.accounts) {
    if (acc.isArchived) continue;
    if (filter.accountId !== 'all' && acc.id !== filter.accountId) continue;
    if (filter.currency !== 'all' && acc.currency !== filter.currency) continue;

    const nativeBal = accountBalancesNative[acc.id] ?? 0;
    const baseBal = convertToBase(nativeBal, acc.currency, base, referenceDate, rates, currencies);
    accountBalancesBase[acc.id] = baseBal;

    if (baseBal === null) {
      missingSet.add(acc.currency);
      continue;
    }

    const isLiability = acc.type === 'credit_card';
    if (isLiability) {
      if (baseBal > 0) liabilitiesAccountsBase += baseBal;
      else assetsAccountsBase += Math.abs(baseBal);
    } else {
      assetsAccountsBase += baseBal;
      if (acc.liquidity === 'liquid') availableLiquidMinor += baseBal;
      if (acc.liquidity === 'restricted') restrictedMinor += baseBal;
      if (baseBal > 0) {
        currencyTotals[acc.currency] = (currencyTotals[acc.currency] ?? 0) + baseBal;
      }
    }

    accountBalanceChart.push({
      id: acc.id,
      name: acc.name,
      valueMinor: isLiability ? -Math.abs(baseBal) : baseBal,
      isLiability,
    });
  }

  // Add financial investment positions (separate from bank cash unless linked)
  let investedAssetsMinor = 0;
  for (const asset of state.assets) {
    if (filter.currency !== 'all' && asset.currency !== filter.currency) continue;
    if (filter.accountId !== 'all') continue;
    const marketNative = multiplyQuantityByMinor(asset.quantity, asset.currentPriceMinor);
    const marketBase = convertToBase(marketNative, asset.currency, base, referenceDate, rates, currencies);
    if (marketBase === null) {
      missingSet.add(asset.currency);
      continue;
    }
    if (asset.assetClass === 'cash' || asset.assetClass === 'savings_account' || asset.assetClass === 'bank_deposit') {
      // Avoid double counting if linked to an existing account
      if (!asset.linkedAccountId) {
        investedAssetsMinor += marketBase;
        currencyTotals[asset.currency] = (currencyTotals[asset.currency] ?? 0) + marketBase;
      }
    } else {
      investedAssetsMinor += marketBase;
      currencyTotals[asset.currency] = (currencyTotals[asset.currency] ?? 0) + marketBase;
    }
  }

  // Add active debts/loans (separate from credit cards)
  let debtLiabilitiesBase = 0;
  let loanReceivablesBase = 0;
  for (const debt of state.debts) {
    if (debt.status !== 'active') continue;
    if (filter.accountId !== 'all') continue;
    if (filter.currency !== 'all' && debt.currency !== filter.currency) continue;
    const baseDebt = convertToBase(debt.remainingPrincipalMinor, debt.currency, base, referenceDate, rates, currencies);
    if (baseDebt === null) {
      missingSet.add(debt.currency);
      continue;
    }
    if (debt.direction === 'owed_by_me') {
      debtLiabilitiesBase += baseDebt;
    } else {
      loanReceivablesBase += baseDebt;
    }
  }

  const assetsMinor = assetsAccountsBase + investedAssetsMinor + loanReceivablesBase;
  const liabilitiesMinor = liabilitiesAccountsBase + debtLiabilitiesBase;
  const netWorthMinor = assetsMinor - liabilitiesMinor;

  // Filtered income/expense strictly excluding transfers, opening balances, and debt principal
  const filteredTxs = filterTransactions(state.transactions, filter, referenceDate);
  let incomeMinor = 0;
  let expenseMinor = 0;
  const categoryTotals: Record<string, number> = {};

  for (const tx of filteredTxs) {
    // Transfers NEVER count as income or expense!
    if (
      tx.type === 'transfer_in' ||
      tx.type === 'transfer_out' ||
      tx.type === 'opening_balance' ||
      tx.type === 'debt_payment' ||
      tx.type === 'debt_disbursement'
    ) {
      continue;
    }
    const baseVal = convertToBase(tx.amountMinor, tx.currency, base, tx.effectiveDate, rates, currencies);
    if (baseVal === null) {
      missingSet.add(tx.currency);
      continue;
    }
    if (tx.type === 'income') {
      incomeMinor += baseVal;
    } else if (tx.type === 'expense' || tx.type === 'fee') {
      expenseMinor += baseVal;
      categoryTotals[tx.categoryId] = (categoryTotals[tx.categoryId] ?? 0) + baseVal;
    }
  }

  const balanceMinor = incomeMinor - expenseMinor;
  const savingsRatePct =
    incomeMinor > 0 ? Math.round(((incomeMinor - expenseMinor) / incomeMinor) * 1000) / 10 : 0;

  const totalCurrencyValue = Object.values(currencyTotals).reduce((a, b) => a + b, 0);
  const currencyDistribution = Object.entries(currencyTotals)
    .map(([currency, valueMinor]) => ({
      currency,
      valueMinor,
      pct: totalCurrencyValue > 0 ? Math.round((valueMinor / totalCurrencyValue) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.valueMinor - a.valueMinor);

  const catMap = new Map<string, Category>();
  for (const c of state.categories) catMap.set(c.id, c);

  const expenseByCategory = Object.entries(categoryTotals)
    .map(([categoryId, valueMinor]) => {
      const cat = catMap.get(categoryId);
      return {
        categoryId,
        name: cat?.name ?? 'Sin categoría',
        color: cat?.color ?? '#64748b',
        valueMinor,
        pct: expenseMinor > 0 ? Math.round((valueMinor / expenseMinor) * 1000) / 10 : 0,
      };
    })
    .sort((a, b) => b.valueMinor - a.valueMinor);

  return {
    baseCurrency: base,
    netWorthMinor,
    assetsMinor,
    liabilitiesMinor,
    availableLiquidMinor,
    restrictedMinor,
    investedAssetsMinor,
    incomeMinor,
    expenseMinor,
    balanceMinor,
    savingsRatePct,
    missingRateCurrencies: Array.from(missingSet),
    accountBalancesNative,
    accountBalancesBase,
    currencyDistribution,
    expenseByCategory,
    accountBalanceChart: accountBalanceChart.sort((a, b) => b.valueMinor - a.valueMinor),
  };
}

export interface MonthlySeriesPoint {
  monthKey: string;
  label: string;
  incomeMinor: number;
  expenseMinor: number;
  savingsMinor: number;
  savingsRatePct: number;
  netWorthMinor: number;
}

const MONTH_LABELS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export function computeMonthlySeries(
  state: FinanCoreState,
  monthsCount = 6,
  referenceDate = todayISO(),
  accountId = 'all',
  currency = 'all'
): MonthlySeriesPoint[] {
  const base = state.settings.baseCurrency;
  const [ry, rm] = referenceDate.split('-').map(Number);

  const points: MonthlySeriesPoint[] = [];
  for (let i = monthsCount - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(ry, rm - 1 - i, 1));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const key = `${y}-${String(m).padStart(2, '0')}`;
    const monthEnd = `${y}-${String(m).padStart(2, '0')}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;

    let incomeMinor = 0;
    let expenseMinor = 0;

    for (const tx of state.transactions) {
      if (tx.isDeleted || tx.status !== 'confirmed') continue;
      if (!tx.effectiveDate.startsWith(key)) continue;
      if (accountId !== 'all' && tx.accountId !== accountId) continue;
      if (currency !== 'all' && tx.currency !== currency) continue;
      if (tx.type !== 'income' && tx.type !== 'expense' && tx.type !== 'fee') continue;

      const converted = convertToBase(
        tx.amountMinor,
        tx.currency,
        base,
        tx.effectiveDate,
        state.exchangeRates,
        state.currencies
      );
      if (converted === null) continue;
      if (tx.type === 'income') incomeMinor += converted;
      else expenseMinor += converted;
    }

    // Reconstruct net worth at end of month from journal entries posted up to monthEnd
    const entriesUpTo = state.journalEntries.filter((e) => e.entryDate <= monthEnd);
    const balancesAtEnd = rebuildAccountBalances(state.accounts, entriesUpTo);
    let nw = 0;
    for (const acc of state.accounts) {
      if (accountId !== 'all' && acc.id !== accountId) continue;
      if (currency !== 'all' && acc.currency !== currency) continue;
      const bNative = balancesAtEnd[acc.id] ?? 0;
      const bBase = convertToBase(bNative, acc.currency, base, monthEnd, state.exchangeRates, state.currencies);
      if (bBase === null) continue;
      nw += acc.type === 'credit_card' ? -bBase : bBase;
    }

    // Include investments valued at month end when unfiltered by account
    if (accountId === 'all') {
      for (const asset of state.assets) {
        if (currency !== 'all' && asset.currency !== currency) continue;
        if (asset.linkedAccountId) continue;
        const val = asset.valuations
          .filter((v) => v.date <= monthEnd)
          .sort((a, b) => b.date.localeCompare(a.date))[0];
        const price = val ? val.unitPriceMinor : asset.currentPriceMinor;
        const amtNative = multiplyQuantityByMinor(asset.quantity, price);
        const amtBase = convertToBase(amtNative, asset.currency, base, monthEnd, state.exchangeRates, state.currencies);
        if (amtBase !== null) nw += amtBase;
      }
      for (const debt of state.debts) {
        if (debt.startDate > monthEnd) continue;
        if (currency !== 'all' && debt.currency !== currency) continue;
        const paidPrincipal = debt.payments
          .filter((p) => p.date <= monthEnd)
          .reduce((sum, p) => sum + p.principalMinor, 0);
        const rem = Math.max(0, debt.principalMinor - paidPrincipal);
        const remBase = convertToBase(rem, debt.currency, base, monthEnd, state.exchangeRates, state.currencies);
        if (remBase !== null) {
          nw += debt.direction === 'owed_by_me' ? -remBase : remBase;
        }
      }
    }

    const savingsMinor = incomeMinor - expenseMinor;
    points.push({
      monthKey: key,
      label: `${MONTH_LABELS[m - 1]} ${String(y).slice(2)}`,
      incomeMinor,
      expenseMinor,
      savingsMinor,
      savingsRatePct: incomeMinor > 0 ? Math.round((savingsMinor / incomeMinor) * 1000) / 10 : 0,
      netWorthMinor: nw,
    });
  }

  return points;
}

export interface BudgetUsage {
  budget: Budget;
  spentMinor: number;
  remainingMinor: number;
  pct: number;
  status: 'ok' | 'warning' | 'exceeded';
  missingRate: boolean;
}

export function computeBudgetUsage(
  budget: Budget,
  transactions: Transaction[],
  rates: ExchangeRate[],
  currencies: Currency[]
): BudgetUsage {
  let spentMinor = 0;
  let missingRate = false;

  for (const tx of transactions) {
    if (tx.isDeleted || tx.status !== 'confirmed') continue;
    if (tx.type !== 'expense' && tx.type !== 'fee') continue;
    if (tx.effectiveDate < budget.startDate || tx.effectiveDate > budget.endDate) continue;
    if (budget.scope === 'category' && tx.categoryId !== budget.categoryId) continue;
    if (budget.scope === 'account' && tx.accountId !== budget.accountId) continue;

    const val = convertToBase(tx.amountMinor, tx.currency, budget.currency, tx.effectiveDate, rates, currencies);
    if (val === null) {
      missingRate = true;
      continue;
    }
    spentMinor += val;
  }

  const remainingMinor = budget.limitMinor - spentMinor;
  const pct = budget.limitMinor > 0 ? Math.round((spentMinor / budget.limitMinor) * 1000) / 10 : 0;
  const status: BudgetUsage['status'] =
    pct >= 100 ? 'exceeded' : pct >= budget.alertThresholdPct ? 'warning' : 'ok';

  return { budget, spentMinor, remainingMinor, pct, status, missingRate };
}

export function computeInvestmentSummary(
  assets: FinancialAsset[],
  baseCurrency: CurrencyCode,
  rates: ExchangeRate[],
  currencies: Currency[],
  asOfDate = todayISO()
): {
  totalMarketMinor: number;
  totalCostMinor: number;
  unrealizedGainMinor: number;
  unrealizedGainPct: number;
  rows: Array<{
    asset: FinancialAsset;
    marketNativeMinor: number;
    costNativeMinor: number;
    marketBaseMinor: number | null;
    costBaseMinor: number | null;
    gainBaseMinor: number | null;
    gainPct: number;
  }>;
} {
  let totalMarketMinor = 0;
  let totalCostMinor = 0;

  const rows = assets.map((asset) => {
    const marketNativeMinor = multiplyQuantityByMinor(asset.quantity, asset.currentPriceMinor);
    const costNativeMinor = multiplyQuantityByMinor(asset.quantity, asset.avgCostMinor);
    const marketBaseMinor = convertToBase(marketNativeMinor, asset.currency, baseCurrency, asOfDate, rates, currencies);
    const costBaseMinor = convertToBase(costNativeMinor, asset.currency, baseCurrency, asOfDate, rates, currencies);
    const gainBaseMinor =
      marketBaseMinor !== null && costBaseMinor !== null ? marketBaseMinor - costBaseMinor : null;
    const gainPct =
      costNativeMinor > 0 ? Math.round(((marketNativeMinor - costNativeMinor) / costNativeMinor) * 1000) / 10 : 0;

    if (marketBaseMinor !== null) totalMarketMinor += marketBaseMinor;
    if (costBaseMinor !== null) totalCostMinor += costBaseMinor;

    return {
      asset,
      marketNativeMinor,
      costNativeMinor,
      marketBaseMinor,
      costBaseMinor,
      gainBaseMinor,
      gainPct,
    };
  });

  const unrealizedGainMinor = totalMarketMinor - totalCostMinor;
  const unrealizedGainPct =
    totalCostMinor > 0 ? Math.round((unrealizedGainMinor / totalCostMinor) * 1000) / 10 : 0;

  return { totalMarketMinor, totalCostMinor, unrealizedGainMinor, unrealizedGainPct, rows };
}

export function computeDebtSummary(
  debts: Debt[],
  baseCurrency: CurrencyCode,
  rates: ExchangeRate[],
  currencies: Currency[],
  asOfDate = todayISO()
): {
  totalOwedByMeMinor: number;
  totalOwedToMeMinor: number;
  totalInterestPaidMinor: number;
  totalPrincipalPaidMinor: number;
} {
  let totalOwedByMeMinor = 0;
  let totalOwedToMeMinor = 0;
  let totalInterestPaidMinor = 0;
  let totalPrincipalPaidMinor = 0;

  for (const debt of debts) {
    if (debt.status === 'active') {
      const remBase = convertToBase(debt.remainingPrincipalMinor, debt.currency, baseCurrency, asOfDate, rates, currencies);
      if (remBase !== null) {
        if (debt.direction === 'owed_by_me') totalOwedByMeMinor += remBase;
        else totalOwedToMeMinor += remBase;
      }
    }
    for (const p of debt.payments) {
      const intBase = convertToBase(p.interestMinor, p.currency, baseCurrency, p.date, rates, currencies);
      const prinBase = convertToBase(p.principalMinor, p.currency, baseCurrency, p.date, rates, currencies);
      if (intBase !== null) totalInterestPaidMinor += intBase;
      if (prinBase !== null) totalPrincipalPaidMinor += prinBase;
    }
  }

  return { totalOwedByMeMinor, totalOwedToMeMinor, totalInterestPaidMinor, totalPrincipalPaidMinor };
}

export function getAccountById(accounts: Account[], id: string): Account | undefined {
  return accounts.find((a) => a.id === id);
}
