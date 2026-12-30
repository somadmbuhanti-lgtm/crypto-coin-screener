import { analyzeTechnicalSeries } from './indicators.js';
import { escapeCsvCell } from './formatters.js';

const STABLECOIN_SYMBOLS = new Set([
  'USDT', 'USDC', 'FDUSD', 'TUSD', 'USDP', 'DAI', 'BUSD', 'USDE', 'USDS', 'PYUSD', 'USD1', 'USDD', 'RLUSD',
]);

/**
 * Compute composite technical + momentum score (5..98) and structured reasons.
 */
export function scoreCoin(coin) {
  if (STABLECOIN_SYMBOLS.has((coin.symbol || '').toUpperCase())) {
    return { score: 50, rating: 'neutral', reasons: [] };
  }

  let score = 50;
  const reasons = [];

  const price = coin.price || 0;
  const {
    rsi14,
    ema20,
    ema50,
    macdLine,
    macdHistogram,
    macdCross,
    volumeSpikeRatio,
  } = coin.tech || {};

  // 1. EMA Trend alignment
  if (ema20 !== null && ema50 !== null && price > 0) {
    if (price > ema20 && ema20 > ema50) {
      score += 14;
      reasons.push({ key: 'reason_ema_strong_bull', type: 'bull' });
    } else if (price > ema20 && ema20 <= ema50) {
      score += 7;
      reasons.push({ key: 'reason_ema_recovery', type: 'bull' });
    } else if (price < ema20 && ema20 < ema50) {
      score -= 12;
      reasons.push({ key: 'reason_ema_bear', type: 'bear' });
    } else if (price < ema20) {
      score -= 5;
    }
  }

  // 2. RSI zone
  if (rsi14 !== null && Number.isFinite(rsi14)) {
    const rsiStr = rsi14.toFixed(1);
    if (rsi14 <= 30) {
      score += 10;
      reasons.push({ key: 'reason_rsi_oversold', type: 'bull', vars: { v: rsiStr } });
    } else if (rsi14 <= 42) {
      score += 6;
      reasons.push({ key: 'reason_rsi_pullback', type: 'bull', vars: { v: rsiStr } });
    } else if (rsi14 <= 65) {
      score += 8;
      reasons.push({ key: 'reason_rsi_healthy', type: 'bull', vars: { v: rsiStr } });
    } else if (rsi14 <= 74) {
      score += 2;
    } else {
      score -= 6;
      reasons.push({ key: 'reason_rsi_overbought', type: 'bear', vars: { v: rsiStr } });
    }
  }

  // 3. MACD momentum
  if (macdHistogram !== null && Number.isFinite(macdHistogram)) {
    if (macdCross === 'bullish_cross') {
      score += 11;
      reasons.push({ key: 'reason_macd_cross', type: 'bull' });
    } else if (macdHistogram > 0 && (macdLine ?? 0) > 0) {
      score += 9;
      reasons.push({ key: 'reason_macd_bull', type: 'bull' });
    } else if (macdHistogram > 0) {
      score += 5;
    } else if (macdHistogram < 0 && (macdLine ?? 0) < 0) {
      score -= 8;
      reasons.push({ key: 'reason_macd_bear', type: 'bear' });
    } else {
      score -= 4;
    }
  }

  // 4. Price momentum (24h & 7d)
  const chg24 = coin.change24h ?? 0;
  const chg7d = coin.change7d ?? 0;
  if (chg24 >= 1.5 && chg24 <= 18) {
    score += 6;
    reasons.push({ key: 'reason_chg_up', type: 'bull', vars: { v: chg24.toFixed(1) } });
  } else if (chg24 > 18) {
    score += 3;
    reasons.push({ key: 'reason_chg_up', type: 'bull', vars: { v: chg24.toFixed(1) } });
  } else if (chg24 < -8) {
    score -= 5;
    reasons.push({ key: 'reason_chg_down', type: 'bear', vars: { v: chg24.toFixed(1) } });
  }

  if (chg7d > 2) score += 4;
  else if (chg7d < -15) score -= 4;

  // 5. Liquidity / Turnover & Binance Volume Spike
  const volMcap = coin.volMcapRatio ?? 0;
  if (volMcap >= 15) {
    score += 7;
    reasons.push({ key: 'reason_vol_high', type: 'bull', vars: { v: volMcap.toFixed(1) } });
  } else if (volMcap >= 5) {
    score += 4;
  } else if (coin.marketCap > 0 && volMcap < 0.8) {
    score -= 5;
  }

  if (volumeSpikeRatio !== null && volumeSpikeRatio >= 1.8) {
    score += 7;
    reasons.push({
      key: 'reason_vol_spike',
      type: 'bull',
      vars: { v: volumeSpikeRatio.toFixed(2) },
    });
  }

  // 6. Position in 24h range
  if (coin.rangePos24h !== null && coin.rangePos24h >= 0.7 && chg24 > 0) {
    score += 3;
  }

  const finalScore = Math.max(5, Math.min(98, Math.round(score)));
  let rating = 'neutral';
  if (finalScore >= 75) rating = 'strong_buy';
  else if (finalScore >= 60) rating = 'buy';
  else if (finalScore < 42) rating = 'sell';

  return { score: finalScore, rating, reasons };
}

