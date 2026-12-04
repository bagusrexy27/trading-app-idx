@echo off
rem Daily forward-test run (docs/rapor-indikator-plan.md, Fase 6 #1).
rem Scheduled Mon-Fri 17:00 by Windows Task Scheduler ("IDX Rapor uji maju").
rem 1) make sure the backend is up and has the day's final candles (update-all),
rem 2) run both report cards; each appends research\forward\[sehat\]<date>.json.
rem Days missed while the PC was off are caught up on the next run.
rem Output: research\out\forward_daily.log (gitignored). Logs still need a git commit.
rem A failed step pops up `msg *` (K-17); a run without the final "done" line is
rem shown as "job gagal" by GET /api/system-status. Closing this window kills the run.
setlocal
cd /d "%~dp0.."
set LOG=research\out\forward_daily.log
rem C:\Python315 (first on PATH) has no numpy/pandas/yfinance.
set PY=C:\Python313\python.exe
set FAILED=
if not exist research\out mkdir research\out
echo ===== %date% %time% >> %LOG%

curl -s -m 5 http://localhost:1111/api/ihsg >nul 2>&1
if errorlevel 1 (
  echo backend down, starting it >> %LOG%
  start "IDX Backend :1111" /d "%cd%" cmd /k air
  curl -s -m 5 --retry 45 --retry-connrefused --retry-delay 2 --retry-all-errors http://localhost:1111/api/ihsg >nul 2>&1
  if errorlevel 1 call :fail backend
)
echo [%time%] update-all >> %LOG%
curl -s -f -m 900 -X POST http://localhost:1111/api/stocks/update-all >nul 2>&1 || call :fail update-all
echo [%time%] portofolio >> %LOG%
"%PY%" research\portofolio.py fetch >> %LOG% 2>&1 || call :fail portofolio-fetch
"%PY%" research\portofolio.py picks >> %LOG% 2>&1 || call :fail portofolio-picks

echo [%time%] rapor >> %LOG%
go run ./research/rapor >> %LOG% 2>&1 || call :fail rapor
go run ./research/rapor -universe sehat >> %LOG% 2>&1 || call :fail rapor-sehat
rem "done" only on a clean run, so a failed step also shows as "job gagal" in the app.
if defined FAILED (
  echo finished with failures:%FAILED% %time% >> %LOG%
  msg * "IDX job harian: langkah gagal:%FAILED%. Lihat stock-api\research\out\forward_daily.log"
) else (
  echo done %time% >> %LOG%
)
exit /b 0

:fail
echo %1 failed >> %LOG%
set FAILED=%FAILED% %1
exit /b 0
