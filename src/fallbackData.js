/**
 * Deterministic realistic market snapshot fallback when public APIs are offline or rate-limited.
 */

function generateSeries(endPrice, change7dPct, volScale = 0.012, seed = 1) {
  const len = 168;
  const startPrice = endPrice / (1 + change7dPct / 100);
  const out = [];
  let s = seed * 9301 + 49297;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280 - 0.5;
  };

  let cur = startPrice;
  for (let i = 0; i < len; i++) {
    const t = i / (len - 1);
    const target = startPrice + (endPrice - startPrice) * t;
    const noise = rand() * endPrice * volScale;
    const wave = Math.sin(i * 0.19 + seed) * endPrice * volScale * 0.6;
    cur = cur * 0.72 + (target + noise + wave) * 0.28;
    out.push(Math.max(endPrice * 0.2, cur));
  }
  out[len - 1] = endPrice;
  return out;
}

const RAW_COINS = [
  { id: 'bitcoin', rank: 1, symbol: 'btc', name: 'Bitcoin', price: 48250, ch1: -0.32, ch24: -1.55, ch7: 2.15, mc: 970e9, vol: 20.1e9, ath: 126080, sup: 20.1e6, max: 21e6, pair: 'BTCUSDT' },
  { id: 'ethereum', rank: 2, symbol: 'eth', name: 'Ethereum', price: 1542.5, ch1: -0.48, ch24: -2.05, ch7: -1.4, mc: 186e9, vol: 9.8e9, ath: 4878, sup: 120.4e6, max: null, pair: 'ETHUSDT' },
  { id: 'tether', rank: 3, symbol: 'usdt', name: 'Tether', price: 1.0, ch1: 0.01, ch24: 0.02, ch7: 0.01, mc: 138e9, vol: 42.5e9, ath: 1.32, sup: 138e9, max: null, pair: null },
  { id: 'solana', rank: 4, symbol: 'sol', name: 'Solana', price: 138.4, ch1: 0.85, ch24: 4.62, ch7: 11.4, mc: 68.5e9, vol: 4.1e9, ath: 293.3, sup: 495e6, max: null, pair: 'SOLUSDT' },
  { id: 'binancecoin', rank: 5, symbol: 'bnb', name: 'BNB', price: 458.2, ch1: 0.14, ch24: 0.84, ch7: 3.1, mc: 65.1e9, vol: 1.2e9, ath: 788, sup: 142e6, max: 200e6, pair: 'BNBUSDT' },
  { id: 'ripple', rank: 6, symbol: 'xrp', name: 'XRP', price: 1.18, ch1: 1.24, ch24: 6.35, ch7: 14.8, mc: 67.2e9, vol: 3.6e9, ath: 3.4, sup: 57e9, max: 100e9, pair: 'XRPUSDT' },
  { id: 'cardano', rank: 8, symbol: 'ada', name: 'Cardano', price: 0.542, ch1: -0.22, ch24: -3.12, ch7: -8.4, mc: 19.2e9, vol: 620e6, ath: 3.09, sup: 35.4e9, max: 45e9, pair: 'ADAUSDT' },
  { id: 'dogecoin', rank: 9, symbol: 'doge', name: 'Dogecoin', price: 0.164, ch1: 0.65, ch24: 5.1, ch7: 9.2, mc: 24.1e9, vol: 1.95e9, ath: 0.731, sup: 147e9, max: null, pair: 'DOGEUSDT' },
  { id: 'avalanche-2', rank: 11, symbol: 'avax', name: 'Avalanche', price: 24.85, ch1: 0.42, ch24: 2.35, ch7: -2.1, mc: 10.2e9, vol: 410e6, ath: 144.9, sup: 410e6, max: 720e6, pair: 'AVAXUSDT' },
  { id: 'chainlink', rank: 12, symbol: 'link', name: 'Chainlink', price: 14.92, ch1: 1.05, ch24: 7.4, ch7: 16.2, mc: 9.4e9, vol: 690e6, ath: 52.7, sup: 631e6, max: 1e9, pair: 'LINKUSDT' },
  { id: 'sui', rank: 14, symbol: 'sui', name: 'Sui', price: 2.34, ch1: 1.92, ch24: 11.45, ch7: 22.8, mc: 7.1e9, vol: 1.15e9, ath: 5.35, sup: 3.03e9, max: 10e9, pair: 'SUIUSDT' },
  { id: 'polkadot', rank: 16, symbol: 'dot', name: 'Polkadot', price: 4.32, ch1: -0.68, ch24: -4.2, ch7: -11.5, mc: 6.4e9, vol: 215e6, ath: 54.9, sup: 1.48e9, max: null, pair: 'DOTUSDT' },
  { id: 'near', rank: 18, symbol: 'near', name: 'NEAR Protocol', price: 3.84, ch1: 0.55, ch24: 3.8, ch7: 6.4, mc: 4.5e9, vol: 340e6, ath: 20.4, sup: 1.17e9, max: null, pair: 'NEARUSDT' },
  { id: 'uniswap', rank: 20, symbol: 'uni', name: 'Uniswap', price: 7.95, ch1: -0.18, ch24: 1.25, ch7: 4.9, mc: 4.77e9, vol: 230e6, ath: 44.9, sup: 600e6, max: 1e9, pair: 'UNIUSDT' },
  { id: 'pepe', rank: 22, symbol: 'pepe', name: 'Pepe', price: 0.0000118, ch1: 2.4, ch24: 13.8, ch7: 19.5, mc: 4.96e9, vol: 1.62e9, ath: 0.000028, sup: 420.69e12, max: 420.69e12, pair: 'PEPEUSDT' },
  { id: 'aptos', rank: 25, symbol: 'apt', name: 'Aptos', price: 6.18, ch1: -0.84, ch24: -5.4, ch7: -14.2, mc: 3.6e9, vol: 195e6, ath: 19.9, sup: 582e6, max: null, pair: 'APTUSDT' },
  { id: 'arbitrum', rank: 31, symbol: 'arb', name: 'Arbitrum', price: 0.585, ch1: -0.95, ch24: -6.1, ch7: -16.8, mc: 2.4e9, vol: 310e6, ath: 2.39, sup: 4.1e9, max: 10e9, pair: 'ARBUSDT' },
  { id: 'render-token', rank: 34, symbol: 'render', name: 'Render', price: 4.95, ch1: 1.12, ch24: 5.9, ch7: 12.1, mc: 2.55e9, vol: 265e6, ath: 13.5, sup: 515e6, max: 532e6, pair: 'RENDERUSDT' },
  { id: 'fetch-ai', rank: 38, symbol: 'fet', name: 'Artificial Superintelligence', price: 0.94, ch1: 0.72, ch24: 4.45, ch7: 8.7, mc: 2.28e9, vol: 245e6, ath: 3.45, sup: 2.42e9, max: 2.71e9, pair: 'FETUSDT' },
  { id: 'injective-protocol', rank: 42, symbol: 'inj', name: 'Injective', price: 16.4, ch1: -0.35, ch24: -2.4, ch7: -7.9, mc: 1.62e9, vol: 145e6, ath: 52.6, sup: 98.8e6, max: 100e6, pair: 'INJUSDT' },
  { id: 'sei-network', rank: 48, symbol: 'sei', name: 'Sei', price: 0.342, ch1: 1.44, ch24: 8.2, ch7: 15.6, mc: 1.44e9, vol: 285e6, ath: 1.14, sup: 4.2e9, max: 10e9, pair: 'SEIUSDT' },
  { id: 'optimism', rank: 52, symbol: 'op', name: 'Optimism', price: 1.18, ch1: -1.1, ch24: -6.9, ch7: -18.5, mc: 1.56e9, vol: 210e6, ath: 4.84, sup: 1.32e9, max: 4.29e9, pair: 'OPUSDT' },
  { id: 'aave', rank: 33, symbol: 'aave', name: 'Aave', price: 218.5, ch1: 0.45, ch24: 3.4, ch7: 9.8, mc: 3.28e9, vol: 295e6, ath: 661, sup: 15e6, max: 16e6, pair: 'AAVEUSDT' },
  { id: 'ondo-finance', rank: 45, symbol: 'ondo', name: 'Ondo', price: 1.09, ch1: 0.88, ch24: 6.1, ch7: 13.4, mc: 1.51e9, vol: 240e6, ath: 2.14, sup: 1.39e9, max: 10e9, pair: 'ONDOUSDT' },
  { id: 'celestia', rank: 58, symbol: 'tia', name: 'Celestia', price: 3.45, ch1: -1.25, ch24: -7.8, ch7: -21.2, mc: 1.55e9, vol: 175e6, ath: 20.85, sup: 450e6, max: null, pair: 'TIAUSDT' },
];

