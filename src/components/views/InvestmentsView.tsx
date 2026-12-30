import React, { useMemo, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { useFinance } from '../../application/FinanceContext';
import { computeInvestmentSummary } from '../../domain/analytics';
import { formatMoney, getCurrencyDecimals, parseAmountToMinor, todayISO } from '../../domain/money';
import type { AssetClass, FinancialAsset } from '../../domain/types';
import { Modal } from '../ui/Modal';

const CLASS_LABELS: Record<AssetClass, string> = {
  cash: 'Efectivo',
  bank_deposit: 'Depósito bancario',
  savings_account: 'Ahorro',
  stock: 'Acción',
  fund: 'Fondo',
  etf: 'ETF',
  crypto: 'Criptomoneda',
  bond: 'Bono / Renta fija',
  other_financial: 'Otro activo financiero',
};

export const InvestmentsView: React.FC = () => {
  const { state, addAsset, updateAssetValuation, notify } = useFinance();
  const [newOpen, setNewOpen] = useState(false);
  const [valAsset, setValAsset] = useState<FinancialAsset | null>(null);

  const [symbol, setSymbol] = useState('');
  const [name, setName] = useState('');
  const [assetClass, setAssetClass] = useState<AssetClass>('etf');
  const [liquidity, setLiquidity] = useState<FinancialAsset['liquidity']>('invested');
  const [currency, setCurrency] = useState(state.settings.baseCurrency);
  const [quantity, setQuantity] = useState('');
  const [avgCost, setAvgCost] = useState('');
  const [currentPrice, setCurrentPrice] = useState('');

  const [newPrice, setNewPrice] = useState('');
  const [valDate, setValDate] = useState(todayISO());

  const base = state.settings.baseCurrency;
  const locale = state.settings.numberFormat;

  const summary = useMemo(
    () => computeInvestmentSummary(state.assets, base, state.exchangeRates, state.currencies),
    [state.assets, base, state.exchangeRates, state.currencies]
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const dec = getCurrencyDecimals(state.currencies, currency);
      addAsset({
        symbol: symbol.trim().toUpperCase(),
        name: name.trim(),
        assetClass,
        liquidity,
        currency,
        quantity: quantity.trim().replace(',', '.'),
        avgCostMinor: parseAmountToMinor(avgCost, dec),
        currentPriceMinor: parseAmountToMinor(currentPrice, dec),
        notes: '',
      });
      setNewOpen(false);
      setSymbol('');
      setName('');
      setQuantity('');
      setAvgCost('');
      setCurrentPrice('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Verifique los datos.', 'error');
    }
  };

  const handleUpdateVal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valAsset) return;
    try {
      const dec = getCurrencyDecimals(state.currencies, valAsset.currency);
      updateAssetValuation(valAsset.id, parseAmountToMinor(newPrice, dec), valDate, 'Actualización manual');
      setValAsset(null);
      setNewPrice('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Precio inválido.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--text-muted)]">
          Alcance patrimonial estrictamente financiero (sin inmuebles, vehículos ni bienes materiales) · Registro manual sin conexión a brokers.
        </p>
        <button
          type="button"
          onClick={() => setNewOpen(true)}
          className="h-9 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold hover:opacity-90"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nueva posición</span>
        </button>
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="surface-card rounded-xl p-5">
          <span className="text-xs text-[var(--text-muted)]">Valor de mercado ({base})</span>
          <p className="mt-1 text-2xl font-bold num text-[var(--text-primary)]">
            {formatMoney(summary.totalMarketMinor, base, state.currencies, locale)}
          </p>
        </div>
        <div className="surface-card rounded-xl p-5">
          <span className="text-xs text-[var(--text-muted)]">Coste de adquisición ({base})</span>
          <p className="mt-1 text-2xl font-semibold num text-[var(--text-secondary)]">
            {formatMoney(summary.totalCostMinor, base, state.currencies, locale)}
          </p>
        </div>
        <div className="surface-card rounded-xl p-5">
          <span className="text-xs text-[var(--text-muted)]">Plusvalía / Minusvalía latente</span>
          <p
            className={`mt-1 text-2xl font-semibold num ${
              summary.unrealizedGainMinor >= 0 ? 'text-[var(--color-income)]' : 'text-[var(--color-expense)]'
            }`}
          >
            {formatMoney(summary.unrealizedGainMinor, base, state.currencies, locale, { showSign: true })}{' '}
            <span className="text-sm font-medium">({summary.unrealizedGainPct}%)</span>
          </p>
        </div>
      </section>

      <div className="surface-card rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-muted)]">
                <th className="py-3 px-4">Activo</th>
                <th className="py-3 px-4">Clase</th>
                <th className="py-3 px-4 text-right">Cantidad</th>
                <th className="py-3 px-4 text-right hidden md:table-cell">Coste medio</th>
                <th className="py-3 px-4 text-right">Precio actual</th>
                <th className="py-3 px-4 text-right">Valor mercado</th>
                <th className="py-3 px-4 text-right">Rendimiento</th>
                <th className="py-3 px-4 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
              {summary.rows.map((r) => (
                <tr key={r.asset.id} className="hover:bg-[var(--bg-hover)]/50">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-[var(--text-primary)]">{r.asset.symbol}</p>
                    <p className="text-xs text-[var(--text-muted)] truncate max-w-[180px]">{r.asset.name}</p>
                  </td>
                  <td className="py-3 px-4 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                    {CLASS_LABELS[r.asset.assetClass]} · {r.asset.currency}
                  </td>
                  <td className="py-3 px-4 text-right num text-[var(--text-primary)]">
                    {r.asset.quantity}
                  </td>
                  <td className="py-3 px-4 text-right num text-xs text-[var(--text-secondary)] hidden md:table-cell">
                    {formatMoney(r.asset.avgCostMinor, r.asset.currency, state.currencies, locale)}
                  </td>
                  <td className="py-3 px-4 text-right num text-xs text-[var(--text-primary)]">
                    {formatMoney(r.asset.currentPriceMinor, r.asset.currency, state.currencies, locale)}
                  </td>
                  <td className="py-3 px-4 text-right num font-semibold text-[var(--text-primary)] whitespace-nowrap">
                    {formatMoney(r.marketNativeMinor, r.asset.currency, state.currencies, locale, { showCode: true })}
                  </td>
                  <td
                    className={`py-3 px-4 text-right num font-medium whitespace-nowrap ${
                      r.gainPct >= 0 ? 'text-[var(--color-income)]' : 'text-[var(--color-expense)]'
                    }`}
                  >
                    {r.gainPct >= 0 ? '+' : ''}
                    {r.gainPct}%
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setValAsset(r.asset);
                        setValDate(todayISO());
                      }}
                      className="inline-flex items-center gap-1 text-xs text-[var(--accent-primary)] hover:underline"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Valorar</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Nueva posición financiera">
        <form onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="in-sym" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Símbolo</label>
              <input id="in-sym" required value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="VOO" className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
            <div className="col-span-2">
              <label htmlFor="in-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Nombre del activo</label>
              <input id="in-name" required value={name} onChange={(e) => setName(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="in-cls" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Clase</label>
              <select id="in-cls" value={assetClass} onChange={(e) => setAssetClass(e.target.value as AssetClass)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]">
                {Object.entries(CLASS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="in-liq" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Liquidez</label>
              <select id="in-liq" value={liquidity} onChange={(e) => setLiquidity(e.target.value as FinancialAsset['liquidity'])} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]">
                <option value="invested">Inversión</option>
                <option value="restricted">Restringido</option>
                <option value="liquid">Líquido</option>
              </select>
            </div>
            <div>
              <label htmlFor="in-cur" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Moneda</label>
              <select id="in-cur" value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]">
                {state.currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="in-qty" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Cantidad</label>
              <input id="in-qty" required value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="10" className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
            <div>
              <label htmlFor="in-cost" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Coste unit.</label>
              <input id="in-cost" required value={avgCost} onChange={(e) => setAvgCost(e.target.value)} placeholder="100.00" className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
            <div>
              <label htmlFor="in-price" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Precio actual</label>
              <input id="in-price" required value={currentPrice} onChange={(e) => setCurrentPrice(e.target.value)} placeholder="105.00" className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setNewOpen(false)} className="h-9 px-4 text-xs text-[var(--text-secondary)]">Cancelar</button>
            <button type="submit" className="h-9 px-4 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold">Guardar posición</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(valAsset)} onClose={() => setValAsset(null)} title={`Valorar ${valAsset?.symbol ?? ''}`} subtitle="Se conserva el historial de valoraciones manuales.">
        <form onSubmit={handleUpdateVal} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="va-price" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Nuevo precio ({valAsset?.currency})</label>
              <input id="va-price" required autoFocus value={newPrice} onChange={(e) => setNewPrice(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
            <div>
              <label htmlFor="va-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Fecha</label>
              <input id="va-date" type="date" value={valDate} onChange={(e) => setValDate(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm num text-[var(--text-primary)]" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setValAsset(null)} className="h-9 px-4 text-xs text-[var(--text-secondary)]">Cancelar</button>
            <button type="submit" className="h-9 px-4 rounded-lg bg-[var(--accent-primary)] text-[#071019] text-xs font-semibold">Registrar precio</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
