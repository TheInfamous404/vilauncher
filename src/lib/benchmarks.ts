/** Offline evidence only. This module never calls the launcher backend. */
export const MAX_IMPORT_BYTES = 1024 * 1024
export const MAX_RUNS = 100
export type Outcome = "unverified" | "pass" | "fail"
export interface Analysis {
  schema_version: 1
  evidence_kind: "synthetic" | "gameplay"
  source_commit: string
  scenario: string
  rendering_correctness: Outcome
  frames: number
  duration_seconds: number
  average_fps: number
  frame_time_ms: { mean: number; p50: number; p95: number; p99: number; max: number }
  frames_over_30fps_budget: number
  frames_over_100ms: number
  peak_process_private_bytes: number | null
  peak_dedicated_gpu_bytes: number | null
  minimum_system_available_bytes: number | null
  telemetry_sample_counts: Record<string, number>
  screening_checks: Record<string, boolean | null>
  screening_pass: boolean
  target_accepted: false
  acceptance_requires: string[]
}
export interface WorkerEvidence {
  run_id: string
  action: "preflight" | "build" | "unit-tests" | "gpu-smoke"
  source_commit: string
  status: string
  started_utc: string
  finished_utc: string
  worker_sha256: string
  supervisor_sha256: string
  protocol_sha256: string
  configuration_sha256: string
  executable_sha256: string | null
  environment: { rustc: string | null; cargo: string | null; os: string | null; adapters: { Name: string; DriverVersion: string }[]; installed_physical_bytes: number | null }
  steps: { name: string; exit_code: number | null; duration_seconds: number; stop_reason: string | null; peak_job_memory_bytes: number | null }[]
}
export interface BenchmarkRun {
  run_id: string
  project_repo: string
  build_sha256: string | null
  configuration_sha256: string
  hardware: { os: string | null; cpu: string | null; gpu: string | null; driver: string | null; ram_bytes: number | null; vram_bytes: number | null }
  telemetry: { method: string; interval_ms: number | null }
  outcomes: { crash: Outcome; driver_reset: Outcome; mission_progression: Outcome; extended_session: Outcome }
  analysis: Analysis
  worker: WorkerEvidence | null
}
export interface BenchmarkBundle { schema_version: 1; kind: "gta6-benchmark-results"; runs: BenchmarkRun[] }

