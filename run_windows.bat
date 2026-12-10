@echo off
setlocal enabledelayedexpansion

set "PROJECT_ROOT=%~dp0"
set "BACKEND_DIR=%PROJECT_ROOT%backend"
set "FRONTEND_DIR=%PROJECT_ROOT%frontend"

echo =========================================================
echo  NammaCrowd AI - Karnataka Local Event Crowd Predictor
echo =========================================================

where python >nul 2>nul
if %errorlevel%==0 (
    set "PY_CMD=python"
) else (
    where py >nul 2>nul
    if %errorlevel%==0 (
        set "PY_CMD=py"
    ) else (
        echo [ERROR] Python is not installed or not in PATH.
        echo Install Python 3.10+ from https://www.python.org/downloads/
        echo Make sure to check "Add python.exe to PATH" during installation.
        pause
        exit /b 1
    )
)

where npm >nul 2>nul
if not %errorlevel%==0 (
    echo [ERROR] Node.js / npm is not installed or not in PATH.
    echo Install Node.js LTS from https://nodejs.org/
    pause
    exit /b 1
)

if not exist "%BACKEND_DIR%\.venv\Scripts\python.exe" (
    echo Creating Python virtual environment...
    %PY_CMD% -m venv "%BACKEND_DIR%\.venv"
    if errorlevel 1 (
        echo [ERROR] Failed to create Python virtual environment.
        pause
        exit /b 1
    )
    echo Installing Python backend packages...
    "%BACKEND_DIR%\.venv\Scripts\python.exe" -m pip install --upgrade pip
    "%BACKEND_DIR%\.venv\Scripts\python.exe" -m pip install -r "%BACKEND_DIR%\requirements.txt"
    if errorlevel 1 (
        echo [ERROR] Failed to install Python dependencies.
        pause
        exit /b 1
    )
)

if not exist "%FRONTEND_DIR%\node_modules" (
    echo Installing frontend npm packages...
    pushd "%FRONTEND_DIR%"
    call npm install
    if errorlevel 1 (
        popd
        echo [ERROR] Failed to install frontend dependencies.
        pause
        exit /b 1
    )
    popd
)

echo Starting FastAPI Backend on http://127.0.0.1:8000 ...
start "NammaCrowd Backend (Port 8000)" cmd /k "cd /d "%BACKEND_DIR%" && ".venv\Scripts\python.exe" -m uvicorn app.main:app --reload --port 8000"

echo Starting React Frontend on http://localhost:5173 ...
start "NammaCrowd Frontend (Port 5173)" cmd /k "cd /d "%FRONTEND_DIR%" && npm run dev"

timeout /t 4 /nobreak >nul
start "" "http://localhost:5173"

echo.
echo App launched! Close the two opened terminal windows to stop the servers.
pause
