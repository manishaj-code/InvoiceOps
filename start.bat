@echo off
rem Starts InvoiceOps locally: backend, frontend and AI service, each in its own window.
setlocal
cd /d "%~dp0"

where node >nul 2>&1 || (echo Node.js 24 is not installed or not on PATH. & goto :fail)

if not exist ".env" (
  echo .env is missing. Copy .env.example to .env, fill in the values, then run start.bat again.
  goto :fail
)

rem First-run setup only; each step is skipped once it has been done.
if not exist "node_modules\" (
  echo Installing Node dependencies...
  call npm install || goto :fail
)
if not exist "node_modules\.prisma\client\" (
  echo Generating the Prisma client...
  call npm run prisma:generate || goto :fail
)
if not exist "services\ai-document-service\.venv\Scripts\python.exe" (
  echo Creating the AI service virtualenv...
  call npm run setup:ai || goto :fail
)

rem .env may point at the Docker hostname; local runs need localhost.
set "AI_SERVICE_URL=http://localhost:8000"

call :launch 8000 "AI service" dev:ai
call :launch 3000 "backend" dev:backend
call :launch 5173 "frontend" dev:frontend

echo Waiting for the application to come up...
for /l %%i in (1,1,60) do (
  curl -s -f -o nul http://localhost:5173 && curl -s -f -o nul http://localhost:3000/api/docs && goto :ready
  ping -n 3 127.0.0.1 >nul
)
echo The application did not respond in time. Check the three service windows for errors.
goto :fail

:ready
start "" http://localhost:5173
echo.
echo InvoiceOps is running.
echo   App      http://localhost:5173
echo   API docs http://localhost:3000/api/docs
echo   AI       http://localhost:8000/health
echo To stop it, close the three service windows.
pause
exit /b 0

:fail
pause
exit /b 1

rem %1 port, %2 service name, %3 npm script. Leaves an already running service alone.
:launch
netstat -ano | findstr /r /c:":%1 .*LISTENING" >nul && (
  echo Port %1 is already in use, so the %~2 was not started again.
  exit /b 0
)
start "InvoiceOps %~2" cmd /k npm run %3
exit /b 0