export function getFallbackMarketPayload() {
  const cgCoins = RAW_COINS.map((c, idx) => ({
    id: c.id,
    symbol: c.symbol,
    name: c.name,
    image: '',
    current_price: c.price,
    market_cap: c.mc,
    market_cap_rank: c.rank,
    fully_diluted_valuation: c.max ? c.max * c.price : c.mc * 1.15,
    total_volume: c.vol,
    high_24h: c.price * (1 + Math.max(0.02, Math.abs(c.ch24) / 100 + 0.015)),
    low_24h: c.price * (1 - Math.max(0.02, Math.abs(c.ch24) / 100 + 0.015)),
    price_change_percentage_1h_in_currency: c.ch1,
    price_change_percentage_24h_in_currency: c.ch24,
    price_change_percentage_7d_in_currency: c.ch7,
    circulating_supply: c.sup,
    total_supply: c.sup,
    max_supply: c.max,
    ath: c.ath,
    ath_change_percentage: ((c.price - c.ath) / c.ath) * 100,
    atl: c.price * 0.12,
    sparkline_in_7d: {
      price: generateSeries(c.price, c.ch7, 0.014, idx + 3),
    },
  }));

  const binanceMap = new Map();
  for (const c of RAW_COINS) {
    if (!c.pair) continue;
    binanceMap.set(c.pair, {
      symbol: c.pair,
      lastPrice: String(c.price),
      priceChangePercent: String(c.ch24),
      highPrice: String(c.price * 1.03),
      lowPrice: String(c.price * 0.97),
      bidPrice: String(c.price * 0.9998),
      askPrice: String(c.price * 1.0002),
      quoteVolume: String(c.vol * 0.35),
      count: Math.round(50000 + c.vol / 5000),
    });
  }

  return {
    cgCoins,
    binanceMap,
    global: {
      totalMarketCapUsd: 1.78e12,
      totalVolume24hUsd: 89.4e9,
      btcDominance: 54.4,
    },
    idrRate: 16850,
    source: 'demo',
    fetchedAt: Date.now(),
  };
}
