# Binance Spot Screener (Pair USDT)

Screener koin kripto **khusus pasar Binance Spot** (pair **USDT**, bukan Futures) yang ringan, simpel, dan langsung berjalan di browser **tanpa instalasi**, **tanpa backend**, dan **tanpa API Key**.

**Live Demo (GitHub Pages):** https://somadmbuhanti-lgtm.github.io/crypto-coin-screener/

---

## Fitur Utama

- **100% Binance Spot (Pair USDT)**
  - Menggunakan endpoint publik resmi Binance (`data-api.binance.vision/api/v3` dengan cadangan `api.binance.com/api/v3`) untuk mengambil daftar pair Spot aktif (`TRADING`), harga real-time, perubahan 24 jam, High/Low 24 jam, dan Volume 24 jam (USDT).
- **Indikator Teknikal Simpel (`15m`, `1h`, `4h`, `1d`)**
  - **RSI (14)** dengan perhitungan Wilder's Smoothing (`Oversold < 35`, `Overbought > 70`).
  - **EMA 20 & EMA 50** untuk deteksi tren (`Bullish`, `Di atas EMA20`, `Pullback`, `Bearish`).
  - **Volume Spike Ratio** untuk mendeteksi lonjakan volume ≥ 2x rata-rata 20 candle terakhir.
- **Deteksi Sinyal Bullish & Bearish (`Sinyal Arah`)**
  - **Potensi Bullish**: Golden Cross EMA 20/50, Reclaim EMA 20, RSI Oversold (<35), atau Pullback di tren naik.
  - **Bullish Kuat**: Harga > EMA 20 > EMA 50 dengan momentum naik.
  - **Potensi Bearish**: Death Cross EMA 20/50, harga jebol ke bawah EMA 20, RSI Overbought (>70), atau pantulan lemah di bawah EMA 50.
  - **Bearish Kuat**: Harga < EMA 20 < EMA 50 dengan momentum turun.
- **Preset Filter Cepat**
  - `Semua Spot`, `Potensi Bullish`, `Bullish Kuat`, `Potensi Bearish`, `Bearish Kuat`, `Top Gainers (>3%)`, `Top Losers (<-3%)`, dan `Volume Spike (≥2x)`.
- **Chart Candlestick Interaktif**
  - Klik baris koin mana saja untuk melihat grafik candlestick, garis EMA 20 & EMA 50, volume bar, Bid/Ask spread, dan link langsung ke pair Spot di Binance.
- **Tema Dark / Light & Auto-Refresh**
  - Tersedia opsi auto-refresh (`30d` / `60d`) dan toggle sembunyikan stablecoin (`USDC`, `FDUSD`, dll).

---

## Cara Download & Pakai

### Opsi 1 — Download ZIP dari GitHub (Paling Praktis)
1. Klik tombol **Code** → **Download ZIP** di halaman repository ini, lalu ekstrak foldernya.
2. Klik dua kali file `index.html` untuk membukanya langsung di browser (Chrome, Edge, Firefox, atau Safari) — tidak perlu `npm install`, Python, atau server lokal.

### Opsi 2 — Buka Langsung Online
Buka halaman GitHub Pages: https://somadmbuhanti-lgtm.github.io/crypto-coin-screener/

---

## Struktur Proyek

```text
crypto-coin-screener/
├── index.html                  # Tampilan antarmuka & styling
├── app.js                      # Logika fetch Binance Spot, indikator RSI/EMA/Spike & chart
├── README.md                   # Dokumentasi singkat
├── LICENSE                     # Lisensi MIT
└── .github/workflows/pages.yml # Auto-deploy ke GitHub Pages
```

---

## Disclaimer

Aplikasi ini hanya untuk pemindaian data pasar dan edukasi, bukan saran investasi atau ajakan membeli/menjual aset kripto. Selalu lakukan riset mandiri (**DYOR**).
