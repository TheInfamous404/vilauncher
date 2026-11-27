# Offline benchmark integration

This local development increment adds a **Benchmarks** tab to VILauncher 1.0.4
(tag `v1.0.4`, `d06d0f8aea364244aaa127e1b6d394bacb28e034`). It was first written
against 1.0.2 (`d73f9856a07aa20ea6e791b3fbce44a3ffc94465`) and carried forward
unchanged apart from the Windows fixture-path fix below. It reuses the
project library, accessible tabs, buttons, cards and Screenshot mode. It adds
no Rust commands, settings fields, network endpoint, runtime dependency or
execution permission. The existing restricted Windows worker remains the
build/test executor. The `cool_fox` baseline and its working checkout are not
modified or moved into launcher-managed storage.

The hero's existing catalog FPS is labeled **Community-reported FPS**. Imported
measurements appear only in Benchmarks. Synthetic records carry a prominent
pipeline-test label; gameplay records are explicitly imported, operator-supplied
evidence. Neither produces a performance-acceptance claim. No game performance
improvement has been measured by this UI change.

## Use the increment

Requires Node **22.18+** (native TypeScript stripping) or Node 24 and pnpm 10.
No new app dependencies were added. From this branch:

```sh
pnpm install --frozen-lockfile
pnpm dev --host 127.0.0.1 --port 4173 --strictPort
```

A plain browser uses the launcher's existing development mock. The native app
uses the same tab with its real project library. Native WebView2 file selection
and a Windows/Tauri build of this branch still require verification; the already
installed Windows application is not changed by editing or testing this branch.

1. Select the relevant **existing** project in the library and open Benchmarks.
   Copy the displayed selected project ID into the metadata file exactly.
   Do not create a launcher-managed clone of the canonical working checkout.
2. Run the existing lab analyzer against frame/telemetry CSVs and save its JSON
   output. It remains the single implementation of measurement/percentile math.
   Include the actual full source commit and repeatable scenario. Menu/loading
   frames must not be presented as gameplay.
3. Prepare a metadata JSON with exactly the fields in
   [the synthetic example](../tests/fixtures/metadata.synthetic.json), replacing
   all synthetic values. `null` means unknown hardware/telemetry, never zero.
   Outcomes are `unverified`, `pass` or `fail`; `crash: pass` means crash freedom
   passed review, and `driver_reset: pass` means driver stability passed review.
   Record telemetry collection method and sampling interval. Do not put private
   paths, credentials or logs in descriptive text.
4. Export with the adapter below. Supply the exact configuration file used by
   the measurement, including profile, arguments, switches, graphics and relevant
   runtime settings. The adapter hashes its **exact bytes** without exporting
   the contents. Equivalent JSON with different whitespace has a different hash.
5. Click **Import benchmark JSON** and choose the export. Results stay in session
   memory across project/tab navigation, until cleared or the window closes.
   Keep immutable export files in your existing evidence archive; this UI is not
   an evidence database. Duplicate IDs are refused until explicitly cleared.

```sh
node scripts/export-lab-results.mts \
  --analysis /path/to/analyzer.json \
  --metadata /path/to/metadata.json \
  --configuration /path/to/exact-runtime-configuration.json \
  --worker /path/to/worker-result.json \
  --out /path/to/new-benchmark-export.json
```

`--worker` is optional and consumes the existing `labctl.py` / `Invoke-Worker.ps1`
result shape. A failed terminal worker outcome is retained, not promoted to a
pass. Wrong source, incomplete/nonterminal status, malformed fields and
contradictory pass/step outcomes are refused. Worker configuration is hashed as
recursive key-sorted compact JSON; this is **distinct** from the exact runtime
configuration file hash. Worker environment, tool versions, helper hashes,
step statuses/durations/stop reasons and peak job commit are retained. Raw
worker logs/error text and unrelated metadata are excluded.

