# M1: owner procedure for the frozen candidate

Use the existing `candidate-b894a69.tar`; no replacement candidate is needed.
Keep this procedure open separately; the frozen archive retains its original documentation.
This procedure is prepared, **not executed on Windows**. Run Windows jobs only
after owner approval, in a normal non-elevated 64-bit desktop PowerShell 7 window,
with GTA/VIctory and VILauncher closed. WebView2 and build tools must already exist.
No installation, runtime checkout, worker, push or merge is involved.

TIP-005's owner-reported native pass is separate evidence. The local M1 evidence
still validates launcher `1c872ab`; it contains no native result for `b894a69`.
If an eligible `b894a69` result already exists, reuse its exact result path and
skip the completed build. Do not rerun a healthy passed attempt.

## 1. Verify and extract once

Transfer the existing archive through your owner-controlled channel. Its identity is:

- Commit: `b894a6988b2e8fb7e580615a5564e4d136ec12fc`
- Bytes: `4044800`
- SHA-256: `c423bff09ec35c503222fc95f9041af1e0fd9f08a9af459de954d90c37d699eb`
- Required Windows root: `D:\Games\gta6-native-20da33aa6825a09d`

```powershell
$ErrorActionPreference = 'Stop'
$archive = Read-Host 'Full path to the transferred candidate-b894a69.tar'
$root = 'D:\Games\gta6-native-20da33aa6825a09d'
if ((Get-Item -LiteralPath $archive).Length -ne 4044800 -or
    (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -cne
    'c423bff09ec35c503222fc95f9041af1e0fd9f08a9af459de954d90c37d699eb') { throw 'Transfer mismatch' }
if (Test-Path -LiteralPath $root) { throw 'Root exists: preserve it; inspect its existing result before proceeding' }
New-Item -ItemType Directory -Path $root | Out-Null
tar -xf $archive -C $root
if ($LASTEXITCODE -ne 0) { throw 'Extraction failed; stop' }
```

If this exact verified package is already extracted, set `$root` as above and
continue with its existing attempt. Never overwrite or delete an earlier result.

## 2. Build and verify the updater configurations

Keep network access available for the build's staged, pinned dependencies. These
existing helpers retain the established admission, memory, timeout and isolation
controls; each runs in a child process.

```powershell
pwsh -NoProfile -File "$root\support\Run-FullValidation.ps1" -StagingRoot $root -Mode Preflight -GameplayEnded
if ($LASTEXITCODE -ne 0) { throw 'Build preflight refused; stop' }
pwsh -NoProfile -File "$root\support\Run-FullValidation.ps1" -StagingRoot $root -Mode Run -GameplayEnded
if ($LASTEXITCODE -ne 0) { throw 'Build failed; preserve the attempt and stop' }
$nativeResult = Read-Host 'Full path to this successful full-validation Run result.json'
pwsh -NoProfile -File "$root\support\Test-UpdaterProfiles.ps1" -NativeResult $nativeResult -GameplayEnded
if ($LASTEXITCODE -ne 0) { throw 'Updater profiles failed; stop' }
```

Require all seven native stages and both release updater configurations to pass.
Reuse already completed results rather than running them again. The development
overlay explicitly enables `dev-build`: `check` and `download` return before
network work, and replacement returns before accessing executable files. Normal
production releases keep updates enabled. Source/configuration review and Linux
policy tests pass; the compiled Windows behavior remains unverified until these
new candidate-specific tests pass.

## 3. Offline GUI checklist, including a settings write

First capture the installed profile's settings identity in the **parent** shell;
the helper changes only its child process's environment:

```powershell
$realSettings = Join-Path $env:APPDATA 'VILauncher\settings.json'
function SettingsIdentity {
    if (Test-Path -LiteralPath $realSettings -PathType Leaf) {
        (Get-FileHash -LiteralPath $realSettings -Algorithm SHA256).Hash
    } else { 'absent' }
}
$settingsBefore = SettingsIdentity
pwsh -NoProfile -File "$root\support\Launch-IsolatedValidation.ps1" -NativeResult $nativeResult -Mode Preflight -GameplayEnded
if ($LASTEXITCODE -ne 0) { throw 'GUI preflight refused; stop' }
# Disconnect all non-loopback adapters, including VPN/virtual adapters, until the GUI closes.
pwsh -NoProfile -File "$root\support\Launch-IsolatedValidation.ps1" -NativeResult $nativeResult -Mode Run -GameplayEnded -OfflineConfirmed
$guiExit = $LASTEXITCODE
```

Within the helper's 20-minute window:

1. Confirm the legal notice if needed. Settings must say **Updates are off in this
   development build**, with no check/download/restart control. Leave AI agent
   access off. Turn **Warn before updating a project** **off** as the isolated
   settings-write test; this does not update a project. Do not use external links.
