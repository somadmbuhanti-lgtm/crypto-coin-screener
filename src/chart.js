import { calcEMA, calcRSI, calcBollingerBands } from './indicators.js';
import { formatPrice, formatCompactNumber } from './formatters.js';

function getThemePalette() {
  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  return isLight
    ? {
        bg: '#ffffff',
        grid: 'rgba(15, 23, 42, 0.07)',
        text: '#475569',
        textStrong: '#0f172a',
        bull: '#059669',
        bullFill: 'rgba(5, 150, 105, 0.25)',
        bear: '#dc2626',
        bearFill: 'rgba(220, 38, 38, 0.25)',
        line: '#0284c7',
        lineAreaTop: 'rgba(2, 132, 199, 0.22)',
        lineAreaBottom: 'rgba(2, 132, 199, 0.0)',
        ema20: '#0284c7',
        ema50: '#d97706',
        bbLine: 'rgba(100, 116, 139, 0.45)',
        bbFill: 'rgba(100, 116, 139, 0.08)',
        rsiLine: '#0284c7',
        crosshair: 'rgba(15, 23, 42, 0.3)',
      }
    : {
        bg: '#0f151d',
        grid: 'rgba(148, 163, 184, 0.08)',
        text: '#8b9bb0',
        textStrong: '#e6edf6',
        bull: '#10b981',
        bullFill: 'rgba(16, 185, 129, 0.28)',
        bear: '#ef4444',
        bearFill: 'rgba(239, 68, 68, 0.28)',
        line: '#38bdf8',
        lineAreaTop: 'rgba(56, 189, 248, 0.22)',
        lineAreaBottom: 'rgba(56, 189, 248, 0.0)',
        ema20: '#38bdf8',
        ema50: '#f59e0b',
        bbLine: 'rgba(148, 163, 184, 0.38)',
        bbFill: 'rgba(148, 163, 184, 0.07)',
        rsiLine: '#38bdf8',
        crosshair: 'rgba(226, 232, 240, 0.32)',
      };
}

/**
 * Interactive Candlestick / Line + EMA20/50 + Bollinger Bands + Volume + RSI Canvas Chart
 */
export class DetailChartController {
  constructor(canvas, tooltipEl) {
    this.canvas = canvas;
    this.tooltipEl = tooltipEl;
    this.candles = [];
    this.mode = 'candle'; // 'candle' | 'line'
    this.showBb = false;
    this.currency = 'USD';
    this.idrRate = 16500;
    this.hoverIdx = -1;

    this._bindEvents();
  }

  setData({ candles, mode, showBb, currency, idrRate }) {
    this.candles = candles || [];
    if (mode) this.mode = mode;
    if (typeof showBb === 'boolean') this.showBb = showBb;
    if (currency) this.currency = currency;
    if (idrRate) this.idrRate = idrRate;
    this.hoverIdx = -1;
    this.render();
  }

  _bindEvents() {
    this.canvas.addEventListener('mousemove', (e) => {
      if (!this.candles.length) return;
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const padLeft = 18;
      const padRight = 84;
      const plotW = Math.max(10, rect.width - padLeft - padRight);
      const ratio = Math.max(0, Math.min(1, (x - padLeft) / plotW));
      const idx = Math.min(this.candles.length - 1, Math.max(0, Math.round(ratio * (this.candles.length - 1))));
      this.hoverIdx = idx;
      this.render();
      this._updateTooltip(e.clientX - rect.left, e.clientY - rect.top, rect.width);
    });

    this.canvas.addEventListener('mouseleave', () => {
      this.hoverIdx = -1;
      if (this.tooltipEl) this.tooltipEl.hidden = true;
      this.render();
    });
  }

