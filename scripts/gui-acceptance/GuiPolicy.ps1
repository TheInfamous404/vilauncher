# Pure evidence checks, exercised on Linux with synthetic inputs. No Windows API calls.
function Assert-GuiEvidence($Result, $Expected, $Overlay, [string]$Root) {
    $names = @('pnpm-local', 'dependencies', 'typecheck', 'benchmark-tests', 'frontend-build', 'rust-tests', 'tauri-build')
    if ($Result.schema_version -ne 1 -or $Result.evidence_kind -cne 'native-full-validation' -or
        $Result.mode -cne 'Run' -or $Result.status -cne 'passed' -or $Result.executed -ne $true -or
        $Result.elevated -ne $false -or $Result.session_id -le 0 -or $Result.user_interactive -ne $true -or
        $Result.ssh_session -ne $false -or $Result.ssh_ancestor -ne $false -or
        $Result.worker_activated -ne $false -or $Result.gui_launched -ne $false -or
        $Result.bundle_or_installer_created -ne $false -or $Result.installed_software_changed -ne $false -or
        $Result.source.commit -cne $Expected.source_commit -or $Result.source.tree -cne $Expected.source_tree -or
        $Result.source.manifest_sha256 -cne $Expected.source_manifest_sha256 -or
        $Result.source.staged_files_verified -ne $Expected.source_file_count -or
        $Result.passed_stage_count -ne 7 -or $Result.stages.Count -ne 7 -or
        $Result.post_run_verification.staged_source_unchanged -ne $true -or
        $Result.post_run_verification.source_manifest_unchanged -ne $true -or
        @($Result.post_run_verification.changed_staged_files).Count -ne 0) { throw 'Ineligible native build evidence' }
    for ($i = 0; $i -lt 7; $i++) {
        $s = $Result.stages[$i]
        if ($s.name -cne $names[$i] -or $s.status -cne 'passed' -or $s.executed -ne $true -or
            $s.result.exit_code -ne 0 -or $s.result.stop_reason -cne 'exited') { throw 'Native stage did not pass' }
    }
    $exe = $Result.executable
    if ($exe.sha256 -cnotmatch '\A[a-f0-9]{64}\z' -or $exe.evidence_copy_sha256 -cne $exe.sha256 -or
        $exe.configuration_sha256 -cne $Result.tauri_overlay.sha256 -or $exe.install_or_replace -ne $false) { throw 'Executable identity mismatch' }
    $attempt = [IO.Path]::GetFullPath($Result.attempt)
    $results = [IO.Path]::GetFullPath((Join-Path $Root 'results'))
    if ([IO.Path]::GetDirectoryName($attempt) -cne $results -or
        [IO.Path]::GetFileName($attempt) -cnotmatch '\Afull-validation-[a-f0-9]{32}\z') { throw 'Unexpected attempt path' }
    if ([IO.Path]::GetFullPath($exe.evidence_copy) -cne (Join-Path $attempt 'artifacts' 'VILauncher.exe') -or
        [IO.Path]::GetFullPath($exe.built_path) -cne (Join-Path $Root 'artifacts' 'tauri-target' 'release' 'VILauncher.exe')) { throw 'Unexpected executable path' }
    if ($Overlay.identifier -cne 'com.viportlive.gta6.nativevalidation' -or
        $Overlay.app.appDirectoriesOverride -cne (Join-Path $Root 'gui' 'tauri') -or
        $Overlay.build.features.Count -ne 1 -or $Overlay.build.features[0] -cne 'dev-build' -or
        $null -ne $Overlay.build.beforeBuildCommand -or $Overlay.bundle.active -ne $false -or
        $null -ne $Overlay.bundle.windows.signCommand -or $Overlay.app.windows.Count -ne 1 -or
        $Overlay.app.windows[0].Contains('dataDirectory')) { throw 'Development/isolation overlay missing or changed' }
    $buildArguments = @($Result.stages[6].command.arguments)
    # pnpm.cjs, tauri, build, --no-bundle, --ci, --config, overlay, --, --locked.
    if ($buildArguments.Count -ne 9 -or ($buildArguments[1..5] -join '|') -cne 'tauri|build|--no-bundle|--ci|--config' -or
        $buildArguments[6] -cne (Join-Path $attempt 'tauri.validation.conf.json') -or
        ($buildArguments[7..8] -join '|') -cne '--|--locked') { throw 'Unexpected native build command' }
}

function New-GuiSettings([string]$Gui) {
    return [ordered]@{ install_dir = (Join-Path $Gui 'workspace'); game_dir = (Join-Path $Gui 'empty-game');
        selected = 'local://gta6-benchmark-validation'; agent_access = $false;
        custom = @([ordered]@{ name = 'SYNTHETIC benchmark validation'; repo = 'local://gta6-benchmark-validation';
            branch = $null; gpu = @(); fps = 22; render = $null; verified = $false;
            summary = 'Synthetic UI fixture. The community FPS value is test data.'; custom = $true;
            local_exe = (Join-Path $Gui 'missing-program.not-executable') }) }
}

function Get-GuiCheckNames {
    return @('native_window_rendered', 'updates_disabled_no_check_button', 'file_picker_import', 'synthetic_label',
        'separate_fps', 'full_hashes_and_memory', 'duplicate_refused', 'negative_files_refused_atomically',
        'malformed_error_private', 'inert_text', 'unknown_telemetry_failed_worker', 'screenshot_hides_results',
        'keyboard_and_minimum_window', 'clear_session')
}

function Assert-UpdaterTestOutput([string]$Output, [string]$Profile) {
    if ($Output -cnotmatch '(?m)^test updater::update_policy_matches_build_configuration \.\.\. ok\r?$') { throw 'Updater policy test did not execute successfully' }
    $developmentPassed = $Output -cmatch '(?m)^test updater::development_builds_never_update \.\.\. ok\r?$'
    if ($Profile -ceq 'release-development' -and -not $developmentPassed) { throw 'Development refusal test did not execute successfully' }
    if ($Profile -ceq 'release-production' -and $Output.Contains('development_builds_never_update')) { throw 'Production profile compiled the development-only test' }
}
