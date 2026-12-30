import { fetchMarketUniverse, fetchCoinKlines, runDeepScan } from './api.js';
import {
  DEFAULT_FILTERS,
  getPresetDefaults,
  applyFiltersAndSort,
  buildCsvContent,
  scoreCoin,
} from './screener.js';
import { analyzeTechnicalSeries, calcRSI, lastValid } from './indicators.js';
import {
  formatPrice,
  formatCompactCurrency,
  formatCompactNumber,
  formatPercent,
  escapeHtml,
  formatTimeAgo,
} from './formatters.js';
import { t } from './i18n.js';
import {
  DetailChartController,
  renderComparisonChart,
  buildSparklineSvg,
} from './chart.js';

const PREFS_KEY = 'kriptoscan_prefs_v1';
const WATCHLIST_KEY = 'kriptoscan_watchlist_v1';

const state = {
  lang: 'id',
  currency: 'USD',
  theme: 'dark',
  autoRefreshMs: 60000,
  idrRate: 16850,
  global: {},
  source: 'live',
  fetchedAt: null,
  coins: [],
  filtered: [],
  filters: { ...DEFAULT_FILTERS },
  page: 1,
  pageSize: 50,
  watchlist: new Set(['bitcoin', 'ethereum', 'solana']),
  selectedCompare: new Set(),
  activeDrawerCoinId: null,
  drawerTimeframe: '1h',
  drawerChartMode: 'candle',
  drawerShowBb: false,
  drawerCandles: [],
  deepScanning: false,
  autoTimer: null,
  toastTimer: null,
};

const els = {
  html: document.documentElement,
  gmMcap: document.getElementById('gm-mcap'),
  gmVol: document.getElementById('gm-vol'),
  gmDom: document.getElementById('gm-dom'),
  gmFx: document.getElementById('gm-fx'),
  statusIndicator: document.getElementById('status-indicator'),
  sourceStatusText: document.getElementById('source-status-text'),
  sourceUpdatedAt: document.getElementById('source-updated-at'),
  btnCurrUsd: document.getElementById('btn-curr-usd'),
  btnCurrIdr: document.getElementById('btn-curr-idr'),
  btnLangId: document.getElementById('btn-lang-id'),
  btnLangEn: document.getElementById('btn-lang-en'),
  btnThemeToggle: document.getElementById('btn-theme-toggle'),
  selectAutoRefresh: document.getElementById('select-auto-refresh'),
  btnRefresh: document.getElementById('btn-refresh'),

  presetButtons: document.getElementById('preset-buttons'),
  watchlistCount: document.getElementById('watchlist-count'),
  inputSearch: document.getElementById('input-search'),
  filterMcap: document.getElementById('filter-mcap'),
  filterRsiZone: document.getElementById('filter-rsi-zone'),
  filterRsiMin: document.getElementById('filter-rsi-min'),
  filterRsiMax: document.getElementById('filter-rsi-max'),
  filterTrend: document.getElementById('filter-trend'),
  filterChg24: document.getElementById('filter-chg24'),
  filterMinVol: document.getElementById('filter-min-vol'),
  filterSignal: document.getElementById('filter-signal'),
  filterBinanceOnly: document.getElementById('filter-binance-only'),

  btnDeepScan: document.getElementById('btn-deep-scan'),
  deepScanLabel: document.getElementById('deep-scan-label'),
  deepScanProgress: document.getElementById('deep-scan-progress'),
  deepScanBar: document.getElementById('deep-scan-bar'),
  deepScanStatus: document.getElementById('deep-scan-status'),

  btnCompare: document.getElementById('btn-compare'),
  compareCount: document.getElementById('compare-count'),
  btnExportCsv: document.getElementById('btn-export-csv'),
  btnResetFilters: document.getElementById('btn-reset-filters'),
  btnEmptyReset: document.getElementById('btn-empty-reset'),

  kpiMatchedVal: document.getElementById('kpi-matched-val'),
  kpiMatchedSub: document.getElementById('kpi-matched-sub'),
  kpiAvgRsiVal: document.getElementById('kpi-avg-rsi-val'),
  kpiAvgRsiSub: document.getElementById('kpi-avg-rsi-sub'),
  kpiGainerCard: document.getElementById('kpi-gainer-card'),
  kpiGainerVal: document.getElementById('kpi-gainer-val'),
  kpiGainerSub: document.getElementById('kpi-gainer-sub'),
  kpiActiveCard: document.getElementById('kpi-active-card'),
  kpiActiveVal: document.getElementById('kpi-active-val'),
  kpiActiveSub: document.getElementById('kpi-active-sub'),

  table: document.getElementById('screener-table'),
  tbody: document.getElementById('screener-tbody'),
  emptyState: document.getElementById('empty-state'),
  paginationInfo: document.getElementById('pagination-info'),
  selectPageSize: document.getElementById('select-page-size'),
  btnPrevPage: document.getElementById('btn-prev-page'),
  btnNextPage: document.getElementById('btn-next-page'),
  pageIndicator: document.getElementById('page-indicator'),

  toast: document.getElementById('toast'),

  // Drawer
  drawerBackdrop: document.getElementById('drawer-backdrop'),
  detailDrawer: document.getElementById('detail-drawer'),
  drawerCoinImg: document.getElementById('drawer-coin-img'),
  drawerCoinFallback: document.getElementById('drawer-coin-fallback'),
  drawerCoinName: document.getElementById('drawer-coin-name'),
  drawerCoinSymbol: document.getElementById('drawer-coin-symbol'),
  drawerCoinRank: document.getElementById('drawer-coin-rank'),
  drawerBinancePair: document.getElementById('drawer-binance-pair'),
  drawerCgLink: document.getElementById('drawer-cg-link'),
  drawerTvLink: document.getElementById('drawer-tv-link'),
  drawerStarBtn: document.getElementById('drawer-star-btn'),
  drawerCloseBtn: document.getElementById('drawer-close-btn'),
  drawerPriceMain: document.getElementById('drawer-price-main'),
  drawerPriceIdr: document.getElementById('drawer-price-idr'),
  drawerRange24h: document.getElementById('drawer-range-24h'),
  drawerScoreBadge: document.getElementById('drawer-score-badge'),
  chartTfGroup: document.getElementById('chart-tf-group'),
  chartModeGroup: document.getElementById('chart-mode-group'),
  chartToggleBb: document.getElementById('chart-toggle-bb'),
  chartSourceNote: document.getElementById('chart-source-note'),
  drawerReasonsList: document.getElementById('drawer-reasons-list'),
  drawerTechGrid: document.getElementById('drawer-tech-grid'),
  drawerFundGrid: document.getElementById('drawer-fund-grid'),

  // Compare Modal
  compareBackdrop: document.getElementById('compare-backdrop'),
  btnCompareClear: document.getElementById('btn-compare-clear'),
  btnCompareClose: document.getElementById('btn-compare-close'),
  compareCanvas: document.getElementById('compare-chart-canvas'),
  compareTable: document.getElementById('compare-table'),
};

