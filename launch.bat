@echo off
title AI Recruiter Copilot
cd /d "%~dp0"

echo ============================================
echo   AI Recruiter Copilot — Setup
echo ============================================
echo.

:: ──── Check Python ────
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [..] Python not found. Downloading...
    powershell -Command "Invoke-WebRequest -Uri 'https://www.python.org/ftp/python/3.12.9/python-3.12.9-amd64.exe' -OutFile '%TEMP%\python-installer.exe'"
    if not exist "%TEMP%\python-installer.exe" (
        echo [FAIL] Download failed. Install Python 3.12 from https://python.org
        pause
        exit /b 1
    )
    echo [....] Installing Python...
    start /wait "" "%TEMP%\python-installer.exe" /quiet InstallAllUsers=0 PrependPath=1 Include_test=0
    del "%TEMP%\python-installer.exe" 2>nul
    :: Refresh PATH
    for /d %%p in ("%LOCALAPPDATA%\Programs\Python\Python*") do set "PATH=%%p\;%%p\Scripts\;%PATH%"
    python --version >nul 2>&1 || (
        echo [FAIL] Python installed but not in PATH. Restart this script.
        pause
        exit /b 1
    )
)
for /f "tokens=2" %%v in ('python --version 2^>^&1') do set pyver=%%v
echo [OK] Python %pyver%

:: ──── Check Node.js ────
node --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [..] Node.js not found. Downloading...
    powershell -Command "Invoke-WebRequest -Uri 'https://nodejs.org/dist/v22.14.0/node-v22.14.0-x64.msi' -OutFile '%TEMP%\node-installer.msi'"
    if not exist "%TEMP%\node-installer.msi" (
        echo [FAIL] Download failed. Install Node.js from https://nodejs.org
        pause
        exit /b 1
    )
    echo [....] Installing Node.js...
    start /wait "" msiexec /i "%TEMP%\node-installer.msi" /quiet
    del "%TEMP%\node-installer.msi" 2>nul
    set "PATH=%ProgramFiles%\nodejs\;%PATH%"
    node --version >nul 2>&1 || (
        echo [FAIL] Node.js installed but not in PATH. Restart this script.
        pause
        exit /b 1
    )
)
for /f "tokens=1" %%v in ('node --version 2^>^&1') do set nodever=%%v
echo [OK] Node %nodever%

:: ──── Ensure pip ────
pip --version >nul 2>&1
if %errorlevel% neq 0 (
    python -m ensurepip --upgrade >nul 2>&1
    python -m pip install --upgrade pip >nul 2>&1
    pip --version >nul 2>&1 || (
        echo [FAIL] pip setup failed.
        pause
        exit /b 1
    )
)
echo [OK] pip ready

echo.
echo ──── Step 1: Python Packages ────
pip install -r backend\requirements.txt
if %errorlevel% neq 0 (
    echo [FAIL] Python packages failed to install.
    pause
    exit /b 1
)
echo [OK] Python packages installed

echo.
echo ──── Step 2: Ollama Check ────
curl -s http://localhost:11434/api/tags >nul 2>&1
if %errorlevel% neq 0 (
    echo [WARN] Ollama not running. Start it with: ollama serve
    echo [INFO] AI features will not work without Ollama.
) else (
    echo [OK] Ollama running
)

echo.
echo ──── Step 3: TTS Model ────
python -c "import edge_tts; print('[OK] edge-tts ready')" 2>nul
if %errorlevel% neq 0 (
    echo [WARN] edge-tts not available. TTS will fall back gracefully.
)

echo.
echo ──── Step 4: Whisper Model ────
python -c "from faster_whisper import WhisperModel; import ctranslate2; d='cuda' if 'cuda' in ctranslate2.get_supported_compute_types('cuda') else 'cpu'; c='float16' if d=='cuda' else 'int8'; print(f'Loading medium on {d}...'); WhisperModel('medium', device=d, compute_type=c)" 2>nul
if %errorlevel% equ 0 (
    echo [OK] Whisper medium model ready
) else (
    echo [INFO] First run - downloading Whisper medium model ~1.5GB. This may take several minutes...
    python -c "from faster_whisper import WhisperModel; WhisperModel('medium', device='cpu', compute_type='int8')"
    if %errorlevel% equ 0 (
        echo [OK] Whisper medium model ready
    ) else (
        echo [WARN] Whisper model issue. Speech-to-text will fall back gracefully.
    )
)

echo.
echo ──── Step 5: Frontend Packages ────
if not exist "frontend\node_modules" (
    pushd frontend
    call npm install
    if %errorlevel% neq 0 (
        popd
        echo [FAIL] npm install failed.
        pause
        exit /b 1
    )
    popd
) else (
    echo [OK] Already installed
)

echo.
echo ──── Step 6: Starting Servers ────

:: Create upload directories
mkdir backend\uploads\jds 2>nul
mkdir backend\uploads\resumes 2>nul
mkdir backend\uploads\audio 2>nul

:: Kill any existing processes on ports 8000 and 3000
echo [....] Cleaning up ports...
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":8000 " ^| findstr LISTENING') do (
    if not "%%p"=="" taskkill /f /pid %%p 2>nul
)
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":3000 " ^| findstr LISTENING') do (
    if not "%%p"=="" taskkill /f /pid %%p 2>nul
)

:: Start backend
start "Backend" cmd /c "title Backend && cd /d backend && python main.py"
echo [STARTED] Backend (port 8000)

:: Wait a moment then start frontend
ping 127.0.0.1 -n 4 >nul

start "Frontend" cmd /c "title Frontend && cd /d frontend && npx vite --port 3000"
echo [STARTED] Frontend (port 3000)

echo.
echo ──── Waiting for Servers ────

:: Wait for backend (label-based loop — no goto inside parens)
echo [WAIT] Waiting up to 90s for backend...
set retries=0
:backend_check
curl -s http://localhost:8000/api/v1/health >nul 2>&1 && echo [OK] Backend ready && goto :backend_waited
set /a retries+=1
if %retries% equ 30 echo [INFO] Still waiting for backend (%retries%s)...
if %retries% lss 90 ping 127.0.0.1 -n 2 >nul && goto :backend_check
echo [WARN] Backend not responding. Check the Backend window.
:backend_waited

:: Wait for frontend (label-based loop)
echo [WAIT] Waiting up to 30s for frontend...
set retries=0
:frontend_check
curl -s http://localhost:3000 >nul 2>&1 && echo [OK] Frontend ready && goto :frontend_waited
set /a retries+=1
if %retries% lss 30 ping 127.0.0.1 -n 2 >nul && goto :frontend_check
echo [WARN] Frontend not responding. Check the Frontend window.
:frontend_waited
set retries=

echo.
echo ============================================
echo   Running
echo ============================================
echo   Frontend: http://localhost:3000
echo   Backend:  http://localhost:8000
echo ============================================
echo.
start http://localhost:3000
echo Close this window to stop.
echo.
pause >nul

:: Cleanup
taskkill /f /fi "WINDOWTITLE eq Backend" 2>nul
taskkill /f /fi "WINDOWTITLE eq Frontend" 2>nul
echo [OK] Stopped.
