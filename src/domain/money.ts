import type { Currency, CurrencyCode, ExchangeRate } from './types';

const RATE_SCALE = 100_000_000n; // 10^8 exact fixed-point rate scaling

/**
 * Parses a decimal string (e.g. "1234.56", "1234,56", "-42.5") into exact
 * integer minor units without floating-point arithmetic.
 */
export function parseAmountToMinor(input: string | number, decimals = 2): number {
  const raw = typeof input === 'number' ? input.toFixed(decimals) : input.trim();
  if (!raw) return 0;

  // Normalize thousands/decimal separators gracefully
  let cleaned = raw.replace(/\s+/g, '');
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');
  if (hasComma && hasDot) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasComma && !hasDot) {
    const parts = cleaned.split(',');
    if (parts.length === 2 && parts[1].length <= decimals) {
      cleaned = `${parts[0]}.${parts[1]}`;
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  }

  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(cleaned);
  if (!match) {
    throw new Error(`Importe monetario inválido: "${input}"`);
  }

  const sign = match[1] === '-' ? -1n : 1n;
  const intPart = BigInt(match[2]);
  const fracRaw = match[3] ?? '';
  const factor = 10n ** BigInt(decimals);

  if (decimals === 0) {
    const roundUp = fracRaw.length > 0 && Number(fracRaw[0]) >= 5 ? 1n : 0n;
    return Number(sign * (intPart + roundUp));
  }

  const padded = fracRaw.padEnd(decimals + 1, '0');
  let fracVal = BigInt(padded.slice(0, decimals));
  const nextDigit = Number(padded[decimals] ?? '0');
  if (nextDigit >= 5) {
    fracVal += 1n;
  }

  const result = sign * (intPart * factor + fracVal);
  if (result > BigInt(Number.MAX_SAFE_INTEGER) || result < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new Error('Importe fuera del rango entero seguro.');
  }
  return Number(result);
}

/**
 * Parses a positive decimal string rate (e.g. "0.9235") into BigInt numerator scaled by 10^8.
 */
export function parseRateScaled(rate: string): bigint {
  const cleaned = rate.trim().replace(',', '.');
  const match = /^(\d+)(?:\.(\d+))?$/.exec(cleaned);
  if (!match) {
    throw new Error(`Tasa de cambio inválida: "${rate}"`);
  }
  const intPart = BigInt(match[1]);
  const fracStr = (match[2] ?? '').padEnd(8, '0').slice(0, 8);
  const scaled = intPart * RATE_SCALE + BigInt(fracStr);
  if (scaled <= 0n) {
    throw new Error(`La tasa de cambio debe ser mayor que cero: "${rate}"`);
  }
  return scaled;
}

/**
 * Multiplies a quantity decimal string (e.g. "2.5" shares) by unit price minor units.
 */
export function multiplyQuantityByMinor(quantity: string, unitPriceMinor: number): number {
  const cleaned = quantity.trim().replace(',', '.');
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(cleaned);
  if (!match) return 0;
  const sign = match[1] === '-' ? -1n : 1n;
  const intPart = BigInt(match[2]);
  const fracRaw = match[3] ?? '';
  const scale = 10n ** BigInt(fracRaw.length);
  const qtyScaled = intPart * scale + (fracRaw ? BigInt(fracRaw) : 0n);
  const prod = sign * qtyScaled * BigInt(unitPriceMinor);
  const half = scale / 2n;
  const rounded = prod >= 0n ? (prod + half) / scale : (prod - half) / scale;
  return Number(rounded);
}

/**
 * Converts an integer minor amount from one currency to another using an exact decimal rate string.
 * Accounts for differing decimal precision (e.g., USD 2 decimals -> JPY 0 decimals or BTC 8 decimals).
 */