  _updateTooltip(mouseX, mouseY, containerWidth) {
    if (!this.tooltipEl || this.hoverIdx < 0 || !this.candles[this.hoverIdx]) return;
    const c = this.candles[this.hoverIdx];
    const closes = this.candles.map((d) => d.close);
    const ema20 = calcEMA(closes, 20)[this.hoverIdx];
    const ema50 = calcEMA(closes, 50)[this.hoverIdx];
    const rsi = calcRSI(closes, 14)[this.hoverIdx];

    const dt = new Date(c.time);
    const timeStr = Number.isFinite(c.time)
      ? dt.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
      : `#${this.hoverIdx + 1}`;

    const fmt = (v) => formatPrice(v, this.currency, this.idrRate);
    this.tooltipEl.innerHTML = `
      <div class="tt-time">${timeStr}</div>
      <div class="tt-grid">
        <span>O: <strong>${fmt(c.open)}</strong></span>
        <span>H: <strong>${fmt(c.high)}</strong></span>
        <span>L: <strong>${fmt(c.low)}</strong></span>
        <span>C: <strong>${fmt(c.close)}</strong></span>
      </div>
      <div class="tt-meta">
        ${c.volume > 0 ? `<span>Vol: ${formatCompactNumber(c.volume)}</span>` : ''}
        ${ema20 !== null ? `<span style="color:var(--accent)">EMA20: ${fmt(ema20)}</span>` : ''}
        ${ema50 !== null ? `<span style="color:var(--amber)">EMA50: ${fmt(ema50)}</span>` : ''}
        ${rsi !== null ? `<span>RSI: <strong>${rsi.toFixed(1)}</strong></span>` : ''}
      </div>
    `;
    this.tooltipEl.hidden = false;
    const leftPos = mouseX > containerWidth * 0.62 ? Math.max(8, mouseX - 220) : Math.min(containerWidth - 220, mouseX + 14);
    this.tooltipEl.style.left = `${leftPos}px`;
    this.tooltipEl.style.top = `${Math.max(8, Math.min(140, mouseY - 20))}px`;
  }

  render() {
    const canvas = this.canvas;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const W = rect.width;
    const H = rect.height;
    const pal = getThemePalette();

    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, H);

    const data = this.candles;
    if (!data.length) return;

    const hasVolume = data.some((d) => d.volume > 0);
    const padLeft = 18;
    const padRight = 84;
    const padTop = 14;
    const padBottom = 24;

    const plotW = W - padLeft - padRight;
    const totalPlotH = H - padTop - padBottom;

    // Split heights: Price (62% or 72% if no volume), Volume (14% if hasVolume), RSI (22%)
    const rsiH = Math.max(48, Math.round(totalPlotH * 0.22));
    const volH = hasVolume ? Math.max(32, Math.round(totalPlotH * 0.14)) : 0;
    const gap = 8;
    const priceH = totalPlotH - rsiH - volH - (hasVolume ? gap * 2 : gap);

    const priceTop = padTop;
    const volTop = priceTop + priceH + gap;
    const rsiTop = volTop + (hasVolume ? volH + gap : 0);

    const closes = data.map((d) => d.close);
    const ema20 = calcEMA(closes, 20);
    const ema50 = calcEMA(closes, 50);
    const bb = this.showBb ? calcBollingerBands(closes, 20, 2) : null;
    const rsiArr = calcRSI(closes, 14);

    // Price range
    let minP = Infinity;
    let maxP = -Infinity;
    for (let i = 0; i < data.length; i++) {
      const lo = this.mode === 'candle' ? data[i].low : data[i].close;
      const hi = this.mode === 'candle' ? data[i].high : data[i].close;
      if (lo < minP) minP = lo;
      if (hi > maxP) maxP = hi;
      if (bb && bb.lower[i] !== null && bb.lower[i] < minP) minP = bb.lower[i];
      if (bb && bb.upper[i] !== null && bb.upper[i] > maxP) maxP = bb.upper[i];
    }
    if (minP === maxP) {
      minP *= 0.99;
      maxP *= 1.01;
    }
    const pPad = (maxP - minP) * 0.08;
    minP -= pPad;
    maxP += pPad;

    const xFor = (i) =>
      data.length === 1 ? padLeft + plotW / 2 : padLeft + (i / (data.length - 1)) * plotW;
    const yPrice = (val) => priceTop + ((maxP - val) / (maxP - minP)) * priceH;

    // Price horizontal grid + axis labels
    ctx.font = '10.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const gridSteps = 4;
    for (let s = 0; s <= gridSteps; s++) {
      const pVal = minP + ((maxP - minP) * s) / gridSteps;
      const y = yPrice(pVal);
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(W - padRight, y);
      ctx.stroke();

      ctx.fillStyle = pal.text;
      ctx.fillText(formatPrice(pVal, this.currency, this.idrRate), W - padRight + 6, y);
    }