const detailChart = new DetailChartController(
  document.getElementById('detail-chart-canvas'),
  document.getElementById('detail-chart-tooltip')
);

function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    if (p.lang === 'en' || p.lang === 'id') state.lang = p.lang;
    if (p.currency === 'USD' || p.currency === 'IDR') state.currency = p.currency;
    if (p.theme === 'dark' || p.theme === 'light') state.theme = p.theme;
    if (typeof p.autoRefreshMs === 'number') state.autoRefreshMs = p.autoRefreshMs;
  } catch {
    // Ignore storage errors
  }

  try {
    const wl = JSON.parse(localStorage.getItem(WATCHLIST_KEY) || 'null');
    if (Array.isArray(wl)) {
      state.watchlist = new Set(wl);
    }
  } catch {
    // Ignore storage errors
  }
}

function savePrefs() {
  try {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        lang: state.lang,
        currency: state.currency,
        theme: state.theme,
        autoRefreshMs: state.autoRefreshMs,
      })
    );
  } catch {
    // Ignore
  }
}

function saveWatchlist() {
  try {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify([...state.watchlist]));
  } catch {
    // Ignore
  }
  els.watchlistCount.textContent = String(state.watchlist.size);
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 3200);
}

function applyTranslations() {
  els.html.lang = state.lang;
  document.getElementById('brand-title').textContent = t(state.lang, 'brandTitle');
  document.getElementById('brand-subtitle').textContent = t(state.lang, 'brandSubtitle');
  els.inputSearch.placeholder = t(state.lang, 'searchPlaceholder');
  els.filterRsiMin.placeholder = t(state.lang, 'rsiMinPlaceholder');
  els.filterRsiMax.placeholder = t(state.lang, 'rsiMaxPlaceholder');

  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.getAttribute('data-i18n');
    node.textContent = t(state.lang, key);
  });

  const offOption = els.selectAutoRefresh.querySelector('option[value="0"]');
  if (offOption) {
    offOption.textContent = `${t(state.lang, 'autoRefresh')}: ${t(state.lang, 'off')}`;
  }

  els.btnLangId.classList.toggle('active', state.lang === 'id');
  els.btnLangEn.classList.toggle('active', state.lang === 'en');
  els.btnCurrUsd.classList.toggle('active', state.currency === 'USD');
  els.btnCurrIdr.classList.toggle('active', state.currency === 'IDR');
}

function applyTheme() {
  els.html.setAttribute('data-theme', state.theme);
  if (state.activeDrawerCoinId && state.drawerCandles.length) {
    detailChart.render();
  }
  if (!els.compareBackdrop.hidden) {
    renderComparisonModal();
  }
}

function renderGlobalHeader() {
  const { totalMarketCapUsd, totalVolume24hUsd, btcDominance } = state.global || {};
  els.gmMcap.textContent = formatCompactCurrency(totalMarketCapUsd, state.currency, state.idrRate);
  els.gmVol.textContent = formatCompactCurrency(totalVolume24hUsd, state.currency, state.idrRate);
  els.gmDom.textContent = btcDominance ? `${btcDominance.toFixed(1)}%` : '—';
  els.gmFx.textContent = `Rp ${Math.round(state.idrRate).toLocaleString('id-ID')}`;

  const isLive = state.source === 'live' || state.source === 'coingecko' || state.source === 'binance';
  els.statusIndicator.className = `status-indicator ${isLive ? 'live' : 'warn'}`;
  const srcKey =
    state.source === 'live' || state.source === 'coingecko'
      ? 'sourceLive'
      : state.source === 'binance'
      ? 'sourceBinance'
      : state.source === 'cached'
      ? 'sourceCached'
      : 'sourceDemo';
  els.sourceStatusText.textContent = t(state.lang, srcKey);
  els.sourceUpdatedAt.textContent = state.fetchedAt ? `· ${formatTimeAgo(state.fetchedAt, state.lang)}` : '';
}

function pctClass(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'pct-flat';
  if (val > 0.05) return 'pct-pos';
  if (val < -0.05) return 'pct-neg';
  return 'pct-flat';
}

