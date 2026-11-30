# Genera el ZIP que se sube a Chrome Web Store o a Edge Add-ons.
# Uso: powershell -ExecutionPolicy Bypass -File build.ps1
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$manifest = Get-Content (Join-Path $root 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$dist = Join-Path $root 'dist'
$zipPath = Join-Path $dist "optimizador-cardmarket-$($manifest.version).zip"

# Solo lo que necesita la extensión: sin README, pruebas ni textos de la tienda.
$include = @(
  'manifest.json', 'background.js', 'content.js', 'wizard-content.js', 'seller-content.js',
  'solver-worker.js', 'app.html', 'app.css', 'app.js', 'lib', 'vendor', 'icons', 'LICENSE'
)

if (-not (Test-Path $dist)) { [void](New-Item -ItemType Directory -Path $dist) }
if (Test-Path $zipPath) { Remove-Item -LiteralPath $zipPath }

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($entry in $include) {
    $path = Join-Path $root $entry
    if (-not (Test-Path $path)) { throw "Falta $entry" }
    $files = if ((Get-Item $path).PSIsContainer) { Get-ChildItem $path -Recurse -File } else { Get-Item $path }
    foreach ($file in $files) {
      # Las tiendas esperan rutas con barra normal dentro del ZIP.
      $name = $file.FullName.Substring($root.Length + 1).Replace('\', '/')
      [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $name, 'Optimal')
    }
  }
} finally {
  $zip.Dispose()
}
Write-Output "Creado $zipPath"
