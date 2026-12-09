---
name: verify
description: Build, run, and drive the IDX Stock Analyzer app to verify UI/backend changes end-to-end.
---

# Verify IDX Stock Analyzer

## Build + serve
```bash
cd stock-api/ui && npm run build        # outputs to ../static/
cd stock-api && ./stock-api.exe         # serves API + static on :1111
```
Port 1111 often already has a running instance (bind error = fine): `http.FileServer` serves `./static` from disk, so a fresh `npm run build` is live immediately — no server restart needed for UI-only changes. Backend changes DO need rebuild (`go build -o stock-api.exe .`) + restart.

## Drive the UI (headless browser)
Playwright MCP is extension-bridge mode and usually unavailable. Working recipe: `npm i playwright-core` in scratchpad, launch with `channel: 'chrome'` (Chrome at `C:\Program Files\Google\Chrome\Application\chrome.exe`), headless, viewport 1440×900.

Navigation flow:
1. `goto http://localhost:1111` → lands on "Hari ini" (AdvisorScreen). It shows "Memindai semua saham" while `/api/advisor/screen` runs (~18 s on a cold server): wait for that text to appear, THEN to detach — waiting for `detached` alone resolves instantly before the lazy view renders.
2. Click a stock symbol card, e.g. `getByText('BBCA', { exact: true })`. **Gotcha:** `/^[A-Z]{4}$/` matches the IHSG header badge first — use explicit symbols. Known-present: BBCA, AALI, ANTM, ACES, ADRO.
3. Stock page: chart sits above the tabs `Saran` / `Risiko` / `Laporan` (use `getByRole('button', { name: 'Risiko', exact: true })`). Chart toolbar buttons have aria-labels: `Layar penuh`, `Magnet`, `Garis horizontal`, `Garis tren`; drawings land in `localStorage['chart-drawings:<SYM>']`. Keep ≥0,7 s between the two trend-line clicks (faster = double click, swallowed).
4. Rail labels (Indonesian): `Hari ini`, `Pasar`, `Portofolio`, `Dividen`, `Latihan`, `Rapor`, `Kamus`, `Alarm`, `Tambah`.

## Gotchas
- Isolated run (don't let auto-update touch real data): build a scratch exe, copy `static/` next to it (FileServer serves `./static` from the cwd), run with `DATA_DIR=<copy of data> PORT=1113`, and start+drive+kill it inside ONE shell command — background processes die between turns.
- Chart (lightweight-charts) = `<canvas>` elements; Latihan (Practice) also renders lightweight-charts canvases — ApexCharts is gone.
- Chart pane is 500px; with YesterdayCard visible (1W range) the volume area falls below a 900px viewport fold — scroll or use full-page screenshot before concluding volume is missing.
- `favicon.ico` 404s on every load — pre-existing console noise, ignore.
- Yahoo data contains zero-volume flat bars (O=H=L=C, V=0) on some dates — data quirk, not a render bug.
- Wheel zoom: `page.mouse.wheel(0, -240)` over the canvas; pan: mouse down + move + up.