function trendBadgeHtml(trend) {
  const key = `trend_${trend || 'neutral'}`;
  const label = t(state.lang, key);
  let cls = 'trend-neutral';
  if (trend === 'strong_bull' || trend === 'bullish') cls = 'trend-bull';
  else if (trend === 'recovery') cls = 'trend-recovery';
  else if (trend === 'strong_bear' || trend === 'bearish' || trend === 'pullback') cls = 'trend-bear';
  return `<span class="trend-badge ${cls}">${escapeHtml(label)}</span>`;
}

function scoreBadgeHtml(score, rating) {
  const cls =
    rating === 'strong_buy'
      ? 'score-strong-buy'
      : rating === 'buy'
      ? 'score-buy'
      : rating === 'sell'
      ? 'score-sell'
      : 'score-neutral';
  const label = t(state.lang, `rating_${rating}`);
  return `<span class="score-badge ${cls}"><strong class="mono">${score}</strong> ${escapeHtml(label)}</span>`;
}

function rsiPillHtml(rsi) {
  if (rsi === null || rsi === undefined || !Number.isFinite(rsi)) {
    return '<span class="rsi-pill rsi-neutral mono">—</span>';
  }
  const cls = rsi <= 32 ? 'rsi-oversold' : rsi >= 70 ? 'rsi-overbought' : 'rsi-neutral';
  return `<span class="rsi-pill ${cls} mono">${rsi.toFixed(1)}</span>`;
}

function renderKpis() {
  const list = state.filtered;
  const total = state.coins.length;

  els.kpiMatchedVal.textContent = `${list.length} / ${total}`;
  const topScoreCoin = [...list].sort((a, b) => b.score - a.score)[0];
  els.kpiMatchedSub.textContent = topScoreCoin
    ? `Top: ${topScoreCoin.symbol} (${topScoreCoin.score})`
    : '—';

  const rsiVals = list.map((c) => c.tech?.rsi14).filter((v) => v !== null && Number.isFinite(v));
  if (rsiVals.length) {
    const avg = rsiVals.reduce((a, b) => a + b, 0) / rsiVals.length;
    els.kpiAvgRsiVal.textContent = avg.toFixed(1);
    els.kpiAvgRsiSub.textContent =
      avg <= 35
        ? state.lang === 'id'
          ? 'Bias Oversold'
          : 'Oversold Bias'
        : avg >= 65
        ? state.lang === 'id'
          ? 'Bias Overbought'
          : 'Overbought Bias'
        : state.lang === 'id'
        ? 'Momentum Netral'
        : 'Neutral Momentum';
  } else {
    els.kpiAvgRsiVal.textContent = '—';
    els.kpiAvgRsiSub.textContent = '—';
  }

  const gainer = [...list].sort((a, b) => (b.change24h ?? -999) - (a.change24h ?? -999))[0];
  if (gainer) {
    els.kpiGainerVal.textContent = `${gainer.symbol} ${formatPercent(gainer.change24h)}`;
    els.kpiGainerVal.className = `kpi-main mono ${pctClass(gainer.change24h)}`;
    els.kpiGainerSub.textContent = formatPrice(gainer.price, state.currency, state.idrRate);
    els.kpiGainerCard.dataset.coinId = gainer.id;
  } else {
    els.kpiGainerVal.textContent = '—';
    els.kpiGainerSub.textContent = '—';
    delete els.kpiGainerCard.dataset.coinId;
  }

  const active = [...list].sort((a, b) => (b.volMcapRatio ?? 0) - (a.volMcapRatio ?? 0))[0];
  if (active) {
    els.kpiActiveVal.textContent = `${active.symbol} ${active.volMcapRatio.toFixed(1)}%`;
    els.kpiActiveSub.textContent = `${t(state.lang, 'kpiVolMcap')} · ${formatCompactCurrency(
      active.volume24h,
      state.currency,
      state.idrRate
    )}`;
    els.kpiActiveCard.dataset.coinId = active.id;
  } else {
    els.kpiActiveVal.textContent = '—';
    els.kpiActiveSub.textContent = '—';
    delete els.kpiActiveCard.dataset.coinId;
  }
}

