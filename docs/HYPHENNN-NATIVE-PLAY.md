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
archive, accepted evidence or the installed launcher.

### A. Build and Rust tests (Windows, no gameplay)

Package this commit with `scripts/gui-acceptance/package.mjs` into an unused
`candidate-…` folder, then follow the **Owner build phase** in
[WINDOWS-GUI-ACCEPTANCE.md](WINDOWS-GUI-ACCEPTANCE.md): `Run-FullValidation.ps1`
Preflight, then Run (locked `cargo test`), then `Test-UpdaterProfiles.ps1`.
Require `passed`. Also confirm from the build log that `native_play_` and
`native_nvidia_` tests ran and passed (five tests). Stop on any failure.

### B. Native F1 Play (one approved session)

The GUI helper permits only Settings and Benchmarks with a synthetic project, so
this phase is separate. Use the candidate's evidence-copy `VILauncher.exe`
(`dev-build`: updater off, storage under the candidate root). Close GTA,
`victory.exe` and every VILauncher window.

```powershell
$acc = 'C:\vil-acceptance\native-play-01'        # new, unused
if (Test-Path -LiteralPath $acc) { throw 'Use a new folder' }
New-Item -ItemType Directory "$acc\appdata","$acc\localappdata","$acc\evidence" | Out-Null
# Real F1 file, recorded and left untouched (this run uses its own LOCALAPPDATA).
$real = "$env:LOCALAPPDATA\victory\victory-settings.txt"
if (Test-Path $real) { Get-FileHash $real | Out-File "$acc\evidence\real-f1-before.txt" }
$exe = '<candidate root>\gui\bin\VILauncher.exe'   # or the evidence copy named in result.json
Get-FileHash $exe | Out-File "$acc\evidence\launcher-exe.txt"
$env:APPDATA = "$acc\appdata"; $env:LOCALAPPDATA = "$acc\localappdata"
& $exe   # child of this shell only; the user environment is unchanged
```

In the window, set the install folder to a workspace that holds the Hyphennn
source install (`repos\<slug>` with `Get-NVIDIA-DLSS.cmd`,
`scripts/play-foxhound.ps1`, `apps/victory/src/play.rs`, and its built
`target\<slug>\…\victory.exe`). Prefer a copy, because Play writes
`logs\<slug>.log` and `data\<slug>`. Set the game folder. Then:

1. **Default off.** In Hyphennn's Launch options, *Use native F1 Play* is off.
   Play: `logs\<slug>.log` has no `Using native NVIDIA Play` line and no runtime
   `Log:` line, and no `$acc\localappdata\victory` folder appears. Close the game.
2. **Refusal, no fallback.** Turn the option on and set arguments to `--strict`.
   Play must stop with *cannot represent these launch arguments* and start no
   game. Repeat with `-- -windowed`.
3. **Opt-in.** Set arguments to `--dlss off --no-framegen-ready` (no DLSS
   download prompt; stop if one appears). Play: the log shows `Using native
   NVIDIA Play` and the runtime's `Log: …\victory\logs\…` line. That runtime log
   starts `# console=… switches:` and lists the effective settings.
   `$acc\localappdata\victory\victory-settings.txt` does not exist yet.
4. **F1 save.** In game, open F1, change one value (for example the FPS cap) and
   save. Require `victory-settings.txt` with that value. Record its hash and bytes.
5. **F1 restart.** Use the F1 restart. The game comes back with the saved value,
   in the same saves (`VICTORY_DATA_DIR`). Launcher `--set` switches are not
   expected to carry over (see above). Close the game.
6. **Relaunch and launcher restart.** Play again: the saved value is kept. Close
   VILauncher, start it again the same way: the option is still on for Hyphennn
   and the value is still kept.
7. **Isolation.** Another project's Launch options still show the option off,
   and its Play uses `run`. `$acc\appdata\VILauncher\settings.json` has
   `"native_play": true` only under Hyphennn's key. The real F1 file's hash
   matches `real-f1-before.txt`, and the installed launcher's settings are unchanged.
8. Turn the option off and Play once: `run` route again. Close everything.

Keep `logs\<slug>.log`, the runtime log from `%LOCALAPPDATA%\victory\logs`, the
F1 file, both hashes and the settings file in `$acc\evidence`. Review them
locally before sharing. Then rerun the offline benchmark import acceptance for
the successor, keeping FPS/frame-time provenance and worker evidence distinct.
