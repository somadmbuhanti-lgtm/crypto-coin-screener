import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcSMA,
  calcEMA,
  calcRSI,
  calcMACD,
  calcBollingerBands,
  calcATR,
  calcVolumeSpike,
  analyzeTechnicalSeries,
} from '../src/indicators.js';

test('calcSMA computes exact rolling average', () => {
  const sma = calcSMA([10, 20, 30, 40, 50], 3);
  assert.deepEqual(sma, [null, null, 20, 30, 40]);
});

test('calcEMA seeds with SMA and updates monotonically on uptrend', () => {
  const ema = calcEMA([10, 12, 14, 16, 18, 20], 3);
  assert.equal(ema[0], null);
  assert.equal(ema[1], null);
  assert.equal(ema[2], 12); // SMA(10,12,14)
  assert.ok(ema[3] > ema[2] && ema[4] > ema[3] && ema[5] > ema[4]);
});

test('calcRSI returns 100 on strictly rising prices and low values on falling prices', () => {
  const rising = Array.from({ length: 20 }, (_, i) => 100 + i * 2);
  const rsiUp = calcRSI(rising, 14);
  assert.equal(rsiUp[14], 100);
  assert.equal(rsiUp[19], 100);

  const falling = Array.from({ length: 20 }, (_, i) => 200 - i * 3);
  const rsiDown = calcRSI(falling, 14);
  assert.equal(rsiDown[19], 0);

  const flat = Array.from({ length: 20 }, () => 50);
  const rsiFlat = calcRSI(flat, 14);
  assert.equal(rsiFlat[19], 50);
});

test('calcMACD produces positive histogram on accelerating uptrend', () => {
  const series = Array.from({ length: 50 }, (_, i) => 100 + i * i * 0.15);
  const { macdLine, signalLine, histogram } = calcMACD(series, 12, 26, 9);
  const last = series.length - 1;
  assert.ok(macdLine[last] > 0);
  assert.ok(signalLine[last] > 0);
  assert.ok(histogram[last] > 0);
});

test('calcBollingerBands yields percentB > 1 when price breaks above upper band', () => {
  const base = Array.from({ length: 24 }, () => 100);
  base.push(130);
  const bb = calcBollingerBands(base, 20, 2);
  const last = base.length - 1;
  assert.ok(bb.upper[last] > bb.middle[last]);
  assert.ok(bb.lower[last] < bb.middle[last]);
  assert.ok(bb.percentB[last] > 1);
});

test('calcATR and calcVolumeSpike detect candle volatility and volume spike', () => {
  const candles = Array.from({ length: 25 }, (_, i) => ({
    open: 100,
    high: 102,
    low: 98,
    close: 101,
    volume: i === 24 ? 500 : 100,
  }));
  const atr = calcATR(candles, 14);
  assert.ok(Math.abs(atr[24] - 4) < 0.01);

  const spike = calcVolumeSpike(candles, 20);
  assert.equal(spike.ratio, 5);
});

test('analyzeTechnicalSeries detects strong_bull trend on steady rally', () => {
  const prices = Array.from({ length: 80 }, (_, i) => 10 * Math.pow(1.01, i));
  const summary = analyzeTechnicalSeries(prices);
  assert.equal(summary.trend, 'strong_bull');
  assert.ok(summary.rsi14 > 70);
  assert.ok(summary.ema20 > summary.ema50);
});