export function convertMinorWithRate(
  amountMinor: number,
  rate: string,
  fromDecimals = 2,
  toDecimals = 2
): number {
  const rateScaled = parseRateScaled(rate);
  const amt = BigInt(amountMinor);
  const sign = amt < 0n ? -1n : 1n;
  const absAmt = amt < 0n ? -amt : amt;

  // Adjust for currency decimal precision differences
  const decimalDiff = toDecimals - fromDecimals;
  const num =
    decimalDiff >= 0
      ? absAmt * rateScaled * 10n ** BigInt(decimalDiff)
      : absAmt * rateScaled;
  const den = decimalDiff >= 0 ? RATE_SCALE : RATE_SCALE * 10n ** BigInt(-decimalDiff);

  // Round half up
  const converted = (num + den / 2n) / den;
  return Number(sign * converted);
}

export interface RateLookupResult {
  rate: string;
  effectiveDate: string;
  source: string;
  isDirect: boolean;
}

/**
 * Formats an exact rational (10^8 / scaledRate) back to a decimal string with 6 fraction digits.
 */
function invertRateToString(rateScaled: bigint): string {
  const scaleOut = 1_000_000n;
  const num = RATE_SCALE * scaleOut;
  const inv = (num + rateScaled / 2n) / rateScaled;
  const intPart = inv / scaleOut;
  const fracPart = (inv % scaleOut).toString().padStart(6, '0').replace(/0+$/, '');
  return fracPart ? `${intPart}.${fracPart}` : `${intPart}`;
}

/**
 * Finds the latest historical exchange rate ON OR BEFORE `asOfDate`.
 * Never uses future rates and never fabricates rates when missing.
 */
export function getHistoricalRate(
  rates: ExchangeRate[],
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  asOfDate: string
): RateLookupResult | null {
  if (fromCurrency === toCurrency) {
    return {
      rate: '1',
      effectiveDate: asOfDate,
      source: 'Paridad',
      isDirect: true,
    };
  }

  const eligibleDirect = rates
    .filter(
      (r) =>
        r.fromCurrency === fromCurrency &&
        r.toCurrency === toCurrency &&
        r.effectiveDate <= asOfDate
    )
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate) || b.updatedAt.localeCompare(a.updatedAt));

  const eligibleInverse = rates
    .filter(
      (r) =>
        r.fromCurrency === toCurrency &&
        r.toCurrency === fromCurrency &&
        r.effectiveDate <= asOfDate
    )
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate) || b.updatedAt.localeCompare(a.updatedAt));

  const bestDirect = eligibleDirect[0];
  const bestInverse = eligibleInverse[0];

  if (bestDirect && (!bestInverse || bestDirect.effectiveDate >= bestInverse.effectiveDate)) {
    return {
      rate: bestDirect.rate,
      effectiveDate: bestDirect.effectiveDate,
      source: bestDirect.source,
      isDirect: true,
    };
  }

  if (bestInverse) {
    const scaled = parseRateScaled(bestInverse.rate);
    return {
      rate: invertRateToString(scaled),
      effectiveDate: bestInverse.effectiveDate,
      source: `${bestInverse.source} (inversa)`,
      isDirect: false,
    };
  }

  // Try single-hop triangulation via USD or EUR strictly on/before asOfDate
  const pivots = ['USD', 'EUR'];
  for (const pivot of pivots) {
    if (pivot === fromCurrency || pivot === toCurrency) continue;
    const leg1 = getDirectOrInverseRate(rates, fromCurrency, pivot, asOfDate);
    const leg2 = getDirectOrInverseRate(rates, pivot, toCurrency, asOfDate);
    if (leg1 && leg2) {
      const r1 = parseRateScaled(leg1.rate);
      const r2 = parseRateScaled(leg2.rate);
      const combinedScaled = (r1 * r2 + RATE_SCALE / 2n) / RATE_SCALE;
      const scaleOut = 1_000_000n;
      const scaledOut = (combinedScaled * scaleOut + RATE_SCALE / 2n) / RATE_SCALE;
      const intPart = scaledOut / scaleOut;
      const fracPart = (scaledOut % scaleOut).toString().padStart(6, '0').replace(/0+$/, '');
      const eff = leg1.effectiveDate < leg2.effectiveDate ? leg1.effectiveDate : leg2.effectiveDate;
      return {
        rate: fracPart ? `${intPart}.${fracPart}` : `${intPart}`,
        effectiveDate: eff,
        source: `Cruce vía ${pivot}`,
        isDirect: false,
      };
    }
  }

  return null;
}