function renderTable() {
  const list = state.filtered;
  const totalPages = Math.max(1, Math.ceil(list.length / state.pageSize));
  if (state.page > totalPages) state.page = totalPages;

  const startIdx = (state.page - 1) * state.pageSize;
  const slice = list.slice(startIdx, startIdx + state.pageSize);

  // Update sort headers
  els.table.querySelectorAll('thead th.sortable').forEach((th) => {
    const key = th.dataset.sort;
    th.classList.remove('sort-asc', 'sort-desc');
    if (key === state.filters.sortBy) {
      th.classList.add(state.filters.sortDir === 'desc' ? 'sort-desc' : 'sort-asc');
    }
  });

  if (slice.length === 0) {
    els.tbody.innerHTML = '';
    els.emptyState.hidden = false;
  } else {
    els.emptyState.hidden = true;
    const rowsHtml = slice
      .map((coin) => {
        const isStarred = state.watchlist.has(coin.id);
        const isChecked = state.selectedCompare.has(coin.id);
        const rangeLeft = Math.round((coin.rangePos24h ?? 0.5) * 100);
        const avatarText = escapeHtml(coin.symbol.slice(0, 3));
        const logoHtml = coin.image
          ? `<img class="coin-logo" src="${escapeHtml(coin.image)}" alt="" loading="lazy" />`
          : `<div class="coin-avatar">${avatarText}</div>`;

        const spotTag = coin.binanceSymbol
          ? `<span class="mini-tag ${coin.deepScanned ? 'scanned' : ''}" title="${escapeHtml(
              coin.binanceSymbol
            )}">${coin.deepScanned ? 'OHLCV' : 'SPOT'}</span>`
          : '';

        const spikeSub =
          coin.tech?.volumeSpikeRatio !== null && coin.tech?.volumeSpikeRatio !== undefined
            ? `<span class="sub-val mono">${coin.tech.volumeSpikeRatio.toFixed(1)}x avg</span>`
            : `<span class="sub-val mono">${coin.volMcapRatio.toFixed(1)}% MCap</span>`;

        return `
          <tr data-coin-id="${escapeHtml(coin.id)}">
            <td class="col-check">
              <input type="checkbox" class="compare-checkbox" data-id="${escapeHtml(coin.id)}" ${
          isChecked ? 'checked' : ''
        } aria-label="Compare ${escapeHtml(coin.symbol)}" />
            </td>
            <td class="col-star">
              <button type="button" class="star-btn ${isStarred ? 'active' : ''}" data-star-id="${escapeHtml(
          coin.id
        )}" aria-label="Star ${escapeHtml(coin.symbol)}">★</button>
            </td>
            <td class="mono muted">${coin.rank < 9999 ? coin.rank : '—'}</td>
            <td>
              <div class="coin-cell">
                ${logoHtml}
                <div class="coin-meta">
                  <div class="coin-sym-row">
                    <span class="coin-symbol">${escapeHtml(coin.symbol)}</span>
                    ${spotTag}
                  </div>
                  <span class="coin-name">${escapeHtml(coin.name)}</span>
                </div>
              </div>
            </td>
            <td class="num mono"><strong>${formatPrice(coin.price, state.currency, state.idrRate)}</strong></td>
            <td class="num mono ${pctClass(coin.change1h)}">${formatPercent(coin.change1h)}</td>
            <td class="num mono ${pctClass(coin.change24h)}">${formatPercent(coin.change24h)}</td>
            <td class="num mono ${pctClass(coin.change7d)}">${formatPercent(coin.change7d)}</td>
            <td>
              <div class="range-bar-wrap" title="${formatPrice(
                coin.low24h,
                state.currency,
                state.idrRate
              )} — ${formatPrice(coin.high24h, state.currency, state.idrRate)}">
                <div class="range-track">
                  <span class="range-dot" style="left:${rangeLeft}%"></span>
                </div>
                <span class="sub-val mono">${rangeLeft}%</span>
              </div>
            </td>
            <td class="num mono">${formatCompactCurrency(coin.marketCap, state.currency, state.idrRate)}</td>
            <td class="num mono">
              ${formatCompactCurrency(coin.volume24h, state.currency, state.idrRate)}
              ${spikeSub}
            </td>
            <td class="num">${rsiPillHtml(coin.tech?.rsi14)}</td>
            <td>${trendBadgeHtml(coin.tech?.trend)}</td>
            <td>${buildSparklineSvg(coin.sparkline, (coin.change7d ?? 0) >= 0)}</td>
            <td class="num">${scoreBadgeHtml(coin.score, coin.rating)}</td>
          </tr>
        `;
      })
      .join('');

    els.tbody.innerHTML = rowsHtml;
  }

  const endIdx = Math.min(list.length, startIdx + slice.length);
  els.paginationInfo.textContent =
    list.length > 0 ? `${startIdx + 1}–${endIdx} / ${list.length}` : '0 / 0';
  els.pageIndicator.textContent = `${state.page} / ${totalPages}`;
  els.btnPrevPage.disabled = state.page <= 1;
  els.btnNextPage.disabled = state.page >= totalPages;

  els.compareCount.textContent = String(state.selectedCompare.size);
  els.btnCompare.disabled = state.selectedCompare.size < 2;
}

function updateScreenerView({ resetPage = false } = {}) {
  if (resetPage) state.page = 1;
  state.filtered = applyFiltersAndSort(state.coins, state.filters, state.watchlist);
  renderKpis();
  renderTable();
}

async function loadMarketData({ forceRefresh = false } = {}) {
  els.btnRefresh.disabled = true;
  try {
    const res = await fetchMarketUniverse({ forceRefresh });
    state.coins = res.coins;
    state.global = res.global || {};
    state.idrRate = res.idrRate || 16850;
    state.source = res.source;
    state.fetchedAt = res.fetchedAt;

    renderGlobalHeader();
    updateScreenerView({ resetPage: false });

    if (state.activeDrawerCoinId) {
      const updated = state.coins.find((c) => c.id === state.activeDrawerCoinId);
      if (updated) renderDrawerSummary(updated);
    }
  } finally {
    els.btnRefresh.disabled = false;
  }
}

