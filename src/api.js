import { buildCoinRecord, scoreCoin } from './screener.js';
import { analyzeTechnicalSeries, calcRSI, lastValid } from './indicators.js';
import { getFallbackMarketPayload } from './fallbackData.js';

const CACHE_KEY = 'kriptoscan_market_cache_v1';
const FRESH_TTL_MS = 120_000; // 2 minutes
const STALE_MAX_MS = 24 * 60 * 60 * 1000; // 24 hours
const KLINE_CACHE = new Map();

const LEVERAGED_SUFFIXES = ['UPUSDT', 'DOWNUSDT', 'BULLUSDT', 'BEARUSDT'];
const STABLE_BASES = new Set(['USDC', 'FDUSD', 'TUSD', 'USDP', 'DAI', 'BUSD', 'USDE', 'PYUSD']);

async function fetchJson(url, timeoutMs = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function loadCachedMarket() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.coins) || !parsed.fetchedAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveCachedMarket(payload) {
  try {
    // Store trimmed cache to fit comfortably inside localStorage quota
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function buildBinanceLookup(tickers) {
  const byBase = new Map();
  const byPair = new Map();
  for (const t of tickers) {
    if (!t.symbol || !t.symbol.endsWith('USDT')) continue;
    if (LEVERAGED_SUFFIXES.some((s) => t.symbol.endsWith(s))) continue;
    const quoteVol = Number(t.quoteVolume || 0);
    const lastPrice = Number(t.lastPrice || 0);
    if (lastPrice <= 0 || quoteVol < 50000) continue;

    const base = t.symbol.slice(0, -4);
    byPair.set(t.symbol, t);
    // Keep highest volume pair if any collision
    const prev = byBase.get(base);
    if (!prev || quoteVol > Number(prev.quoteVolume || 0)) {
      byBase.set(base, t);
    }
  }
  return { byBase, byPair };
}

function convertBinanceOnlyCoins(tickers) {
  const usdt = tickers
    .filter((t) => {
      if (!t.symbol || !t.symbol.endsWith('USDT')) return false;
      if (LEVERAGED_SUFFIXES.some((s) => t.symbol.endsWith(s))) return false;
      const base = t.symbol.slice(0, -4);
      if (STABLE_BASES.has(base)) return false;
      return Number(t.lastPrice) > 0 && Number(t.quoteVolume) > 500_000;
    })
    .sort((a, b) => Number(b.quoteVolume) - Number(a.quoteVolume))
    .slice(0, 120);

  return usdt.map((t, idx) => {
    const base = t.symbol.slice(0, -4);
    const syntheticCg = {
      id: base.toLowerCase(),
      symbol: base.toLowerCase(),
      name: base,
      image: '',
      current_price: Number(t.lastPrice),
      market_cap: 0,
      market_cap_rank: idx + 1,
      total_volume: Number(t.quoteVolume),
      high_24h: Number(t.highPrice),
      low_24h: Number(t.lowPrice),
      price_change_percentage_1h_in_currency: null,
      price_change_percentage_24h_in_currency: Number(t.priceChangePercent),
      price_change_percentage_7d_in_currency: null,
      ath: 0,
      ath_change_percentage: null,
      sparkline_in_7d: { price: [] },
    };
    return buildCoinRecord(syntheticCg, t);
  });
}

/**
 * Load market universe with resilient fallback:
 * 1. Fresh cache (unless forceRefresh = true)
 * 2. Live CoinGecko + Binance Vision + FX
 * 3. Live Binance Vision only + cached metadata if CoinGecko throttled
 * 4. Stale cache or deterministic offline snapshot
 */
export async function fetchMarketUniverse({ forceRefresh = false } = {}) {
  const cached = loadCachedMarket();
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < FRESH_TTL_MS) {
    return {
      ...cached,
      fromCache: true,
    };
  }

  const cgMarketsUrl =
    'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=150&page=1&sparkline=true&price_change_percentage=1h,24h,7d';
  const cgGlobalUrl = 'https://api.coingecko.com/api/v3/global';
  const fxPrimaryUrl = 'https://open.er-api.com/v6/latest/USD';
  const fxBackupUrl = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=IDR';
  const binanceTickerUrl = 'https://data-api.binance.vision/api/v3/ticker/24hr';

  const [cgRes, binanceRes, globalRes, fxRes] = await Promise.allSettled([
    fetchJson(cgMarketsUrl, 10000),
    fetchJson(binanceTickerUrl, 10000),
    fetchJson(cgGlobalUrl, 7000),
    fetchJson(fxPrimaryUrl, 6000).catch(() => fetchJson(fxBackupUrl, 6000)),
  ]);

  const idrRate =
    fxRes.status === 'fulfilled' && fxRes.value?.rates?.IDR
      ? Number(fxRes.value.rates.IDR)
      : cached?.idrRate || 16850;

  let globalStats = cached?.global || {
    totalMarketCapUsd: null,
    totalVolume24hUsd: null,
    btcDominance: null,
  };
  if (globalRes.status === 'fulfilled' && globalRes.value?.data) {
    const g = globalRes.value.data;
    globalStats = {
      totalMarketCapUsd: g.total_market_cap?.usd || null,
      totalVolume24hUsd: g.total_volume?.usd || null,
      btcDominance: g.market_cap_percentage?.btc || null,
    };
  }

  const binanceLookup =
    binanceRes.status === 'fulfilled' && Array.isArray(binanceRes.value)
      ? buildBinanceLookup(binanceRes.value)
      : null;

  if (cgRes.status === 'fulfilled' && Array.isArray(cgRes.value) && cgRes.value.length > 0) {
    const coins = cgRes.value.map((item) => {
      const sym = (item.symbol || '').toUpperCase();
      // Only map to Binance Spot if not a known wrapped asset colliding with base ticker unless exact
      const bTicker =
        binanceLookup && !item.id.startsWith('wrapped-')
          ? binanceLookup.byBase.get(sym) || null
          : null;
      return buildCoinRecord(item, bTicker);
    });

    const payload = {
      coins,
      global: globalStats,
      idrRate,
      source: binanceLookup ? 'live' : 'coingecko',
      fetchedAt: Date.now(),
      fromCache: false,
    };
    saveCachedMarket(payload);
    return payload;
  }

  // Fallback A: Binance Public Data succeeded even if CoinGecko rate-limited
  if (binanceRes.status === 'fulfilled' && Array.isArray(binanceRes.value)) {
    const coins = convertBinanceOnlyCoins(binanceRes.value);
    const payload = {
      coins,
      global: globalStats,
      idrRate,
      source: 'binance',
      fetchedAt: Date.now(),
      fromCache: false,
    };
    return payload;
  }

  // Fallback B: Stale cache
  if (cached && Date.now() - cached.fetchedAt < STALE_MAX_MS) {
    return {
      ...cached,
      source: 'cached',
      fromCache: true,
    };
  }

  // Fallback C: Built-in snapshot so UI is always functional
  const fb = getFallbackMarketPayload();
  const coins = fb.cgCoins.map((item) => {
    const pair = `${(item.symbol || '').toUpperCase()}USDT`;
    return buildCoinRecord(item, fb.binanceMap.get(pair) || null);
  });
  return {
    coins,
    global: fb.global,
    idrRate: fb.idrRate,
    source: 'demo',
    fetchedAt: fb.fetchedAt,
    fromCache: false,
  };
}

/**
 * Fetch OHLCV candlesticks from Binance Public Data (`data-api.binance.vision`).
 */
export async function fetchCoinKlines(binanceSymbol, interval = '1h', limit = 210) {
  if (!binanceSymbol) return null;
  const cacheKey = `${binanceSymbol}_${interval}_${limit}`;
  const existing = KLINE_CACHE.get(cacheKey);
  if (existing && Date.now() - existing.ts < 60_000) {
    return existing.candles;
  }

  const url = `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(
    binanceSymbol
  )}&interval=${encodeURIComponent(interval)}&limit=${limit}`;

  const raw = await fetchJson(url, 8000);
  if (!Array.isArray(raw) || raw.length === 0) return null;

  const candles = raw.map((k) => ({
    time: Number(k[0]),
    open: Number(k[1]),
    high: Number(k[2]),
    low: Number(k[3]),
    close: Number(k[4]),
    volume: Number(k[5]),
    quoteVolume: Number(k[7]),
    trades: Number(k[8]),
  }));

  KLINE_CACHE.set(cacheKey, { ts: Date.now(), candles });
  return candles;
}

/**
 * Run batch OHLCV Deep Scan on top N coins with Binance Spot pairs.
 * Computes 1H real candlestick technicals (RSI, EMA, MACD, ATR%, Volume Spike) + 4H RSI.
 */
export async function runDeepScan(coins, { limit = 30, onProgress = null } = {}) {
  const targets = coins.filter((c) => c.binanceSymbol).slice(0, limit);
  const total = targets.length;
  if (total === 0) return 0;

  let done = 0;
  const batchSize = 5;

  for (let i = 0; i < targets.length; i += batchSize) {
    const batch = targets.slice(i, i + batchSize);
    await Promise.allSettled(
      batch.map(async (coin) => {
        try {
          const [candles1h, candles4h] = await Promise.all([
            fetchCoinKlines(coin.binanceSymbol, '1h', 168),
            fetchCoinKlines(coin.binanceSymbol, '4h', 80),
          ]);

          if (candles1h && candles1h.length >= 30) {
            const closes = candles1h.map((c) => c.close);
            const updatedTech = analyzeTechnicalSeries(closes, candles1h);
            coin.tech = updatedTech;
            coin.price = closes[closes.length - 1];
          }
          if (candles4h && candles4h.length >= 20) {
            const rsi4hArr = calcRSI(
              candles4h.map((c) => c.close),
              14
            );
            coin.rsi4h = lastValid(rsi4hArr);
          }

          coin.deepScanned = true;
          const rescored = scoreCoin(coin);
          coin.score = rescored.score;
          coin.rating = rescored.rating;
          coin.reasons = rescored.reasons;
        } catch {
          // Skip individual coin errors gracefully
        } finally {
          done++;
          if (typeof onProgress === 'function') {
            onProgress(done, total);
          }
        }
      })
    );
  }

  return done;
}