function getDirectOrInverseRate(
  rates: ExchangeRate[],
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  asOfDate: string
): RateLookupResult | null {
  const direct = rates
    .filter(
      (r) =>
        r.fromCurrency === fromCurrency &&
        r.toCurrency === toCurrency &&
        r.effectiveDate <= asOfDate
    )
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];

  const inverse = rates
    .filter(
      (r) =>
        r.fromCurrency === toCurrency &&
        r.toCurrency === fromCurrency &&
        r.effectiveDate <= asOfDate
    )
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];

  if (direct && (!inverse || direct.effectiveDate >= inverse.effectiveDate)) {
    return {
      rate: direct.rate,
      effectiveDate: direct.effectiveDate,
      source: direct.source,
      isDirect: true,
    };
  }
  if (inverse) {
    return {
      rate: invertRateToString(parseRateScaled(inverse.rate)),
      effectiveDate: inverse.effectiveDate,
      source: inverse.source,
      isDirect: false,
    };
  }
  return null;
}

export function getCurrencyDecimals(currencies: Currency[], code: CurrencyCode): number {
  return currencies.find((c) => c.code === code)?.decimals ?? 2;
}

export function getCurrencySymbol(currencies: Currency[], code: CurrencyCode): string {
  return currencies.find((c) => c.code === code)?.symbol ?? code;
}

/**
 * Formats integer minor units as an exact decimal string suitable for inputs (e.g. "1250.50").
 */
export function minorToPlainDecimal(amountMinor: number, decimals = 2): string {
  const sign = amountMinor < 0 ? '-' : '';
  const abs = Math.abs(amountMinor);
  const factor = 10 ** decimals;
  const intPart = Math.floor(abs / factor);
  if (decimals === 0) return `${sign}${intPart}`;
  const fracPart = String(abs % factor).padStart(decimals, '0');
  return `${sign}${intPart}.${fracPart}`;
}

/**
 * Formats integer minor units for UI display using the configured locale and currency symbol.
 */
export function formatMoney(
  amountMinor: number,
  currencyCode: CurrencyCode,
  currencies: Currency[],
  locale: 'es-ES' | 'en-US' | 'es-MX' = 'es-ES',
  options?: { showCode?: boolean; showSign?: boolean }
): string {
  const decimals = getCurrencyDecimals(currencies, currencyCode);
  const value = amountMinor / 10 ** decimals;
  const isNeg = amountMinor < 0;
  const absMinor = Math.abs(amountMinor);
  const factor = 10 ** decimals;
  const intStr = String(Math.floor(absMinor / factor));
  const thouSep = locale === 'es-ES' ? '.' : ',';
  const decSep = locale === 'es-ES' ? ',' : '.';
  const groupedInt = intStr.replace(/\B(?=(\d{3})+(?!\d))/g, thouSep);
  const fracStr = decimals > 0 ? decSep + String(absMinor % factor).padStart(decimals, '0') : '';
  const sign = isNeg ? '-' : options?.showSign && amountMinor > 0 ? '+' : '';
  const formatted = `${groupedInt}${fracStr}`;
  void value;

  const symbol = getCurrencySymbol(currencies, currencyCode);
  if (options?.showCode) {
    return `${sign}${symbol}${formatted} ${currencyCode}`;
  }
  return `${sign}${symbol}${formatted}`;
}

/**
 * Generates an RFC4122-compatible UUID without requiring Node or DOM globals.
 */
export function generateId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}
