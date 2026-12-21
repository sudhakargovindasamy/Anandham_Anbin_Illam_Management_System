@echo off
setlocal EnableDelayedExpansion
title Anbin Illam - Launcher

set "ROOT=%~dp0"
set "BACKEND=%ROOT%backend"
set "FRONTEND=%ROOT%frontend"
set "BACKEND_PORT=8080"

if exist "%BACKEND%\.env" (
    for /f "usebackq tokens=1,* delims==" %%A in ("%BACKEND%\.env") do (
        if /I "%%A"=="SERVER_PORT" set "BACKEND_PORT=%%B"
    )
)

set "FRONTEND_URL=http://localhost:5173"
set "BACKEND_HEALTH=http://localhost:%BACKEND_PORT%/actuator/health"

echo ============================================
echo   Anbin Illam - Starting Application
echo ============================================
echo.

:: Ensure .env files exist
if not exist "%BACKEND%\.env" (
    if exist "%BACKEND%\.env.example" (
        copy /Y "%BACKEND%\.env.example" "%BACKEND%\.env" >nul
        echo [INFO] Created backend\.env from .env.example
    )
)
if not exist "%FRONTEND%\.env" (
    if exist "%FRONTEND%\.env.example" (
        copy /Y "%FRONTEND%\.env.example" "%FRONTEND%\.env" >nul
        echo [INFO] Created frontend\.env from .env.example
    )
)

:: Warn if backend\.env still has placeholder passwords
findstr /C:"replace_with_" "%BACKEND%\.env" >nul 2>&1
if %ERRORLEVEL%==0 (
    echo [WARN] backend\.env still has placeholder values.
    echo        Update DB_PASSWORD, JWT_SECRET, and APP_ADMIN_PASSWORD in backend\.env.
    echo.
)

:: Locate JAVA_HOME if not already set
if not defined JAVA_HOME (
    for /d %%D in ("C:\Program Files\Java\jdk-*") do set "JAVA_HOME=%%D"
)
if not defined JAVA_HOME (
    for /d %%D in ("C:\Program Files\Eclipse Adoptium\jdk-*") do set "JAVA_HOME=%%D"
)
if not defined JAVA_HOME (
    for /f "delims=" %%J in ('where java 2^>nul') do (
        if not defined JAVA_HOME (
            for %%P in ("%%~dpJ..") do set "JAVA_HOME=%%~fP"
        )
    )
)
if not defined JAVA_HOME (
    echo [ERROR] Java JDK not found. Please install Java 21+ and set JAVA_HOME.
    pause
    exit /b 1
)
set "PATH=%JAVA_HOME%\bin;%PATH%"

:: Locate Maven
set "MVN_CMD="
where mvn.cmd >nul 2>&1 && set "MVN_CMD=mvn.cmd"
if not defined MVN_CMD where mvn >nul 2>&1 && set "MVN_CMD=mvn"
if not defined MVN_CMD (
    for /d %%M in ("%LOCALAPPDATA%\Programs\apache-maven\apache-maven-*") do (
        if exist "%%M\bin\mvn.cmd" (
            set "PATH=%%M\bin;!PATH!"
            set "MVN_CMD=mvn.cmd"
        )
    )
)
if not defined MVN_CMD (
    echo [ERROR] Maven not found. Please install Apache Maven or add it to PATH.
    pause
    exit /b 1
)

:: Check npm
where npm.cmd >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Node.js / npm.cmd not found. Please install Node.js.
    pause
    exit /b 1
)

:: Install frontend dependencies if missing
if not exist "%FRONTEND%\node_modules" (
    echo [INFO] Installing frontend dependencies...
    pushd "%FRONTEND%"
    call npm.cmd install
    popd
)

:: Start Backend in a separate window (inherits JAVA_HOME and PATH)
echo [INFO] Starting Backend on http://localhost:%BACKEND_PORT% ...
start "Anbin Illam - Backend" /D "%BACKEND%" cmd /k "%MVN_CMD% spring-boot:run"

:: Start Frontend in a separate window
echo [INFO] Starting Frontend on %FRONTEND_URL% ...
start "Anbin Illam - Frontend" /D "%FRONTEND%" cmd /k "npm.cmd run dev"

:: Wait for frontend to respond (up to ~30 seconds)
echo [INFO] Waiting for the web app to become ready...
set /a TRIES=0
:WAIT_LOOP
set /a TRIES+=1
powershell -NoProfile -Command "try { $null = Invoke-WebRequest -Uri '%FRONTEND_URL%' -UseBasicParsing -TimeoutSec 2; exit 0 } catch { exit 1 }" >nul 2>&1
if %ERRORLEVEL%==0 goto OPEN_BROWSER
if %TRIES% GEQ 15 goto OPEN_BROWSER
timeout /t 2 /nobreak >nul
goto WAIT_LOOP

:OPEN_BROWSER
echo [INFO] Opening %FRONTEND_URL% in your default browser...
start "" "%FRONTEND_URL%"

echo.
echo [DONE] Both servers are running in separate windows.
echo        Frontend: %FRONTEND_URL%
echo        Backend:  %BACKEND_HEALTH%
echo        Close the Backend/Frontend windows to stop the app.
echo.
pause
