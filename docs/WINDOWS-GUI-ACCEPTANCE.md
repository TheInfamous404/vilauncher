# Owner-run Windows GUI acceptance

For the frozen `b894a69` package, start with [the concise owner procedure](M1-OWNER-PROCEDURE.md).
It reuses that exact archive and adds an explicit isolated-settings write/check.
The sections below retain the full helper/build background; no repackaging is
needed for documentation or additional Linux acceptance coverage.

Prepared on Devbox. Windows execution needs separate owner approval. These helpers
do not install the launcher, sign, bundle, push, publish, touch the runtime checkout,
or activate the unattended worker. Dependency downloads in the approved **build**
phase stay in a new staging root; the **GUI** phase must be offline.

## Recovered state and evidence boundary

The takeover began with a clean `dev/benchmarks` at
`20c226e90e6c5b30da6a56376bca872a7f2ed15c`. Its parent,
`1c872ab3b8a74b6d87f254c189ad8eeb5fefa850`, passed all seven native Windows
validation stages, according to the preserved owner result. That result is build
and test evidence only. Its executable hash is
`ebde9050bc84cf8140ef892545392753a5e9e7a2cdc2bf3e3a77a3bbe01cabd0`.
It predates the updater protection and is **ineligible for this GUI helper**.

The interrupted GUI work had one fixture at
`setup/native-validation/gui-acceptance/benchmark-import.synthetic.json` in the
parent GTA6 workspace. The [tracked copy](../scripts/gui-acceptance/benchmark-import.synthetic.json)
preserves its exact bytes, SHA-256
`c476ff4f9cc3362cb5f5b9e5967418764f993d6512f944ba2cf10e9572678fdb`.
It matches the canonical exporter with only the selected project ID changed.
The [fixture generator](../scripts/gui-acceptance/fixtures.mjs) uses the product
validator; it does not reproduce the analyzer's arithmetic.

The old helper expected `results/native-result.json` and obsolete executable
fields. The [completed helper](../scripts/gui-acceptance/Launch-IsolatedValidation.ps1)
retains its seed/settings/manual acceptance approach, consumes the current
full-validation format, and requires a newly compiled development candidate.
Neither the old helper nor the accepted package/evidence is overwritten.

## Updater review

`UPDATES_ENABLED` is false when debug assertions or Cargo feature `dev-build` is
enabled. Startup calls `check`, which returns Disabled before spawning its network
task. `download` also returns before starting a task. `restart_with` refuses before
discovering, opening, staging or replacing the executable. The snapshot match
handles Disabled, and Settings hides check/download/restart controls for that
state. Release notes remain an external link: do not open them during this test.

Ordinary release builds without `dev-build` keep the existing updater flow.
The production base configuration has no `build.features`; the release command
still uses `pnpm tauri build`. The new opt-in development command is:

```sh
pnpm tauri:dev-build
```

It selects [the development overlay](../src-tauri/tauri.dev-build.conf.json), whose
`build.features` enables `dev-build`, and uses `--no-bundle`. Raw `cargo build
--release` and plain `pnpm tauri build` remain production builds. The older native
validation overlay did **not** enable the feature. The new package wraps that
overlay with [DevelopmentOverlay.ps1](../scripts/gui-acceptance/DevelopmentOverlay.ps1).
The build stages, admission rules and process supervisor otherwise stay shared.

The Rust tests now assert the policy for the actual configuration and include the
no-check/no-download/no-replacement test in release tests with `dev-build`. No
test contacts GitHub. Source review found no missing enum match or type/interface
change beyond the handled state. **Rust is absent on Devbox: neither Rust
compilation nor native updater behavior is claimed here.** Required Windows
configurations remain `cargo test --locked`, `cargo test --locked --release
--features dev-build`, and `cargo test --locked --release` (the latter must assert
updates enabled). Run them only with owner approval in disposable build staging,
with the same admission/containment controls, never in the runtime repository.
The generated seven-stage runner covers debug Rust tests and release compilation
with `dev-build`; the two release test configurations are additional pending checks.

## Prepare a new package on Devbox

After committing the implementation and with a clean checkout:

```sh
node scripts/gui-acceptance/package.mjs \
  /home/devbox/projects/gta6/setup/native-validation/gui-acceptance/candidate-NEW-ID
```

Use an unused directory name. The packager reads only the pinned, SHA-256 checked
support files in the existing `setup/native-validation/full-validation` folder.
It archives **HEAD**, records every source hash, copies the existing synthetic
fixture, generates seven companion picker files, and emits a new directory,
`.tar` archive and `.receipt.json` sidecar. It refuses a dirty checkout or an
existing output. No Windows connection or command is involved.

