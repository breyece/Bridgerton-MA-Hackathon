@echo off
cd /d "%~dp0"
python flood_server.py --open
if errorlevel 1 pause
