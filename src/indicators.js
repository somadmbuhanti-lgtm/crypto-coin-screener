/**
 * Technical indicators calculation engine (TradingView-aligned formulas).
 * Pure functions that work in both Browser ES modules and Node.js tests.
 */

export function calcSMA(values, period) {
  const n = values.length;
  const out = new Array(n).fill(null);
  if (!Array.isArray(values) || period <= 0 || n < period) return out;

  let sum = 0;
  for (let i = 0; i < n; i++) {
    const val = Number(values[i]);
    if (!Number.isFinite(val)) continue;
    sum += val;
    if (i >= period) {
      sum -= Number(values[i - period]);
    }
    if (i >= period - 1) {
      out[i] = sum / period;
    }
  }
  return out;
}

export function calcEMA(values, period) {
  const n = values.length;
  const out = new Array(n).fill(null);
  if (!Array.isArray(values) || period <= 0 || n < period) return out;

  let sum = 0;
  for (let i = 0; i < period; i++) {
    const val = Number(values[i]);
    if (!Number.isFinite(val)) return out;
    sum += val;
  }

  const k = 2 / (period + 1);
  let prevEma = sum / period;
  out[period - 1] = prevEma;

  for (let i = period; i < n; i++) {
    const val = Number(values[i]);
    if (!Number.isFinite(val)) {
      out[i] = prevEma;
      continue;
    }
    prevEma = val * k + prevEma * (1 - k);
    out[i] = prevEma;
  }
  return out;
}

/**
 * Wilder's RSI (Relative Strength Index).
 */
export function calcRSI(values, period = 14) {
  const n = values.length;
  const out = new Array(n).fill(null);
  if (!Array.isArray(values) || period <= 0 || n <= period) return out;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = Number(values[i]) - Number(values[i - 1]);
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  const toRsi = (g, l) => {
    if (g === 0 && l === 0) return 50;
    if (l === 0) return 100;
    const rs = g / l;
    return 100 - 100 / (1 + rs);
  };

  out[period] = toRsi(avgGain, avgLoss);

  for (let i = period + 1; i < n; i++) {
    const diff = Number(values[i]) - Number(values[i - 1]);
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = toRsi(avgGain, avgLoss);
  }

  return out;
}

export function calcMACD(values, fast = 12, slow = 26, signalPeriod = 9) {
  const n = values.length;
  const macdLine = new Array(n).fill(null);
  const signalLine = new Array(n).fill(null);
  const histogram = new Array(n).fill(null);

  if (!Array.isArray(values) || n < slow + signalPeriod) {
    return { macdLine, signalLine, histogram };
  }

  const emaFast = calcEMA(values, fast);
  const emaSlow = calcEMA(values, slow);

  const validMacd = [];
  let firstValidIdx = -1;
  for (let i = 0; i < n; i++) {
    if (emaFast[i] !== null && emaSlow[i] !== null) {
      const m = emaFast[i] - emaSlow[i];
      macdLine[i] = m;
      validMacd.push(m);
      if (firstValidIdx === -1) firstValidIdx = i;
    }
  }

  const emaSig = calcEMA(validMacd, signalPeriod);
  for (let j = 0; j < emaSig.length; j++) {
    if (emaSig[j] !== null) {
      const idx = firstValidIdx + j;
      signalLine[idx] = emaSig[j];
      histogram[idx] = macdLine[idx] - emaSig[j];
    }
  }

  return { macdLine, signalLine, histogram };
}

export function calcBollingerBands(values, period = 20, mult = 2) {
  const n = values.length;
  const upper = new Array(n).fill(null);
  const middle = calcSMA(values, period);
  const lower = new Array(n).fill(null);
  const bandwidth = new Array(n).fill(null);
  const percentB = new Array(n).fill(null);

  if (!Array.isArray(values) || n < period) {
    return { upper, middle, lower, bandwidth, percentB };
  }

  for (let i = period - 1; i < n; i++) {
    const mean = middle[i];
    if (mean === null) continue;
    let sqSum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const d = Number(values[j]) - mean;
      sqSum += d * d;
    }
    const std = Math.sqrt(sqSum / period);
    const up = mean + mult * std;
    const lo = mean - mult * std;
    upper[i] = up;
    lower[i] = lo;
    bandwidth[i] = mean > 0 ? ((up - lo) / mean) * 100 : 0;
    const span = up - lo;
    percentB[i] = span > 0 ? (Number(values[i]) - lo) / span : 0.5;
  }

  return { upper, middle, lower, bandwidth, percentB };
}

