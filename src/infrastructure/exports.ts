import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { FinanCoreState } from '../domain/types';
import { formatMoney, minorToPlainDecimal, getCurrencyDecimals } from '../domain/money';
import { computeDashboardMetrics, computeInvestmentSummary } from '../domain/analytics';
import { reconcileLedger } from '../domain/accounting';

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportTransactionsCSV(state: FinanCoreState): void {
  const accMap = new Map(state.accounts.map((a) => [a.id, a.name]));
  const catMap = new Map(state.categories.map((c) => [c.id, c.name]));

  const headers = [
    'ID',
    'Fecha Efectiva',
    'Tipo',
    'Estado',
    'Cuenta',
    'Categoría',
    'Descripción',
    'Importe Original',
    'Moneda',
    'Tasa Aplicada',
    'Valoración Base',
    'Moneda Valoración',
    'Etiquetas',
    'Asiento Contable',
  ];

  const escapeCsv = (val: string) => `"${String(val).replace(/"/g, '""')}"`;

  const rows = state.transactions
    .filter((t) => !t.isDeleted)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))
    .map((tx) => {
      const dec = getCurrencyDecimals(state.currencies, tx.currency);
      const valDec = getCurrencyDecimals(state.currencies, tx.valuationCurrency);
      return [
        tx.id,
        tx.effectiveDate,
        tx.type,
        tx.status,
        accMap.get(tx.accountId) ?? tx.accountId,
        catMap.get(tx.categoryId) ?? tx.categoryId,
        tx.description,
        minorToPlainDecimal(tx.amountMinor, dec),
        tx.currency,
        tx.appliedRate,
        minorToPlainDecimal(tx.valuationAmountMinor, valDec),
        tx.valuationCurrency,
        tx.tags.join('; '),
        tx.journalEntryId,
      ]
        .map(escapeCsv)
        .join(',');
    });

  // UTF-8 BOM for proper Excel accent rendering
  const csv = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `FinanCore_Movimientos_${new Date().toISOString().slice(0, 10)}.csv`);
}

export function exportFullJSON(data: unknown, filename: string): void {
  const json = JSON.stringify(data, null, 2);
  downloadBlob(new Blob([json], { type: 'application/json;charset=utf-8;' }), filename);
}