    // Bollinger Bands overlay
    if (bb) {
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < data.length; i++) {
        if (bb.upper[i] === null) continue;
        const x = xFor(i);
        const y = yPrice(bb.upper[i]);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      }
      for (let i = data.length - 1; i >= 0; i--) {
        if (bb.lower[i] === null) continue;
        ctx.lineTo(xFor(i), yPrice(bb.lower[i]));
      }
      ctx.closePath();
      ctx.fillStyle = pal.bbFill;
      ctx.fill();

      [bb.upper, bb.lower].forEach((band) => {
        ctx.beginPath();
        let st = false;
        for (let i = 0; i < data.length; i++) {
          if (band[i] === null) continue;
          const x = xFor(i);
          const y = yPrice(band[i]);
          if (!st) {
            ctx.moveTo(x, y);
            st = true;
          } else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = pal.bbLine;
        ctx.lineWidth = 1;
        ctx.stroke();
      });
    }

    // Candles or Line
    if (this.mode === 'candle') {
      const step = plotW / Math.max(1, data.length);
      const bodyW = Math.max(2, Math.min(9, step * 0.65));
      for (let i = 0; i < data.length; i++) {
        const d = data[i];
        const x = xFor(i);
        const isBull = d.close >= d.open;
        const color = isBull ? pal.bull : pal.bear;
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 1;

        ctx.beginPath();
        ctx.moveTo(x, yPrice(d.high));
        ctx.lineTo(x, yPrice(d.low));
        ctx.stroke();

        const yOpen = yPrice(d.open);
        const yClose = yPrice(d.close);
        const top = Math.min(yOpen, yClose);
        const h = Math.max(1.5, Math.abs(yClose - yOpen));
        ctx.fillRect(x - bodyW / 2, top, bodyW, h);
      }
    } else {
      const grad = ctx.createLinearGradient(0, priceTop, 0, priceTop + priceH);
      grad.addColorStop(0, pal.lineAreaTop);
      grad.addColorStop(1, pal.lineAreaBottom);

      ctx.beginPath();
      for (let i = 0; i < data.length; i++) {
        const x = xFor(i);
        const y = yPrice(data[i].close);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = pal.line;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.lineTo(xFor(data.length - 1), priceTop + priceH);
      ctx.lineTo(xFor(0), priceTop + priceH);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // EMA 20 & EMA 50 overlays
    const drawOverlay = (arr, color) => {
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < arr.length; i++) {
        if (arr[i] === null) continue;
        const x = xFor(i);
        const y = yPrice(arr[i]);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    };
    drawOverlay(ema20, pal.ema20);
    drawOverlay(ema50, pal.ema50);

    // Volume Pane
    if (hasVolume) {
      let maxVol = 0;
      for (const d of data) if (d.volume > maxVol) maxVol = d.volume;
      const barW = Math.max(1.5, Math.min(8, (plotW / data.length) * 0.65));
      for (let i = 0; i < data.length; i++) {
        const d = data[i];
        const vh = maxVol > 0 ? (d.volume / maxVol) * volH : 0;
        ctx.fillStyle = d.close >= d.open ? pal.bullFill : pal.bearFill;
        ctx.fillRect(xFor(i) - barW / 2, volTop + volH - vh, barW, vh);
      }
      ctx.fillStyle = pal.text;
      ctx.fillText('VOL', W - padRight + 6, volTop + 8);
    }

    // RSI (14) Sub-pane
    const yRsi = (r) => rsiTop + ((100 - r) / 100) * rsiH;
    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1;
    [70, 50, 30].forEach((lvl) => {
      const y = yRsi(lvl);
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(W - padRight, y);
      ctx.stroke();
      ctx.restore();
      if (lvl !== 50) {
        ctx.fillStyle = pal.text;
        ctx.fillText(String(lvl), W - padRight + 6, y);
      }
    });

    ctx.beginPath();
    let rsiStarted = false;
    for (let i = 0; i < rsiArr.length; i++) {
      if (rsiArr[i] === null) continue;
      const x = xFor(i);
      const y = yRsi(rsiArr[i]);
      if (!rsiStarted) {
        ctx.moveTo(x, y);
        rsiStarted = true;
      } else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = pal.rsiLine;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Time ticks bottom
    ctx.fillStyle = pal.text;
    const tickCount = 5;
    for (let tIdx = 0; tIdx < tickCount; tIdx++) {
      const i = Math.round((tIdx / (tickCount - 1)) * (data.length - 1));
      const d = data[i];
      if (!d || !Number.isFinite(d.time)) continue;
      const label = new Date(d.time).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      });
      ctx.textAlign = tIdx === 0 ? 'left' : tIdx === tickCount - 1 ? 'right' : 'center';
      ctx.fillText(label, xFor(i), H - 8);
    }

    // Hover crosshair
    if (this.hoverIdx >= 0 && this.hoverIdx < data.length) {
      const hx = xFor(this.hoverIdx);
      const hy = yPrice(data[this.hoverIdx].close);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = pal.crosshair;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, padTop);
      ctx.lineTo(hx, rsiTop + rsiH);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(padLeft, hy);
      ctx.lineTo(W - padRight, hy);
      ctx.stroke();
      ctx.restore();
    }
  }
}