function renderDrawerSummary(coin) {
  if (coin.image) {
    els.drawerCoinImg.src = coin.image;
    els.drawerCoinImg.hidden = false;
    els.drawerCoinFallback.hidden = true;
  } else {
    els.drawerCoinImg.hidden = true;
    els.drawerCoinFallback.hidden = false;
    els.drawerCoinFallback.textContent = coin.symbol.slice(0, 3);
  }

  els.drawerCoinName.textContent = coin.name;
  els.drawerCoinSymbol.textContent = coin.symbol;
  els.drawerCoinRank.textContent = coin.rank < 9999 ? `#${coin.rank}` : '#—';
  els.drawerStarBtn.classList.toggle('active', state.watchlist.has(coin.id));
  els.drawerStarBtn.style.color = state.watchlist.has(coin.id) ? 'var(--amber)' : '';

  if (coin.binanceSymbol) {
    els.drawerBinancePair.textContent = `${coin.binanceSymbol}`;
    els.drawerBinancePair.hidden = false;
    els.drawerTvLink.href = `https://www.tradingview.com/chart/?symbol=BINANCE:${encodeURIComponent(
      coin.binanceSymbol
    )}`;
  } else {
    els.drawerBinancePair.hidden = true;
    els.drawerTvLink.href = `https://www.tradingview.com/symbols/${encodeURIComponent(
      coin.symbol
    )}USD/`;
  }
  els.drawerCgLink.href = `https://www.coingecko.com/en/coins/${encodeURIComponent(coin.id)}`;

  els.drawerPriceMain.textContent = formatPrice(coin.price, 'USD', state.idrRate);
  els.drawerPriceIdr.textContent = formatPrice(coin.price, 'IDR', state.idrRate);
  els.drawerRange24h.textContent = `${formatPrice(
    coin.low24h,
    state.currency,
    state.idrRate
  )} / ${formatPrice(coin.high24h, state.currency, state.idrRate)}`;
  els.drawerScoreBadge.innerHTML = scoreBadgeHtml(coin.score, coin.rating);

  // Reasons list
  const reasonsHtml = (coin.reasons || [])
    .map(
      (r) =>
        `<li><span class="reason-dot ${r.type === 'bear' ? 'bear' : 'bull'}"></span><span>${escapeHtml(
          t(state.lang, r.key, r.vars)
        )}</span></li>`
    )
    .join('');
  els.drawerReasonsList.innerHTML =
    reasonsHtml || `<li><span class="muted">${escapeHtml(t(state.lang, 'trend_neutral'))}</span></li>`;

  // Technical Grid
  const tech = coin.tech || {};
  const fmtP = (v) => (v !== null && v !== undefined ? formatPrice(v, state.currency, state.idrRate) : '—');
  const techItems = [
    { k: 'lblRsi14', v: tech.rsi14 !== null ? tech.rsi14.toFixed(2) : '—' },
    { k: 'lblRsi4h', v: coin.rsi4h !== null ? coin.rsi4h.toFixed(2) : '—' },
    { k: 'lblEma20', v: fmtP(tech.ema20) },
    { k: 'lblEma50', v: fmtP(tech.ema50) },
    { k: 'lblEma200', v: fmtP(tech.ema200) },
    {
      k: 'lblMacd',
      v:
        tech.macdHistogram !== null
          ? `${tech.macdHistogram >= 0 ? '+' : ''}${tech.macdHistogram.toPrecision(3)}`
          : '—',
    },
    {
      k: 'lblBbPos',
      v: tech.bbPercentB !== null ? `${(tech.bbPercentB * 100).toFixed(1)}%` : '—',
    },
    {
      k: 'lblVolatility',
      v: tech.volatility7d !== null ? `${tech.volatility7d.toFixed(2)}%` : '—',
    },
    { k: 'lblAtr', v: tech.atrPercent !== null ? `${tech.atrPercent.toFixed(2)}%` : '—' },
    {
      k: 'lblVolSpike',
      v: tech.volumeSpikeRatio !== null ? `${tech.volumeSpikeRatio.toFixed(2)}x` : '—',
    },
    { k: 'lblSupport', v: fmtP(tech.support) },
    { k: 'lblResistance', v: fmtP(tech.resistance) },
  ];

  els.drawerTechGrid.innerHTML = techItems
    .map(
      (item) => `
      <div class="metric-box">
        <span class="metric-label">${escapeHtml(t(state.lang, item.k))}</span>
        <span class="metric-box-val mono">${escapeHtml(item.v)}</span>
      </div>`
    )
    .join('');

  // Fundamentals Grid
  const athDist = coin.ath > 0 ? formatPercent(coin.athChangePct, 1) : '—';
  const fundItems = [
    { k: 'lblMcap', v: formatCompactCurrency(coin.marketCap, state.currency, state.idrRate) },
    { k: 'lblFdv', v: formatCompactCurrency(coin.fdv || null, state.currency, state.idrRate) },
    {
      k: 'lblCirculating',
      v: coin.circulatingSupply
        ? `${formatCompactNumber(coin.circulatingSupply)}${
            coin.maxSupply ? ` / ${formatCompactNumber(coin.maxSupply)}` : ''
          }`
        : '—',
    },
    {
      k: 'lblAth',
      v: coin.ath > 0 ? `${formatPrice(coin.ath, state.currency, state.idrRate)} (${athDist})` : '—',
    },
    {
      k: 'drawerBinanceSpread',
      v: coin.spreadPct !== null ? `${coin.spreadPct.toFixed(4)}%` : '—',
    },
    {
      k: 'lblTrades24h',
      v: coin.binanceTrades ? coin.binanceTrades.toLocaleString('en-US') : '—',
    },
  ];

  els.drawerFundGrid.innerHTML = fundItems
    .map(
      (item) => `
      <div class="metric-box">
        <span class="metric-label">${escapeHtml(t(state.lang, item.k))}</span>
        <span class="metric-box-val mono">${escapeHtml(item.v)}</span>
      </div>`
    )
    .join('');
}