/**
 * Normalize a CoinGecko market record + optional Binance 24h ticker into unified coin model.
 */
export function buildCoinRecord(cgItem, binanceTicker = null) {
  const sparkline = Array.isArray(cgItem?.sparkline_in_7d?.price)
    ? cgItem.sparkline_in_7d.price.filter((x) => Number.isFinite(x) && x > 0)
    : [];

  const livePrice = binanceTicker
    ? Number(binanceTicker.lastPrice)
    : Number(cgItem.current_price);
  const high24h = binanceTicker
    ? Math.max(Number(binanceTicker.highPrice), Number(cgItem.high_24h || 0))
    : Number(cgItem.high_24h || livePrice);
  const low24h = binanceTicker
    ? Math.min(
        Number(binanceTicker.lowPrice) || Infinity,
        Number(cgItem.low_24h || Infinity)
      )
    : Number(cgItem.low_24h || livePrice);
  const safeLow = Number.isFinite(low24h) ? low24h : livePrice;
  const safeHigh = Number.isFinite(high24h) && high24h >= safeLow ? high24h : livePrice;

  const span24 = safeHigh - safeLow;
  const rangePos24h = span24 > 0 ? Math.max(0, Math.min(1, (livePrice - safeLow) / span24)) : 0.5;

  const marketCap = Number(cgItem.market_cap || 0);
  const volume24h = Number(cgItem.total_volume || (binanceTicker ? binanceTicker.quoteVolume : 0));
  const volMcapRatio = marketCap > 0 ? (volume24h / marketCap) * 100 : 0;

  // Append latest price to sparkline tail if slightly newer
  const series = sparkline.length > 0 ? [...sparkline] : [];
  if (series.length > 0 && Number.isFinite(livePrice) && livePrice > 0) {
    series[series.length - 1] = livePrice;
  }

  const tech = analyzeTechnicalSeries(series);

  let spreadPct = null;
  if (binanceTicker) {
    const bid = Number(binanceTicker.bidPrice);
    const ask = Number(binanceTicker.askPrice);
    if (bid > 0 && ask >= bid) {
      spreadPct = ((ask - bid) / ask) * 100;
    }
  }

  const coin = {
    id: cgItem.id || cgItem.symbol?.toLowerCase(),
    rank: cgItem.market_cap_rank || 9999,
    symbol: (cgItem.symbol || '').toUpperCase(),
    name: cgItem.name || cgItem.symbol || 'Unknown',
    image: cgItem.image || '',
    price: livePrice,
    change1h: Number(cgItem.price_change_percentage_1h_in_currency ?? 0),
    change24h: binanceTicker
      ? Number(binanceTicker.priceChangePercent)
      : Number(cgItem.price_change_percentage_24h_in_currency ?? cgItem.price_change_percentage_24h ?? 0),
    change7d: Number(cgItem.price_change_percentage_7d_in_currency ?? 0),
    high24h: safeHigh,
    low24h: safeLow,
    rangePos24h,
    marketCap,
    fdv: Number(cgItem.fully_diluted_valuation || 0),
    volume24h,
    volMcapRatio,
    circulatingSupply: Number(cgItem.circulating_supply || 0),
    totalSupply: Number(cgItem.total_supply || 0),
    maxSupply: cgItem.max_supply ? Number(cgItem.max_supply) : null,
    ath: Number(cgItem.ath || 0),
    athChangePct: Number(cgItem.ath_change_percentage ?? 0),
    atl: Number(cgItem.atl || 0),
    sparkline: series,
    binanceSymbol: binanceTicker ? binanceTicker.symbol : null,
    binanceQuoteVol: binanceTicker ? Number(binanceTicker.quoteVolume) : null,
    binanceTrades: binanceTicker ? Number(binanceTicker.count) : null,
    spreadPct,
    rsi4h: null,
    tech,
    deepScanned: false,
  };

  const scored = scoreCoin(coin);
  coin.score = scored.score;
  coin.rating = scored.rating;
  coin.reasons = scored.reasons;

  return coin;
}

