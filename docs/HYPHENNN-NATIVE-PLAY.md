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
Saved settings can take precedence over command-line profile options. The file
is shared by native Play users in that Windows profile, not isolated per project.
Record its exact bytes/hash and keep launch mode fixed in a comparison series.

Upstream PR #38's generic graphics-preservation option and PR #43's executable /
build-branch selection are separate changes. Neither is included here.

## Validation recorded on Devbox

- Agent CLI, TypeScript checks, production Vite build, benchmark import/export
  tests and GUI fixture tests: passed.
- Portable PowerShell GUI evidence policy: passed, including 22 refusal cases.
- Offline benchmark browser suite: passed.
- [Native Play UI regression](../tests/native-play.browser.mjs): passed against
  the development mock; default-off, per-project independence, navigation and
  disabling. No backend or game was executed.
- Three Rust regressions cover command generation, supported/unsupported
  arguments and settings round-trip. **Not executed:** Cargo/Rust are unavailable
  on Devbox. Rust compilation, Rust formatting/lint checks and Windows behavior
  remain pending. A browser mock is not evidence of runtime persistence.

## Owner acceptance gate (requires separate approval)

After reviewing this draft, use a separately identified successor build; do not
overwrite the frozen M1 archive or accepted experiment evidence. First compile
and run Rust tests in both ordinary and `dev-build` configurations, with the
existing updater profile assertions. Keep installation and gameplay out of this
build/test gate.

A later, explicitly approved native session must record launcher source/exe
identity, runtime source/exe identity, build profile, complete effective switches,
native Play settings bytes/hash, game/capture identity and raw logs. Confirm:

1. Existing settings deserialize with native Play off and retain generic `run`.
2. Opt-in for the compatible source install produces `play <game path>`, including
   paths with spaces; incompatible source/arguments/output fail without fallback.
3. On first authorized F1 save, the expected file is written; close/relaunch
   retains the choice; F1 restart uses the runtime's recorded executable/arguments.
4. Other projects retain their launch mode; launcher settings stay in the selected
   acceptance profile. Shared runtime F1 settings are recorded separately.
5. Re-run offline benchmark import/provenance/refusal/isolation acceptance for the
   successor. Preserve FPS/frame-time provenance and keep worker evidence distinct.

Native Play can offer NVIDIA component downloads when DLSS is selected and files
are missing. For an approved offline test, use already staged components or
`--dlss off --no-framegen-ready`, inspect existing saved choices first, and stop
on a component prompt. No native jobs, installation or gameplay were run here.
