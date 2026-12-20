@echo off
chcp 65001 >nul
title ScalpIQ
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js не знайдено. Встановіть Node.js 22 LTS:
  echo  https://nodejs.org/uk/download
  echo.
  start https://nodejs.org/uk/download
  pause
  exit /b 1
)

node -e "process.exit(+process.versions.node.split('.')[0]>=20?0:1)" >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Знайдено застарілий Node.js. Потрібен версії 20+ ^(рекомендовано 22 LTS^):
  echo  https://nodejs.org/uk/download
  echo.
  start https://nodejs.org/uk/download
  pause
  exit /b 1
)

if not exist node_modules (
  echo.
  echo  Встановлення залежностей, перший запуск, зачекайте...
  echo.
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo  Помилка встановлення залежностей. Перевірте інтернет-з'яднання.
    pause
    exit /b 1
  )
)

echo.
echo  ScalpIQ запускається. Вікно консолі не закривайте.
echo  Браузер відкриється автоматично: http://localhost:3000
echo  Щоб зупинити роботу - закрийте це вікно.
echo.
start "" /b cmd /c "ping -n 6 127.0.0.1 >nul & start http://localhost:3000"
call npm run dev -- --hostname 127.0.0.1
pause
