#requires -Version 7.0
# Portable synthetic policy tests. Does not invoke Windows APIs or launch/build the app.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'GuiPolicy.ps1')
function Assert($Condition, [string]$Message) { if (-not $Condition) { throw $Message } }
function Copy-Data($Data) { return ($Data | ConvertTo-Json -Depth 30 | ConvertFrom-Json -AsHashtable) }
$root = [IO.Path]::Combine([IO.Path]::GetTempPath(), 'gui-policy-synthetic')
$attempt = Join-Path $root 'results' ('full-validation-' + ('a' * 32))
$expected = @{ source_commit = 'b' * 40; source_tree = 'c' * 40; source_manifest_sha256 = 'd' * 64; source_file_count = 140 }
$overlay = @{ identifier = 'com.viportlive.gta6.nativevalidation'; build = @{ features = @('dev-build'); beforeBuildCommand = $null };
    app = @{ appDirectoriesOverride = (Join-Path $root 'gui' 'tauri'); windows = @(@{ label = 'main' }) };
    bundle = @{ active = $false; windows = @{ signCommand = $null } } }
$stages = @(foreach ($name in @('pnpm-local', 'dependencies', 'typecheck', 'benchmark-tests', 'frontend-build', 'rust-tests', 'tauri-build')) {
    @{ name = $name; status = 'passed'; executed = $true; result = @{ exit_code = 0; stop_reason = 'exited' };
        command = @{ arguments = @('pnpm.cjs', 'tauri', 'build', '--no-bundle', '--ci', '--config', (Join-Path $attempt 'tauri.validation.conf.json'), '--', '--locked') } }
})
$r = @{ schema_version = 1; evidence_kind = 'native-full-validation'; mode = 'Run'; status = 'passed'; executed = $true;
    elevated = $false; session_id = 5; user_interactive = $true; ssh_session = $false; ssh_ancestor = $false;
    worker_activated = $false; gui_launched = $false; bundle_or_installer_created = $false; installed_software_changed = $false;
    source = @{ commit = $expected.source_commit; tree = $expected.source_tree; manifest_sha256 = $expected.source_manifest_sha256; staged_files_verified = 140 };
    passed_stage_count = 7; stages = $stages; attempt = $attempt; tauri_overlay = @{ sha256 = 'e' * 64 };
    post_run_verification = @{ staged_source_unchanged = $true; source_manifest_unchanged = $true; changed_staged_files = @() };
    executable = @{ sha256 = 'f' * 64; evidence_copy_sha256 = 'f' * 64; configuration_sha256 = 'e' * 64; install_or_replace = $false;
        evidence_copy = (Join-Path $attempt 'artifacts' 'VILauncher.exe'); built_path = (Join-Path $root 'artifacts' 'tauri-target' 'release' 'VILauncher.exe') } }
Assert-GuiEvidence $r $expected $overlay $root
$cases = @(
    { param($x, $o) $x.status = 'failed' },
    { param($x, $o) $x.mode = 'Preflight' },
    { param($x, $o) $x.source.commit = '1c872ab3b8a74b6d87f254c189ad8eeb5fefa850' },
    { param($x, $o) $x.source.tree = '0' * 40 },
    { param($x, $o) $x.elevated = $true },
    { param($x, $o) $x.ssh_ancestor = $true },
    { param($x, $o) $x.stages[3].executed = $false },
    { param($x, $o) $x.stages[5].result.exit_code = 1 },
    { param($x, $o) $x.stages[6].result.stop_reason = 'timeout' },
    { param($x, $o) $x.stages[6].command.arguments[3] = '--bundles' },
    { param($x, $o) $x.executable.evidence_copy_sha256 = '0' * 64 },
    { param($x, $o) $x.executable.configuration_sha256 = '0' * 64 },
    { param($x, $o) $x.executable.evidence_copy = (Join-Path $root 'outside.exe') },
    { param($x, $o) $x.attempt = (Join-Path $root 'old-attempt') },
    { param($x, $o) $x.post_run_verification.staged_source_unchanged = $false },
    { param($x, $o) $x.post_run_verification.changed_staged_files = @('changed') },
    { param($x, $o) $o.build.features = @() },
    { param($x, $o) $o.build.features = @('other') },
    { param($x, $o) $o.app.appDirectoriesOverride = 'outside' },
    { param($x, $o) $o.app.windows[0].dataDirectory = 'outside' },
    { param($x, $o) $o.bundle.active = $true },
    { param($x, $o) $o.bundle.windows.signCommand = 'sign' }
)
foreach ($case in $cases) {
    $copy = Copy-Data $r; $changed = Copy-Data $overlay
    & $case $copy $changed
    $refused = $false
    try { Assert-GuiEvidence $copy $expected $changed $root } catch { $refused = $true }
    Assert $refused 'A negative evidence/overlay case was accepted'
}
$settings = New-GuiSettings (Join-Path $root 'gui')
Assert ($settings.agent_access -eq $false -and $settings.custom.Count -eq 1 -and
    $settings.selected -ceq 'local://gta6-benchmark-validation' -and $settings.custom[0].fps -eq 22) 'Synthetic seed changed'
Assert ((Get-GuiCheckNames).Count -eq 14) 'Checklist incomplete'
# Exercise the actual overlay wrapper with the previously accepted shared function supplied by the caller.
function New-TauriValidationOverlay($BaseConfig, $Root) { return Copy-Data $BaseConfig }
. (Join-Path $PSScriptRoot 'DevelopmentOverlay.ps1')
$base = Copy-Data $overlay; $base.build.Remove('features')
$development = New-TauriValidationOverlay $base $root
Assert ($development.build.features.Count -eq 1 -and $development.build.features[0] -ceq 'dev-build') 'Feature was not enabled'
Assert (-not $base.build.Contains('features')) 'Base configuration mutated'
$productionOutput = "test updater::update_policy_matches_build_configuration ... ok`n"
$developmentOutput = $productionOutput + "test updater::development_builds_never_update ... ok`r`n"
Assert-UpdaterTestOutput $productionOutput 'release-production'
Assert-UpdaterTestOutput $developmentOutput 'release-development'
foreach ($pair in @(@('', 'release-production'), @($productionOutput, 'release-development'), @($developmentOutput, 'release-production'), @($productionOutput.Replace('ok', 'ignored'), 'release-production'))) {
    $refused = $false
    try { Assert-UpdaterTestOutput $pair[0] $pair[1] } catch { $refused = $true }
    Assert $refused 'Zero, skipped or wrong-profile tests must not pass'
}
Write-Output ('PASS: eligible evidence, ' + $cases.Count + ' refusal cases, synthetic seed, checklist, development overlay, updater test-output checks')