/**
 * Render normalized 7D percentage comparison chart for 2–4 coins.
 */
export function renderComparisonChart(canvas, coins) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const W = rect.width;
  const H = rect.height;
  const pal = getThemePalette();
  const colors = ['#38bdf8', '#10b981', '#f59e0b', '#f43f5e'];

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);

  const seriesList = coins
    .map((c, idx) => {
      const sp = c.sparkline || [];
      if (sp.length < 2 || sp[0] <= 0) return null;
      const base = sp[0];
      return {
        symbol: c.symbol,
        color: colors[idx % colors.length],
        pts: sp.map((p) => ((p - base) / base) * 100),
      };
    })
    .filter(Boolean);

  if (!seriesList.length) return;

  let minV = 0;
  let maxV = 0;
  for (const s of seriesList) {
    for (const v of s.pts) {
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
  }
  const span = Math.max(2, maxV - minV);
  minV -= span * 0.08;
  maxV += span * 0.08;

  const padL = 12;
  const padR = 54;
  const padT = 18;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const yFor = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;

  // Grid + 0% baseline
  ctx.font = '11px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  [minV, (minV + maxV) / 2, 0, maxV].forEach((lvl) => {
    const y = yFor(lvl);
    ctx.strokeStyle = lvl === 0 ? pal.crosshair : pal.grid;
    ctx.lineWidth = lvl === 0 ? 1.2 : 1;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(W - padR, y);
    ctx.stroke();
    ctx.fillStyle = pal.text;
    ctx.fillText(`${lvl >= 0 ? '+' : ''}${lvl.toFixed(1)}%`, W - padR + 6, y);
  });

  // Lines
  for (const s of seriesList) {
    ctx.beginPath();
    for (let i = 0; i < s.pts.length; i++) {
      const x = padL + (i / (s.pts.length - 1)) * plotW;
      const y = yFor(s.pts[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Legend
  let lx = padL;
  ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
  for (const s of seriesList) {
    const last = s.pts[s.pts.length - 1];
    const label = `${s.symbol} (${last >= 0 ? '+' : ''}${last.toFixed(1)}%)`;
    ctx.fillStyle = s.color;
    ctx.fillRect(lx, 6, 10, 10);
    ctx.fillStyle = pal.textStrong;
    ctx.fillText(label, lx + 15, 11);
    lx += ctx.measureText(label).width + 28;
  }
}

/**
 * Generate crisp inline SVG sparkline HTML string.
 */
export function buildSparklineSvg(prices, isPositive) {
  if (!Array.isArray(prices) || prices.length < 2) {
    return '<span class="muted">—</span>';
  }
  const w = 74;
  const h = 24;
  const pad = 2;
  // Downsample to ~32 points for crisp SVG performance
  const step = Math.max(1, Math.floor(prices.length / 32));
  const sampled = [];
  for (let i = 0; i < prices.length; i += step) sampled.push(prices[i]);
  if (sampled[sampled.length - 1] !== prices[prices.length - 1]) {
    sampled.push(prices[prices.length - 1]);
  }

  let min = Infinity;
  let max = -Infinity;
  for (const p of sampled) {
    if (p < min) min = p;
    if (p > max) max = p;
  }
  const span = max - min || 1;
  const points = sampled
    .map((p, idx) => {
      const x = (idx / (sampled.length - 1)) * w;
      const y = pad + (1 - (p - min) / span) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const stroke = isPositive ? 'var(--green)' : 'var(--red)';
  return `<svg class="sparkline-svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" points="${points}"/></svg>`;
}
