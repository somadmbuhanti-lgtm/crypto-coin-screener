(() => {
  "use strict";

  const API_BASES = [
    "https://data-api.binance.vision/api/v3",
    "https://api.binance.com/api/v3",
  ];

  const EXCHANGE_CACHE_KEY = "bss_spot_usdt_symbols_v1";
  const THEME_STORAGE_KEY = "bss_theme_v1";
  const EXCHANGE_TTL_MS = 6 * 60 * 60 * 1000;
  const INDICATOR_TTL_MS = 2 * 60 * 1000;
  const PAGE_STEP = 60;

  const STABLE_BASES = new Set([
    "USDC", "FDUSD", "TUSD", "USDP", "BUSD", "DAI", "AEUR",
    "EUR", "EURI", "USD1", "RLUSD", "BFUSD", "USDE", "PYUSD",
    "USDS", "USTC", "PAX", "SUSD", "USDD", "GUSD"
  ]);

  const state = {
    coins: [],
    filtered: [],
    visibleLimit: PAGE_STEP,
    sortKey: "quoteVolume",
    sortDir: "desc",
    activePreset: "all",
    timeframe: "1h",
    scanRunId: 0,
    isScanning: false,
    autoTimer: null,
    activeModalSymbol: null,
    activeModalTf: "1h",
    modalCandles: [],
    indicatorCache: new Map(), // key: `${symbol}_${tf}` -> { rsi, ema20, ema50, emaLabel, emaOrder, volSpike, candles, ts }
  };

  const el = {
    statusDot: document.getElementById("statusDot"),
    statusText: document.getElementById("statusText"),
    errorBanner: document.getElementById("errorBanner"),
    errorText: document.getElementById("errorText"),
    retryBtn: document.getElementById("retryBtn"),
    refreshBtn: document.getElementById("refreshBtn"),
    autoRefreshSelect: document.getElementById("autoRefreshSelect"),
    themeBtn: document.getElementById("themeBtn"),
    searchInput: document.getElementById("searchInput"),
    biasSelect: document.getElementById("biasSelect"),
    minVolSelect: document.getElementById("minVolSelect"),
    changeSelect: document.getElementById("changeSelect"),
    rsiSelect: document.getElementById("rsiSelect"),
    emaSelect: document.getElementById("emaSelect"),
    tfSelect: document.getElementById("tfSelect"),
    hideStableCheck: document.getElementById("hideStableCheck"),
    spikeOnlyCheck: document.getElementById("spikeOnlyCheck"),
    scanProgress: document.getElementById("scanProgress"),
    scanCountSelect: document.getElementById("scanCountSelect"),
    scanBtn: document.getElementById("scanBtn"),
    resetBtn: document.getElementById("resetBtn"),
    statTotal: document.getElementById("statTotal"),
    statFiltered: document.getElementById("statFiltered"),
    statBreadth: document.getElementById("statBreadth"),
    statBias: document.getElementById("statBias"),
    statScanned: document.getElementById("statScanned"),
    tableBody: document.getElementById("tableBody"),
    pageInfo: document.getElementById("pageInfo"),
    showMoreBtn: document.getElementById("showMoreBtn"),
    detailModal: document.getElementById("detailModal"),
    modalIcon: document.getElementById("modalIcon"),
    modalTitle: document.getElementById("modalTitle"),
    modalSubtitle: document.getElementById("modalSubtitle"),
    modalTfTabs: document.getElementById("modalTfTabs"),
    closeModalBtn: document.getElementById("closeModalBtn"),
    chartInfo: document.getElementById("chartInfo"),
    candleCanvas: document.getElementById("candleCanvas"),
    modalMetrics: document.getElementById("modalMetrics"),
    binanceSpotLink: document.getElementById("binanceSpotLink"),
  };

  /* -------------------- Utilities -------------------- */
  function safeStorageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function safeStorageSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage failures on restricted file:// origins
    }
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  }

  function decimalsFromTickSize(tickSize) {
    if (!tickSize) return null;
    const idx = tickSize.indexOf("1");
    const dot = tickSize.indexOf(".");
    if (dot === -1 || idx < dot) return 2;
    return Math.min(8, Math.max(2, idx - dot));
  }

  function formatPrice(val, tickDecimals = null) {
    if (!Number.isFinite(val)) return "-";
    let decimals = tickDecimals;
    if (decimals === null) {
      if (val >= 1000) decimals = 2;
      else if (val >= 1) decimals = 4;
      else if (val >= 0.01) decimals = 5;
      else if (val >= 0.0001) decimals = 6;
      else decimals = 8;
    }
    return "$" + val.toLocaleString("en-US", {
      minimumFractionDigits: Math.min(decimals, 2),
      maximumFractionDigits: decimals,
    });
  }

  function formatCompactUSD(val) {
    if (!Number.isFinite(val)) return "-";
    if (val >= 1e9) return "$" + (val / 1e9).toFixed(2) + "B";
    if (val >= 1e6) return "$" + (val / 1e6).toFixed(2) + "M";
    if (val >= 1e3) return "$" + (val / 1e3).toFixed(1) + "K";
    return "$" + val.toFixed(0);
  }

  function formatPct(val) {
    if (!Number.isFinite(val)) return "-";
    const sign = val > 0 ? "+" : "";
    return `${sign}${val.toFixed(2)}%`;
  }

  function setStatus(mode, text) {
    el.statusDot.className = `dot ${mode}`;
    el.statusText.textContent = text;
  }

  function showError(msg) {
    el.errorText.textContent = msg;
    el.errorBanner.classList.add("visible");
  }

  function clearError() {
    el.errorBanner.classList.remove("visible");
  }

  /* -------------------- Binance Spot API -------------------- */
  async function fetchBinance(path, timeoutMs = 12000) {
    let lastError = null;
    for (const base of API_BASES) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(`${base}${path}`, { signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return await res.json();
      } catch (err) {
        clearTimeout(timer);
        lastError = err;
      }
    }
    throw lastError || new Error("Gagal terhubung ke API Binance Spot");
  }

  async function loadSpotWhitelist() {
    const cachedRaw = safeStorageGet(EXCHANGE_CACHE_KEY);
    if (cachedRaw) {
      try {
        const parsed = JSON.parse(cachedRaw);
        if (parsed && Date.now() - parsed.ts < EXCHANGE_TTL_MS && Array.isArray(parsed.list)) {
          return new Map(parsed.list);
        }
      } catch {
        // Ignore broken cache
      }
    }

    const ex = await fetchBinance("/exchangeInfo?permissions=SPOT&showPermissionSets=false", 15000);
    const entries = [];
    for (const sym of ex.symbols || []) {
      if (sym.status === "TRADING" && sym.quoteAsset === "USDT" && sym.isSpotTradingAllowed !== false) {
        const priceFilter = (sym.filters || []).find((f) => f.filterType === "PRICE_FILTER");
        const tickDec = decimalsFromTickSize(priceFilter ? priceFilter.tickSize : null);
        entries.push([sym.symbol, { baseAsset: sym.baseAsset, tickDecimals: tickDec }]);
      }
    }

    safeStorageSet(EXCHANGE_CACHE_KEY, JSON.stringify({ ts: Date.now(), list: entries }));
    return new Map(entries);
  }

  async function loadMarketData({ autoScan = true } = {}) {
    setStatus("loading", "Memuat Spot Binance...");
    clearError();
    el.refreshBtn.disabled = true;

    try {
      const [spotMap, tickers] = await Promise.all([
        loadSpotWhitelist(),
        fetchBinance("/ticker/24hr", 15000),
      ]);

      const coins = [];
      for (const t of tickers) {
        const meta = spotMap.get(t.symbol);
        if (!meta) continue;
        const price = parseFloat(t.lastPrice);
        const quoteVolume = parseFloat(t.quoteVolume);
        if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(quoteVolume)) continue;

        const high = parseFloat(t.highPrice);
        const low = parseFloat(t.lowPrice);
        const open = parseFloat(t.openPrice);
        const bid = parseFloat(t.bidPrice);
        const ask = parseFloat(t.askPrice);
        const change = parseFloat(t.priceChangePercent);
        const baseVolume = parseFloat(t.volume);
        const count = Number(t.count) || 0;
        const rangePos = high > low ? Math.max(0, Math.min(100, ((price - low) / (high - low)) * 100)) : 50;
        const spreadPct = ask > 0 && bid > 0 ? ((ask - bid) / ask) * 100 : 0;

        coins.push({
          symbol: t.symbol,
          baseAsset: meta.baseAsset,
          tickDecimals: meta.tickDecimals,
          isStable: STABLE_BASES.has(meta.baseAsset),
          price,
          change: Number.isFinite(change) ? change : 0,
          high: Number.isFinite(high) ? high : price,
          low: Number.isFinite(low) ? low : price,
          open: Number.isFinite(open) ? open : price,
          bid: Number.isFinite(bid) ? bid : price,
          ask: Number.isFinite(ask) ? ask : price,
          spreadPct,
          baseVolume: Number.isFinite(baseVolume) ? baseVolume : 0,
          quoteVolume,
          count,
          rangePos,
        });
      }

      coins.sort((a, b) => b.quoteVolume - a.quoteVolume);
      state.coins = coins;
      applyFiltersAndRender();

      const nowStr = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      setStatus("live", `${coins.length} Spot USDT • ${nowStr}`);

      if (autoScan) {
        const targetCount = Number(el.scanCountSelect.value) || 60;
        scanIndicators(targetCount);
      }
    } catch (err) {
      setStatus("error", "Koneksi gagal");
      showError(`Tidak dapat memuat data Binance Spot (${err.message}). Pastikan koneksi internet aktif.`);
    } finally {
      el.refreshBtn.disabled = false;
    }
  }

  /* -------------------- Technical Indicators -------------------- */
  function calcEMA(values, period) {
    const out = new Array(values.length).fill(null);
    if (values.length < period) return out;

    let sum = 0;
    for (let i = 0; i < period; i++) sum += values[i];
    let ema = sum / period;
    out[period - 1] = ema;

    const k = 2 / (period + 1);
    for (let i = period; i < values.length; i++) {
      ema = values[i] * k + ema * (1 - k);
      out[i] = ema;
    }
    return out;
  }

  function calcRSI(closes, period = 14) {
    if (closes.length < period + 2) return null;

    let gainSum = 0;
    let lossSum = 0;
    for (let i = 1; i <= period; i++) {
      const diff = closes[i] - closes[i - 1];
      if (diff > 0) gainSum += diff;
      else lossSum += -diff;
    }

    let avgGain = gainSum / period;
    let avgLoss = lossSum / period;

    for (let i = period + 1; i < closes.length; i++) {
      const diff = closes[i] - closes[i - 1];
      const gain = diff > 0 ? diff : 0;
      const loss = diff < 0 ? -diff : 0;
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
    }

    if (avgLoss === 0) return 100;
    const rs = avgGain / avgLoss;
    return 100 - 100 / (1 + rs);
  }

  function calcVolumeSpike(candles) {
    if (candles.length < 10) return null;
    const historySlice = candles.slice(Math.max(0, candles.length - 22), candles.length - 2);
    if (historySlice.length < 5) return null;
    const avgQuoteVol = historySlice.reduce((acc, c) => acc + c.quoteVol, 0) / historySlice.length;
    if (avgQuoteVol <= 0) return null;
    const lastClosed = candles[candles.length - 2];
    const currentOpen = candles[candles.length - 1];
    return Math.max(lastClosed.quoteVol, currentOpen.quoteVol) / avgQuoteVol;
  }

  function classifyEMA(price, ema20, ema50) {
    if (ema20 === null || ema50 === null) return { label: "-", order: -1, badge: "none" };
    if (price > ema20 && ema20 > ema50) return { label: "Bullish", order: 3, badge: "bull" };
    if (price > ema20) return { label: "Di atas EMA20", order: 2, badge: "mid" };
    if (price <= ema20 && ema20 > ema50) return { label: "Pullback", order: 1, badge: "warn" };
    return { label: "Bearish", order: 0, badge: "bear" };
  }

  function crossedRecently(arrA, arrB, dir, lookback = 5) {
    const end = arrA.length - 1;
    const start = Math.max(1, end - lookback);
    for (let i = start; i <= end; i++) {
      if (arrA[i - 1] === null || arrB[i - 1] === null || arrA[i] === null || arrB[i] === null) continue;
      if (dir === "up" && arrA[i - 1] <= arrB[i - 1] && arrA[i] > arrB[i]) return true;
      if (dir === "down" && arrA[i - 1] >= arrB[i - 1] && arrA[i] < arrB[i]) return true;
    }
    return false;
  }

  function priceCrossedEMA(candles, emaArr, dir, lookback = 3) {
    const end = candles.length - 1;
    const start = Math.max(1, end - lookback);
    for (let i = start; i <= end; i++) {
      if (emaArr[i - 1] === null || emaArr[i] === null) continue;
      const prevClose = candles[i - 1].close;
      const curClose = candles[i].close;
      if (dir === "up" && prevClose <= emaArr[i - 1] && curClose > emaArr[i]) return true;
      if (dir === "down" && prevClose >= emaArr[i - 1] && curClose < emaArr[i]) return true;
    }
    return false;
  }

  function classifyBias({ candles, ema20Arr, ema50Arr, rsi, volSpike }) {
    const n = candles.length;
    if (n < 5) {
      return { code: "neutral", label: "Sideways", reason: "Data kurang", badge: "none", order: 2 };
    }
    const lastClose = candles[n - 1].close;
    const ema20 = ema20Arr[n - 1];
    const ema50 = ema50Arr[n - 1];
    if (ema20 === null || ema50 === null) {
      return { code: "neutral", label: "Sideways", reason: "Data kurang", badge: "none", order: 2 };
    }

    const goldenCross = crossedRecently(ema20Arr, ema50Arr, "up", 5);
    const deathCross = crossedRecently(ema20Arr, ema50Arr, "down", 5);
    const reclaimEma20 = lastClose > ema20 && priceCrossedEMA(candles, ema20Arr, "up", 3);
    const breakBelowEma20 = lastClose < ema20 && priceCrossedEMA(candles, ema20Arr, "down", 3);
    const refClose = candles[Math.max(0, n - 4)].close;
    const momentum3 = refClose > 0 ? ((lastClose - refClose) / refClose) * 100 : 0;

    // 1. Potensi Bullish (early reversal / breakout signals)
    if (goldenCross && (rsi === null || rsi <= 70)) {
      return { code: "pot_bull", label: "Potensi Bullish", reason: "Golden Cross EMA20/50", badge: "bull", order: 3 };
    }
    if (reclaimEma20 && (rsi === null || rsi < 68)) {
      return {
        code: "pot_bull",
        label: "Potensi Bullish",
        reason: volSpike >= 1.5 ? "Reclaim EMA20 + Vol" : "Reclaim EMA20",
        badge: "bull",
        order: 3,
      };
    }
    if (rsi !== null && rsi < 35) {
      return { code: "pot_bull", label: "Potensi Bullish", reason: "RSI Oversold (<35)", badge: "bull", order: 3 };
    }

    // 2. Potensi Bearish (early breakdown / overbought signals)
    if (deathCross && (rsi === null || rsi >= 30)) {
      return { code: "pot_bear", label: "Potensi Bearish", reason: "Death Cross EMA20/50", badge: "bear", order: 1 };
    }
    if (breakBelowEma20 && (rsi === null || rsi > 32)) {
      return {
        code: "pot_bear",
        label: "Potensi Bearish",
        reason: volSpike >= 1.5 ? "Jebol EMA20 + Vol" : "Jebol EMA20",
        badge: "bear",
        order: 1,
      };
    }
    if (rsi !== null && rsi > 70) {
      return { code: "pot_bear", label: "Potensi Bearish", reason: "RSI Overbought (>70)", badge: "bear", order: 1 };
    }

    // 3. Strong active Bullish / Bearish trends
    if (lastClose > ema20 && ema20 > ema50 && momentum3 >= -0.3) {
      return {
        code: "strong_bull",
        label: "Bullish Kuat",
        reason: volSpike >= 1.8 ? "Tren Naik + Vol" : "Harga > EMA20 > EMA50",
        badge: "bull",
        order: 4,
      };
    }
    if (lastClose < ema20 && ema20 < ema50 && momentum3 <= 0.3) {
      return {
        code: "strong_bear",
        label: "Bearish Kuat",
        reason: volSpike >= 1.8 ? "Tren Turun + Vol" : "Harga < EMA20 < EMA50",
        badge: "bear",
        order: 0,
      };
    }

    // 4. Pullbacks & secondary biases
    if (lastClose > ema20 && lastClose > ema50 && momentum3 >= 0) {
      return { code: "pot_bull", label: "Potensi Bullish", reason: "Di atas EMA20 & EMA50", badge: "mid", order: 3 };
    }
    if (ema20 > ema50 && lastClose <= ema20 && lastClose >= ema50 && rsi !== null && rsi <= 52) {
      return { code: "pot_bull", label: "Potensi Bullish", reason: "Pullback di Tren Naik", badge: "mid", order: 3 };
    }
    if (ema20 < ema50 && lastClose >= ema20 && lastClose < ema50 && rsi !== null && rsi >= 52) {
      return { code: "pot_bear", label: "Potensi Bearish", reason: "Pantulan Lemah (<EMA50)", badge: "warn", order: 1 };
    }
    if (lastClose > ema20 && ema20 > ema50) {
      return { code: "strong_bull", label: "Bullish Kuat", reason: "Harga > EMA20 > EMA50", badge: "bull", order: 4 };
    }
    if (lastClose < ema20 && ema20 < ema50) {
      return { code: "strong_bear", label: "Bearish Kuat", reason: "Harga < EMA20 < EMA50", badge: "bear", order: 0 };
    }

    return { code: "neutral", label: "Sideways", reason: "Konsolidasi", badge: "none", order: 2 };
  }

  function parseKlines(raw) {
    return raw.map((k) => ({
      time: Number(k[0]),
      open: parseFloat(k[1]),
      high: parseFloat(k[2]),
      low: parseFloat(k[3]),
      close: parseFloat(k[4]),
      baseVol: parseFloat(k[5]),
      quoteVol: parseFloat(k[7]),
    }));
  }

  async function fetchCoinIndicators(symbol, tf, force = false) {
    const cacheKey = `${symbol}_${tf}`;
    const existing = state.indicatorCache.get(cacheKey);
    if (!force && existing && Date.now() - existing.ts < INDICATOR_TTL_MS) {
      return existing;
    }

    const raw = await fetchBinance(`/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(tf)}&limit=120`, 10000);
    const candles = parseKlines(raw);
    const closes = candles.map((c) => c.close);
    const ema20Arr = calcEMA(closes, 20);
    const ema50Arr = calcEMA(closes, 50);

    const lastClose = closes[closes.length - 1];
    const ema20 = ema20Arr[ema20Arr.length - 1];
    const ema50 = ema50Arr[ema50Arr.length - 1];
    const rsi = calcRSI(closes, 14);
    const volSpike = calcVolumeSpike(candles);
    const emaInfo = classifyEMA(lastClose, ema20, ema50);
    const biasInfo = classifyBias({ candles, ema20Arr, ema50Arr, rsi, volSpike });

    const result = {
      rsi,
      ema20,
      ema50,
      ema20Arr,
      ema50Arr,
      emaLabel: emaInfo.label,
      emaOrder: emaInfo.order,
      emaBadge: emaInfo.badge,
      biasCode: biasInfo.code,
      biasLabel: biasInfo.label,
      biasReason: biasInfo.reason,
      biasBadge: biasInfo.badge,
      biasOrder: biasInfo.order,
      volSpike,
      candles,
      ts: Date.now(),
    };
    state.indicatorCache.set(cacheKey, result);
    return result;
  }

  function getIndicator(symbol) {
    return state.indicatorCache.get(`${symbol}_${state.timeframe}`) || null;
  }

  async function scanIndicators(limitCount) {
    if (!state.coins.length) return;

    const runId = ++state.scanRunId;
    const tf = state.timeframe;
    const hideStable = el.hideStableCheck.checked;

    const candidates = state.coins
      .filter((c) => (!hideStable || !c.isStable))
      .slice(0, limitCount);

    state.isScanning = true;
    el.scanBtn.disabled = true;
    el.scanBtn.textContent = "Scanning...";

    let done = 0;
    const batchSize = 8;

    for (let i = 0; i < candidates.length; i += batchSize) {
      if (state.scanRunId !== runId) return;

      const batch = candidates.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (coin) => {
          try {
            await fetchCoinIndicators(coin.symbol, tf);
          } catch {
            // Skip single coin failure without stopping scan
          } finally {
            done++;
          }
        })
      );

      if (state.scanRunId !== runId) return;
      el.scanProgress.textContent = `Scan ${tf}: ${done}/${candidates.length}`;
      applyFiltersAndRender();

      if (i + batchSize < candidates.length) {
        await new Promise((r) => setTimeout(r, 70));
      }
    }

    if (state.scanRunId === runId) {
      state.isScanning = false;
      el.scanBtn.disabled = false;
      el.scanBtn.textContent = "Scan Indikator";
      el.scanProgress.textContent = `Indikator ${tf} siap (${done} pair)`;
      applyFiltersAndRender();
    }
  }

  /* -------------------- Filtering & Sorting -------------------- */
  function getScannedCount() {
    let count = 0;
    for (const c of state.coins) {
      if (getIndicator(c.symbol)) count++;
    }
    return count;
  }

  function applyFiltersAndRender() {
    const query = el.searchInput.value.trim().toUpperCase();
    const biasFilter = el.biasSelect.value;
    const minVol = Number(el.minVolSelect.value) || 0;
    const changeFilter = el.changeSelect.value;
    const rsiFilter = el.rsiSelect.value;
    const emaFilter = el.emaSelect.value;
    const hideStable = el.hideStableCheck.checked;
    const spikeOnly = el.spikeOnlyCheck.checked;

    const list = state.coins.filter((coin) => {
      if (hideStable && coin.isStable) return false;
      if (query && !coin.baseAsset.includes(query) && !coin.symbol.includes(query)) return false;
      if (coin.quoteVolume < minVol) return false;

      if (changeFilter === "pos" && coin.change <= 0) return false;
      if (changeFilter === "up3" && coin.change < 3) return false;
      if (changeFilter === "up5" && coin.change < 5) return false;
      if (changeFilter === "neg" && coin.change >= 0) return false;
      if (changeFilter === "down3" && coin.change > -3) return false;
      if (changeFilter === "down5" && coin.change > -5) return false;

      const ind = getIndicator(coin.symbol);
      if (biasFilter !== "all") {
        if (!ind) return false;
        if (biasFilter === "any_bull" && ind.biasCode !== "strong_bull" && ind.biasCode !== "pot_bull") return false;
        if (biasFilter === "pot_bull" && ind.biasCode !== "pot_bull") return false;
        if (biasFilter === "strong_bull" && ind.biasCode !== "strong_bull") return false;
        if (biasFilter === "any_bear" && ind.biasCode !== "strong_bear" && ind.biasCode !== "pot_bear") return false;
        if (biasFilter === "pot_bear" && ind.biasCode !== "pot_bear") return false;
        if (biasFilter === "strong_bear" && ind.biasCode !== "strong_bear") return false;
      }

      if (rsiFilter !== "all") {
        if (!ind || ind.rsi === null) return false;
        if (rsiFilter === "oversold" && ind.rsi >= 35) return false;
        if (rsiFilter === "neutral" && (ind.rsi < 35 || ind.rsi > 65)) return false;
        if (rsiFilter === "overbought" && ind.rsi <= 70) return false;
      }

      if (emaFilter !== "all") {
        if (!ind || ind.emaOrder < 0) return false;
        if (emaFilter === "bullish" && ind.emaOrder !== 3) return false;
        if (emaFilter === "above20" && ind.emaOrder < 2) return false;
        if (emaFilter === "below20" && ind.emaOrder >= 2) return false;
        if (emaFilter === "bearish" && ind.emaOrder !== 0) return false;
      }

      if (spikeOnly) {
        if (!ind || ind.volSpike === null || ind.volSpike < 2) return false;
      }

      return true;
    });

    const dir = state.sortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      const indA = getIndicator(a.symbol);
      const indB = getIndicator(b.symbol);
      let va, vb;

      switch (state.sortKey) {
        case "symbol":
          return dir * a.baseAsset.localeCompare(b.baseAsset);
        case "price":
          va = a.price; vb = b.price; break;
        case "change":
          va = a.change; vb = b.change; break;
        case "rangePos":
          va = a.rangePos; vb = b.rangePos; break;
        case "rsi":
          va = indA?.rsi ?? (dir === 1 ? 999 : -999);
          vb = indB?.rsi ?? (dir === 1 ? 999 : -999);
          break;
        case "emaOrder":
          va = indA?.emaOrder ?? -1;
          vb = indB?.emaOrder ?? -1;
          break;
        case "volSpike":
          va = indA?.volSpike ?? -1;
          vb = indB?.volSpike ?? -1;
          break;
        case "biasOrder":
          va = indA?.biasOrder ?? -1;
          vb = indB?.biasOrder ?? -1;
          break;
        case "quoteVolume":
        default:
          va = a.quoteVolume; vb = b.quoteVolume; break;
      }
      return (va - vb) * dir;
    });

    state.filtered = list;
    renderStats();
    renderTable();
    updateSortHeaders();
  }

  function renderStats() {
    el.statTotal.textContent = state.coins.length.toLocaleString("en-US");
    el.statFiltered.textContent = state.filtered.length.toLocaleString("en-US");

    let gainers = 0;
    let losers = 0;
    for (const c of state.filtered) {
      if (c.change > 0) gainers++;
      else if (c.change < 0) losers++;
    }
    el.statBreadth.textContent = `${gainers} / ${losers}`;

    let bullTotal = 0;
    let bearTotal = 0;
    let scanned = 0;
    for (const c of state.coins) {
      const ind = getIndicator(c.symbol);
      if (!ind) continue;
      scanned++;
      if (ind.biasCode === "strong_bull" || ind.biasCode === "pot_bull") bullTotal++;
      else if (ind.biasCode === "strong_bear" || ind.biasCode === "pot_bear") bearTotal++;
    }
    el.statBias.textContent = `${bullTotal} / ${bearTotal}`;
    el.statScanned.textContent = scanned.toLocaleString("en-US");
  }

  function updateSortHeaders() {
    document.querySelectorAll("thead th[data-sort]").forEach((th) => {
      const key = th.dataset.sort;
      const baseLabel = th.textContent.replace(/\s*[▲▼]$/, "");
      if (key === state.sortKey) {
        th.classList.add("sorted");
        th.textContent = `${baseLabel} ${state.sortDir === "asc" ? "▲" : "▼"}`;
      } else {
        th.classList.remove("sorted");
        th.textContent = baseLabel;
      }
    });
  }

  function renderTable() {
    if (!state.filtered.length) {
      el.tableBody.innerHTML = `
        <tr>
          <td colspan="10" class="empty-state">
            ${state.coins.length
              ? "Tidak ada pair Spot yang cocok dengan filter ini. Coba ubah filter atau klik Scan Indikator."
              : "Memuat data Binance Spot..."}
          </td>
        </tr>`;
      el.pageInfo.textContent = "Menampilkan 0 pair";
      el.showMoreBtn.style.display = "none";
      return;
    }

    const slice = state.filtered.slice(0, state.visibleLimit);
    const rowsHtml = slice.map((coin, idx) => {
      const ind = getIndicator(coin.symbol);
      const pctCls = coin.change >= 0 ? "pos" : "neg";

      let rsiHtml = `<span class="badge-none">—</span>`;
      if (ind && ind.rsi !== null) {
        const rsiVal = ind.rsi.toFixed(1);
        if (ind.rsi < 35) rsiHtml = `<span class="badge badge-bull">${rsiVal} OS</span>`;
        else if (ind.rsi > 70) rsiHtml = `<span class="badge badge-bear">${rsiVal} OB</span>`;
        else rsiHtml = `<span class="mono muted">${rsiVal}</span>`;
      }

      let emaHtml = `<span class="badge-none">—</span>`;
      if (ind && ind.emaOrder >= 0) {
        emaHtml = `<span class="badge badge-${ind.emaBadge}">${escapeHtml(ind.emaLabel)}</span>`;
      }

      let spikeHtml = `<span class="badge-none">—</span>`;
      if (ind && ind.volSpike !== null) {
        const sp = ind.volSpike;
        if (sp >= 2) spikeHtml = `<span class="badge badge-warn">${sp.toFixed(2)}x</span>`;
        else spikeHtml = `<span class="mono muted">${sp.toFixed(2)}x</span>`;
      }

      let biasHtml = `<span class="badge-none">—</span>`;
      if (ind && ind.biasLabel) {
        biasHtml = `
          <div class="signal-wrap">
            <span class="badge badge-${ind.biasBadge}">${escapeHtml(ind.biasLabel)}</span>
            <span class="signal-reason">${escapeHtml(ind.biasReason)}</span>
          </div>`;
      }

      return `
        <tr data-symbol="${escapeHtml(coin.symbol)}">
          <td class="rank-cell">${idx + 1}</td>
          <td>
            <div class="pair-cell">
              <div class="coin-icon">${escapeHtml(coin.baseAsset.slice(0, 4))}</div>
              <div>
                <span class="pair-name">${escapeHtml(coin.baseAsset)}</span><span class="pair-quote">/USDT</span>
              </div>
            </div>
          </td>
          <td class="mono">${formatPrice(coin.price, coin.tickDecimals)}</td>
          <td><span class="pct-pill ${pctCls}">${formatPct(coin.change)}</span></td>
          <td>
            <div class="range-box" title="Low: ${formatPrice(coin.low, coin.tickDecimals)} | High: ${formatPrice(coin.high, coin.tickDecimals)}">
              <span class="range-labels">${formatPrice(coin.low, coin.tickDecimals)} – ${formatPrice(coin.high, coin.tickDecimals)}</span>
              <div class="range-track"><div class="range-fill" style="width:${coin.rangePos.toFixed(1)}%"></div></div>
            </div>
          </td>
          <td class="mono">${formatCompactUSD(coin.quoteVolume)}</td>
          <td>${rsiHtml}</td>
          <td>${emaHtml}</td>
          <td>${spikeHtml}</td>
          <td>${biasHtml}</td>
        </tr>`;
    }).join("");

    el.tableBody.innerHTML = rowsHtml;
    el.pageInfo.textContent = `Menampilkan ${slice.length} dari ${state.filtered.length} pair Spot USDT`;
    el.showMoreBtn.style.display = slice.length < state.filtered.length ? "inline-flex" : "none";
  }

  /* -------------------- Presets -------------------- */
  function applyPreset(preset) {
    state.activePreset = preset;
    state.visibleLimit = PAGE_STEP;

    const bullPresets = new Set(["pot_bull", "strong_bull"]);
    const bearPresets = new Set(["pot_bear", "strong_bear"]);

    document.querySelectorAll(".preset-btn").forEach((btn) => {
      const p = btn.dataset.preset;
      btn.classList.remove("active", "active-bull", "active-bear");
      if (p === preset) {
        if (bullPresets.has(p)) btn.classList.add("active-bull");
        else if (bearPresets.has(p)) btn.classList.add("active-bear");
        else btn.classList.add("active");
      }
    });

    // Reset filter fields cleanly before applying preset rules
    el.biasSelect.value = "all";
    el.minVolSelect.value = "1000000";
    el.changeSelect.value = "all";
    el.rsiSelect.value = "all";
    el.emaSelect.value = "all";
    el.spikeOnlyCheck.checked = false;

    if (preset === "all") {
      state.sortKey = "quoteVolume";
      state.sortDir = "desc";
    } else if (preset === "pot_bull") {
      el.biasSelect.value = "pot_bull";
      state.sortKey = "quoteVolume";
      state.sortDir = "desc";
    } else if (preset === "strong_bull") {
      el.biasSelect.value = "strong_bull";
      state.sortKey = "change";
      state.sortDir = "desc";
    } else if (preset === "pot_bear") {
      el.biasSelect.value = "pot_bear";
      state.sortKey = "quoteVolume";
      state.sortDir = "desc";
    } else if (preset === "strong_bear") {
      el.biasSelect.value = "strong_bear";
      state.sortKey = "change";
      state.sortDir = "asc";
    } else if (preset === "gainers") {
      el.changeSelect.value = "up3";
      state.sortKey = "change";
      state.sortDir = "desc";
    } else if (preset === "losers") {
      el.changeSelect.value = "down3";
      state.sortKey = "change";
      state.sortDir = "asc";
    } else if (preset === "spike") {
      el.spikeOnlyCheck.checked = true;
      state.sortKey = "volSpike";
      state.sortDir = "desc";
    }

    applyFiltersAndRender();

    // Auto-scan top liquid pairs if preset requires technical indicators & few are scanned
    const needsIndicators = preset === "pot_bull" || preset === "strong_bull" || preset === "pot_bear" || preset === "strong_bear" || preset === "spike";
    if (needsIndicators && getScannedCount() < 30 && !state.isScanning) {
      scanIndicators(Math.max(60, Number(el.scanCountSelect.value) || 60));
    }
  }

  /* -------------------- Detail Modal & Candlestick Chart -------------------- */
  function drawCandlestickChart(indData, coin) {
    const canvas = el.candleCanvas;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const cssWidth = canvas.clientWidth || 720;
    const cssHeight = 260;

    canvas.width = Math.floor(cssWidth * dpr);
    canvas.height = Math.floor(cssHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const styles = getComputedStyle(document.documentElement);
    const greenColor = styles.getPropertyValue("--green").trim() || "#0ecb81";
    const redColor = styles.getPropertyValue("--red").trim() || "#f6465d";
    const gridColor = styles.getPropertyValue("--border").trim() || "#232f3e";
    const textColor = styles.getPropertyValue("--text-muted").trim() || "#8b9bb0";

    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const allCandles = indData.candles || [];
    const viewCount = Math.min(60, allCandles.length);
    if (viewCount < 2) return;

    const offset = allCandles.length - viewCount;
    const candles = allCandles.slice(offset);
    const ema20 = (indData.ema20Arr || []).slice(offset);
    const ema50 = (indData.ema50Arr || []).slice(offset);

    const pad = { top: 12, right: 64, bottom: 22, left: 8 };
    const priceHeight = cssHeight - pad.top - pad.bottom - 48;
    const volTop = pad.top + priceHeight + 10;
    const volHeight = 36;
    const chartW = cssWidth - pad.left - pad.right;

    let minP = Infinity;
    let maxP = -Infinity;
    let maxVol = 0;

    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      if (c.low < minP) minP = c.low;
      if (c.high > maxP) maxP = c.high;
      if (ema20[i] !== null) {
        if (ema20[i] < minP) minP = ema20[i];
        if (ema20[i] > maxP) maxP = ema20[i];
      }
      if (ema50[i] !== null) {
        if (ema50[i] < minP) minP = ema50[i];
        if (ema50[i] > maxP) maxP = ema50[i];
      }
      if (c.quoteVol > maxVol) maxVol = c.quoteVol;
    }

    const pSpan = maxP - minP || maxP * 0.01 || 1;
    minP -= pSpan * 0.06;
    maxP += pSpan * 0.06;

    const yForPrice = (p) => pad.top + ((maxP - p) / (maxP - minP)) * priceHeight;
    const step = chartW / candles.length;
    const bodyW = Math.max(2, Math.min(10, step * 0.64));

    // Horizontal grid & price labels
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.fillStyle = textColor;
    ctx.textAlign = "left";

    for (let g = 0; g <= 4; g++) {
      const frac = g / 4;
      const y = Math.round(pad.top + frac * priceHeight) + 0.5;
      const val = maxP - frac * (maxP - minP);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + chartW, y);
      ctx.stroke();
      ctx.fillText(formatPrice(val, coin.tickDecimals).replace("$", ""), pad.left + chartW + 6, y + 3.5);
    }

    // Volume bars + Candlesticks
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const cx = pad.left + i * step + step / 2;
      const isUp = c.close >= c.open;
      const col = isUp ? greenColor : redColor;

      // Volume
      if (maxVol > 0) {
        const vh = (c.quoteVol / maxVol) * volHeight;
        ctx.fillStyle = isUp ? "rgba(14, 203, 129, 0.35)" : "rgba(246, 70, 93, 0.35)";
        ctx.fillRect(cx - bodyW / 2, volTop + volHeight - vh, bodyW, vh);
      }

      // Wick
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, yForPrice(c.high));
      ctx.lineTo(cx, yForPrice(c.low));
      ctx.stroke();

      // Body
      const yOpen = yForPrice(c.open);
      const yClose = yForPrice(c.close);
      const top = Math.min(yOpen, yClose);
      const h = Math.max(1.5, Math.abs(yClose - yOpen));
      ctx.fillStyle = col;
      ctx.fillRect(cx - bodyW / 2, top, bodyW, h);
    }

    // EMA lines
    function drawLine(arr, stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < arr.length; i++) {
        if (arr[i] === null) continue;
        const cx = pad.left + i * step + step / 2;
        const cy = yForPrice(arr[i]);
        if (!started) {
          ctx.moveTo(cx, cy);
          started = true;
        } else {
          ctx.lineTo(cx, cy);
        }
      }
      ctx.stroke();
    }

    drawLine(ema50, "#38bdf8");
    drawLine(ema20, "#f0b90b");

    // Time labels (start, mid, end)
    ctx.fillStyle = textColor;
    ctx.textAlign = "center";
    const timeIndices = [0, Math.floor(candles.length / 2), candles.length - 1];
    for (const idx of timeIndices) {
      const d = new Date(candles[idx].time);
      const label = state.activeModalTf === "1d"
        ? d.toLocaleDateString("id-ID", { day: "2-digit", month: "short" })
        : d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
      const tx = Math.min(pad.left + chartW - 18, Math.max(pad.left + 18, pad.left + idx * step + step / 2));
      ctx.fillText(label, tx, cssHeight - 5);
    }
  }

  function renderModalMetrics(coin, ind) {
    const biasVal = ind?.biasLabel ? `${ind.biasLabel} (${ind.biasReason})` : "-";
    const biasCls = ind?.biasCode?.includes("bull") ? "pos" : ind?.biasCode?.includes("bear") ? "neg" : "";

    const items = [
      { label: "Sinyal Arah", val: biasVal, cls: biasCls },
      { label: "Harga Spot Terakhir", val: formatPrice(coin.price, coin.tickDecimals) },
      { label: "Perubahan 24j", val: formatPct(coin.change), cls: coin.change >= 0 ? "pos" : "neg" },
      { label: "High / Low 24j", val: `${formatPrice(coin.high, coin.tickDecimals)} / ${formatPrice(coin.low, coin.tickDecimals)}` },
      { label: "Volume 24j (USDT)", val: formatCompactUSD(coin.quoteVolume) },
      { label: "Bid / Ask (Spread)", val: `${formatPrice(coin.bid, coin.tickDecimals)} (${coin.spreadPct.toFixed(3)}%)` },
      { label: "RSI (14)", val: ind?.rsi != null ? ind.rsi.toFixed(2) : "-" },
      { label: "EMA 20 / EMA 50", val: ind?.ema20 != null && ind?.ema50 != null ? `${formatPrice(ind.ema20, coin.tickDecimals)} / ${formatPrice(ind.ema50, coin.tickDecimals)}` : "-" },
    ];

    el.modalMetrics.innerHTML = items.map((m) => `
      <div class="metric-box">
        <div class="metric-label">${escapeHtml(m.label)}</div>
        <div class="metric-val ${m.cls || ""}">${escapeHtml(m.val)}</div>
      </div>
    `).join("");
  }

  async function openDetailModal(symbol) {
    const coin = state.coins.find((c) => c.symbol === symbol);
    if (!coin) return;

    state.activeModalSymbol = symbol;
    state.activeModalTf = state.timeframe;

    el.modalIcon.textContent = coin.baseAsset.slice(0, 4);
    el.modalTitle.textContent = `${coin.baseAsset} / USDT`;
    el.modalSubtitle.textContent = `Binance Spot • ${formatPrice(coin.price, coin.tickDecimals)} (${formatPct(coin.change)})`;
    el.binanceSpotLink.href = `https://www.binance.com/en/trade/${encodeURIComponent(coin.baseAsset)}_USDT?type=spot`;

    el.modalTfTabs.querySelectorAll(".tf-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tf === state.activeModalTf);
    });

    el.detailModal.classList.add("open");
    await loadModalChart();
  }

  async function loadModalChart() {
    const coin = state.coins.find((c) => c.symbol === state.activeModalSymbol);
    if (!coin) return;

    el.chartInfo.textContent = `Memuat candle ${state.activeModalTf}...`;
    renderModalMetrics(coin, null);

    try {
      const ind = await fetchCoinIndicators(coin.symbol, state.activeModalTf);
      if (state.activeModalSymbol !== coin.symbol) return;

      el.chartInfo.textContent = `Timeframe ${state.activeModalTf} • ${ind.candles.length} candle Spot`;
      renderModalMetrics(coin, ind);
      drawCandlestickChart(ind, coin);
    } catch (err) {
      el.chartInfo.textContent = `Gagal memuat chart (${err.message})`;
    }
  }

  function closeDetailModal() {
    el.detailModal.classList.remove("open");
    state.activeModalSymbol = null;
  }

  /* -------------------- Theme & Events -------------------- */
  function initTheme() {
    const saved = safeStorageGet(THEME_STORAGE_KEY);
    const theme = saved === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", theme);
    el.themeBtn.textContent = theme === "dark" ? "Light" : "Dark";
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
    const next = cur === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    el.themeBtn.textContent = next === "dark" ? "Light" : "Dark";
    safeStorageSet(THEME_STORAGE_KEY, next);
    if (state.activeModalSymbol) loadModalChart();
  }

  function bindEvents() {
    el.refreshBtn.addEventListener("click", () => loadMarketData({ autoScan: false }));
    el.retryBtn.addEventListener("click", () => loadMarketData({ autoScan: true }));
    el.themeBtn.addEventListener("click", toggleTheme);

    el.autoRefreshSelect.addEventListener("change", () => {
      if (state.autoTimer) clearInterval(state.autoTimer);
      const ms = Number(el.autoRefreshSelect.value);
      if (ms > 0) {
        state.autoTimer = setInterval(() => loadMarketData({ autoScan: false }), ms);
      }
    });

    document.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => applyPreset(btn.dataset.preset));
    });

    const onFilterChange = () => {
      state.visibleLimit = PAGE_STEP;
      applyFiltersAndRender();
      const needsScan = el.biasSelect.value !== "all" || el.rsiSelect.value !== "all" || el.emaSelect.value !== "all" || el.spikeOnlyCheck.checked;
      if (needsScan && getScannedCount() < 30 && !state.isScanning) {
        scanIndicators(Number(el.scanCountSelect.value) || 60);
      }
    };

    el.searchInput.addEventListener("input", onFilterChange);
    el.biasSelect.addEventListener("change", onFilterChange);
    el.minVolSelect.addEventListener("change", onFilterChange);
    el.changeSelect.addEventListener("change", onFilterChange);
    el.rsiSelect.addEventListener("change", onFilterChange);
    el.emaSelect.addEventListener("change", onFilterChange);
    el.hideStableCheck.addEventListener("change", onFilterChange);
    el.spikeOnlyCheck.addEventListener("change", onFilterChange);

    el.tfSelect.addEventListener("change", () => {
      state.timeframe = el.tfSelect.value;
      applyFiltersAndRender();
      scanIndicators(Number(el.scanCountSelect.value) || 60);
    });

    el.scanBtn.addEventListener("click", () => {
      scanIndicators(Number(el.scanCountSelect.value) || 60);
    });

    el.resetBtn.addEventListener("click", () => {
      el.searchInput.value = "";
      el.hideStableCheck.checked = true;
      applyPreset("all");
    });

    document.querySelectorAll("thead th[data-sort]").forEach((th) => {
      th.addEventListener("click", () => {
        const key = th.dataset.sort;
        if (state.sortKey === key) {
          state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
        } else {
          state.sortKey = key;
          state.sortDir = key === "symbol" || key === "rsi" ? "asc" : "desc";
        }
        applyFiltersAndRender();
      });
    });

    el.showMoreBtn.addEventListener("click", () => {
      state.visibleLimit += PAGE_STEP;
      renderTable();
    });

    el.tableBody.addEventListener("click", (e) => {
      const row = e.target.closest("tr[data-symbol]");
      if (row) openDetailModal(row.dataset.symbol);
    });

    el.modalTfTabs.addEventListener("click", (e) => {
      const btn = e.target.closest(".tf-btn[data-tf]");
      if (!btn) return;
      state.activeModalTf = btn.dataset.tf;
      el.modalTfTabs.querySelectorAll(".tf-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.tf === state.activeModalTf);
      });
      loadModalChart();
    });

    el.closeModalBtn.addEventListener("click", closeDetailModal);
    el.detailModal.addEventListener("click", (e) => {
      if (e.target === el.detailModal) closeDetailModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && el.detailModal.classList.contains("open")) {
        closeDetailModal();
      }
    });
  }

  /* -------------------- Init -------------------- */
  initTheme();
  bindEvents();
  loadMarketData({ autoScan: true });
})();