export function calcATR(candles, period = 14) {
  const n = candles.length;
  const atr = new Array(n).fill(null);
  if (!Array.isArray(candles) || n <= period) return atr;

  const tr = new Array(n).fill(0);
  tr[0] = candles[0].high - candles[0].low;
  for (let i = 1; i < n; i++) {
    const c = candles[i];
    const prevClose = candles[i - 1].close;
    tr[i] = Math.max(
      c.high - c.low,
      Math.abs(c.high - prevClose),
      Math.abs(c.low - prevClose)
    );
  }

  let trSum = 0;
  for (let i = 1; i <= period; i++) {
    trSum += tr[i];
  }
  let prevAtr = trSum / period;
  atr[period] = prevAtr;

  for (let i = period + 1; i < n; i++) {
    prevAtr = (prevAtr * (period - 1) + tr[i]) / period;
    atr[i] = prevAtr;
  }

  return atr;
}

export function calcRealizedVolatility(closes) {
  if (!Array.isArray(closes) || closes.length < 10) return null;
  const returns = [];
  for (let i = 1; i < closes.length; i++) {
    const prev = Number(closes[i - 1]);
    const curr = Number(closes[i]);
    if (prev > 0 && curr > 0) {
      returns.push(Math.log(curr / prev));
    }
  }
  if (returns.length < 2) return null;
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance =
    returns.reduce((acc, r) => acc + (r - mean) * (r - mean), 0) /
    (returns.length - 1);
  // Standard deviation of hourly log returns as %
  return Math.sqrt(variance) * Math.sqrt(returns.length) * 100;
}

export function calcVolumeSpike(candles, lookback = 20) {
  if (!Array.isArray(candles) || candles.length < lookback + 2) {
    return { latestVolume: null, avgVolume: null, ratio: null };
  }
  // Use second-to-last candle if last candle is incomplete? Compare max of last two vs prior 20 avg
  const lastIdx = candles.length - 1;
  const prevClosedIdx = candles.length - 2;
  const latestClosedVol = candles[prevClosedIdx].volume;
  const liveVol = candles[lastIdx].volume;
  const refVol = Math.max(latestClosedVol, liveVol);

  const start = Math.max(0, prevClosedIdx - lookback);
  let sum = 0;
  let count = 0;
  for (let i = start; i < prevClosedIdx; i++) {
    sum += candles[i].volume;
    count++;
  }
  const avgVolume = count > 0 ? sum / count : 0;
  const ratio = avgVolume > 0 ? refVol / avgVolume : null;

  return {
    latestVolume: refVol,
    avgVolume,
    ratio,
  };
}

export function calcSupportResistance(valuesOrCandles, lookback = 48) {
  if (!Array.isArray(valuesOrCandles) || valuesOrCandles.length < 5) {
    return { support: null, resistance: null, pivot: null };
  }
  const slice = valuesOrCandles.slice(-lookback);
  const isCandle = typeof slice[0] === 'object' && slice[0] !== null;
  let high = -Infinity;
  let low = Infinity;
  let lastClose = 0;

  for (const item of slice) {
    const h = isCandle ? item.high : Number(item);
    const l = isCandle ? item.low : Number(item);
    const c = isCandle ? item.close : Number(item);
    if (h > high) high = h;
    if (l < low) low = l;
    lastClose = c;
  }

  const pivot = (high + low + lastClose) / 3;
  return {
    support: low,
    resistance: high,
    pivot,
    r1: 2 * pivot - low,
    s1: 2 * pivot - high,
  };
}

export function lastValid(arr) {
  if (!Array.isArray(arr)) return null;
  for (let i = arr.length - 1; i >= 0; i--) {
    if (arr[i] !== null && arr[i] !== undefined && Number.isFinite(arr[i])) {
      return arr[i];
    }
  }
  return null;
}