export function exportWorkbookXLSX(state: FinanCoreState): void {
  const wb = XLSX.utils.book_new();
  const accMap = new Map(state.accounts.map((a) => [a.id, a.name]));
  const catMap = new Map(state.categories.map((c) => [c.id, c.name]));
  const metrics = computeDashboardMetrics(state, {
    period: 'all',
    accountId: 'all',
    currency: 'all',
    categoryId: 'all',
  });

  // Sheet 1: Balance Patrimonial
  const accountsSheet = state.accounts.map((a) => {
    const dec = getCurrencyDecimals(state.currencies, a.currency);
    const native = metrics.accountBalancesNative[a.id] ?? 0;
    const base = metrics.accountBalancesBase[a.id];
    return {
      Cuenta: a.name,
      Tipo: a.type,
      Institución: a.institution,
      Moneda: a.currency,
      'Saldo Contable': Number(minorToPlainDecimal(native, dec)),
      [`Equivalente (${state.settings.baseCurrency})`]:
        base !== null && base !== undefined
          ? Number(minorToPlainDecimal(base, getCurrencyDecimals(state.currencies, state.settings.baseCurrency)))
          : 'Sin tasa',
      Estado: a.isArchived ? 'Archivada' : 'Activa',
    };
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(accountsSheet), 'Cuentas');

  // Sheet 2: Movimientos
  const txSheet = state.transactions
    .filter((t) => !t.isDeleted)
    .map((tx) => ({
      Fecha: tx.effectiveDate,
      Tipo: tx.type,
      Estado: tx.status,
      Cuenta: accMap.get(tx.accountId) ?? tx.accountId,
      Categoría: catMap.get(tx.categoryId) ?? tx.categoryId,
      Descripción: tx.description,
      Importe: Number(minorToPlainDecimal(tx.amountMinor, getCurrencyDecimals(state.currencies, tx.currency))),
      Moneda: tx.currency,
      Tasa: tx.appliedRate,
      'Valoración': Number(minorToPlainDecimal(tx.valuationAmountMinor, getCurrencyDecimals(state.currencies, tx.valuationCurrency))),
      'Moneda Base': tx.valuationCurrency,
      Asiento: tx.journalEntryId,
    }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txSheet), 'Movimientos');

  // Sheet 3: Libro Diario (Doble Entrada)
  const journalRows = state.journalEntries.flatMap((entry) =>
    entry.lines.map((line) => ({
      Asiento: entry.id.slice(0, 8),
      Fecha: entry.entryDate,
      Descripción: entry.description,
      Estado: entry.status,
      Cuenta_Contable: line.chartCode,
      Lado: line.side === 'debit' ? 'Debe' : 'Haber',
      Importe_Original: Number(minorToPlainDecimal(line.originalAmountMinor, getCurrencyDecimals(state.currencies, line.originalCurrency))),
      Moneda_Original: line.originalCurrency,
      Valoración: Number(minorToPlainDecimal(line.valuationAmountMinor, getCurrencyDecimals(state.currencies, line.valuationCurrency))),
      Moneda_Valoración: line.valuationCurrency,
      Tasa: line.exchangeRate,
    }))
  );
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(journalRows), 'Libro Diario');

  // Sheet 4: Inversiones
  const inv = computeInvestmentSummary(state.assets, state.settings.baseCurrency, state.exchangeRates, state.currencies);
  const invSheet = inv.rows.map((r) => ({
    Símbolo: r.asset.symbol,
    Activo: r.asset.name,
    Clase: r.asset.assetClass,
    Cantidad: Number(r.asset.quantity),
    Moneda: r.asset.currency,
    'Valor Mercado': Number(minorToPlainDecimal(r.marketNativeMinor, getCurrencyDecimals(state.currencies, r.asset.currency))),
    'Coste Base': Number(minorToPlainDecimal(r.costNativeMinor, getCurrencyDecimals(state.currencies, r.asset.currency))),
    'Ganancia %': r.gainPct,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(invSheet), 'Inversiones');

  XLSX.writeFile(wb, `FinanCore_Reporte_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportFinancialReportPDF(state: FinanCoreState): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const base = state.settings.baseCurrency;
  const locale = state.settings.numberFormat;
  const metrics = computeDashboardMetrics(state, {
    period: 'current_month',
    accountId: 'all',
    currency: 'all',
    categoryId: 'all',
  });
  const recon = reconcileLedger(state.journalEntries);

  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text('FinanCore — Informe Patrimonial y Contable', 14, 20);

  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Generado: ${new Date().toISOString().slice(0, 10)}   ·   Moneda base: ${base}   ·   Asientos cuadrados: ${recon.balancedEntries}/${recon.totalEntries}`,
    14,
    27
  );

  // KPI summary table
  autoTable(doc, {
    startY: 33,
    head: [['Indicador Patrimonial', `Importe (${base})`]],
    body: [
      ['Patrimonio neto', formatMoney(metrics.netWorthMinor, base, state.currencies, locale, { showCode: true })],
      ['Activos financieros totales', formatMoney(metrics.assetsMinor, base, state.currencies, locale, { showCode: true })],
      ['Pasivos totales', formatMoney(metrics.liabilitiesMinor, base, state.currencies, locale, { showCode: true })],
      ['Dinero líquido disponible', formatMoney(metrics.availableLiquidMinor, base, state.currencies, locale, { showCode: true })],
      ['Ingresos del mes', formatMoney(metrics.incomeMinor, base, state.currencies, locale, { showCode: true })],
      ['Gastos del mes', formatMoney(metrics.expenseMinor, base, state.currencies, locale, { showCode: true })],
      ['Balance mensual', formatMoney(metrics.balanceMinor, base, state.currencies, locale, { showCode: true })],
      ['Tasa de ahorro mensual', `${metrics.savingsRatePct}%`],
    ],
    theme: 'striped',
    headStyles: { fillColor: [19, 31, 48] },
  });

  const accRows = state.accounts
    .filter((a) => !a.isArchived)
    .map((a) => {
      const native = metrics.accountBalancesNative[a.id] ?? 0;
      const baseBal = metrics.accountBalancesBase[a.id];
      return [
        a.name,
        a.currency,
        formatMoney(native, a.currency, state.currencies, locale),
        baseBal !== null && baseBal !== undefined
          ? formatMoney(baseBal, base, state.currencies, locale)
          : 'Sin tasa',
      ];
    });

  autoTable(doc, {
    startY: (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY
      ? (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10
      : 105,
    head: [['Cuenta', 'Moneda', 'Saldo Original', `Equivalente ${base}`]],
    body: accRows,
    theme: 'grid',
    headStyles: { fillColor: [19, 31, 48] },
  });

  const accMap = new Map(state.accounts.map((a) => [a.id, a.name]));
  const recentRows = state.transactions
    .filter((t) => !t.isDeleted && t.status === 'confirmed')
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))
    .slice(0, 25)
    .map((tx) => [
      tx.effectiveDate,
      accMap.get(tx.accountId) ?? '',
      tx.description.slice(0, 34),
      formatMoney(tx.amountMinor, tx.currency, state.currencies, locale, { showCode: true }),
    ]);

  autoTable(doc, {
    startY: (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY
      ? (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10
      : 165,
    head: [['Fecha', 'Cuenta', 'Descripción', 'Importe']],
    body: recentRows,
    theme: 'striped',
    headStyles: { fillColor: [19, 31, 48] },
    styles: { fontSize: 8 },
  });

  doc.save(`FinanCore_Informe_${new Date().toISOString().slice(0, 10)}.pdf`);
}
