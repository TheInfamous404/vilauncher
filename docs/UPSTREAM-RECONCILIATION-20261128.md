# VILauncher upstream reconciliation — 2026-11-28

## Pinned inputs and preserved state

| Input | Exact revision |
| --- | --- |
| Upstream `dazacode/vilauncher/main` inspected | `cf31e79d21713b7390ceb84ba60c73b6b8ff0ead` |
| Fork `TheInfamous404/vilauncher/main` | `a2fda070a3890575bec6d4e9aca02e3777efc93b` |
| Frozen M1 `dev/benchmarks` | `b894a6988b2e8fb7e580615a5564e4d136ec12fc` |
| Fork/upstream common ancestor | `d73f9856a07aa20ea6e791b3fbce44a3ffc94465` |
| Runtime source inspected (read-only) | `fxceless/victory-fork@f299fba1a02b68dba12b2f8d995dacaeb55081ef` |

The fork/upstream comparison has 5 fork-only and 98 upstream-only commits;
the direct trees differ in 127 files. These counts describe the pinned refs,
not a promise about future upstream changes. Upstream was fetched into an
evidence ref, not merged into any candidate.

The frozen archive remains 4,044,800 bytes, SHA-256
`c423bff09ec35c503222fc95f9041af1e0fd9f08a9af459de954d90c37d699eb`.
Accepted M1 evidence and the frozen archive/extracted package were inventoried
before work and remain untouched. Pending owner procedure and two-build browser
regressions were saved separately in `97eadf7` on `m1/acceptance-checklist`.
No native Windows jobs, installation, gameplay, runtime changes or worker
activation were performed. No branch was merged and no release was made.

## Delta matrix

“Absent” below refers to both original fork main and frozen M1, unless specified.

