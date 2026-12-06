import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { CurrencyCode, FxRateInfo } from '../shared/types.ts';

const FX_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FALLBACK_USD_TO_INR = 84.5;

export async function getLatestFxRate(db: DatabaseSync, forceRefresh = false): Promise<FxRateInfo> {
  const cached = db
    .prepare(
      `SELECT rate, source, fetched_at
       FROM fx_rates
       WHERE base_currency = 'USD' AND quote_currency = 'INR'`
    )
    .get() as { rate: number; source: string; fetched_at: string } | undefined;

  const isStale =
    !cached ||
    Date.now() - new Date(cached.fetched_at).getTime() > FX_CACHE_TTL_MS ||
    forceRefresh;

  if (isStale && process.env.NODE_ENV !== 'test') {
    try {
      const response = await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR', {
        signal: AbortSignal.timeout(3000),
      });
      if (response.ok) {
        const data = (await response.json()) as { rates?: { INR?: number } };
        const liveRate = data?.rates?.INR;
        if (typeof liveRate === 'number' && Number.isFinite(liveRate) && liveRate > 1) {
          const nowIso = new Date().toISOString();
          const source = 'Frankfurter (ECB Reference)';
          db.prepare(
            `INSERT INTO fx_rates (id, base_currency, quote_currency, rate, source, fetched_at)
             VALUES (?, 'USD', 'INR', ?, ?, ?)
             ON CONFLICT (base_currency, quote_currency)
             DO UPDATE SET rate = excluded.rate, source = excluded.source, fetched_at = excluded.fetched_at`
          ).run(crypto.randomUUID(), liveRate, source, nowIso);

          return {
            usdToInr: Number(liveRate.toFixed(4)),
            inrToUsd: Number((1 / liveRate).toFixed(6)),
            source,
            fetchedAt: nowIso,
            isLive: true,
          };
        }
      }
    } catch {
      // Offline or rate-limited: safely fall back to cached rate below
    }
  }

  const usdToInr = cached?.rate && cached.rate > 1 ? cached.rate : FALLBACK_USD_TO_INR;
  return {
    usdToInr: Number(usdToInr.toFixed(4)),
    inrToUsd: Number((1 / usdToInr).toFixed(6)),
    source: cached?.source ?? 'Reference Fallback Cache',
    fetchedAt: cached?.fetched_at ?? new Date().toISOString(),
    isLive: cached?.source === 'Frankfurter (ECB Reference)',
  };
}

export function convertMinor(
  amountMinor: number,
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  fxInfo: FxRateInfo
): { convertedMinor: number; rateUsed: number; isConverted: boolean } {
  if (fromCurrency === toCurrency) {
    return {
      convertedMinor: amountMinor,
      rateUsed: 1,
      isConverted: false,
    };
  }

  const rateUsed = fromCurrency === 'USD' ? fxInfo.usdToInr : fxInfo.inrToUsd;
  return {
    convertedMinor: Math.round(amountMinor * rateUsed),
    rateUsed,
    isConverted: true,
  };
}
