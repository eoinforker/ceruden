@echo off
chcp 65001 >nul
call "%CERUDEN_WINDOWS_VSDEVCMD%" -no_logo -arch=%CERUDEN_WINDOWS_NATIVE_ARCH% -host_arch=%CERUDEN_WINDOWS_NATIVE_ARCH%
if errorlevel 1 exit /b 1
echo CERUDEN_WINDOWS_NATIVE_ENVIRONMENT
set
