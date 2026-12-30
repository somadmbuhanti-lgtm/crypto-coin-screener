/**
 * Formatting helpers for prices (USD/IDR), compact numbers, percentages, and safe strings.
 */

export function formatPrice(usdValue, currency = 'USD', idrRate = 16500) {
  if (usdValue === null || usdValue === undefined || Number.isNaN(Number(usdValue))) {
    return '—';
  }
  const num = Number(usdValue);
  if (currency === 'IDR') {
    const idr = num * (idrRate || 16500);
    if (idr === 0) return 'Rp 0';
    const abs = Math.abs(idr);
    let decimals = 0;
    if (abs < 1) decimals = 4;
    else if (abs < 100) decimals = 2;
    else if (abs < 10000) decimals = 0;
    return (
      'Rp ' +
      idr.toLocaleString('id-ID', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })
    );
  }

  const abs = Math.abs(num);
  if (abs === 0) return '$0.00';
  let minDec = 2;
  let maxDec = 2;
  if (abs < 0.0001) {
    minDec = 6;
    maxDec = 8;
  } else if (abs < 0.01) {
    minDec = 4;
    maxDec = 6;
  } else if (abs < 1) {
    minDec = 3;
    maxDec = 4;
  } else if (abs < 100) {
    minDec = 2;
    maxDec = 3;
  } else {
    minDec = 2;
    maxDec = 2;
  }

  return (
    '$' +
    num.toLocaleString('en-US', {
      minimumFractionDigits: minDec,
      maximumFractionDigits: maxDec,
    })
  );
}

export function formatCompactCurrency(usdValue, currency = 'USD', idrRate = 16500) {
  if (usdValue === null || usdValue === undefined || Number.isNaN(Number(usdValue))) {
    return '—';
  }
  const raw = Number(usdValue);
  const val = currency === 'IDR' ? raw * (idrRate || 16500) : raw;
  const prefix = currency === 'IDR' ? 'Rp ' : '$';
  const abs = Math.abs(val);

  if (abs >= 1e15) return `${prefix}${(val / 1e15).toFixed(2)}Q`;
  if (abs >= 1e12) return `${prefix}${(val / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${prefix}${(val / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${prefix}${(val / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${prefix}${(val / 1e3).toFixed(1)}K`;
  return `${prefix}${val.toFixed(0)}`;
}

export function formatCompactNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  const val = Number(value);
  const abs = Math.abs(val);
  if (abs >= 1e12) return `${(val / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${(val / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(val / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(val / 1e3).toFixed(1)}K`;
  return val.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export function formatPercent(value, decimals = 2, withPlus = true) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  const num = Number(value);
  const sign = withPlus && num > 0 ? '+' : '';
  return `${sign}${num.toFixed(decimals)}%`;
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function formatTimeAgo(timestampMs, lang = 'id') {
  if (!timestampMs) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 10) return lang === 'id' ? 'Baru saja' : 'Just now';
  if (diffSec < 60) return lang === 'id' ? `${diffSec} dtk lalu` : `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return lang === 'id' ? `${diffMin} mnt lalu` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return lang === 'id' ? `${diffHr} jam lalu` : `${diffHr}h ago`;
}