The new support package preserves the original memory guard, contained process,
admission, continuation and full-validation policy bytes. Its runner has only a
new staging ID, generated candidate identity, hash checks for those additions,
and the development overlay hook. The old full-validation defaults remain in the
shared policy file but are **not used**: the new runner passes the generated
candidate identity explicitly. No earlier result is reused as a new candidate pass.

## Owner build phase, after approval

Transfer the new archive and receipt through an owner-controlled channel. Do not
reuse the old staging root. In a normal **non-elevated, 64-bit desktop PowerShell
7** window, with GTA/Victory and VILauncher closed:

```powershell
$archive = 'C:\owner-transfer\candidate-NEW-ID.tar'
$receipt = Get-Content 'C:\owner-transfer\candidate-NEW-ID.receipt.json' -Raw | ConvertFrom-Json
# Compare the receipt's hash and commit with the Devbox handoff, not just with the transferred file.
if ((Get-Item -LiteralPath $archive).Length -ne $receipt.bytes -or
    (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -cne $receipt.sha256) { throw 'Transfer mismatch' }
$root = $receipt.windows_root
if (Test-Path -LiteralPath $root) { throw 'Preserve the existing root; prepare a fresh package' }
New-Item -ItemType Directory -Path $root -ErrorAction Stop | Out-Null
tar -xf $archive -C $root
if ($LASTEXITCODE -ne 0) { throw 'Extraction failed; do not run' }
# Run in a child pwsh so the build's process-scoped environment cannot alter your shell.
pwsh -NoProfile -File "$root\support\Run-FullValidation.ps1" -StagingRoot $root -Mode Preflight -GameplayEnded
if ($LASTEXITCODE -ne 0) { throw 'Preflight refused; inspect private logs locally' }
pwsh -NoProfile -File "$root\support\Run-FullValidation.ps1" -StagingRoot $root -Mode Run -GameplayEnded
if ($LASTEXITCODE -ne 0) { throw 'Native validation failed; stop here' }
```

This needs the already installed Node/npm/Rust/MSVC toolchain and network access
for pinned packages/crates. It runs the seven existing stages, including frozen
frontend dependencies, locked Rust tests and Tauri `--no-bundle --ci --locked`.
It retains the 24 GiB job cap, 2 GiB headroom admission/runtime guard, stage
deadlines and 16 MiB log limits. The build does not launch the executable.
Preserve all failures; there is no automatic retry. A preflight may precede the
one build attempt. Any executed attempt requires fresh staging for a retry.

Record the **Run** attempt's exact `results\full-validation-<guid>\result.json`.
Require `passed`, seven executed stages, unchanged sources, and matching built
and evidence-copy hashes. Never substitute the old accepted executable.

Before GUI acceptance, run the additional updater configurations in the same
normal desktop shell, as another child process:

```powershell
$nativeResult = "$root\results\full-validation-EXACT-RUN-GUID\result.json"
pwsh -NoProfile -File "$root\support\Test-UpdaterProfiles.ps1" -NativeResult $nativeResult -GameplayEnded
if ($LASTEXITCODE -ne 0) { throw 'Updater profile tests did not pass; stop here' }
```

This uses cached crates only (`--offline`), the existing isolated build environment
and unchanged memory/process guards. Each release test configuration has a fresh
admission check and 1800-second deadline. The filter is `updater::`; it compiles
the crate's tests but executes only updater tests. It writes a separate
`results\updater-profiles-<guid>\result.json` and rechecks source, native result
and executable preservation. It never changes the seven-stage result. Require
both release configurations to pass before proceeding.
The helper checks that the policy assertion actually ran, that the development
refusal test passed in the development profile and was absent in production.
Zero tests or ignored tests cannot satisfy this check.

## Owner offline GUI phase, after approval

WebView2 must already be installed. If it is unavailable, record the refusal; this
helper does not install or download it. A GUI pass requires the real native
window and picker, rather than a plain browser or a rectangle/screenshot check.

```powershell
$nativeResult = "$root\results\full-validation-EXACT-RUN-GUID\result.json"
pwsh -NoProfile -File "$root\support\Launch-IsolatedValidation.ps1" -NativeResult $nativeResult -Mode Preflight -GameplayEnded
if ($LASTEXITCODE -ne 0) { throw 'GUI preflight refused; do not launch' }
# Disconnect all non-loopback adapters, including VPN/virtual adapters. Keep them disconnected.
pwsh -NoProfile -File "$root\support\Launch-IsolatedValidation.ps1" -NativeResult $nativeResult -Mode Run -GameplayEnded -OfflineConfirmed
```

