@echo off
title GUIDE DE SURVIE
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serveur.ps1"
if errorlevel 1 start "" "%~dp0index.html"
