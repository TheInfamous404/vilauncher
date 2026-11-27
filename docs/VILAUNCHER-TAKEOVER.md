# VILauncher takeover results — 2026-11-27

## Scope and recovered state

Implementation checkout: `sources/vilauncher-m1`, branch `dev/benchmarks`.
Initial HEAD: `20c226e90e6c5b30da6a56376bca872a7f2ed15c`, clean including
untracked files. Its parent is the last owner-reported Windows validated commit,
`1c872ab3b8a74b6d87f254c189ad8eeb5fefa850`.

Reviewed the source handoff, preserved M1 handoff/readiness/assessment and owner
JSON, original GUI helper, full-validation policies and interrupted synthetic
fixture. The original helper was not updated to the accepted result format, and
only the fixture existed in the new GUI acceptance folder. The old native
overlay did not enable `dev-build`. No interrupted task was presumed complete.

## Completed implementation

- Reviewed the updater gates, exhaustive snapshot match, UI state and production
  build command. Added an opt-in development build overlay and script that
  actually enable `dev-build`; the new native package enables it too. Normal
  production builds retain updates. Browser mock state now agrees with development
  builds. Added configuration assertions and made the no-update Rust test run in
  release tests with the development feature, without a silent early-return skip.
- Continued the recovered fixture and helper approach in tracked source. Added
  full-validation identity/hash/stage eligibility checks, a fresh GUI profile,
  Tauri/WebView2 isolation, copied evidence executable, session/offline checks,
  shared bounded process supervision and owner-reported per-check results.
- Added negative/positive picker files through the existing validator, tests
  against the canonical exporter, and browser coverage for updater presentation,
  malformed/oversized files and false acceptance.
- Added a clean-commit package generator. It reads SHA-pinned shared support
  files and archives committed source. Historical support/evidence is not re-pinned.
- Prepared [owner instructions](WINDOWS-GUI-ACCEPTANCE.md), including separate
  bounded, offline release-development/release-production updater tests and the
  native WebView2 checklist. No Windows step was executed during this work.

## Local results

| Check | Result and limits |
| --- | --- |
| Agent CLI tests | PASS through `node scripts/ci.mjs --only agent,typecheck,vite,benchmarks,gui --keep-going --json` |
| TypeScript checks | PASS through the same run |
| Vite production frontend build | PASS through the same run |
| Existing benchmark import/export suite | PASS; canonical Python analyzer comparison skipped because `GTA6_ANALYZER` was unset |
| New GUI fixture suite | 4 tests PASS; initial error was an over-anchored test regex matching the Error wrapper, corrected and rerun with `--only gui` |
| Recovered fixture provenance | Exact original bytes retained; canonical exporter equality with only project ID changed; original/copy SHA-256 both `c476ff4f9cc3362cb5f5b9e5967418764f993d6512f944ba2cf10e9572678fdb` |
| Portable GUI evidence policy | PASS: eligible evidence, 22 refusal mutations, seed, 14-check checklist, feature-overlay behavior and updater output checks (empty/skipped/wrong-profile output refused) |
| Actual shared continuation overlay + development wrapper | PASS on Linux; emitted `build.features: ["dev-build"]` and preserved base configuration |
| Existing shared full-validation policy | PASS, 177 synthetic assertions; no Windows calls, native child processes or networking |
| PowerShell parser | All new PowerShell files parse on portable PowerShell 7.7.0 |
| Package smoke check | PASS for implementation commit `831f622`: all 147 archived source hashes, support hashes, generated runner parse, actual development overlay, candidate identity and refusal to overwrite an existing archive; six unchanged support/license files match their pinned original bytes |
| Existing browser suite with additions | PASS in installed Linux Chromium/Playwright against local Vite; external requests blocked and context offline before import. Initial added malformed-error assertion omitted the existing `Import refused:` prefix; corrected and rerun successfully |
| Rust toolchain | Unavailable on Devbox; no Rust compilation/test pass claimed, no toolchain installed |
| Accepted evidence preservation | All files under the existing `state/m1` and `setup/native-validation/full-validation` directories match the SHA-256 inventory taken before edits |

Node was the existing v24.22.1 installation; portable PowerShell was the existing
7.7.0 installation. The temporary Vite server was used only for local browser
acceptance. No dependencies were installed. The browser mock is not native
WebView2 evidence. Portable policy/parse/C# helper checks are not Windows execution.

The new fixture negative cases are wrong project, unknown command field, false
target acceptance, malformed JSON and >1 MiB input, plus duplicate/atomic-session
refusal. Positive cases preserve literal HTML-like text, unknown GPU telemetry
and failed worker outcomes. Synthetic measurements remain explicitly synthetic;
no gameplay/performance acceptance was produced.

## Remaining owner-only work

1. Review/approve execution of the new pinned package in fresh Windows staging.
   Run its normal desktop preflight and all seven native stages. The old pass
   applies only to `1c872ab`; it does not validate `20c226e` or this increment.
2. Run both release updater test configurations using the new profile helper.
   This confirms compiled production/development policy. Tauri release
   compilation must enable the feature, and Settings must confirm it at runtime.
3. Run the offline non-elevated GUI helper and complete its native window,
   file-picker, import/refusal, provenance, privacy, control and clear checklist.
   Review actual storage isolation and child cleanup on Windows; these OS paths
   cannot be certified by Linux policy tests. Record unobserved checks as such.
4. Keep broader agent security findings and the agent manifest wrong-executable
   issue separate. Neither was fixed or accepted by this work. Remote agent use,
   worker activation, runtime optimization and performance claims remain outside
   this handoff.

No push, release, installation, Windows test/GUI execution, runtime repository
modification or worker activation was performed. The previously accepted M1
evidence remains unchanged.
