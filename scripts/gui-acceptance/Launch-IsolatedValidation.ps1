#requires -Version 7.0
# Owner-run only. Reuses the original helper's synthetic settings and manual checks,
# with current full-validation evidence, a dev-build gate and explicit storage isolation.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$NativeResult,
    [ValidateSet('Preflight', 'Run')][string]$Mode = 'Preflight',
    [switch]$OfflineConfirmed,
    [switch]$GameplayEnded
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (-not $IsWindows -or -not [Environment]::Is64BitProcess) { throw 'Requires 64-bit Windows desktop PowerShell 7' }
if (-not $GameplayEnded) { throw 'Confirm GTA/Victory is closed with -GameplayEnded' }
$root = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$support = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'fullvalidation-manifest.json') -Raw | ConvertFrom-Json -AsHashtable
if ($support.purpose -cne 'new-development-native-and-gui-validation' -or $root -cne $support.windows_root -or
    $PSScriptRoot -cne (Join-Path $root 'support')) { throw 'Unexpected development package/root' }

function Assert-NoReparse([string]$Path) {
    $item = Get-Item -LiteralPath $Path -Force
    while ($null -ne $item) {
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Reparse points are refused' }
        $item = if ($item -is [IO.FileInfo]) { $item.Directory } else { $item.Parent }
    }
}
Assert-NoReparse $PSScriptRoot
# The owner verifies the transferred archive hash before extracting. Verify all support
# files before loading scripts/C#; no source/result supplied path can select executable code.
foreach ($name in $support.files.Keys) {
    if ($name -match '(^|/)\.\.(/|$)' -or [IO.Path]::IsPathRooted($name)) { throw 'Invalid support manifest path' }
    $path = Join-Path $PSScriptRoot $name
    Assert-NoReparse $path
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant() -cne $support.files[$name]) { throw 'Support/fixture hash mismatch' }
}
. (Join-Path $PSScriptRoot 'GuiPolicy.ps1')
. (Join-Path $PSScriptRoot 'AdmissionPolicy.ps1')
. (Join-Path $PSScriptRoot 'ContinuationPolicy.ps1')

function Assert-DesktopAndGames {
    $principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
    if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -or
        [Diagnostics.Process]::GetCurrentProcess().SessionId -le 0 -or -not [Environment]::UserInteractive -or
        $env:SSH_CONNECTION -or $env:SSH_CLIENT -or $env:SSH_TTY) { throw 'Requires a normal non-elevated desktop session, without SSH' }
    $id = $PID; $seen = @{}; $complete = $false
    for ($depth = 0; $depth -lt 64; $depth++) {
        $p = @(Get-CimInstance Win32_Process -Filter ('ProcessId=' + [int]$id) -OperationTimeoutSec 10)
        if (-not $p.Count) { $complete = $true; break }
        if ($p[0].Name -match '\Asshd(-session|-auth)?\.exe\z') { throw 'SSH ancestor refused' }
        $parent = [int]$p[0].ParentProcessId
        if ($parent -le 4) { $complete = $true; break }
        if ($seen.ContainsKey($parent)) { throw 'Unverifiable ancestor chain' }
        $seen[$parent] = $true; $id = $parent
    }
    if (-not $complete) { throw 'Unverifiable ancestor chain' }
    $busy = @(Get-CimInstance Win32_Process -Filter "Name='game_scarlett_master.exe' OR Name='victory.exe' OR Name='VILauncher.exe' OR Name='VILauncher Native Validation.exe'" -OperationTimeoutSec 10)
    if ($busy.Count) { throw 'Close GTA/Victory and other launcher windows first' }
}
function Assert-Offline {
    $up = @([Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object {
        $_.OperationalStatus -eq [Net.NetworkInformation.OperationalStatus]::Up -and
        $_.NetworkInterfaceType -ne [Net.NetworkInformation.NetworkInterfaceType]::Loopback })
    if ($up.Count) { throw 'Disconnect all non-loopback network adapters, including virtual/VPN adapters' }
}
function Assert-Source {
    if ((Get-FileSha256 (Join-Path $root 'source-manifest.json')) -cne $expected.source_manifest_sha256) { throw 'Source manifest changed' }
    $manifest = Get-Content -LiteralPath (Join-Path $root 'source-manifest.json') -Raw | ConvertFrom-Json -AsHashtable
    foreach ($name in $manifest.files.Keys) { Assert-NoReparse (Join-Path $root $name) }
    if ((Get-StagedSourceMismatches $root $manifest).Count) { throw 'Staged source changed' }
}
Assert-DesktopAndGames
$expected = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'candidate-expected.json') -Raw | ConvertFrom-Json -AsHashtable
if ($expected.source_commit -cne $support.source_commit -or $expected.source_manifest_sha256 -cne $support.source_manifest_sha256) { throw 'Package identity mismatch' }
$NativeResult = [IO.Path]::GetFullPath($NativeResult)
$attempt = [IO.Path]::GetDirectoryName($NativeResult)
if ([IO.Path]::GetDirectoryName($attempt) -cne (Join-Path $root 'results') -or
    [IO.Path]::GetFileName($attempt) -cnotmatch '\Afull-validation-[a-f0-9]{32}\z' -or
    [IO.Path]::GetFileName($NativeResult) -cne 'result.json') { throw 'Result must be from this package staging root' }