`--executable /path/to/measured-executable` can additionally hash an artifact
without executing it. If the worker supplies an executable hash, it must match.
Without either source of a build hash, executable identity remains unrecorded.
The exporter refuses to overwrite an existing destination. The operator remains
responsible for matching analyzer measurements, artifact, configuration and
hardware: a checksum does not prove that an artifact actually produced a CSV.
Do not attach another run's build result just because its source SHA matches.

## Data contract and boundaries

Version 1 envelope: `schema_version: 1`, `kind: "gta6-benchmark-results"`, `runs`.
The shared strict types and validator live in
[src/lib/benchmarks.ts](../src/lib/benchmarks.ts). Every run preserves:

- run/project identity and full source SHA;
- executable SHA-256 (or explicit unknown), runtime and worker configuration
  hashes, worker/helper/protocol hashes;
- OS/CPU/GPU/driver and RAM/VRAM capacity, with unknowns retained;
- scenario, frame count/duration, average FPS, mean/p50/p95/p99/max frame times
  and stall counts;
- runtime process-private RAM peak, dedicated VRAM peak, minimum available
  system memory, telemetry counters/method/interval;
- rendering, crash freedom, driver stability, progression and extended-session
  outcomes, individual statistical checks and terminal worker step outcomes.

Imports are bounded to 1 MiB and 100 runs per session. All fields are required;
unknown optional measurements use `null`. Unknown properties are rejected.
Every run must match the selected project exactly; no slug/path conversion or
automatic association occurs. Imports append atomically and never silently
replace a run. Pending file reads are canceled when the tab unmounts. Imported
text is escaped by React. Screenshot mode hides the entire benchmark panel.

The validator checks aggregate consistency and screening thresholds; it cannot
reconstruct raw frame/telemetry data or authenticate an operator's evidence.
`target_accepted` must remain `false`, even if statistical screening passes.
The imported worker may be a build/test result from a different time: its peak
job commit is clearly distinguished from gameplay RAM and VRAM. No comparison,
ranking or “better build” conclusion is generated for mismatched configurations,
scenarios, source revisions or drivers.

The importer uses only the browser File API and memory. AI agent access may
remain disabled. It never calls `act`,
`fix`, the agent CLI, SSH, diagnostics, patch handling, updater, install or build.
The desktop launcher retains its existing behavior outside this feature. This
increment does not activate the Windows worker or change its account/SSH/ACL
policy. The two assessed P1 vulnerabilities are documented on the separate
`docs/p1-security-evidence` branch; security patches are not mixed into this work.

## Development verification

```sh
pnpm typecheck
pnpm test:benchmarks
node scripts/ci.mjs --only agent,typecheck,vite,benchmarks --json
# Independently compare the fixture against the existing canonical analyzer:
GTA6_ANALYZER=/path/to/cool_fox/scripts/lab/analyze.py pnpm test:benchmarks
```

`ci:check` also runs the new data/export tests; the Windows build workflow does
the same. Full upstream CI still requires Rust and Windows build prerequisites.
The optional canonical-analyzer test skips if `GTA6_ANALYZER` is not set; the
standalone export/schema tests do not depend on another checkout.

Tests build fixture paths with `fileURLToPath(new URL(...))`. A URL's `pathname`
(`/D:/...`) is not a Windows path: Node resolves it as `D:\D:\...`, which broke
the benchmark tests on Windows. A regression test checks the fixture path form.

Browser acceptance uses external Playwright test tooling (not an app dependency)
and an already running Vite server:

```sh
PLAYWRIGHT_PACKAGE=/path/to/node_modules/@playwright/test \
BENCHMARK_BASE_URL=http://127.0.0.1:4173 \
node tests/benchmarks.browser.mjs
```

The test blocks external resources, then makes the browser fully offline before
file import. It exercises the real picker button, keyboard tabs, FPS separation,
provenance display, invalid/duplicate/wrong-project refusal, escaped HTML,
unknown telemetry, failed outcomes, Screenshot mode, clear and canceled reads.
All fixtures are synthetic. This is browser evidence, not native Windows,
worker containment or gameplay acceptance.
