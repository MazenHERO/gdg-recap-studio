param([string]$OutputPath = (Join-Path $PSScriptRoot 'GDG_Recap_Studio.exe'))
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $compiler)) { $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
$assets = @('index.html', 'studio.css', 'studio.mjs', 'selection.mjs', 'gdg-mark.png')
$compilerArgs = @('/nologo', '/target:winexe', '/optimize+', "/out:$OutputPath",
    "/win32icon:$(Join-Path $PSScriptRoot 'GDG.ico')",
    '/reference:System.dll', '/reference:System.Drawing.dll', '/reference:System.Windows.Forms.dll')
$compilerArgs += $assets | ForEach-Object { "/resource:$(Join-Path $root ('public\' + $_)),$_" }
$compilerArgs += Join-Path $PSScriptRoot 'Launcher.cs'
& $compiler @compilerArgs
if ($LASTEXITCODE -ne 0) { throw "Compilation failed ($LASTEXITCODE)" }