export function prevValid(arr) {
  if (!Array.isArray(arr)) return null;
  let foundLast = false;
  for (let i = arr.length - 1; i >= 0; i--) {
    if (arr[i] !== null && arr[i] !== undefined && Number.isFinite(arr[i])) {
      if (!foundLast) {
        foundLast = true;
      } else {
        return arr[i];
      }
    }
  }
  return null;
}

/**
 * Full technical summary from a price array (e.g. 168 hourly prices) and optional OHLCV candles.
 */
export function analyzeTechnicalSeries(prices, candles = null) {
  const clean = (prices || [])
    .map(Number)
    .filter((x) => Number.isFinite(x) && x > 0);

  if (clean.length < 15) {
    return {
      rsi14: null,
      prevRsi14: null,
      ema20: null,
      ema50: null,
      ema200: null,
      macdLine: null,
      macdSignal: null,
      macdHistogram: null,
      macdCross: 'none',
      bbUpper: null,
      bbMiddle: null,
      bbLower: null,
      bbBandwidth: null,
      bbPercentB: null,
      volatility7d: null,
      trend: 'neutral',
      atrPercent: null,
      volumeSpikeRatio: null,
      support: null,
      resistance: null,
    };
  }

  const rsiArr = calcRSI(clean, 14);
  const ema20Arr = calcEMA(clean, 20);
  const ema50Arr = calcEMA(clean, 50);
  const ema200Arr = clean.length >= 200 ? calcEMA(clean, 200) : [];
  const macd = calcMACD(clean, 12, 26, 9);
  const bb = calcBollingerBands(clean, 20, 2);

  const price = clean[clean.length - 1];
  const rsi14 = lastValid(rsiArr);
  const prevRsi14 = prevValid(rsiArr);
  const ema20 = lastValid(ema20Arr);
  const ema50 = lastValid(ema50Arr);
  const ema200 = lastValid(ema200Arr);

  const macdLine = lastValid(macd.macdLine);
  const macdSignal = lastValid(macd.signalLine);
  const macdHistogram = lastValid(macd.histogram);
  const prevHist = prevValid(macd.histogram);

  let macdCross = 'none';
  if (macdHistogram !== null && prevHist !== null) {
    if (prevHist <= 0 && macdHistogram > 0) macdCross = 'bullish_cross';
    else if (prevHist >= 0 && macdHistogram < 0) macdCross = 'bearish_cross';
    else if (macdHistogram > 0) macdCross = 'bullish';
    else if (macdHistogram < 0) macdCross = 'bearish';
  }

  let trend = 'neutral';
  if (ema20 !== null && ema50 !== null) {
    if (price > ema20 && ema20 > ema50) {
      trend = macdHistogram !== null && macdHistogram > 0 ? 'strong_bull' : 'bullish';
    } else if (price > ema20 && ema20 <= ema50) {
      trend = 'recovery';
    } else if (price < ema20 && ema20 < ema50) {
      trend = macdHistogram !== null && macdHistogram < 0 ? 'strong_bear' : 'bearish';
    } else if (price < ema20 && ema20 >= ema50) {
      trend = 'pullback';
    }
  }

  const volatility7d = calcRealizedVolatility(clean);
  const sr = calcSupportResistance(candles || clean, 48);

  let atrPercent = null;
  let volumeSpikeRatio = null;
  if (Array.isArray(candles) && candles.length >= 22) {
    const atrArr = calcATR(candles, 14);
    const latestAtr = lastValid(atrArr);
    const lastClose = candles[candles.length - 1].close;
    if (latestAtr !== null && lastClose > 0) {
      atrPercent = (latestAtr / lastClose) * 100;
    }
    const volInfo = calcVolumeSpike(candles, 20);
    volumeSpikeRatio = volInfo.ratio;
  }

  return {
    rsi14,
    prevRsi14,
    ema20,
    ema50,
    ema200,
    macdLine,
    macdSignal,
    macdHistogram,
    macdCross,
    bbUpper: lastValid(bb.upper),
    bbMiddle: lastValid(bb.middle),
    bbLower: lastValid(bb.lower),
    bbBandwidth: lastValid(bb.bandwidth),
    bbPercentB: lastValid(bb.percentB),
    volatility7d,
    trend,
    atrPercent,
    volumeSpikeRatio,
    support: sr.support,
    resistance: sr.resistance,
    pivot: sr.pivot,
  };
}
