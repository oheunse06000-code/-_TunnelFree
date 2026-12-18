@echo off
chcp 65001 >nul
node "%~dp0tools\start.cjs"
if errorlevel 1 pause