// Small strict schema interpreter shared by the browser and offline exporter.
// Unknown fields (including raw logs, paths and commands) are refused, not retained.
type Rule = (value: unknown) => void
const fail = (message: string): never => { throw new Error(message) }
const literal = (...values: unknown[]): Rule => (v) => { if (!values.includes(v)) fail("unexpected value") }
const text: Rule = (v) => { if (typeof v !== "string" || !v.trim() || v.length > 2048 || /[\u0000-\u001f\u007f]/.test(v)) fail("expected nonempty text, at most 2048 characters without control characters") }
const multiline: Rule = (v) => { if (typeof v !== "string" || !v.trim() || v.length > 4096 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)) fail("invalid tool version") }
const number: Rule = (v) => { if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > Number.MAX_SAFE_INTEGER) fail("expected finite nonnegative number") }
const positive: Rule = (v) => { number(v); if (v === 0) fail("expected positive number") }
const integer: Rule = (v) => { number(v); if (!Number.isSafeInteger(v)) fail("expected safe integer") }
const hash = (length: number): Rule => (v) => { if (typeof v !== "string" || !new RegExp(`^[a-f0-9]{${length}}$`).test(v)) fail(`expected lowercase ${length}-digit hash`) }
const nullable = (rule: Rule): Rule => (v) => { if (v !== null) rule(v) }
const array = (rule: Rule, max = MAX_RUNS): Rule => (v) => { if (!Array.isArray(v) || v.length > max) fail("invalid array size"); (v as unknown[]).forEach(rule) }
const object = (fields: Record<string, Rule>): Rule => (v) => {
  if (!v || typeof v !== "object" || Array.isArray(v)) fail("expected object")
  const obj = v as Record<string, unknown>
  if (Object.keys(obj).length !== Object.keys(fields).length || Object.keys(obj).some((k) => !Object.hasOwn(fields, k))) fail("missing or unknown fields")
  for (const [key, rule] of Object.entries(fields)) { try { rule(obj[key]) } catch (e) { fail(`${key}: ${(e as Error).message}`) } }
}
const counters = ["process_private_bytes", "dedicated_gpu_bytes", "system_available_bytes"]
const checks = ["gameplay", "rendering_correctness", "at_least_ten_minutes", "p99_within_30fps_budget", "no_frame_over_100ms", "private_memory_within_24gib_guard", "dedicated_memory_within_10gib", "system_available_at_least_2gib"]
const outcome = literal("unverified", "pass", "fail")
const analysisRule = object({
  schema_version: literal(1), evidence_kind: literal("synthetic", "gameplay"), source_commit: hash(40), scenario: text, rendering_correctness: outcome,
  frames: (v) => { integer(v); positive(v) }, duration_seconds: positive, average_fps: positive,
  frame_time_ms: object({ mean: positive, p50: positive, p95: positive, p99: positive, max: positive }),
  frames_over_30fps_budget: integer, frames_over_100ms: integer,
  peak_process_private_bytes: nullable(number), peak_dedicated_gpu_bytes: nullable(number), minimum_system_available_bytes: nullable(number),
  telemetry_sample_counts: object(Object.fromEntries(counters.map((k) => [k, integer]))),
  screening_checks: object(Object.fromEntries(checks.map((k) => [k, literal(true, false, null)]))),
  screening_pass: literal(true, false), target_accepted: literal(false), acceptance_requires: array(text, 32),
})
const workerRule = object({
  run_id: text, action: literal("preflight", "build", "unit-tests", "gpu-smoke"), source_commit: hash(40), status: literal("passed", "failed"),
  started_utc: text, finished_utc: text, worker_sha256: hash(64), supervisor_sha256: hash(64), protocol_sha256: hash(64),
  configuration_sha256: hash(64), executable_sha256: nullable(hash(64)),
  environment: object({ rustc: nullable(multiline), cargo: nullable(multiline), os: nullable(text), adapters: array(object({ Name: text, DriverVersion: text }), 16), installed_physical_bytes: nullable(number) }),
  steps: array(object({ name: text, exit_code: nullable((v) => { if (typeof v !== "number" || !Number.isSafeInteger(v)) fail("expected integer exit code") }), duration_seconds: number, stop_reason: nullable(text), peak_job_memory_bytes: nullable(number) }), 32),
})
const runRule = object({
  run_id: (v) => { if (typeof v !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(v)) fail("invalid run ID") },
  project_repo: text, build_sha256: nullable(hash(64)), configuration_sha256: hash(64),
  hardware: object({ os: nullable(text), cpu: nullable(text), gpu: nullable(text), driver: nullable(text), ram_bytes: nullable(number), vram_bytes: nullable(number) }),
  telemetry: object({ method: text, interval_ms: nullable(positive) }),
  outcomes: object({ crash: outcome, driver_reset: outcome, mission_progression: outcome, extended_session: outcome }),
  analysis: analysisRule, worker: nullable(workerRule),
})
export function validateRun(value: unknown): asserts value is BenchmarkRun {
  runRule(value)
  const r = value as BenchmarkRun, a = r.analysis, f = a.frame_time_ms
  if (!(f.p50 <= f.p95 && f.p95 <= f.p99 && f.p99 <= f.max && f.mean <= f.max * (1 + 1e-9))) fail("inconsistent frame-time statistics")
  if (Math.abs(a.average_fps * a.duration_seconds / a.frames - 1) > 1e-6 || Math.abs(f.mean * a.frames / (a.duration_seconds * 1000) - 1) > 1e-6) fail("inconsistent frame count/duration/FPS")
  if (a.frames_over_100ms > a.frames_over_30fps_budget || a.frames_over_30fps_budget > a.frames) fail("inconsistent stall counts")
  const expectedChecks = {
    gameplay: a.evidence_kind === "gameplay",
    rendering_correctness: a.rendering_correctness === "unverified" ? null : a.rendering_correctness === "pass",
    at_least_ten_minutes: a.duration_seconds >= 600,
    p99_within_30fps_budget: f.p99 <= (1000 / 30) * (1 + 1e-9),
    no_frame_over_100ms: f.max <= 100,
    private_memory_within_24gib_guard: a.peak_process_private_bytes === null ? null : a.peak_process_private_bytes <= 24 * 2 ** 30,
    dedicated_memory_within_10gib: a.peak_dedicated_gpu_bytes === null ? null : a.peak_dedicated_gpu_bytes <= 10 * 2 ** 30,
    system_available_at_least_2gib: a.minimum_system_available_bytes === null ? null : a.minimum_system_available_bytes >= 2 * 2 ** 30,
  }
  if (Object.entries(expectedChecks).some(([k, v]) => a.screening_checks[k] !== v) || a.screening_pass !== Object.values(expectedChecks).every((v) => v === true)) fail("inconsistent screening outcome")
  for (const [counter, peak] of [["process_private_bytes", a.peak_process_private_bytes], ["dedicated_gpu_bytes", a.peak_dedicated_gpu_bytes], ["system_available_bytes", a.minimum_system_available_bytes]] as const) {
    if ((a.telemetry_sample_counts[counter] === 0) !== (peak === null)) fail("telemetry peak/count mismatch")
  }
  if (r.worker?.status === "passed" && r.worker.steps.some((s) => s.exit_code !== 0 || s.stop_reason !== "exited")) fail("inconsistent passed worker outcome")
  if (r.worker && (r.worker.source_commit !== a.source_commit || (r.worker.executable_sha256 !== null && r.worker.executable_sha256 !== r.build_sha256))) fail("worker source/build mismatch")
}
export function parseBenchmarks(text: string, projectRepo: string): BenchmarkRun[] {
  if (new TextEncoder().encode(text).length > MAX_IMPORT_BYTES) fail("Import exceeds 1 MiB")
  let value: unknown
  try { value = JSON.parse(text) } catch { fail("Invalid benchmark JSON") }
  object({ schema_version: literal(1), kind: literal("gta6-benchmark-results"), runs: array(validateRun) })(value)
  const runs = (value as BenchmarkBundle).runs
  if (!runs.length) fail("No runs in import")
  if (runs.some((r) => r.project_repo !== projectRepo)) fail("Every run must match the selected project ID exactly")
  if (new Set(runs.map((r) => r.run_id)).size !== runs.length) fail("Duplicate run IDs in import")
  return runs
}
/** Atomic append: no result can silently replace evidence already imported. */
export function appendBenchmarks(current: BenchmarkRun[], incoming: BenchmarkRun[]): BenchmarkRun[] {
  if (current.length + incoming.length > MAX_RUNS) fail("Session limit is 100 runs; clear imported results first")
  if (incoming.some((r) => current.some((old) => old.project_repo === r.project_repo && old.run_id === r.run_id))) fail("Run ID already imported; clear imported results before replacing evidence")
  return [...current, ...incoming]
}
