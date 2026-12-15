@echo off
rem Bam dup de chay CV Builder va mo trinh duyet. Dong cua so nay de tat.
cd /d "%~dp0"
where node >nul 2>nul || (echo Can cai Node.js truoc: https://nodejs.org & pause & exit /b 1)
start "" http://localhost:5173
node server.js
pause
