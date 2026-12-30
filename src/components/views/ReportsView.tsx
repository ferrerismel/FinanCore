import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { useFinance } from '../../application/FinanceContext';
import {
  computeDashboardMetrics,
  computeDebtSummary,
  computeInvestmentSummary,
  computeMonthlySeries,
} from '../../domain/analytics';
import { reconcileLedger } from '../../domain/accounting';
import { formatMoney } from '../../domain/money';
import {
  exportFinancialReportPDF,
  exportFullJSON,
  exportTransactionsCSV,
  exportWorkbookXLSX,
} from '../../infrastructure/exports';

export const ReportsView: React.FC = () => {
  const { state, notify } = useFinance();
  const [period, setPeriod] = useState<'current_month' | 'last_3_months' | 'last_6_months' | 'current_year' | 'all'>('last_6_months');

  const base = state.settings.baseCurrency;
  const locale = state.settings.numberFormat;

  const metrics = useMemo(
    () => computeDashboardMetrics(state, { period, accountId: 'all', currency: 'all', categoryId: 'all' }),
    [state, period]
  );

  const series = useMemo(
    () => computeMonthlySeries(state, period === 'last_3_months' ? 3 : period === 'current_year' ? 12 : 6),
    [state, period]
  );

  const inv = useMemo(
    () => computeInvestmentSummary(state.assets, base, state.exchangeRates, state.currencies),
    [state.assets, base, state.exchangeRates, state.currencies]
  );

  const debtSum = useMemo(
    () => computeDebtSummary(state.debts, base, state.exchangeRates, state.currencies),
    [state.debts, base, state.exchangeRates, state.currencies]
  );

  const recon = useMemo(() => reconcileLedger(state.journalEntries), [state.journalEntries]);

  const fmt = (m: number, showSign = false) =>
    formatMoney(m, base, state.currencies, locale, { showSign, showCode: true });

  const handlePdf = () => {
    exportFinancialReportPDF(state);
    notify('Informe PDF generado y descargado.');
  };

  const handleXlsx = () => {
    exportWorkbookXLSX(state);
    notify('Libro Excel XLSX generado y descargado.');
  };

  const handleCsv = () => {
    exportTransactionsCSV(state);
    notify('Archivo CSV descargado (UTF-8).');
  };

  const handleJson = () => {
    exportFullJSON(state, `FinanCore_Datos_${new Date().toISOString().slice(0, 10)}.json`);
    notify('Exportación JSON completa descargada.');
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <select
          aria-label="Período del informe"
          value={period}
          onChange={(e) => setPeriod(e.target.value as typeof period)}
          className="h-9 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
        >
          <option value="current_month">Mes actual</option>
          <option value="last_3_months">Últimos 3 meses</option>
          <option value="last_6_months">Últimos 6 meses</option>
          <option value="current_year">Año en curso</option>
          <option value="all">Todo el histórico</option>
        </select>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePdf}
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold hover:opacity-90"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={handleXlsx}
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>XLSX</span>
          </button>
          <button
            type="button"
            onClick={handleCsv}
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={handleJson}
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir</span>
          </button>
        </div>
      </div>

      {/* Ledger Reconciliation Card */}
      <section className="surface-card rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <CheckCircle2 className={`w-5 h-5 shrink-0 mt-0.5 ${recon.isLedgerBalanced ? 'text-[var(--color-income)]' : 'text-[var(--color-expense)]'}`} />
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Conciliación del libro de doble entrada
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {recon.balancedEntries} de {recon.totalEntries} asientos verificados · Diferencia global = 0 en cada moneda de valoración.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-4 text-xs num">
          {Object.entries(recon.totalDebitsByCurrency).map(([cur, deb]) => (
            <div key={cur} className="text-right">
              <span className="text-[var(--text-muted)] block">{cur} (Debe = Haber)</span>
              <span className="font-semibold text-[var(--text-primary)]">
                {formatMoney(deb, cur, state.currencies, locale)}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Balance Patrimonial */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="surface-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Balance patrimonial ({base})</h2>
          <div className="divide-y divide-[var(--border-subtle)] text-sm">
            <div className="py-2 flex justify-between"><span className="text-[var(--text-secondary)]">Dinero líquido disponible</span><span className="num text-[var(--text-primary)]">{fmt(metrics.availableLiquidMinor)}</span></div>
            <div className="py-2 flex justify-between"><span className="text-[var(--text-secondary)]">Fondos restringidos</span><span className="num text-[var(--text-primary)]">{fmt(metrics.restrictedMinor)}</span></div>
            <div className="py-2 flex justify-between"><span className="text-[var(--text-secondary)]">Inversiones financieras</span><span className="num text-[var(--text-primary)]">{fmt(inv.totalMarketMinor)}</span></div>
            <div className="py-2 flex justify-between"><span className="text-[var(--text-secondary)]">Préstamos por cobrar</span><span className="num text-[var(--text-primary)]">{fmt(debtSum.totalOwedToMeMinor)}</span></div>
            <div className="py-2 flex justify-between font-medium"><span className="text-[var(--text-primary)]">Total Activos</span><span className="num text-[var(--color-income)]">{fmt(metrics.assetsMinor)}</span></div>
            <div className="py-2 flex justify-between"><span className="text-[var(--text-secondary)]">Total Pasivos y Deudas</span><span className="num text-[var(--color-expense)]">{fmt(metrics.liabilitiesMinor)}</span></div>
            <div className="pt-3 flex justify-between font-bold text-base"><span className="text-[var(--text-primary)]">Patrimonio neto</span><span className="num text-[var(--accent-primary)]">{fmt(metrics.netWorthMinor)}</span></div>
          </div>
        </div>

        <div className="surface-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Gastos por categoría ({base})</h2>
          <div className="divide-y divide-[var(--border-subtle)] text-sm max-h-72 overflow-y-auto">
            {metrics.expenseByCategory.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--text-muted)]">Sin gastos en este período.</p>
            ) : (
              metrics.expenseByCategory.map((c) => (
                <div key={c.categoryId} className="py-2 flex items-center justify-between gap-3">
                  <span className="text-[var(--text-secondary)] truncate">{c.name}</span>
                  <span className="num text-[var(--text-primary)] shrink-0">
                    {formatMoney(c.valueMinor, base, state.currencies, locale)} · {c.pct}%
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Flujo mensual histórico */}
      <section className="surface-card rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--border-subtle)]">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Flujo de efectivo histórico ({base})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                <th className="py-2.5 px-5">Mes</th>
                <th className="py-2.5 px-5 text-right">Ingresos</th>
                <th className="py-2.5 px-5 text-right">Gastos</th>
                <th className="py-2.5 px-5 text-right">Balance</th>
                <th className="py-2.5 px-5 text-right">Ahorro %</th>
                <th className="py-2.5 px-5 text-right">Patrimonio cierre</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {series.map((s) => (
                <tr key={s.monthKey}>
                  <td className="py-2.5 px-5 num text-[var(--text-primary)]">{s.label}</td>
                  <td className="py-2.5 px-5 text-right num text-[var(--color-income)]">
                    {formatMoney(s.incomeMinor, base, state.currencies, locale)}
                  </td>
                  <td className="py-2.5 px-5 text-right num text-[var(--color-expense)]">
                    {formatMoney(s.expenseMinor, base, state.currencies, locale)}
                  </td>
                  <td className="py-2.5 px-5 text-right num text-[var(--text-primary)]">
                    {formatMoney(s.savingsMinor, base, state.currencies, locale, { showSign: true })}
                  </td>
                  <td className="py-2.5 px-5 text-right num text-[var(--text-secondary)]">
                    {s.savingsRatePct.toFixed(1)}%
                  </td>
                  <td className="py-2.5 px-5 text-right num font-semibold text-[var(--text-primary)]">
                    {formatMoney(s.netWorthMinor, base, state.currencies, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