2. Select the seeded **SYNTHETIC benchmark validation** project, open Benchmarks,
   and use the real picker to import `gui\imports\benchmark-import.synthetic.json`.
   Require one synthetic run: **21.622 fps**, **4 frames / 0.185 s**, mean
   **46.25 ms**, p50 **25 ms**, p95/p99/max **110 ms**. Community test FPS stays
   separately labeled **22 fps**. Target remains NOT accepted.
3. Expand provenance and worker details. Verify the full source `111…`, executable
   `555…`, exact runtime configuration `9b7bc623…` and distinct canonical worker
   configuration `3daf3791…` hashes, scenario, method, hardware and driver.
   Worker peak job commit is build/test evidence, distinct from runtime RAM/VRAM.
4. Reimport for duplicate refusal. Import **wrong-project**, **unknown-field**,
   **false-acceptance**, **malformed** and **oversized** JSON files from the same
   directory. Each must refuse without replacing the original run. Malformed
   errors must not expose `SYNTHETIC_PRIVATE_MARKER`.
5. Import **inert-text** and **unknown-telemetry-failed-worker** JSON files.
   HTML-like text stays literal, missing GPU telemetry stays Unmeasured, and the
   failed worker stays failed. All remain synthetic.
6. Test Screenshot mode hiding/restoring the entire panel, keyboard tab navigation,
   picker cancellation, and usable import/clear controls at 1024×680. Clear the
   session and confirm the empty state. Close the window; answer `y` only for
   observed checks, `n` for failures, Enter for unverified.

After the window closes, verify settings in the same parent shell:

```powershell
$isolated = Get-Content "$root\gui\roaming\VILauncher\settings.json" -Raw | ConvertFrom-Json
$installedUnchanged = (SettingsIdentity) -ceq $settingsBefore
$isolatedWrite = $isolated.skip_update_warning -eq $true -and $isolated.agent_access -eq $false -and
    $isolated.install_dir -ceq "$root\gui\workspace" -and
    $isolated.selected -ceq 'local://gta6-benchmark-validation'
$isolation = [ordered]@{ evidence_kind = 'owner-reported-settings-isolation';
    source_commit = 'b894a6988b2e8fb7e580615a5564e4d136ec12fc';
    installed_settings_unchanged = $installedUnchanged; isolated_settings_write = $isolatedWrite }
$isolation | ConvertTo-Json | Out-File "$root\gui\owner-settings-isolation.json" -Encoding utf8 -NoClobber
if ($guiExit -ne 0 -or -not $installedUnchanged -or -not $isolatedWrite) { throw 'M1 acceptance incomplete or failed; preserve results' }
```

Also inspect that WebView2 profile files are under `gui\webview2` and Tauri plugin
state under `gui\tauri`. Directory existence alone does not prove isolation.
Record unexpected writes or missing state as unverified/failed. The original
14-check helper result does not contain the supplemental settings-write check.

Return the new native **Run** result, updater profile result, `gui\result.json`
and `gui\owner-settings-isolation.json`. Keep raw/private logs on Windows. A
clean process exit alone is not GUI acceptance. On any refusal, stop and preserve
the attempt; do not install software or relax the helper to force a pass.

## Readiness and future runtime comparisons

**Ready:** frozen source-package integrity; development feature wiring and guard
review; local agent/type/frontend/import/policy tests; offline Linux browser
import, refusal and two-build provenance checks. No application change or new
candidate is needed for the checklist above.

The [two-build browser check](../tests/benchmarks-comparison.browser.mjs) runs with
the same external Playwright/local Vite setup as the existing browser suite.
Rust is still absent on Devbox; the optional canonical-analyzer comparison was
skipped because `GTA6_ANALYZER` was unset.

**Unverified:** native `b894a69` build/tests, both release updater profiles,
WebView2/picker behavior, settings/plugin isolation and native control usability.
TIP-005's pass does not fill these candidate-specific gaps. Real gameplay
measurements, sustained FPS, rendering correctness and target acceptance remain
outside this synthetic acceptance.

The existing UI supports separate records for multiple builds in the same project.
For future authorized captures, give each run a unique ID and retain its actual
runtime source SHA, measured executable hash, exact runtime configuration hash,
scenario/capture window, GPU/driver and collection method. Expand provenance for
each record before comparing. Compare average FPS together with duration/frame
count, p50/p95/p99/max times, stalls and telemetry coverage; worker commit/memory
and community FPS have separate meanings. Record the capture/analyzer revision
and keep original CSVs, configuration bytes and immutable exports in the evidence
archive: imported hashes/statistics do not authenticate their origin. Unknown
build identity or mismatched capture conditions block a performance conclusion.
M1 presents records for manual review; automated A/B ranking is not implemented.
