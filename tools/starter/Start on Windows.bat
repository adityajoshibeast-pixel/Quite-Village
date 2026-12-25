@echo off
title Quiet Village
cd /d "%~dp0"
where node >nul 2>nul
if not errorlevel 1 goto withnode
where py >nul 2>nul
if not errorlevel 1 goto withpy
where python >nul 2>nul
if not errorlevel 1 goto withpython
echo Node.js or Python is needed to start the game. START.txt tells you more.
pause
exit /b 1
:withnode
node start.mjs
goto done
:withpy
py -3 start.py
goto done
:withpython
python start.py
:done
pause
