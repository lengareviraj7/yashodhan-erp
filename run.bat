@echo off
setlocal enabledelayedexpansion

title Yashodhan ERP

:: Navigate to project directory
set "SCRIPT_DIR=%~dp0"
if exist "%SCRIPT_DIR%package.json" (
    cd /d "%SCRIPT_DIR%"
) else if exist "%SCRIPT_DIR%yashodhan-erp\package.json" (
    cd /d "%SCRIPT_DIR%yashodhan-erp"
) else (
    echo [ERROR] Could not find package.json in %SCRIPT_DIR% or %SCRIPT_DIR%yashodhan-erp.
    pause
    exit /b 1
)

:: Verify Node.js installation
where node >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Node.js is not installed or not found in system PATH.
    echo Please install Node.js 20+ from https://nodejs.org/
    pause
    exit /b 1
)

:: Verify npm installation
where npm >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [ERROR] npm is not installed or not found in system PATH.
    pause
    exit /b 1
)

:: Check for environment file
if not exist ".env.local" (
    if exist ".env.example" (
        echo [INFO] .env.local not found. Creating from .env.example...
        copy ".env.example" ".env.local" >nul
        echo [WARNING] Created .env.local. Please ensure your MONGODB_URI and AUTH_SECRET are configured.
        echo.
    ) else (
        echo [WARNING] .env.local or .env.example not found!
        echo.
    )
)

:: Check for node_modules
if not exist "node_modules\" (
    echo [INFO] node_modules directory not found. Installing dependencies...
    call npm install
    if %ERRORLEVEL% neq 0 (
        echo [ERROR] Dependency installation failed.
        pause
        exit /b %ERRORLEVEL%
    )
    echo [INFO] Dependencies installed successfully.
    echo.
)

:: Handle command arguments
if "%~1"=="build" (
    echo [INFO] Building project...
    call npm run build
    goto :end
)

if "%~1"=="start" (
    echo [INFO] Starting production server...
    call npm run start
    goto :end
)

if "%~1"=="seed" (
    echo [INFO] Seeding initial admin user...
    call npm run seed:admin
    goto :end
)

if "%~1"=="test" (
    echo [INFO] Running test suite...
    call npm test
    goto :end
)

:: Default action: Development Server
echo ========================================================
echo   Starting Yashodhan ERP Development Server
echo   URL: http://localhost:3000
echo ========================================================
echo.

call npm run dev

:end
if %ERRORLEVEL% neq 0 (
    echo.
    echo [ERROR] Process exited with code %ERRORLEVEL%.
    pause
)

