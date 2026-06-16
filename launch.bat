@echo off
title AI Recruiter Copilot

echo ============================================
echo   AI Recruiter Copilot - Setup ^& Launch
echo ============================================
echo.

:: Check Python
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Python not found. Install from python.org
    pause
    exit /b 1
)

:: Check Node.js
node --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Node.js not found. Install from nodejs.org
    pause
    exit /b 1
)

echo [1/4] Installing Python packages...
pip install fastapi uvicorn pydantic PyMuPDF python-multipart httpx aiofiles websockets --quiet
echo [OK] Python packages ready
echo.

echo [2/4] Installing frontend packages...
if not exist "frontend\node_modules" (
    pushd frontend
    call npm install --quiet
    popd
) else (
    echo [OK] Already installed
)
echo.

echo [3/4] Starting backend (port 8000)...
start "Backend" /min cmd /c "cd /d backend && python main.py"
timeout /t 2 /nobreak >nul

echo [4/4] Starting frontend (port 3000)...
start "Frontend" /min cmd /c "cd /d frontend && npx vite --port 3000"
timeout /t 3 /nobreak >nul

echo.
echo ============================================
echo   SERVERS RUNNING
echo ============================================
echo   Backend:  http://localhost:8000
echo   Frontend: http://localhost:3000
echo ============================================
echo.
echo   Opening browser...
start http://localhost:3000