Preflight launches nothing and writes nothing. Run refuses elevation, SSH/service
sessions, a running game/launcher, changed support/source/fixture/build hashes,
missing `dev-build`, a wrong identifier/storage override, and an existing GUI
profile. It copies the evidence executable into `gui\bin`, seeds only the
synthetic local project with AI agent access off, and uses separate roaming,
local, temp, WebView2 and Tauri plugin state. Tauri storage is fixed at build time
to this fresh root's `gui\tauri`; APPDATA alone is insufficient for isolation.

The launcher runs under the unchanged contained process helper, with memory
admission, a 20-minute deadline and descendant cleanup on exit. Settings and
Benchmarks are the only permitted UI flows in this exercise. Network adapters
are checked before and after launch, and the owner confirms disconnection;
this is **not** a firewall enforcement claim. Do not reconnect until the window
has closed. Process-scoped environment changes are restored on failure/exit.

Follow this checklist within the 20-minute window:

1. Confirm the legal notice if shown. Verify the native window renders and only
   the seeded **SYNTHETIC benchmark validation** custom project is selected.
2. Open Settings. Require **Updates are off in this development build** and no
   **Check now**, **Update and restart**, or **Restart now** control. Do not use
   external links. Return to Library and open Benchmarks.
3. Use the actual **Import benchmark JSON** picker. Choose
   `gui\imports\benchmark-import.synthetic.json`. Require exactly one run,
   the prominent SYNTHETIC/pipeline label, **21.622 fps** in local evidence and
   separately labeled **22 fps** community test data. Statistical screening must
   remain not passed and target NOT accepted.
4. Expand provenance and worker details. Verify full source `111…` (40 digits),
   build `555…` (64 digits), runtime configuration `9b7bc623…`, worker
   configuration `3daf3791…`, hardware/method fields and unverified outcomes.
   Process-private memory is 2 GiB, dedicated GPU memory 0.5 GiB and minimum
   available system memory 3 GiB. Worker peak job commit is 1 GiB and explicitly
   labeled build/test evidence, distinct from gameplay memory.
5. Reimport the original file: require duplicate refusal and the same one run.
   Import `wrong-project.json`, `unknown-field.json`, `false-acceptance.json`,
   `malformed.json`, and `oversized.json`. Each must refuse atomically, retaining
   the original. Malformed JSON must report **Invalid benchmark JSON** without
   displaying `SYNTHETIC_PRIVATE_MARKER` or source excerpts.
6. Import `inert-text.json`: the scenario's `<img …>` text must display literally,
   without an image or script effect. Import
   `unknown-telemetry-failed-worker.json`: GPU memory stays **Unmeasured**, the
   worker is **failed**, and target acceptance stays false. These remain synthetic.
7. Toggle Screenshot mode in Settings. The entire benchmark panel hides; no
   imported identifiers/provenance remain visible. Turn it off and verify the
   session results return. Navigate tabs by keyboard, cancel a file picker, and
   resize to the minimum 1024×680 window. Confirm the actual import/clear controls
   are reachable and operable. This is mouse/keyboard desktop acceptance, not
   touch, screen-reader or real-device accessibility certification.
8. Clear all session results and confirm the empty state. Close the native window.
   Answer each helper prompt `y` only for directly observed success, `n` for a
   failure, or Enter for unverified. Do not infer success from a clean process exit.

The helper writes `gui\result.json`, with owner-reported provenance, exact
source/executable/configuration hashes, individual checks, process outcome and
post-run preservation status. It never adds GUI acceptance to the earlier native
result. Raw logs/private errors remain in the new GUI directory. Return the
structured result; review logs locally before sharing. A partial checklist is
incomplete, a negative observation fails, and `target_accepted` remains false
even when all UI checks pass. Repeating GUI acceptance requires a fresh package
and native build; earlier GUI state is retained.

## Local checks

```sh
node scripts/ci.mjs --only agent,typecheck,vite,benchmarks,gui --keep-going --json
pwsh -NoProfile -File scripts/gui-acceptance/Test-GuiPolicy.ps1
# With the existing external Playwright installation and an existing local Vite server:
PLAYWRIGHT_PACKAGE=/path/to/@playwright/test node tests/benchmarks.browser.mjs
```

These are local synthetic/TypeScript/browser checks. The policy suite uses no
Windows APIs or real native child process. The browser suite exercises the real
file chooser and becomes offline before imports, but uses the development mock
backend. See [the takeover results](VILAUNCHER-TAKEOVER.md) for exact executed
checks and remaining Windows-only work.