async function loadDrawerChartData(coin) {
  const tf = state.drawerTimeframe;
  let candles = null;

  if (coin.binanceSymbol) {
    try {
      const [mainCandles, fourHourCandles] = await Promise.all([
        fetchCoinKlines(coin.binanceSymbol, tf, 220),
        tf === '4h'
          ? Promise.resolve(null)
          : coin.rsi4h === null
          ? fetchCoinKlines(coin.binanceSymbol, '4h', 80).catch(() => null)
          : Promise.resolve(null),
      ]);
      candles = mainCandles;

      const h4 = tf === '4h' ? mainCandles : fourHourCandles;
      if (h4 && h4.length >= 20) {
        coin.rsi4h = lastValid(calcRSI(h4.map((c) => c.close), 14));
      }
    } catch {
      candles = null;
    }
  }

  if (candles && candles.length >= 20) {
    state.drawerCandles = candles;
    els.chartSourceNote.textContent = `${t(state.lang, 'chartSourceBinance')} (${tf.toUpperCase()})`;

    // Enrich coin's technicals dynamically with active timeframe OHLCV
    const updatedTech = analyzeTechnicalSeries(
      candles.map((c) => c.close),
      candles
    );
    if (tf === '1h') {
      coin.tech = updatedTech;
      const rescored = scoreCoin(coin);
      coin.score = rescored.score;
      coin.rating = rescored.rating;
      coin.reasons = rescored.reasons;
      renderTable();
    } else {
      // Keep EMA 200 / ATR / Volume Spike updated when inspecting 4h/1d too
      coin.tech = { ...coin.tech, ...updatedTech };
    }
    renderDrawerSummary(coin);
    detailChart.setData({
      candles,
      mode: state.drawerChartMode,
      showBb: state.drawerShowBb,
      currency: state.currency,
      idrRate: state.idrRate,
    });
  } else {
    // Fallback to CoinGecko 7D hourly sparkline
    const now = Date.now();
    const sp = coin.sparkline || [];
    const fallbackCandles = sp.map((p, i) => ({
      time: now - (sp.length - 1 - i) * 3600_000,
      open: i > 0 ? sp[i - 1] : p,
      high: p,
      low: p,
      close: p,
      volume: 0,
    }));
    state.drawerCandles = fallbackCandles;
    els.chartSourceNote.textContent = t(state.lang, 'chartSourceSparkline');
    detailChart.setData({
      candles: fallbackCandles,
      mode: 'line',
      showBb: state.drawerShowBb,
      currency: state.currency,
      idrRate: state.idrRate,
    });
  }
}

function openDrawer(coinId) {
  const coin = state.coins.find((c) => c.id === coinId);
  if (!coin) return;

  state.activeDrawerCoinId = coinId;
  els.drawerBackdrop.hidden = false;
  els.detailDrawer.classList.add('open');
  els.detailDrawer.setAttribute('aria-hidden', 'false');

  renderDrawerSummary(coin);
  requestAnimationFrame(() => loadDrawerChartData(coin));
}

function closeDrawer() {
  state.activeDrawerCoinId = null;
  els.detailDrawer.classList.remove('open');
  els.detailDrawer.setAttribute('aria-hidden', 'true');
  els.drawerBackdrop.hidden = true;
}

function renderComparisonModal() {
  const selected = state.coins.filter((c) => state.selectedCompare.has(c.id));
  if (selected.length < 2) return;

  els.compareBackdrop.hidden = false;
  requestAnimationFrame(() => {
    renderComparisonChart(els.compareCanvas, selected);
  });

  const rows = [
    { label: t(state.lang, 'thPrice'), fn: (c) => formatPrice(c.price, state.currency, state.idrRate) },
    { label: t(state.lang, 'th24h'), fn: (c) => formatPercent(c.change24h) },
    { label: t(state.lang, 'th7d'), fn: (c) => formatPercent(c.change7d) },
    { label: t(state.lang, 'thMcap'), fn: (c) => formatCompactCurrency(c.marketCap, state.currency, state.idrRate) },
    { label: t(state.lang, 'thVol'), fn: (c) => formatCompactCurrency(c.volume24h, state.currency, state.idrRate) },
    { label: t(state.lang, 'thRsi'), fn: (c) => (c.tech?.rsi14 !== null ? c.tech.rsi14.toFixed(1) : '—') },
    { label: t(state.lang, 'thTrend'), fn: (c) => t(state.lang, `trend_${c.tech?.trend || 'neutral'}`) },
    { label: t(state.lang, 'lblVolatility'), fn: (c) => (c.tech?.volatility7d !== null ? `${c.tech.volatility7d.toFixed(1)}%` : '—') },
    { label: t(state.lang, 'thScore'), fn: (c) => `${c.score} (${t(state.lang, `rating_${c.rating}`)})` },
  ];

  const headHtml = `<thead><tr><th>Metric</th>${selected
    .map((c) => `<th>${escapeHtml(c.symbol)} <span class="muted">${escapeHtml(c.name)}</span></th>`)
    .join('')}</tr></thead>`;
  const bodyHtml = `<tbody>${rows
    .map(
      (r) =>
        `<tr><th>${escapeHtml(r.label)}</th>${selected
          .map((c) => `<td class="mono">${escapeHtml(r.fn(c))}</td>`)
          .join('')}</tr>`
    )
    .join('')}</tbody>`;

  els.compareTable.innerHTML = headHtml + bodyHtml;
}

function toggleWatchlist(coinId) {
  if (state.watchlist.has(coinId)) {
    state.watchlist.delete(coinId);
  } else {
    state.watchlist.add(coinId);
  }
  saveWatchlist();
  if (state.filters.preset === 'watchlist') {
    updateScreenerView();
  } else {
    renderTable();
  }
  if (state.activeDrawerCoinId === coinId) {
    const coin = state.coins.find((c) => c.id === coinId);
    if (coin) renderDrawerSummary(coin);
  }
  showToast(t(state.lang, 'alertSaved'));
}

