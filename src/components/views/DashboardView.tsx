import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, AlertTriangle } from 'lucide-react';
import { useFinance } from '../../application/FinanceContext';
import {
  computeDashboardMetrics,
  computeMonthlySeries,
  type DashboardFilter,
} from '../../domain/analytics';
import { formatMoney, getCurrencyDecimals } from '../../domain/money';

const CURRENCY_COLORS = ['#29B6F6', '#22C993', '#F5B942', '#A78BFA', '#F06B75', '#94A3B8'];

export const DashboardView: React.FC = () => {
  const {
    state,
    dashboardFilter,
    setDashboardFilter,
    setQuickAddMode,
    setActiveView,
  } = useFinance();

  const base = state.settings.baseCurrency;
  const locale = state.settings.numberFormat;
  const dec = getCurrencyDecimals(state.currencies, base);

  const metrics = useMemo(
    () => computeDashboardMetrics(state, dashboardFilter),
    [state, dashboardFilter]
  );

  const monthlySeries = useMemo(
    () =>
      computeMonthlySeries(
        state,
        dashboardFilter.period === 'last_3_months' ? 3 : dashboardFilter.period === 'current_year' ? 12 : 6,
        undefined,
        dashboardFilter.accountId,
        dashboardFilter.currency
      ),
    [state, dashboardFilter.period, dashboardFilter.accountId, dashboardFilter.currency]
  );

  const fmt = (minor: number, showSign = false) =>
    formatMoney(minor, base, state.currencies, locale, { showSign });

  const toMajor = (minor: number) => Number((minor / 10 ** dec).toFixed(dec));

  const chartCashflow = monthlySeries.map((m) => ({
    label: m.label,
    Ingresos: toMajor(m.incomeMinor),
    Gastos: toMajor(m.expenseMinor),
    Patrimonio: toMajor(m.netWorthMinor),
    Ahorro: m.savingsRatePct,
  }));

  const chartCategories = metrics.expenseByCategory.map((c) => ({
    name: c.name,
    value: toMajor(c.valueMinor),
    color: c.color,
    pct: c.pct,
    raw: c.valueMinor,
  }));

  const chartAccounts = metrics.accountBalanceChart.map((a) => ({
    name: a.name.length > 18 ? a.name.slice(0, 17) + '…' : a.name,
    fullName: a.name,
    Saldo: toMajor(a.valueMinor),
    isLiability: a.isLiability,
  }));

  const chartCurrencies = metrics.currencyDistribution.map((c, idx) => ({
    name: c.currency,
    value: toMajor(c.valueMinor),
    pct: c.pct,
    raw: c.valueMinor,
    color: CURRENCY_COLORS[idx % CURRENCY_COLORS.length],
  }));

  const recentTxs = useMemo(() => {
    return state.transactions
      .filter((t) => !t.isDeleted && t.status === 'confirmed')
      .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate) || b.recordedAt.localeCompare(a.recordedAt))
      .slice(0, 6);
  }, [state.transactions]);

  const accMap = useMemo(() => new Map(state.accounts.map((a) => [a.id, a])), [state.accounts]);
  const catMap = useMemo(() => new Map(state.categories.map((c) => [c.id, c])), [state.categories]);

  const tooltipStyle = {
    backgroundColor: 'var(--bg-elevated)',
    border: '1px solid var(--border-strong)',
    borderRadius: '8px',
    color: 'var(--text-primary)',
    fontSize: '12px',
  };

  const axisTick = { fill: 'var(--text-muted)', fontSize: 11 };

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-x-auto max-w-full">
            {(
              [
                ['current_month', 'Mes'],
                ['last_3_months', '3M'],
                ['last_6_months', '6M'],
                ['current_year', 'Año'],
                ['all', 'Todo'],
              ] as Array<[DashboardFilter['period'], string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setDashboardFilter((f) => ({ ...f, period: val }))}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  dashboardFilter.period === val
                    ? 'bg-[var(--bg-elevated)] text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filtrar por cuenta"
            value={dashboardFilter.accountId}
            onChange={(e) => setDashboardFilter((f) => ({ ...f, accountId: e.target.value }))}
            className="h-9 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="all">Todas las cuentas</option>
            {state.accounts
              .filter((a) => !a.isArchived)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>

          <select
            aria-label="Filtrar por moneda"
            value={dashboardFilter.currency}
            onChange={(e) => setDashboardFilter((f) => ({ ...f, currency: e.target.value }))}
            className="h-9 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="all">Todas las monedas</option>
            {state.currencies.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por categoría"
            value={dashboardFilter.categoryId}
            onChange={(e) => setDashboardFilter((f) => ({ ...f, categoryId: e.target.value }))}
            className="h-9 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="all">Todas las categorías</option>
            {state.categories
              .filter((c) => c.kind === 'income' || c.kind === 'expense')
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setQuickAddMode('income')}
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--color-income)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
          >
            <ArrowDownLeft className="w-3.5 h-3.5" />
            <span>Ingreso</span>
          </button>
          <button
            type="button"
            onClick={() => setQuickAddMode('transfer')}
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>Transferir</span>
          </button>
        </div>
      </div>

      {metrics.missingRateCurrencies.length > 0 && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-[var(--color-warning-soft)] border border-[var(--color-warning)]/40 text-xs text-[var(--text-primary)]">
          <AlertTriangle className="w-4 h-4 text-[var(--color-warning)] shrink-0" />
          <span>
            Valoración parcial: faltan tasas históricas para{' '}
            <strong>{metrics.missingRateCurrencies.join(', ')}</strong> → {base}. No se inventan cotizaciones.
          </span>
        </div>
      )}

      {/* Primary KPI Grid — Net Worth anchor + 3 key metrics */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="surface-card rounded-xl p-5 flex flex-col justify-between gap-2">
          <span className="text-xs font-medium text-[var(--text-muted)]">
            Patrimonio neto · {base}
          </span>
          <p className="text-2xl lg:text-[26px] font-bold num text-[var(--text-primary)] tracking-tight">
            {fmt(metrics.netWorthMinor)}
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            Activos menos pasivos financieros
          </p>
        </div>

        <div className="surface-card rounded-xl p-5 flex flex-col justify-between gap-2">
          <span className="text-xs font-medium text-[var(--text-muted)]">
            Activos financieros
          </span>
          <p className="text-2xl font-semibold num text-[var(--text-primary)]">
            {fmt(metrics.assetsMinor)}
          </p>
          <p className="text-xs text-[var(--text-secondary)] truncate" title={`Líquido ${fmt(metrics.availableLiquidMinor)} · Inversión ${fmt(metrics.investedAssetsMinor)}`}>
            Líq. {fmt(metrics.availableLiquidMinor)} · Inv. {fmt(metrics.investedAssetsMinor)}
          </p>
        </div>

        <div className="surface-card rounded-xl p-5 flex flex-col justify-between gap-2">
          <span className="text-xs font-medium text-[var(--text-muted)]">
            Pasivos y deudas
          </span>
          <p className="text-2xl font-semibold num text-[var(--color-expense)]">
            {fmt(metrics.liabilitiesMinor)}
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            Tarjetas y capital pendiente por pagar
          </p>
        </div>

        <div className="surface-card rounded-xl p-5 flex flex-col justify-between gap-2">
          <span className="text-xs font-medium text-[var(--text-muted)]">
            Dinero disponible
          </span>
          <p className="text-2xl font-semibold num text-[var(--accent-primary)]">
            {fmt(metrics.availableLiquidMinor)}
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            Restringido: {fmt(metrics.restrictedMinor)}
          </p>
        </div>
      </section>

      {/* Secondary Cashflow KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card rounded-xl px-5 py-4">
          <span className="text-xs text-[var(--text-muted)]">Ingresos del período</span>
          <p className="mt-1 text-lg font-semibold num text-[var(--color-income)]">
            {fmt(metrics.incomeMinor)}
          </p>
        </div>
        <div className="surface-card rounded-xl px-5 py-4">
          <span className="text-xs text-[var(--text-muted)]">Gastos del período</span>
          <p className="mt-1 text-lg font-semibold num text-[var(--color-expense)]">
            {fmt(metrics.expenseMinor)}
          </p>
        </div>
        <div className="surface-card rounded-xl px-5 py-4">
          <span className="text-xs text-[var(--text-muted)]">Balance neto</span>
          <p
            className={`mt-1 text-lg font-semibold num ${
              metrics.balanceMinor >= 0 ? 'text-[var(--color-income)]' : 'text-[var(--color-expense)]'
            }`}
          >
            {fmt(metrics.balanceMinor, true)}
          </p>
        </div>
        <div className="surface-card rounded-xl px-5 py-4">
          <span className="text-xs text-[var(--text-muted)]">Porcentaje de ahorro</span>
          <p className="mt-1 text-lg font-semibold num text-[var(--text-primary)]">
            {metrics.savingsRatePct.toFixed(1)}%
          </p>
        </div>
      </section>

      {/* Primary Charts Row */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="surface-card rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Ingresos frente a gastos
            </h2>
            <span className="text-xs text-[var(--text-muted)]">Sin transferencias propias · {base}</span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartCashflow} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} />
                <YAxis
                  tick={axisTick}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                  tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : String(v))}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="Ingresos" fill="var(--color-income)" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="Gastos" fill="var(--color-expense)" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-card rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Evolución patrimonial
            </h2>
            <span className="text-xs text-[var(--text-muted)]">Reconstruido desde libro · {base}</span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartCashflow} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#29B6F6" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#29B6F6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} />
                <YAxis
                  tick={axisTick}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                  tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : String(v))}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Area
                  type="monotone"
                  dataKey="Patrimonio"
                  stroke="#29B6F6"
                  strokeWidth={2}
                  fill="url(#nwGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Secondary Charts Row */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* Gastos por categoría */}
        <div className="surface-card rounded-xl p-5">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
            Gastos por categoría
          </h2>
          {chartCategories.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-14 text-center">
              Sin gastos registrados en el filtro actual.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={chartCategories}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={2}
                    >
                      {chartCategories.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {chartCategories.slice(0, 6).map((c) => (
                  <div key={c.name} className="flex items-center justify-between text-xs gap-2">
                    <span className="truncate text-[var(--text-secondary)]">
                      {c.name}
                    </span>
                    <span className="num text-[var(--text-primary)] shrink-0">
                      {fmt(c.raw)} · {c.pct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Distribución monetaria */}
        <div className="surface-card rounded-xl p-5">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
            Distribución por moneda
          </h2>
          {chartCurrencies.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-14 text-center">
              Sin activos monetarios para mostrar.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={chartCurrencies}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={2}
                    >
                      {chartCurrencies.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5">
                {chartCurrencies.map((c) => (
                  <div key={c.name} className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-[var(--text-primary)]">{c.name}</span>
                    <span className="num text-[var(--text-secondary)]">
                      {fmt(c.raw)} · {c.pct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Evolución del ahorro */}
        <div className="surface-card rounded-xl p-5 md:col-span-2 xl:col-span-1">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
            Evolución del ahorro (%)
          </h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartCashflow} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} />
                <YAxis tick={axisTick} axisLine={false} tickLine={false} unit="%" />
                <Tooltip contentStyle={tooltipStyle} />
                <Line
                  type="monotone"
                  dataKey="Ahorro"
                  stroke="var(--color-income)"
                  strokeWidth={2}
                  dot={{ r: 3, fill: 'var(--color-income)' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Bottom Split: Saldos por cuenta + Últimos movimientos */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="surface-card rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Saldos por cuenta ({base})
            </h2>
            <button
              type="button"
              onClick={() => setActiveView('accounts')}
              className="text-xs text-[var(--accent-primary)] hover:underline"
            >
              Ver cuentas
            </button>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartAccounts}
                layout="vertical"
                margin={{ top: 0, right: 16, left: 4, bottom: 0 }}
              >
                <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" horizontal={false} />
                <XAxis
                  type="number"
                  tick={axisTick}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v))}
                />
                <YAxis type="category" dataKey="name" tick={axisTick} axisLine={false} tickLine={false} width={142} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="Saldo" radius={[0, 4, 4, 0]} maxBarSize={22}>
                  {chartAccounts.map((a) => (
                    <Cell
                      key={a.fullName}
                      fill={a.Saldo < 0 ? 'var(--color-expense)' : 'var(--accent-primary)'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-card rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Actividad reciente
            </h2>
            <button
              type="button"
              onClick={() => setActiveView('transactions')}
              className="text-xs text-[var(--accent-primary)] hover:underline"
            >
              Ver libro completo
            </button>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {recentTxs.map((tx) => {
              const acc = accMap.get(tx.accountId);
              const cat = catMap.get(tx.categoryId);
              const isPos = tx.type === 'income' || tx.type === 'transfer_in';
              const isNeutral = tx.type === 'opening_balance' || tx.type === 'transfer_in' || tx.type === 'transfer_out';
              return (
                <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                      {tx.description}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {tx.effectiveDate} · {acc?.name ?? '—'} · {cat?.name ?? '—'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`text-sm font-semibold num inline-flex items-center gap-1 ${
                        isNeutral
                          ? 'text-[var(--text-secondary)]'
                          : isPos
                            ? 'text-[var(--color-income)]'
                            : 'text-[var(--color-expense)]'
                      }`}
                    >
                      {!isNeutral && (isPos ? <ArrowDownLeft className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />)}
                      {formatMoney(tx.amountMinor, tx.currency, state.currencies, locale, { showCode: false })}
                    </span>
                    <p className="text-[11px] text-[var(--text-muted)] num">{tx.currency}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
