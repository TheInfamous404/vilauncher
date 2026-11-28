# Hyphennn native F1 Play adapter (draft)

This successor is separate from frozen M1 `b894a69`. No replacement candidate or
native acceptance result has been produced. Leave the option off to retain the
accepted generic `victory run … --execute --console series-s` launch path.

## Implementation and limits

Selectively backported [upstream PR #25](https://github.com/dazacode/vilauncher/pull/25),
commit `6dcca583aaad1a632ee6ae551c3adde49d38b223`, by TheGameOnAddict. The fork adds
an explicit per-project **Launch options → Use native F1 Play** switch, default
false for existing settings. Unsupported requests fail rather than silently
falling back to `run`. No script is executed by this adapter.

Only source installs with all three upstream capability markers and a compatible
`play --help` are supported. Local/archive programs retain their existing route;
they are not covered by this fix. Generic `run` flags (`--console`, `--strict`,
`--execute`) and arguments after `--` must be removed before opting in. The
runtime validates values for native options such as `--series-s`, `--res`,
`--dlss`, `--fps` and `--set`.

In inspected Hyphennn runtime `f299fba1a02b68dba12b2f8d995dacaeb55081ef`, native
`play` creates `%LOCALAPPDATA%\victory`, loads `victory-settings.txt`, initializes
`VICTORY_MENU_FILE` and restart metadata, and owns F1 save/restart behavior. It
also replaces most inherited `VICTORY_*` variables, applies runtime defaults and
chooses its own log file. Explicit launcher switch overrides are translated to
`--set`; defaults from a confirmed Foxhound script are omitted as upstream does.
Precedence in `play.rs` is: launcher profile options (`--series-s`, `--res`,
`--dlss`, `--fps`, `--framegen`) < saved F1 menu values < `--set`. The file is
shared by every native Play start that sees the same `%LOCALAPPDATA%`, not isolated
per project.

**F1 restart drops launcher `--set` overrides.** The runtime restarts from
`VICTORY_MENU_PLAY` (its own executable) and `VICTORY_MENU_ARGS` (`play '<game>'`),
and only `VICTORY_GAME_DIR`, `VICTORY_DATA_DIR`, `VICTORY_CACHE_DIR`,
`VICTORY_STREAMLINE_DIR`, `VICTORY_CONFIG` and `VICTORY_LOG` survive. The
launcher's switches (for example `VICTORY_FULLSCREEN` and graphics fixes) apply
to the first start only. Saves stay in the launcher-selected data folder across
restarts. This is runtime behaviour and is not changed here.

Upstream PR #38's generic graphics-preservation option and PR #43's executable /
build-branch selection are separate changes. Neither is included here.

## Validation recorded on Devbox

First pass (`efbd77e`): agent CLI, TypeScript, Vite build, benchmark and GUI
fixture tests, PowerShell GUI policy, offline benchmark and native Play browser
suites passed. Rust was not run.

Second pass (Rust 1.98.1 toolchain, locked crates, this commit):

- `rustfmt --check`: the native Play code is clean. Two older differences in
  `diagnose.rs` and `launcher.rs` predate this branch and are left alone.
- `cargo check --locked --all-targets --target x86_64-pc-windows-msvc`, default
  and `--features dev-build`, plus `--release`: passed with no warnings. Clippy:
  the new code is clean; the one remaining warning (`updater.rs`) predates it.
- Linux has no C compiler, Windows resource compiler or MSVC/Windows SDK
  libraries. For the type check only, `ring`'s C build was skipped and the
  icon/manifest resource step stubbed; neither affects Rust type checking. **The
  Rust tests were compiled but not executed:** no Windows link or run is
  possible on Devbox, and a Linux test binary would need WebKitGTK.
- `native_nvidia_args`, extracted verbatim and compiled standalone, passed 33
  executed assertions: resolution mapping, explicit `--res` winning, valid
  native options, and refusal of `run`, `--execute`, `--console`, `--strict`,
  `--`, game arguments, missing values, unsupported runtime flags and runtimes
  without native `play`.
- Agent CLI 1/1, GUI fixtures 4/4, benchmarks 9/9 (1 pre-existing skip),
  typecheck, Vite build, native Play and benchmark browser suites: passed.

Added Rust regressions: settings saved before this option deserialize with it off;
the native command passes `play` with the game path (spaces included) as one
argument, the source root as working folder and the launcher's data folder, and
never contains `run`, `--execute`, `--console` or `--`.

Fixed in review: the native arguments were computed before the pre-Play
repairs. After a GPU memory or device crash, `fix_graphics` turns on Series S and
lowers the output, so the native start ignored those repairs: 10 of 10 executed
repair cases sent stale arguments, most without `--series-s`. `play()` now
refuses an unsupported launch before repairs, and translates the repaired launch
again just before starting, still refusing rather than falling back.
`native_play_follows_graphics_lowered_by_crash_repairs` covers this. The same
scenarios passed in a harness of the verbatim `fix_graphics` and
`native_nvidia_args`.

Source review: all Play actions go through `play()`. With the option on, every
unsupported case returns an error before repair or warm-up, and `run` is only
built when it is off. Victory source installs remove the generic Rust install
marker, so they reach the native path. Presets do not carry the option, so it
cannot spread between projects.

## Owner acceptance gate (requires separate approval)

Use a separately identified successor build. Do not overwrite the frozen M1
archive, accepted evidence or the installed launcher. Keep Windows CI off
(`[skip ci]` heads) until the isolated candidate has passed. The candidate
overlay has no signing command and no bundle, and the build runner clears the
signing variables.

Order matters. `Test-UpdaterProfiles.ps1` and the benchmark GUI helper both
refuse once `<root>\gui` exists. The candidate's Tauri storage is fixed at build
time to `<root>\gui\tauri`, so any run of the candidate, including this F1 phase,
creates it. Run A, then the optional benchmark GUI helper, then B.

### A. Build, Rust tests and updater profiles (no GUI, no gameplay)

Package the exact commit with `scripts/gui-acceptance/package.mjs`. The owner
script for that candidate does the following, and stops at the first failure:

- verifies the receipt and archive hashes and the source manifest, and extracts
  into a fresh root
- runs `Run-FullValidation.ps1` Preflight, then Run: 7 stages, including
  `cargo test --locked` and the Tauri `--no-bundle` build with `dev-build`
- requires these to appear as `... ok` in `rust-tests.stdout.txt`, with
  `0 failed`: `native_nvidia_play_keeps_f1_defaults_and_passes_profile_overrides`,
  `native_play_is_opt_in_per_project_and_round_trips`,
  `native_play_command_never_uses_the_generic_run_route`,
  `native_play_follows_graphics_lowered_by_crash_repairs`,
  `native_play_translates_only_supported_profile_and_arguments`,
  `update_policy_matches_build_configuration` and `development_builds_never_update`
- checks the overlay: `dev-build`, the validation identifier, no bundle, no
  `signCommand`, storage under `<root>\gui\tauri`
- runs `Test-UpdaterProfiles.ps1`: release with `dev-build` has updates off and
  the refusal test runs; release production has updates on
- checks the evidence executable itself: it is `VILauncher.exe` (the Cargo
  binary name; the overlay does not rename it), and isolation shows in its
  version resource (`ProductName` = `VILauncher Native Validation`) and in the
  embedded validation identifier and storage path. It is unsigned.
- hashes the installed VILauncher executables, `%APPDATA%\VILauncher\settings.json`
  and the real `%LOCALAPPDATA%\victory\victory-settings.txt` before and after,
  and requires them unchanged

### B. Native F1 Play (separate approval; starts the game)

The launcher and runtime both resolve `%APPDATA%` and `%LOCALAPPDATA%` from the
environment. The owner script therefore starts a copy of the Phase A evidence
executable (`artifacts\VILauncher.exe`, as the pinned policy requires) with `APPDATA`, `LOCALAPPDATA`,
`WEBVIEW2_USER_DATA_FOLDER` and `TEMP` under a new `<root>\f1-acceptance-…`
folder, offline. Its seeded `settings.json` names only a **copied** workspace
(`repos\<slug>` and the built `target\<slug>`) and the game folder. The real
workspace is only read. After each launcher session the script records
`native_play` keys, the F1 file and the job log. At the end it re-checks the
installed launcher and the real F1 file.

Checklist:

1. Settings shows *Updates are off in this development build*.
2. Hyphennn: *Use native F1 Play* is off. Play uses `run`: no `Using native
   NVIDIA Play` line, and no `victory` folder under the isolated LOCALAPPDATA.
3. Turn the option on with arguments `--strict`, then `-- -windowed`: Play stops
   with *cannot represent these launch arguments*, and no game starts.
4. Set arguments to `--dlss off --no-framegen-ready` and Play: the job log has
   `Using native NVIDIA Play` and the runtime `Log:` line. Stop if an NVIDIA
   download prompt appears.
5. F1: change one value, **set DLSS to off**, then save. `victory-settings.txt`
   appears in the isolated LOCALAPPDATA with those values.
6. F1 *SAVE AND RESTART*. The game exits with code 0, and about 3 s later a new
   console starts `victory.exe play '<game>'`. That restart passes only
   `--no-framegen-ready`; DLSS comes from the saved file, which is why step 5
   sets it. The launcher's job ends normally with no crash report, and it no
   longer tracks, stops or logs the restarted game. Launcher `--set` switches
   are not reapplied. Saves stay in the copied workspace's `data\<slug>`.
   Require the saved value, then close the game yourself. Do not press Play while
   it runs.
7. Play again: the value is kept. Close and restart the candidate launcher: the
   option is still on for Hyphennn only (`native_play` on exactly one key).
8. Another project shows the option off and plays with `run`.
9. Turn the option off: Play uses `run` again. Its settings entry may disappear
   if nothing else is set.

Pass needs every check observed, the installed launcher and real F1 file
unchanged, and the evidence folder returned. `target_accepted` stays false;
FPS comparisons need their own provenance.
