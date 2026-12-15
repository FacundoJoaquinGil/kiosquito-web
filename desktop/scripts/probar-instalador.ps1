<#
  Prueba del instalador en Windows (CI): instalar en silencio, abrir, instalar encima como hace una
  actualización, desinstalar y comprobar que los datos del comercio siguen ahí.

    ./scripts/probar-instalador.ps1 -Instalador release\moderno-x64\Kiosquito-0.1.0-moderno-x64.exe
#>
param([Parameter(Mandatory = $true)][string]$Instalador)
$ErrorActionPreference = 'Stop'

$programa = Join-Path $env:LOCALAPPDATA 'Programs\Kiosquito'
$exe = Join-Path $programa 'Kiosquito.exe'
$usuario = Join-Path $env:APPDATA 'Kiosquito'
$base = Join-Path $usuario 'data\kiosquito.db'
$marca = Join-Path $usuario 'data\marca-de-prueba.txt'

function Paso($texto) { Write-Host "`n== $texto" }
function Fallar($texto) { throw "FALLÓ: $texto" }

function Esperar($condicion, $segundos, $descripcion) {
  for ($i = 0; $i -lt $segundos; $i++) {
    if (& $condicion) { return }
    Start-Sleep -Seconds 1
  }
  Fallar $descripcion
}

function Cerrar-Kiosquito {
  # /T cierra también los procesos hijos de Chromium.
  & taskkill /IM Kiosquito.exe /T /F 2>$null | Out-Null
  Start-Sleep -Seconds 3
}

Paso 'Instalación silenciosa (por usuario, sin permisos de administrador)'
Start-Process -FilePath $Instalador -ArgumentList '/S' -Wait
Esperar { Test-Path $exe } 60 "no se instaló $exe"

Paso 'Primera apertura: crea la base de datos y sigue abierta'
$proceso = Start-Process -FilePath $exe -PassThru
Esperar { Test-Path $base } 60 'no se creó la base de datos'
Start-Sleep -Seconds 10
if ($proceso.HasExited) { Fallar "Kiosquito se cerró solo (código $($proceso.ExitCode))" }
Cerrar-Kiosquito
Set-Content -Path $marca -Value 'datos del comercio'

Paso 'Instalar encima, como una actualización (/S --updated)'
Start-Process -FilePath $Instalador -ArgumentList '/S', '--updated' -Wait
Esperar { Test-Path $exe } 60 'la actualización dejó la app sin instalar'
if (-not (Test-Path $marca)) { Fallar 'la actualización borró datos' }
$proceso = Start-Process -FilePath $exe -PassThru
Start-Sleep -Seconds 15
if ($proceso.HasExited) { Fallar "después de actualizar, Kiosquito se cerró solo (código $($proceso.ExitCode))" }
Cerrar-Kiosquito

Paso 'Desinstalar: el programa se va, los datos quedan'
$desinstalador = Join-Path $programa 'Uninstall Kiosquito.exe'
if (-not (Test-Path $desinstalador)) { Fallar 'no está el desinstalador' }
Start-Process -FilePath $desinstalador -ArgumentList '/S' -Wait
# El desinstalador de NSIS se copia a una carpeta temporal y sigue desde ahí: se espera el resultado.
Esperar { -not (Test-Path $exe) } 90 'no se desinstaló el programa'
if (-not (Test-Path $base)) { Fallar 'la desinstalación borró la base de datos' }
if (-not (Test-Path $marca)) { Fallar 'la desinstalación borró datos del comercio' }

Write-Host "`nInstalador OK: instala, abre, se actualiza encima y al desinstalarse conserva los datos."