export const DEFAULT_FILTERS = {
  preset: 'all',
  search: '',
  mcapTier: 'all',
  rsiZone: 'all',
  rsiMin: '',
  rsiMax: '',
  trendFilter: 'all',
  change24hFilter: 'all',
  minVolumeUsd: 0,
  signalFilter: 'all',
  binanceOnly: false,
  sortBy: 'rank',
  sortDir: 'asc',
};

export function getPresetDefaults(preset) {
  switch (preset) {
    case 'oversold':
      return { sortBy: 'rsi14', sortDir: 'asc' };
    case 'overbought':
      return { sortBy: 'rsi14', sortDir: 'desc' };
    case 'bull_trend':
      return { sortBy: 'score', sortDir: 'desc' };
    case 'breakout':
      return { sortBy: 'change24h', sortDir: 'desc' };
    case 'high_liq':
      return { sortBy: 'volume24h', sortDir: 'desc' };
    case 'near_ath':
      return { sortBy: 'athChangePct', sortDir: 'desc' };
    case 'deep_discount':
      return { sortBy: 'score', sortDir: 'desc' };
    case 'watchlist':
      return { sortBy: 'score', sortDir: 'desc' };
    default:
      return { sortBy: 'rank', sortDir: 'asc' };
  }
}

export function applyFiltersAndSort(coins, filters, watchlistSet = new Set()) {
  const f = { ...DEFAULT_FILTERS, ...filters };
  const q = (f.search || '').trim().toLowerCase();
  const minRsiCustom = f.rsiMin !== '' && f.rsiMin !== null ? Number(f.rsiMin) : null;
  const maxRsiCustom = f.rsiMax !== '' && f.rsiMax !== null ? Number(f.rsiMax) : null;

  const filtered = coins.filter((coin) => {
    // Search
    if (q) {
      const sym = (coin.symbol || '').toLowerCase();
      const name = (coin.name || '').toLowerCase();
      const id = (coin.id || '').toLowerCase();
      if (!sym.includes(q) && !name.includes(q) && !id.includes(q)) return false;
    }

    // Binance Spot only
    if (f.binanceOnly && !coin.binanceSymbol) return false;

    // Preset conditions
    const rsi = coin.tech?.rsi14;
    const ema20 = coin.tech?.ema20;
    const ema50 = coin.tech?.ema50;
    const hist = coin.tech?.macdHistogram;

    if (f.preset === 'oversold') {
      if (rsi === null || rsi >= 35) return false;
    } else if (f.preset === 'overbought') {
      if (rsi === null || rsi <= 70) return false;
    } else if (f.preset === 'bull_trend') {
      if (ema20 === null || ema50 === null) return false;
      if (!(coin.price > ema20 && ema20 > ema50 && (hist ?? 0) > 0)) return false;
    } else if (f.preset === 'breakout') {
      if (coin.change24h < 4 || coin.volMcapRatio < 5) return false;
    } else if (f.preset === 'high_liq') {
      if (coin.volume24h < 50_000_000) return false;
    } else if (f.preset === 'near_ath') {
      if (coin.ath <= 0 || coin.athChangePct < -20) return false;
    } else if (f.preset === 'deep_discount') {
      if (coin.ath <= 0 || coin.athChangePct > -70 || coin.volume24h < 5_000_000) return false;
    } else if (f.preset === 'watchlist') {
      if (!watchlistSet.has(coin.id)) return false;
    }

    // Market Cap Tier
    if (f.mcapTier !== 'all') {
      const mc = coin.marketCap;
      if (f.mcapTier === 'mega' && mc < 10_000_000_000) return false;
      if (f.mcapTier === 'large' && (mc < 1_000_000_000 || mc >= 10_000_000_000)) return false;
      if (f.mcapTier === 'mid' && (mc < 100_000_000 || mc >= 1_000_000_000)) return false;
      if (f.mcapTier === 'small' && (mc <= 0 || mc >= 100_000_000)) return false;
    }

    // RSI Zone dropdown
    if (f.rsiZone !== 'all') {
      if (rsi === null) return false;
      if (f.rsiZone === 'oversold' && rsi >= 30) return false;
      if (f.rsiZone === 'low' && (rsi < 30 || rsi > 45)) return false;
      if (f.rsiZone === 'neutral' && (rsi <= 45 || rsi > 60)) return false;
      if (f.rsiZone === 'strong' && (rsi <= 60 || rsi > 70)) return false;
      if (f.rsiZone === 'overbought' && rsi <= 70) return false;
    }

    // Custom Min/Max RSI
    if (minRsiCustom !== null && Number.isFinite(minRsiCustom)) {
      if (rsi === null || rsi < minRsiCustom) return false;
    }
    if (maxRsiCustom !== null && Number.isFinite(maxRsiCustom)) {
      if (rsi === null || rsi > maxRsiCustom) return false;
    }

    // Trend Filter
    if (f.trendFilter !== 'all') {
      if (ema20 === null || ema50 === null) return false;
      if (f.trendFilter === 'bull' && !(coin.price > ema20 && ema20 > ema50)) return false;
      if (f.trendFilter === 'recovery' && !(coin.price > ema20)) return false;
      if (f.trendFilter === 'bear' && !(coin.price < ema20 && ema20 < ema50)) return false;
    }

    // 24h Change Filter
    if (f.change24hFilter !== 'all') {
      if (f.change24hFilter === 'gain3' && coin.change24h <= 3) return false;
      if (f.change24hFilter === 'gain10' && coin.change24h <= 10) return false;
      if (f.change24hFilter === 'loss3' && coin.change24h >= -3) return false;
      if (f.change24hFilter === 'dip10' && coin.change24h >= -10) return false;
    }

    // Min 24h Volume
    if (f.minVolumeUsd > 0 && coin.volume24h < f.minVolumeUsd) return false;

    // Signal Rating Filter
    if (f.signalFilter !== 'all') {
      if (f.signalFilter === 'strong_buy' && coin.score < 75) return false;
      if (f.signalFilter === 'buy' && coin.score < 60) return false;
      if (f.signalFilter === 'neutral' && (coin.score < 42 || coin.score >= 60)) return false;
      if (f.signalFilter === 'sell' && coin.score >= 42) return false;
    }

    return true;
  });

  // Sort
  const dir = f.sortDir === 'desc' ? -1 : 1;
  const getVal = (coin) => {
    switch (f.sortBy) {
      case 'rank':
        return coin.rank;
      case 'name':
        return coin.symbol;
      case 'price':
        return coin.price;
      case 'change1h':
        return coin.change1h;
      case 'change24h':
        return coin.change24h;
      case 'change7d':
        return coin.change7d;
      case 'rangePos24h':
        return coin.rangePos24h;
      case 'marketCap':
        return coin.marketCap;
      case 'volume24h':
        return coin.volume24h;
      case 'rsi14':
        return coin.tech?.rsi14;
      case 'trend':
        return coin.tech?.trend || '';
      case 'athChangePct':
        return coin.athChangePct;
      case 'score':
        return coin.score;
      default:
        return coin.rank;
    }
  };

  filtered.sort((a, b) => {
    const va = getVal(a);
    const vb = getVal(b);
    const aMissing = va === null || va === undefined || (typeof va === 'number' && !Number.isFinite(va));
    const bMissing = vb === null || vb === undefined || (typeof vb === 'number' && !Number.isFinite(vb));
    if (aMissing && bMissing) return 0;
    if (aMissing) return 1;
    if (bMissing) return -1;
    if (typeof va === 'string' && typeof vb === 'string') {
      return va.localeCompare(vb) * dir;
    }
    return (va - vb) * dir;
  });

  return filtered;
}

