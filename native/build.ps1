# Build a single-file exe: build the frontend, then embed it in the Go binary.
$ErrorActionPreference = "Stop"

$nativeDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $nativeDir

Push-Location $repoRoot
try {
    Write-Host "Building frontend..."
    npm run build
    if ($LASTEXITCODE -ne 0) {
        throw "Frontend build failed"
    }
} finally {
    Pop-Location
}

$distSource = Join-Path $repoRoot "dist"
$embedDir = Join-Path $nativeDir "internal\web\dist"
if (Test-Path $embedDir) {
    Remove-Item $embedDir -Recurse -Force
}
New-Item -ItemType Directory -Path $embedDir | Out-Null
Copy-Item (Join-Path $distSource "*") $embedDir -Recurse -Force
New-Item -ItemType File -Path (Join-Path $embedDir ".gitkeep") -Force | Out-Null

$goCommand = Get-Command go -ErrorAction SilentlyContinue
if (-not $goCommand) {
    $candidate = Join-Path $env:ProgramFiles "Go\bin\go.exe"
    if (Test-Path $candidate) {
        $goCommand = Get-Item $candidate
    } else {
        throw "Go toolchain not found. Install Go first."
    }
} else {
    $goCommand = Get-Item $goCommand.Source
}

$version = (git -C $repoRoot describe --tags --always --dirty) 2>$null
if (-not $version) {
    $version = "dev"
}
$commit = (git -C $repoRoot rev-parse --short HEAD) 2>$null
if (-not $commit) {
    $commit = "unknown"
}

$outDir = Join-Path $nativeDir "dist"
New-Item -ItemType Directory -Path $outDir -Force | Out-Null
$out = Join-Path $outDir "git-graph.exe"

Push-Location $nativeDir
try {
    & $goCommand build -trimpath -ldflags "-s -w -X main.version=$version -X main.commit=$commit" -o $out ./cmd/git-graph
    if ($LASTEXITCODE -ne 0) {
        throw "Go build failed"
    }
} finally {
    Pop-Location
}

$size = [math]::Round((Get-Item $out).Length / 1MB, 1)
Write-Host "Built $out ($size MB)"
