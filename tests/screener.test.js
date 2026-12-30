import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCoinRecord,
  applyFiltersAndSort,
  buildCsvContent,
  DEFAULT_FILTERS,
} from '../src/screener.js';
import { getFallbackMarketPayload } from '../src/fallbackData.js';
import { formatPrice, escapeCsvCell } from '../src/formatters.js';

test('buildCoinRecord normalizes CoinGecko + Binance data and computes valid score', () => {
  const fb = getFallbackMarketPayload();
  const btcRaw = fb.cgCoins[0];
  const btc = buildCoinRecord(btcRaw, fb.binanceMap.get('BTCUSDT'));

  assert.equal(btc.symbol, 'BTC');
  assert.equal(btc.binanceSymbol, 'BTCUSDT');
  assert.ok(btc.score >= 5 && btc.score <= 98);
  assert.ok(['strong_buy', 'buy', 'neutral', 'sell'].includes(btc.rating));
  assert.ok(btc.tech.rsi14 !== null);
});

test('applyFiltersAndSort filters by search, market cap tier, and watchlist', () => {
  const fb = getFallbackMarketPayload();
  const coins = fb.cgCoins.map((c) =>
    buildCoinRecord(c, fb.binanceMap.get(`${c.symbol.toUpperCase()}USDT`) || null)
  );

  const btcOnly = applyFiltersAndSort(coins, { ...DEFAULT_FILTERS, search: 'bitcoin' });
  assert.equal(btcOnly.length, 1);
  assert.equal(btcOnly[0].symbol, 'BTC');

  const megaOnly = applyFiltersAndSort(coins, { ...DEFAULT_FILTERS, mcapTier: 'mega' });
  assert.ok(megaOnly.every((c) => c.marketCap >= 10_000_000_000));

  const wl = new Set(['solana', 'sui']);
  const wlRes = applyFiltersAndSort(coins, { ...DEFAULT_FILTERS, preset: 'watchlist' }, wl);
  assert.equal(wlRes.length, 2);
});

test('applyFiltersAndSort sorts descending by score correctly', () => {
  const fb = getFallbackMarketPayload();
  const coins = fb.cgCoins.map((c) => buildCoinRecord(c, null));
  const sorted = applyFiltersAndSort(coins, {
    ...DEFAULT_FILTERS,
    sortBy: 'score',
    sortDir: 'desc',
  });
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(sorted[i - 1].score >= sorted[i].score);
  }
});

test('formatPrice handles micro-cap decimals and IDR conversion', () => {
  const usdMicro = formatPrice(0.0000118, 'USD');
  assert.ok(usdMicro.startsWith('$0.000011'));
  const idrBtc = formatPrice(50000, 'IDR', 16000);
  assert.ok(idrBtc.startsWith('Rp '));
  assert.ok(idrBtc.includes('800'));
});

test('CSV export safely escapes commas and quotes', () => {
  assert.equal(escapeCsvCell('Coin, "Pro"'), '"Coin, ""Pro"""');
  const fb = getFallbackMarketPayload();
  const coins = [buildCoinRecord(fb.cgCoins[0], null)];
  const csv = buildCsvContent(coins, 'USD', 16500);
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes('RSI (14)'));
  assert.ok(lines[1].includes('BTC'));
});