Assert-NoReparse $NativeResult
$resultHash = Get-FileSha256 $NativeResult
$r = Get-Content -LiteralPath $NativeResult -Raw | ConvertFrom-Json -AsHashtable
$overlayPath = Join-Path $attempt 'tauri.validation.conf.json'
Assert-NoReparse $overlayPath
$overlayHash = Get-FileSha256 $overlayPath
$overlay = Get-Content -LiteralPath $overlayPath -Raw | ConvertFrom-Json -AsHashtable
Assert-GuiEvidence $r $expected $overlay $root
if ($r.attempt -cne $attempt -or $overlayHash -cne $r.tauri_overlay.sha256) { throw 'Build/overlay evidence mismatch' }
foreach ($path in @($r.executable.built_path, $r.executable.evidence_copy)) {
    Assert-NoReparse $path
    if ((Get-FileSha256 $path) -cne $r.executable.sha256) { throw 'Native executable changed' }
}
Assert-Source
$gui = Join-Path $root 'gui'
if (Test-Path -LiteralPath $gui) { throw 'GUI root already exists; preserve it and use a fresh package for another run' }
if ($Mode -ceq 'Preflight') {
    [ordered]@{ status = 'gui-preflight-passed'; source_commit = $expected.source_commit; executable_sha256 = $r.executable.sha256;
        gui_launched = $false; writes = $false; updates_disabled_by_build_feature = $true; windows_gui_acceptance = 'pending' } | ConvertTo-Json
    exit 0
}
if (-not $OfflineConfirmed) { throw 'Disconnect the network and confirm with -OfflineConfirmed' }
Assert-Offline
$lock = $null; $savedEnv = @{}; $report = $null
try {
    $lock = [IO.File]::Open((Join-Path $root 'results' '.memory-retry.lock'), [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
    New-Item -ItemType Directory -Path $gui -ErrorAction Stop | Out-Null
    $report = [ordered]@{ schema_version = 1; evidence_kind = 'owner-reported-native-webview2'; status = 'incomplete';
        source_commit = $expected.source_commit; source_tree = $expected.source_tree; native_result_sha256 = $resultHash;
        executable_sha256 = $r.executable.sha256; configuration_sha256 = $overlayHash;
        offline = 'owner-confirmed-and-no-active-nonloopback-adapters-before-launch'; network_enforcement = 'owner-disconnected; no firewall policy changed';
        checks = [ordered]@{}; target_accepted = $false; gameplay_measured = $false; worker_activated = $false;
        installed_or_replaced = $false; gui_launched = $false }
    foreach ($check in Get-GuiCheckNames) { $report.checks[$check] = 'unverified' }
    $envMap = [ordered]@{ APPDATA = (Join-Path $gui 'roaming'); LOCALAPPDATA = (Join-Path $gui 'local');
        WEBVIEW2_USER_DATA_FOLDER = (Join-Path $gui 'webview2'); TEMP = (Join-Path $gui 'temp'); TMP = (Join-Path $gui 'temp') }
    foreach ($name in $envMap.Keys) {
        $savedEnv[$name] = [Environment]::GetEnvironmentVariable($name)
        New-Item -ItemType Directory -Path $envMap[$name] -Force | Out-Null
        [Environment]::SetEnvironmentVariable($name, $envMap[$name])
    }
    foreach ($name in @('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS', 'WEBVIEW2_BROWSER_EXECUTABLE_FOLDER', 'WEBVIEW2_PIPE_FOR_SCRIPT_DEBUGGER')) {
        $savedEnv[$name] = [Environment]::GetEnvironmentVariable($name)
        Remove-Item -LiteralPath ('Env:' + $name) -ErrorAction SilentlyContinue
    }
    foreach ($name in @('roaming/VILauncher', 'workspace', 'empty-game', 'bin')) { New-Item -ItemType Directory -Path (Join-Path $gui $name) | Out-Null }
    New-GuiSettings $gui | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath (Join-Path $gui 'roaming/VILauncher/settings.json') -Encoding utf8NoBOM
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'fixtures') -Destination (Join-Path $gui 'imports') -Recurse
    $executable = Join-Path $gui 'bin/VILauncher.exe'
    [IO.File]::Copy($r.executable.evidence_copy, $executable, $false)
    if ((Get-FileSha256 $executable) -cne $r.executable.sha256) { throw 'GUI executable copy mismatch' }
    Write-Host ('Use only Settings and Benchmarks. Fixtures: ' + (Join-Path $gui 'imports'))
    Write-Host 'Follow the GUI checklist in docs/WINDOWS-GUI-ACCEPTANCE.md. Close the window within 20 minutes.'
    Write-Host 'Do not use Play, install/update, diagnostics, patches, release notes or other external links.'
    Add-Type -Path @((Join-Path $PSScriptRoot 'MemoryGuard.cs'), (Join-Path $PSScriptRoot 'ContainedProcess.cs'))
    $platform = @{ GameProcesses = { @() }; Capture = { [VictoryLabRetry.MemoryGuard]::Capture() };
        Sleep = { param($Milliseconds) Start-Sleep -Milliseconds $Milliseconds } }
    Assert-DesktopAndGames
    $gate = Test-LaunchGate $platform
    $report.admission = $gate
    if ($gate.status -cne 'admitted') { throw 'GUI launch refused by memory admission' }
    Assert-DesktopAndGames
    Assert-Offline
    $report.gui_launched = $true
    $process = [VictoryLabRetry.ContainedProcess]::Run($executable, [string[]]@(), $gui,
        (Join-Path $gui 'gui.stdout.txt'), (Join-Path $gui 'gui.stderr.txt'), 1200)
    $report.process = Get-ResultRecord $process
    if ($process.ExitCode -ne 0 -or $process.StopReason -cne 'exited') { throw 'GUI did not close normally' }
    Assert-Offline
    foreach ($check in Get-GuiCheckNames) {
        $answer = Read-Host ($check + ' [y=pass, n=fail, Enter=unverified]')
        $report.checks[$check] = switch -CaseSensitive ($answer) { 'y' { 'pass' } 'n' { 'fail' } default { 'unverified' } }
    }
    $report.status = if (@($report.checks.Values | Where-Object { $_ -ceq 'fail' }).Count) { 'owner-reported-failed' }
        elseif (@($report.checks.Values | Where-Object { $_ -cne 'pass' }).Count) { 'owner-reported-incomplete' } else { 'owner-reported-pass' }
} catch {
    if ($null -eq $report) { throw }
    $report.status = 'refused-or-failed'
    $_.Exception.ToString() | Set-Content -LiteralPath (Join-Path $gui 'private-error.txt')
} finally {
    foreach ($name in $savedEnv.Keys) {
        if ($null -eq $savedEnv[$name]) { Remove-Item -LiteralPath ('Env:' + $name) -ErrorAction SilentlyContinue }
        else { [Environment]::SetEnvironmentVariable($name, $savedEnv[$name]) }
    }
    if ($null -ne $report) {
        try {
            Assert-Source
            if ((Get-FileSha256 $NativeResult) -cne $resultHash -or (Get-FileSha256 $overlayPath) -cne $overlayHash -or
                (Get-FileSha256 $r.executable.evidence_copy) -cne $r.executable.sha256 -or
                (Get-FileSha256 $r.executable.built_path) -cne $r.executable.sha256 -or
                (Get-FileSha256 (Join-Path $gui 'bin/VILauncher.exe')) -cne $r.executable.sha256) { throw 'Evidence/executable changed' }
            $report.post_run_unchanged = $true
        } catch { $report.post_run_unchanged = $false; $report.status = 'failed-preservation-check' }
        $report | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath (Join-Path $gui 'result.json') -Encoding utf8NoBOM
    }
    if ($null -ne $lock) { $lock.Dispose() }
}
$report | ConvertTo-Json -Depth 20
if ($report.status -ceq 'owner-reported-pass') { exit 0 }
exit 1
