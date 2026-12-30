@echo off
setlocal
title Anbin Illam - Local OCR Service

set "ROOT=%~dp0"
set "VENV_PY=%ROOT%.venv\Scripts\python.exe"

if not exist "%VENV_PY%" (
    echo [INFO] Creating Python virtual environment...
    python -m venv "%ROOT%.venv"
    "%VENV_PY%" -m pip install --upgrade pip
    "%VENV_PY%" -m pip install -r "%ROOT%requirements.txt"
)

if "%OCR_PORT%"=="" set "OCR_PORT=8090"

echo [INFO] Starting Anbin Illam Local OCR Service on http://127.0.0.1:%OCR_PORT% ...
"%VENV_PY%" -m uvicorn app.main:app --host 127.0.0.1 --port %OCR_PORT%
