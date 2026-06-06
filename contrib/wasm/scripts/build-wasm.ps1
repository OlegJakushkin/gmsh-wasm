# Builds the Gmsh WASM bundle into contrib/wasm/pkg (and copies to demo/public/pkg).
# Requires: git, Python 3, CMake, Ninja. Installs Emscripten locally on first run.
param(
  [switch]$SkipEmsdkInstall,
  [switch]$Clean,
  [switch]$WithOCC
)

$ErrorActionPreference = "Stop"
$WasmDir = Split-Path $PSScriptRoot -Parent
$Root = Resolve-Path (Join-Path $WasmDir "..\..")
$EmsdkDir = Join-Path $WasmDir ".emsdk"
$BuildDir = Join-Path $WasmDir "build-wasm"
$PkgDir = Join-Path $WasmDir "pkg"

function Ensure-Emsdk {
  if ($SkipEmsdkInstall -and -not (Test-Path $EmsdkDir)) {
    throw "Emscripten SDK not found at $EmsdkDir. Remove -SkipEmsdkInstall or install emsdk manually."
  }
  if (-not (Test-Path $EmsdkDir)) {
    Write-Host "Cloning Emscripten SDK..."
    git clone --depth 1 --branch 4.0.3 https://github.com/emscripten-core/emsdk.git $EmsdkDir
    Push-Location $EmsdkDir
    & .\emsdk install 4.0.3
    & .\emsdk activate 4.0.3
    Pop-Location
  }
}

function Import-EmsdkEnv {
  $envScript = Join-Path $EmsdkDir "emsdk_env.ps1"
  if (-not (Test-Path $envScript)) {
    throw "Missing $envScript"
  }
  . $envScript
}

function Ensure-Ninja {
  if (Get-Command ninja -ErrorAction SilentlyContinue) { return }
  Write-Host "Installing ninja via pip..."
  python -m pip install ninja --quiet
  if (-not (Get-Command ninja -ErrorAction SilentlyContinue)) {
    $scripts = python -c "import sysconfig; print(sysconfig.get_path('scripts'))"
    if ($scripts -and (Test-Path (Join-Path $scripts "ninja.exe"))) {
      $env:PATH = "$scripts;$env:PATH"
    }
  }
  if (-not (Get-Command ninja -ErrorAction SilentlyContinue)) {
    throw "ninja not found after pip install. Try: python -m pip install ninja"
  }
}

Ensure-Emsdk
Import-EmsdkEnv
Ensure-Ninja

New-Item -ItemType Directory -Force -Path $PkgDir | Out-Null

Write-Host "Generating mesh_options.json..."
python (Join-Path $WasmDir "scripts\generate_mesh_options.py") `
  (Join-Path $Root "src\common\DefaultOptions.h") `
  (Join-Path $WasmDir "demo\mesh_options.json")

if ($WithOCC) {
  $OcctRoot = if ($env:OCCT_WASM_ROOT) { $env:OCCT_WASM_ROOT } else { "C:\occt-wasm" }
  $env:OCCT_WASM_ROOT = $OcctRoot
  Write-Host "Building OpenCASCADE for Emscripten (OCCT_WASM_ROOT=$OcctRoot)..."
  bash (Join-Path $WasmDir "scripts\build-occt-wasm.sh")
  if ($LASTEXITCODE -ne 0) { throw "OCCT WASM build failed" }
}

Write-Host "Configuring WASM build..."
$OccFlag = @()
if ($WithOCC) { $OccFlag = @("-DENABLE_WASM_OCC=ON") }
if ($Clean) {
  if (Test-Path $BuildDir) {
    try {
      Remove-Item -Recurse -Force $BuildDir -ErrorAction Stop
    } catch {
      $BuildDir = Join-Path $WasmDir "build-wasm-$([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())"
      Write-Host "Using fresh build directory: $BuildDir"
    }
  }
}
emcmake cmake -G Ninja -DCMAKE_BUILD_TYPE=Release @OccFlag `
  -S $WasmDir -B $BuildDir
if ($LASTEXITCODE -ne 0) { throw "CMake configure failed" }

Write-Host "Compiling gmsh_wasm (this can take several minutes)..."
cmake --build $BuildDir --target gmsh_wasm
if ($LASTEXITCODE -ne 0) { throw "WASM compile failed" }

Write-Host "Running smoke test..."
node (Join-Path $WasmDir "test\smoke_test.mjs") (Join-Path $PkgDir "gmsh_wasm.js")
if ($LASTEXITCODE -ne 0) { throw "Smoke test failed" }

Write-Host "Linking into demo/public/pkg..."
Push-Location (Join-Path $WasmDir "demo")
node (Join-Path $WasmDir "demo\scripts\link-wasm.mjs")
Pop-Location

Write-Host "Done. WASM bundle is in $PkgDir"
