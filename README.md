# KriptoScan — Crypto Coin Screener & Technical Scanner

Aplikasi web **Crypto Coin Screener** berbasis HTML, CSS, dan JavaScript murni tanpa backend dan tanpa API Key. Dirancang untuk memindai ratusan aset kripto secara real-time menggunakan **CoinGecko Public API** dan **Binance Public Market Data**, lengkap dengan indikator teknikal, preset strategi, grafik candlestick interaktif, dan dukungan **USD / IDR**.

**Live Demo (GitHub Pages):** `https://somadmbuhanti-lgtm.github.io/crypto-coin-screener/`

---

## Fitur Utama

- **Dual-Source Data Real-Time (Tanpa API Key)**
  - **CoinGecko Public API**: Harga, Market Cap, Rank, Volume 24j, perubahan 1j / 24j / 7h, ATH, suplai beredar, kurs USD/IDR, dan data harga per jam 7 hari.
  - **Binance Public Data (`data-api.binance.vision`)**: Harga spot USDT real-time, bid/ask spread, jumlah transaksi 24j, serta OHLCV candlesticks multi-timeframe (`15m`, `1H`, `4H`, `1D`).
  - **Cache Lokal & Mode Fallback**: Menggunakan cache browser (`localStorage`) 2 menit agar hemat kuota API serta fallback otomatis bila offline/rate-limit.
- **Indikator Teknikal Otomatis (TradingView-Aligned)**
  - **RSI (14)** dengan Wilder's Smoothing (`1H` & `4H`).
  - **EMA 20 / 50 / 200** untuk deteksi tren (`Strong Bull`, `Bullish`, `Recovery`, `Pullback`, `Bearish`).
  - **MACD (12, 26, 9)** & deteksi *bullish/bearish crossover*.
  - **Bollinger Bands (20, 2)** & posisi `%B`.
  - **ATR (14) %**, **Volatilitas 7 Hari**, **Support / Resistance**, dan **Volume Spike Ratio** (via **Deep Scan Spot Binance**).
  - **Composite Screening Score (5–98)** + ringkasan alasan sinyal.
- **9 Preset Strategi 1-Klik & Multi-Filter**
  - *RSI Oversold (<35)*, *RSI Overbought (>70)*, *Tren Bullish (EMA)*, *Momentum Breakout*, *Likuiditas Tinggi*, *Dekat ATH*, *Diskon Dalam (>70% ATH)*, dan *Watchlist ★*.
  - Filter kustom berdasarkan Market Cap, rentang RSI Min/Max, Sinyal EMA, perubahan 24j, minimal volume, dan rating skor.
- **Grafik Candlestick & Panel Analisis**
  - Klik baris koin mana saja untuk membuka panel analisis dengan grafik Canvas interaktif (Candlestick/Garis, EMA 20/50, Bollinger Bands, Volume, dan sub-chart RSI 14).
- **Perbandingan Koin & Ekspor CSV**
  - Pilih 2–4 koin untuk membandingkan kinerja 7 hari ternormalisasi (%) dan metrik kunci secara berdampingan.
  - Ekspor hasil screening langsung ke file `.csv`.
- **Dwibahasa (ID / EN), USD / IDR, dan Dark / Light Theme**
  - Semua preferensi dan watchlist tersimpan otomatis di browser.

---

## Cara Menggunakan

### 1. Langsung Online via GitHub Pages
Buka link GitHub Pages repository ini di browser desktop atau HP tanpa perlu instalasi apa pun.

### 2. Menjalankan Secara Lokal
Karena aplikasi menggunakan ES Modules (`<script type="module">`), jalankan melalui server HTTP statis sederhana:

```bash
git clone https://github.com/somadmbuhanti-lgtm/crypto-coin-screener.git
cd crypto-coin-screener

# Opsi A: Menggunakan Python
python3 -m http.server 4173

# Opsi B: Menggunakan Node.js
npx serve . -l 4173
```

Lalu buka `http://localhost:4173` di browser Anda.

---

## Menjalankan Unit Test

Aplikasi dilengkapi unit test bawaan Node.js (tanpa dependensi eksternal, membutuhkan Node.js v18+):

```bash
npm test
```

---

## Struktur Proyek

```text
crypto-coin-screener/
├── index.html                  # Struktur utama aplikasi & modal/drawer
├── styles.css                  # Desain sistem Dark & Light theme responsif
├── src/
│   ├── main.js                 # Orkestrasi UI, filter, sorting, & state
│   ├── api.js                  # Integrasi CoinGecko & Binance Public Data + Deep Scan
│   ├── indicators.js           # Perhitungan RSI, EMA, SMA, MACD, BB, ATR, Volume Spike
│   ├── screener.js             # Mesin screening, scoring, preset, & ekspor CSV
│   ├── chart.js                # Grafik Canvas Candlestick, Volume, RSI, & Komparasi
│   ├── formatters.js           # Format harga USD/IDR, angka ringkas, & sanitasi
│   ├── i18n.js                 # Kamus Bahasa Indonesia & English
│   └── fallbackData.js         # Snapshot cadangan saat API tidak terjangkau
├── tests/
│   ├── indicators.test.js      # Unit test rumus indikator teknikal
│   └── screener.test.js        # Unit test filter, sorting, & ekspor CSV
└── .github/workflows/pages.yml # Otomatisasi deploy ke GitHub Pages
```

---

## Disclaimer

Aplikasi ini dibuat semata-mata untuk **edukasi dan screening data pasar secara objektif**, bukan merupakan saran investasi atau ajakan membeli/menjual aset kripto. Selalu lakukan riset mandiri (**DYOR**).

## Lisensi

[MIT License](LICENSE)
