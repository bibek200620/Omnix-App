param(
    [Parameter(Mandatory)][string]$Installer,
    [Parameter(Mandatory)][string]$Version,
    [string]$PreviousInstaller,
    [string]$SigningThumbprint
)

$ErrorActionPreference = 'Stop'
$registry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Omnix'
$shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'Omnix\Omnix.lnk'
$installDirectory = Join-Path $env:LOCALAPPDATA 'Omnix'
$data = Join-Path $env:LOCALAPPDATA 'in.co.omnix.workspace'
$probe = Join-Path $data 'installer-smoke.txt'
if ((Test-Path $registry) -or (Test-Path $installDirectory) -or (Test-Path $data) -or (Test-Path $shortcut)) {
    throw 'Use a clean Windows x64 test account or VM.'
}

function Invoke-Installer([string]$Executable) {
    $process = Start-Process -FilePath (Resolve-Path -LiteralPath $Executable) -ArgumentList '/S' -PassThru
    if (!$process.WaitForExit(180000)) {
        $process.Kill()
        throw "$Executable timed out."
    }
    if ($process.ExitCode -ne 0) { throw "$Executable exited with $($process.ExitCode)." }
}

function Assert-Signature([string]$Path) {
    $signature = Get-AuthenticodeSignature -FilePath $Path
    if ($SigningThumbprint) {
        if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $SigningThumbprint) {
            throw "Invalid Authenticode signature for $Path."
        }
    } elseif ($signature.Status -ne 'NotSigned') {
        throw "Unexpected Authenticode state for $Path."
    }
}

$appProcess = $null
try {
    Assert-Signature $Installer
    if ($PreviousInstaller) { Invoke-Installer $PreviousInstaller }
    New-Item -ItemType Directory -Path $data -Force | Out-Null
    Set-Content -LiteralPath $probe 'preserve settings' -NoNewline
    Invoke-Installer $Installer
    $properties = Get-ItemProperty -LiteralPath $registry
    if ($properties.DisplayVersion -ne $Version) { throw 'Unexpected installer display version.' }
    if (!(Test-Path $shortcut)) { throw 'Missing current-user Start menu shortcut.' }
    if ((Get-Content -LiteralPath $probe -Raw) -ne 'preserve settings') { throw 'Install removed user data.' }

    $executable = Join-Path ($properties.InstallLocation.Trim('"')) $properties.MainBinaryName
    $target = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcut).TargetPath
    if ($target -ne $executable) { throw 'Start menu shortcut points to the wrong executable.' }
    $fileVersion = (Get-Item -LiteralPath $executable).VersionInfo
    if ($fileVersion.FileVersion -notin @($Version, "$Version.0")) { throw 'Unexpected application file version.' }
    $reader = [IO.BinaryReader]::new([IO.File]::OpenRead($executable))
    try {
        $reader.BaseStream.Position = 0x3c
        $peOffset = $reader.ReadUInt32()
        $reader.BaseStream.Position = $peOffset
        if ($reader.ReadUInt32() -ne 0x4550 -or $reader.ReadUInt16() -ne 0x8664) {
            throw 'Installed application is not a Windows x64 executable.'
        }
    } finally { $reader.Dispose() }
    Assert-Signature $executable
    $appProcess = Start-Process -FilePath $executable -PassThru
    $deadline = [DateTime]::UtcNow.AddSeconds(30)
    do {
        Start-Sleep -Milliseconds 500
        $appProcess.Refresh()
        if ($appProcess.HasExited) { throw "Omnix exited with $($appProcess.ExitCode) before opening a window." }
    } until ($appProcess.MainWindowHandle -ne 0 -or [DateTime]::UtcNow -gt $deadline)
    if ($appProcess.MainWindowHandle -eq 0) { throw 'Omnix did not open a window.' }
    if (!$appProcess.CloseMainWindow() -or !$appProcess.WaitForExit(10000)) { throw 'Omnix did not close normally.' }
    Invoke-Installer ($properties.UninstallString.Trim('"'))
    $deadline = [DateTime]::UtcNow.AddSeconds(20)
    while ((Test-Path $executable) -or (Test-Path $registry) -or (Test-Path $shortcut)) {
        if ([DateTime]::UtcNow -gt $deadline) {
            throw 'Uninstallation left the executable, registry entry, or Start menu shortcut.'
        }
        Start-Sleep -Milliseconds 250
    }
    if ((Get-Content -LiteralPath $probe -Raw) -ne 'preserve settings') { throw 'Silent uninstall removed user data.' }
    Write-Host 'Verified per-user NSIS installation, x64 executable, version, Start menu shortcut, launch, exit, and uninstall.'
    if ($PreviousInstaller) { Write-Host 'Verified upgrade preserved the test data file.' }
} finally {
    if ($appProcess -and !$appProcess.HasExited) { $appProcess.Kill() }
    if (Test-Path $probe) { Remove-Item -LiteralPath $probe }
}
