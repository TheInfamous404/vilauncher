#requires -Version 7.0
# Owner-run Windows only, in child pwsh. No GUI, network, install, release or worker activation.
[CmdletBinding()]
param([Parameter(Mandatory)][string]$NativeResult, [switch]$GameplayEnded)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (-not $IsWindows -or -not $GameplayEnded) { throw 'Requires owner Windows desktop session with -GameplayEnded' }
# Reuse the GUI preflight's complete session/support/source/build eligibility checks.
& (Join-Path $PSHOME 'pwsh.exe') -NoProfile -File (Join-Path $PSScriptRoot 'Launch-IsolatedValidation.ps1') -NativeResult $NativeResult -Mode Preflight -GameplayEnded
if ($LASTEXITCODE -ne 0) { throw 'Native evidence preflight refused' }
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'AdmissionPolicy.ps1')
. (Join-Path $PSScriptRoot 'ContinuationPolicy.ps1')
. (Join-Path $PSScriptRoot 'GuiPolicy.ps1')
Add-Type -Path @((Join-Path $PSScriptRoot 'MemoryGuard.cs'), (Join-Path $PSScriptRoot 'ContainedProcess.cs'))
$cargo = (Get-Command cargo.exe -CommandType Application -ErrorAction Stop).Source
$source = Join-Path $root 'vilauncher/src-tauri'
$r = Get-Content -LiteralPath $NativeResult -Raw | ConvertFrom-Json -AsHashtable
$resultHash = Get-FileSha256 $NativeResult
$manifestHash = Get-FileSha256 (Join-Path $root 'source-manifest.json')
$overlayPath = Join-Path $r.attempt 'tauri.validation.conf.json'
$overlayHash = Get-FileSha256 $overlayPath
$manifest = Get-Content -LiteralPath (Join-Path $root 'source-manifest.json') -Raw | ConvertFrom-Json -AsHashtable
$attempt = Join-Path $root 'results' ('updater-profiles-' + [guid]::NewGuid().ToString('N'))
$report = [ordered]@{ schema_version = 1; evidence_kind = 'native-updater-profile-tests'; status = 'incomplete';
    source_commit = $r.source.commit; native_result_sha256 = $resultHash; network = 'cargo-offline';
    worker_activated = $false; gui_launched = $false; configurations = @() }
$platform = @{ GameProcesses = {
        @(Get-CimInstance Win32_Process -Filter "Name='game_scarlett_master.exe' OR Name='victory.exe' OR Name='VILauncher.exe'" -OperationTimeoutSec 10 | ForEach-Object { [int]$_.ProcessId })
    }; Capture = { [VictoryLabRetry.MemoryGuard]::Capture() };
    Sleep = { param($Milliseconds) Start-Sleep -Milliseconds $Milliseconds } }
$lock = $null
try {
    $lock = [IO.File]::Open((Join-Path $root 'results/.memory-retry.lock'), [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
    New-Item -ItemType Directory -Path $attempt | Out-Null
    # Run this script in a child pwsh: the existing environment helper is process scoped.
    $null = Set-ContinuationEnvironment $root $attempt 'NUL'
    # The production profile must really compile with debug assertions off, even
    # if the owner's shell had overridden Cargo's release profile.
    $env:CARGO_PROFILE_RELEASE_DEBUG_ASSERTIONS = 'false'
    foreach ($profile in @('release-development', 'release-production')) {
        $gate = Test-LaunchGate $platform
        if ($gate.status -cne 'admitted') { throw 'Updater profile tests not admitted' }
        $arguments = @('test', '--locked', '--offline', '--release')
        if ($profile -ceq 'release-development') { $arguments += @('--features', 'dev-build') }
        $arguments += 'updater::'
        $outcome = [VictoryLabRetry.ContainedProcess]::Run($cargo, [string[]]$arguments, $source,
            (Join-Path $attempt ($profile + '.stdout.txt')), (Join-Path $attempt ($profile + '.stderr.txt')), 1800)
        $report.configurations += [ordered]@{ name = $profile; arguments = $arguments; admission = $gate; result = (Get-ResultRecord $outcome) }
        if ($outcome.ExitCode -ne 0 -or $outcome.StopReason -cne 'exited') { throw 'Updater profile test failed; no retry' }
        Assert-UpdaterTestOutput ([IO.File]::ReadAllText((Join-Path $attempt ($profile + '.stdout.txt')))) $profile
    }
    $report.status = 'passed'
} catch {
    $report.status = 'refused-or-failed'
    if (Test-Path -LiteralPath $attempt) { $_.Exception.ToString() | Set-Content -LiteralPath (Join-Path $attempt 'private-error.txt') }
} finally {
    $unchanged = (Get-StagedSourceMismatches $root $manifest).Count -eq 0 -and
        (Get-FileSha256 $NativeResult) -ceq $resultHash -and
        (Get-FileSha256 (Join-Path $root 'source-manifest.json')) -ceq $manifestHash -and
        (Get-FileSha256 $overlayPath) -ceq $overlayHash -and
        (Get-FileSha256 $r.executable.built_path) -ceq $r.executable.sha256 -and
        (Get-FileSha256 $r.executable.evidence_copy) -ceq $r.executable.sha256
    $report.post_run_unchanged = $unchanged
    if (-not $unchanged) { $report.status = 'failed-preservation-check' }
    if (Test-Path -LiteralPath $attempt) { $report | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath (Join-Path $attempt 'result.json') -Encoding utf8NoBOM }
    if ($null -ne $lock) { $lock.Dispose() }
}
$report | ConvertTo-Json -Depth 20
if ($report.status -ceq 'passed') { exit 0 }
exit 1