export function buildCsvContent(coins, currency = 'USD', idrRate = 16500) {
  const headers = [
    'Rank',
    'Symbol',
    'Name',
    'BinancePair',
    `Price (${currency})`,
    '1h %',
    '24h %',
    '7d %',
    'MarketCap (USD)',
    'Volume24h (USD)',
    'Vol/MCap %',
    'RSI (14)',
    'RSI 4H',
    'EMA 20',
    'EMA 50',
    'MACD Hist',
    'Trend',
    'Volume Spike (x)',
    'Score',
    'Rating',
  ];

  const rows = coins.map((c) => {
    const priceConverted = currency === 'IDR' ? c.price * idrRate : c.price;
    return [
      c.rank,
      c.symbol,
      c.name,
      c.binanceSymbol || '-',
      priceConverted,
      c.change1h?.toFixed(2) ?? '',
      c.change24h?.toFixed(2) ?? '',
      c.change7d?.toFixed(2) ?? '',
      c.marketCap,
      c.volume24h,
      c.volMcapRatio?.toFixed(2) ?? '',
      c.tech?.rsi14 !== null ? c.tech.rsi14.toFixed(2) : '',
      c.rsi4h !== null ? c.rsi4h.toFixed(2) : '',
      c.tech?.ema20 !== null ? c.tech.ema20.toFixed(6) : '',
      c.tech?.ema50 !== null ? c.tech.ema50.toFixed(6) : '',
      c.tech?.macdHistogram !== null ? c.tech.macdHistogram.toFixed(6) : '',
      c.tech?.trend || '',
      c.tech?.volumeSpikeRatio !== null ? c.tech.volumeSpikeRatio.toFixed(2) : '',
      c.score,
      c.rating,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}
