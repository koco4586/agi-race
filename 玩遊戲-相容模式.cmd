@echo off
chcp 65001 >nul
node "%~dp0agi-race.mjs" --ascii
pause