function setupAutoRefresh() {
  clearInterval(state.autoTimer);
  if (state.autoRefreshMs > 0) {
    state.autoTimer = setInterval(() => {
      loadMarketData({ forceRefresh: true });
    }, state.autoRefreshMs);
  }
}

function resetFilters() {
  state.filters = { ...DEFAULT_FILTERS };
  els.inputSearch.value = '';
  els.filterMcap.value = 'all';
  els.filterRsiZone.value = 'all';
  els.filterRsiMin.value = '';
  els.filterRsiMax.value = '';
  els.filterTrend.value = 'all';
  els.filterChg24.value = 'all';
  els.filterMinVol.value = '0';
  els.filterSignal.value = 'all';
  els.filterBinanceOnly.checked = false;

  els.presetButtons.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.preset === 'all');
  });

  updateScreenerView({ resetPage: true });
}

function bindEvents() {
  // Language & Currency & Theme
  els.btnLangId.addEventListener('click', () => {
    state.lang = 'id';
    savePrefs();
    applyTranslations();
    renderGlobalHeader();
    updateScreenerView();
  });

  els.btnLangEn.addEventListener('click', () => {
    state.lang = 'en';
    savePrefs();
    applyTranslations();
    renderGlobalHeader();
    updateScreenerView();
  });

  els.btnCurrUsd.addEventListener('click', () => {
    state.currency = 'USD';
    savePrefs();
    applyTranslations();
    renderGlobalHeader();
    updateScreenerView();
    if (state.activeDrawerCoinId) {
      const c = state.coins.find((x) => x.id === state.activeDrawerCoinId);
      if (c) renderDrawerSummary(c);
      detailChart.setData({ candles: state.drawerCandles, currency: 'USD', idrRate: state.idrRate });
    }
  });

  els.btnCurrIdr.addEventListener('click', () => {
    state.currency = 'IDR';
    savePrefs();
    applyTranslations();
    renderGlobalHeader();
    updateScreenerView();
    if (state.activeDrawerCoinId) {
      const c = state.coins.find((x) => x.id === state.activeDrawerCoinId);
      if (c) renderDrawerSummary(c);
      detailChart.setData({ candles: state.drawerCandles, currency: 'IDR', idrRate: state.idrRate });
    }
  });

  els.btnThemeToggle.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    savePrefs();
    applyTheme();
  });

  els.selectAutoRefresh.addEventListener('change', () => {
    state.autoRefreshMs = Number(els.selectAutoRefresh.value);
    savePrefs();
    setupAutoRefresh();
  });

  els.btnRefresh.addEventListener('click', () => loadMarketData({ forceRefresh: true }));

  // Presets
  els.presetButtons.addEventListener('click', (e) => {
    const btn = e.target.closest('.preset-btn');
    if (!btn) return;
    const preset = btn.dataset.preset;
    els.presetButtons.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');

    const defaults = getPresetDefaults(preset);
    state.filters.preset = preset;
    state.filters.sortBy = defaults.sortBy;
    state.filters.sortDir = defaults.sortDir;
    updateScreenerView({ resetPage: true });
  });

  // Search & Filter controls
  let searchDebounce = null;
  els.inputSearch.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      state.filters.search = els.inputSearch.value;
      updateScreenerView({ resetPage: true });
    }, 120);
  });

  els.filterMcap.addEventListener('change', () => {
    state.filters.mcapTier = els.filterMcap.value;
    updateScreenerView({ resetPage: true });
  });

  els.filterRsiZone.addEventListener('change', () => {
    state.filters.rsiZone = els.filterRsiZone.value;
    updateScreenerView({ resetPage: true });
  });

  els.filterRsiMin.addEventListener('input', () => {
    state.filters.rsiMin = els.filterRsiMin.value;
    updateScreenerView({ resetPage: true });
  });

  els.filterRsiMax.addEventListener('input', () => {
    state.filters.rsiMax = els.filterRsiMax.value;
    updateScreenerView({ resetPage: true });
  });

  els.filterTrend.addEventListener('change', () => {
    state.filters.trendFilter = els.filterTrend.value;
    updateScreenerView({ resetPage: true });
  });

  els.filterChg24.addEventListener('change', () => {
    state.filters.change24hFilter = els.filterChg24.value;
    updateScreenerView({ resetPage: true });
  });

  els.filterMinVol.addEventListener('change', () => {
    state.filters.minVolumeUsd = Number(els.filterMinVol.value);
    updateScreenerView({ resetPage: true });
  });

  els.filterSignal.addEventListener('change', () => {
    state.filters.signalFilter = els.filterSignal.value;
    updateScreenerView({ resetPage: true });
  });

  els.filterBinanceOnly.addEventListener('change', () => {
    state.filters.binanceOnly = els.filterBinanceOnly.checked;
    updateScreenerView({ resetPage: true });
  });

  els.btnResetFilters.addEventListener('click', resetFilters);
  els.btnEmptyReset.addEventListener('click', resetFilters);

  // Table Sorting
  els.table.querySelector('thead').addEventListener('click', (e) => {
    const th = e.target.closest('th.sortable');
    if (!th) return;
    const key = th.dataset.sort;
    if (state.filters.sortBy === key) {
      state.filters.sortDir = state.filters.sortDir === 'desc' ? 'asc' : 'desc';
    } else {
      state.filters.sortBy = key;
      state.filters.sortDir = key === 'rank' || key === 'name' ? 'asc' : 'desc';
    }
    updateScreenerView({ resetPage: false });
  });

  // Table Row Actions
  els.tbody.addEventListener('click', (e) => {
    const starBtn = e.target.closest('.star-btn');
    if (starBtn) {
      e.stopPropagation();
      toggleWatchlist(starBtn.dataset.starId);
      return;
    }

    const cb = e.target.closest('.compare-checkbox');
    if (cb) {
      e.stopPropagation();
      const id = cb.dataset.id;
      if (cb.checked) {
        if (state.selectedCompare.size >= 4) {
          cb.checked = false;
          showToast(t(state.lang, 'compareHint'));
          return;
        }
        state.selectedCompare.add(id);
      } else {
        state.selectedCompare.delete(id);
      }
      els.compareCount.textContent = String(state.selectedCompare.size);
      els.btnCompare.disabled = state.selectedCompare.size < 2;
      return;
    }

    const row = e.target.closest('tr[data-coin-id]');
    if (row) {
      openDrawer(row.dataset.coinId);
    }
  });

  // KPI Clickables
  els.kpiGainerCard.addEventListener('click', () => {
    if (els.kpiGainerCard.dataset.coinId) openDrawer(els.kpiGainerCard.dataset.coinId);
  });
  els.kpiActiveCard.addEventListener('click', () => {
    if (els.kpiActiveCard.dataset.coinId) openDrawer(els.kpiActiveCard.dataset.coinId);
  });

  // Pagination
  els.selectPageSize.addEventListener('change', () => {
    state.pageSize = Number(els.selectPageSize.value);
    state.page = 1;
    renderTable();
  });
  els.btnPrevPage.addEventListener('click', () => {
    if (state.page > 1) {
      state.page--;
      renderTable();
    }
  });
  els.btnNextPage.addEventListener('click', () => {
    state.page++;
    renderTable();
  });

  // Deep Scan Binance Spot OHLCV
  els.btnDeepScan.addEventListener('click', async () => {
    if (state.deepScanning) return;
    state.deepScanning = true;
    els.btnDeepScan.disabled = true;
    els.deepScanLabel.textContent = t(state.lang, 'deepScanning');
    els.deepScanProgress.hidden = false;
    els.deepScanBar.style.width = '0%';

    const scanned = await runDeepScan(state.filtered.length ? state.filtered : state.coins, {
      limit: 30,
      onProgress: (done, total) => {
        const pct = Math.round((done / total) * 100);
        els.deepScanBar.style.width = `${pct}%`;
        els.deepScanStatus.textContent = `${done} / ${total}`;
      },
    });

    state.deepScanning = false;
    els.btnDeepScan.disabled = false;
    els.deepScanLabel.textContent = t(state.lang, 'deepScanBtn');
    setTimeout(() => {
      els.deepScanProgress.hidden = true;
    }, 900);

    updateScreenerView();
    showToast(t(state.lang, 'deepScanDone', { n: scanned }));
  });

  // CSV Export
  els.btnExportCsv.addEventListener('click', () => {
    const csv = buildCsvContent(state.filtered, state.currency, state.idrRate);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kriptoscan-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // Drawer Controls
  els.drawerCloseBtn.addEventListener('click', closeDrawer);
  els.drawerBackdrop.addEventListener('click', closeDrawer);
  els.drawerStarBtn.addEventListener('click', () => {
    if (state.activeDrawerCoinId) toggleWatchlist(state.activeDrawerCoinId);
  });

  els.chartTfGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    state.drawerTimeframe = btn.dataset.tf;
    els.chartTfGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const coin = state.coins.find((c) => c.id === state.activeDrawerCoinId);
    if (coin) loadDrawerChartData(coin);
  });

  els.chartModeGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    state.drawerChartMode = btn.dataset.mode;
    els.chartModeGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    detailChart.setData({ candles: state.drawerCandles, mode: state.drawerChartMode });
  });

  els.chartToggleBb.addEventListener('change', () => {
    state.drawerShowBb = els.chartToggleBb.checked;
    detailChart.setData({ candles: state.drawerCandles, showBb: state.drawerShowBb });
  });

  // Compare Modal
  els.btnCompare.addEventListener('click', renderComparisonModal);
  els.btnCompareClose.addEventListener('click', () => {
    els.compareBackdrop.hidden = true;
  });
  els.compareBackdrop.addEventListener('click', (e) => {
    if (e.target === els.compareBackdrop) els.compareBackdrop.hidden = true;
  });
  els.btnCompareClear.addEventListener('click', () => {
    state.selectedCompare.clear();
    els.compareBackdrop.hidden = true;
    renderTable();
  });

  // Keyboard Shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== els.inputSearch && document.activeElement.tagName !== 'INPUT') {
      e.preventDefault();
      els.inputSearch.focus();
    } else if (e.key === 'Escape') {
      if (!els.compareBackdrop.hidden) els.compareBackdrop.hidden = true;
      else if (state.activeDrawerCoinId) closeDrawer();
    }
  });

  window.addEventListener('resize', () => {
    if (state.activeDrawerCoinId && state.drawerCandles.length) detailChart.render();
    if (!els.compareBackdrop.hidden) {
      const selected = state.coins.filter((c) => state.selectedCompare.has(c.id));
      renderComparisonChart(els.compareCanvas, selected);
    }
  });
}

function init() {
  loadPrefs();
  els.selectAutoRefresh.value = String(state.autoRefreshMs);
  els.watchlistCount.textContent = String(state.watchlist.size);
  applyTheme();
  applyTranslations();
  bindEvents();
  setupAutoRefresh();
  loadMarketData();
}

init();