| Feature / fix | Pinned upstream | Fork main / frozen M1 | Smallest safe action |
| --- | --- | --- | --- |
| Saved output resolution | [PR #18](https://github.com/dazacode/vilauncher/pull/18), implementation `b801612` | Already present as our `dc01a63`; Git patch-equivalent; upstream credits TheInfamous404 | No reimplementation or duplicate cherry-pick |
| Per-project F1 graphics preservation | [PR #38](https://github.com/dazacode/vilauncher/pull/38), `e8db43d` + `b0270dc`: `keep_game_settings` omits three launcher graphics overrides | Absent | Separate optional backport later; does not initialize a settings file |
| Renamed executable detection / build branches | [PR #43](https://github.com/dazacode/vilauncher/pull/43), `c347bbd` + `bf06b4f`: Agility/help detection, batch defaults, per-project refs | Absent | Defer until needed; test archives, generic programs and build manifests together |
| Hyphennn native NVIDIA Play adapter | [PR #25](https://github.com/dazacode/vilauncher/pull/25), `6dcca58`, by TheGameOnAddict | Absent originally; selectively backported on `fix/hyphennn-native-play` (`efbd77e`) | Explicit per-project opt-in, no fallback when requested native mode is incompatible |
| Release-profile / Cargo artifact selection | `5ab0115`, `rust_project.rs`: release builds, metadata/artifact-based executable selection | Existing M1 prefers `diag` when declared | Separate build-identity change; do not silently replace diagnostic baselines |
| UI / job performance | `90df2d6`, `1f13d58`: unchanged snapshot suppression, narrower subscriptions, log counters, slower repaint cadence, fewer locks | Absent | Defer as a focused performance backport; benchmark store/tab conflicts require review |
| New test suites / CI checks | `ff9c79d` adds Vitest; `350804b` formatting/clippy, plus platform-specific follow-ups | Fork retains its agent/benchmark/GUI tests and own CI; upstream does not contain these independent features | Preserve fork checks; port tests with the corresponding feature, avoid unrelated lockfile migration |
| Native Play / F1 restart expansion | `99b5e9`: Streamline, FSR, restart watcher and broader UI/runtime controls | Absent | Do not bulk-port; watcher assumes `ProjectNeptune/menu.txt`, unlike inspected Hyphennn's native file |
| Other upstream functionality | Linux/macOS, translations, parallel installs, play statistics, add-ons, controller support, shader-cache/game validation and tool fixes | Absent or older behavior | Separate future scope; play statistics are not independent benchmark evidence |
| Updater identity / version | Upstream `1.1.0`, updater repository `dazacode/vilauncher`, platform changes | Fork/M1 `1.0.4`, `TheInfamous404/vilauncher` identity | Preserve fork identity and version; no upstream version/brand/updater replacement |
| Development updater protection | No equivalent guard in inspected upstream | M1-only: debug or `dev-build` disables checks, downloads and replacement; dev Tauri overlay enables feature | Preserve guards, explicit native feature wiring and updater profile tests |
| Independent offline benchmark import/export | Absent upstream | M1-only: strict importer/exporter, provenance, frame-time metrics, synthetic fixture/refusal cases, isolation helper | Preserve entire feature; community FPS and worker results remain separate evidence |

Open upstream PRs #51, #52 and #54 were not merged at the inspected revision and
are excluded from the integrated feature set. No broad upstream redesign is proposed.

## Does latest upstream fix the observed Hyphennn launch?

**Conditionally in source; not confirmed on Windows.** PR #25 provides the relevant
adapter. Current upstream selects native `play` only for a source install with
all three markers (`Get-NVIDIA-DLSS.cmd`, `scripts/play-foxhound.ps1`,
`apps/victory/src/play.rs`), compatible `play --help`, supported arguments and
representable output resolution. Local/archive programs and unsupported requests
continue through generic `run`. In particular, retained `--console series-s` or
`--strict` arguments fail the native compatibility check. Upstream can silently
fall back to the same route the owner observed.

No `VICTORY_MENU_FILE` initializer exists in the pinned upstream launcher itself.
The initializer is in the inspected runtime's
[native Play preparation](https://github.com/fxceless/victory-fork/blob/f299fba1a02b68dba12b2f8d995dacaeb55081ef/apps/victory/src/play.rs#L359):
it creates `%LOCALAPPDATA%\victory`, loads `victory-settings.txt` and sets the file
and restart metadata. The
[F1 save implementation](https://github.com/fxceless/victory-fork/blob/f299fba1a02b68dba12b2f8d995dacaeb55081ef/crates/victory-gpu/src/host/menu.rs#L349)
otherwise reports “NO SETTINGS FILE: START WITH VICTORY PLAY”. PR #38 only changes
graphics overrides; PR #43 only changes detection/selection. Neither supplies
this initialization. Actual first-save, relaunch and F1 restart remain owner-run
Windows acceptance gates.

## Integration risks and decision

1. A broad merge crosses platform, localization, state/API, dependency, installer
   and updater changes and can erase fork identity, agent manifests or benchmarks.
   The frozen candidate stays pinned. Do not merge upstream main into it.
2. Native Play changes effective defaults, inherited environment handling and log
   location. Its settings file is shared across projects in the Windows profile.
   Saved F1 choices can override profile arguments. The inspected runtime's log
   banner hardcodes `build=release`; that text does not prove the artifact profile.
   Use source SHA, measured executable hash, actual Cargo profile, exact settings /
   configuration hashes, scenario and capture method for comparisons.
3. The `diag` versus release change can invalidate performance comparisons and
   executable lookup/manifests. Keep it separate from the F1 fix. Do not reuse an
   accepted diagnostic run as evidence for a new release build.
4. Source markers/help indicate capability, not tested persistence or process
   lifecycle. Native component prompts, F1 restart/Stop interaction, shared files,
   paths with spaces and unsupported local/archive installs need native evidence.
5. Source/config review confirms the fork's development updater guards remain.
   Default production releases still enable the fork updater. Native profile tests
   for each new candidate remain necessary; TIP-005 is separate owner evidence.

## Branches and next steps

- `dev/benchmarks`: immutable review base at frozen `b894a69`; no implementation
  changes or replacement package. The [M1 owner procedure](./M1-OWNER-PROCEDURE.md)
  uses the existing verified archive and retains import/provenance/refusal/settings
  isolation checks. It does not authorize Windows execution.
- `m1/acceptance-checklist`: documentation / regression-only PR into that base;
  preserves interrupted work in its own commit, then adds this reconciliation.
- `fix/hyphennn-native-play`: independent code PR into that base; upstream PR #25
  backport with attribution, default-off per-project control, explicit refusal,
  three Rust regressions and a browser UI check. See its
  [native gate](https://github.com/TheInfamous404/vilauncher/blob/fix/hyphennn-native-play/docs/HYPHENNN-NATIVE-PLAY.md).

Next: review the two focused drafts; obtain approval for a separately identified
successor's Rust/native build tests; only then request the native F1 first-save /
relaunch/restart session. Keep frozen M1 acceptance independent. Defer PR #38,
PR #43 and release/profile/UI backports until their concrete acceptance need is
agreed. No new source package is required for the documentation PR.

Local checks passed: agent tests, TypeScript, production Vite build, benchmark
import/export, GUI fixtures, portable PowerShell policy (22 refusals), offline
benchmark browser suite, two-build comparison browser suite and native-toggle
mock browser regression (the latter on its own branch). Cargo/Rust are absent;
Rust compile/test/fmt/clippy and all native successor behavior remain unverified.
The optional canonical-analyzer integration remains skipped (`GTA6_ANALYZER` unset).
PR heads use `[skip ci]` to honor the no-Windows-job constraint; no CI/native pass
is claimed. Publication is limited to these review branches and draft PRs.
