param([string]$Config)

$ErrorActionPreference = 'Stop'
$arguments = @('build', '--ci', '--target', 'x86_64-pc-windows-msvc', '--bundles', 'nsis')
if ($Config) { $arguments += @('--config', $Config) }
npm run tauri -- @arguments -- --locked
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$setup = @(Get-ChildItem src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/*-setup.exe)
if ($setup.Count -ne 1) { throw 'Expected one x64 NSIS installer.' }
New-Item -ItemType Directory -Path candidate -Force | Out-Null
Copy-Item -LiteralPath $setup[0].FullName -Destination candidate/omnix-windows-x64-setup.exe
