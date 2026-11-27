import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const exec = promisify(execFile)
import { parseBenchmarks, appendBenchmarks, MAX_IMPORT_BYTES } from '../src/lib/benchmarks.ts'
import { exportResults, canonicalJSON } from '../scripts/export-lab-results.mts'

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}.synthetic.json`, import.meta.url))
const project = 'Belobug/VIctory-Belobug-AMD'
const scratch = async (fn) => {
  const root = await mkdtemp(join(tmpdir(), 'vilauncher-benchmark-'))
  try { await fn(root) } finally { await rm(root, { recursive: true, force: true }) }
}
const args = (root) => ({ analysis: fixture('analysis'), metadata: fixture('metadata'), configuration: fixture('configuration'), worker: fixture('worker'), out: join(root, 'result.json') })
const sample = async (root) => { const a = args(root); await exportResults(a); return JSON.parse(await readFile(a.out, 'utf8')) }
const rejectsMutation = async (mutate, pattern) => scratch(async (root) => {
  const b = await sample(root); mutate(b.runs[0]); assert.throws(() => parseBenchmarks(JSON.stringify(b), project), pattern)
})

test('fixture paths are native filesystem paths on every platform', async () => {
  const path = fixture('analysis')
  assert.ok(isAbsolute(path), path)
  assert.doesNotMatch(path, /^[\\/][A-Za-z]:/, 'a URL pathname such as /D:/... is not a Windows path')
  assert.ok((await readFile(path, 'utf8')).length > 0, 'fixture must be readable through the native path')
})

test('export real analyzer schema + worker outcomes without raw logs; hashes preserve provenance', () => scratch(async (root) => {
  const b = await sample(root), [r] = parseBenchmarks(JSON.stringify(b), project)
  assert.deepEqual(r.analysis, JSON.parse(await readFile(fixture('analysis'), 'utf8')))
  assert.equal(r.configuration_sha256, createHash('sha256').update(await readFile(fixture('configuration'))).digest('hex'))
  assert.equal(r.build_sha256, '5'.repeat(64))
  const w = JSON.parse(await readFile(fixture('worker'), 'utf8'))
  assert.deepEqual(r.worker.steps, w.steps)
  assert.equal(r.worker.configuration_sha256, createHash('sha256').update(canonicalJSON(w.configuration)).digest('hex'))
  assert(!JSON.stringify(b).includes('SYNTHETIC_PRIVATE_LOG'))
  assert.equal(r.analysis.target_accepted, false)
  await assert.rejects(exportResults(args(root)), { code: 'EEXIST' })
}))
test('unknown GPU telemetry stays null, not zero; no worker/artifact means unknown build', () => scratch(async (root) => {
  const a = args(root), analysis = JSON.parse(await readFile(a.analysis, 'utf8'))
  analysis.peak_dedicated_gpu_bytes = null; analysis.telemetry_sample_counts.dedicated_gpu_bytes = 0
  analysis.screening_checks.dedicated_memory_within_10gib = null
  a.analysis = join(root, 'unknown.json'); await writeFile(a.analysis, JSON.stringify(analysis)); delete a.worker
  await exportResults(a)
  const [r] = parseBenchmarks(await readFile(a.out, 'utf8'), project)
  assert.equal(r.analysis.peak_dedicated_gpu_bytes, null); assert.equal(r.build_sha256, null); assert.equal(r.worker, null)
}))
test('mismatched project, duplicate runs, oversized files and atomic replacement are refused', () => scratch(async (root) => {
  const b = await sample(root), encoded = JSON.stringify(b), runs = parseBenchmarks(encoded, project)
  assert.throws(() => parseBenchmarks(encoded, 'other/project'), /selected project/)
  assert.throws(() => parseBenchmarks(' '.repeat(MAX_IMPORT_BYTES + 1), project), /1 MiB/)
  b.runs.push(b.runs[0]); assert.throws(() => parseBenchmarks(JSON.stringify(b), project), /Duplicate/)
  assert.throws(() => appendBenchmarks(runs, runs), /already imported/); assert.equal(runs.length, 1)
  assert.throws(() => appendBenchmarks(Array(100).fill(runs[0]), runs), /100 runs/)
}))
test('unknown fields, target acceptance, unsafe hashes and script-like data do not become authority', async () => {
  await rejectsMutation((r) => { r.command = 'powershell'; }, /unknown fields/)
  await rejectsMutation((r) => { r.analysis.target_accepted = true }, /target_accepted/)
  await rejectsMutation((r) => { r.configuration_sha256 = '../arbitrary' }, /hash/)
  await rejectsMutation((r) => { r.analysis.average_fps = -1 }, /nonnegative/)
  await rejectsMutation((r) => { r.analysis.average_fps *= 10 }, /inconsistent/)
  await rejectsMutation((r) => { r.worker.source_commit = '9'.repeat(40) }, /mismatch/)
  await rejectsMutation((r) => { r.worker.executable_sha256 = '9'.repeat(64) }, /mismatch/)
  await rejectsMutation((r) => { r.analysis.screening_checks.at_least_ten_minutes = true }, /screening/)
  await rejectsMutation((r) => { r.worker.steps[0].exit_code = 1 }, /passed worker/)
  await rejectsMutation((r) => { r.analysis.telemetry_sample_counts.dedicated_gpu_bytes = 0 }, /peak\/count/)
})
test('exporter refuses mismatched worker source and artifact bytes', () => scratch(async (root) => {
  const a = args(root); a.executable = join(root, 'synthetic-artifact.txt'); await writeFile(a.executable, 'Synthetic fixture, not executable')
  await assert.rejects(exportResults(a), /Executable does not match/)
  delete a.executable
  const w = JSON.parse(await readFile(a.worker, 'utf8')); w.source_commit = '9'.repeat(40)
  a.worker = join(root, 'wrong-worker.json'); await writeFile(a.worker, JSON.stringify(w))
  await assert.rejects(exportResults(a), /Worker source/)
}))
test('failed worker test outcomes remain failed', () => scratch(async (root) => {
  const a = args(root), w = JSON.parse(await readFile(a.worker, 'utf8'))
  w.status = 'failed'; w.steps[0].exit_code = 1; w.steps[0].stop_reason = 'system_memory_pressure'
  a.worker = join(root, 'failed.json'); await writeFile(a.worker, JSON.stringify(w)); await exportResults(a)
  const [r] = parseBenchmarks(await readFile(a.out, 'utf8'), project)
  assert.equal(r.worker.status, 'failed'); assert.equal(r.worker.steps[0].exit_code, 1)
}))
test('malformed JSON errors never echo input excerpts', () => scratch(async (root) => {
  const a = args(root); a.analysis = join(root, 'malformed.json')
  await writeFile(a.analysis, 'SYNTHETIC_SECRET_MARKER')
  await assert.rejects(exportResults(a), { message: 'Invalid metadata JSON' })
  assert.throws(() => parseBenchmarks('SYNTHETIC_SECRET_MARKER', project), { message: 'Invalid benchmark JSON' })
}))
test('canonical worker configuration hash ignores object key order', () => {
  assert.equal(canonicalJSON({ b: { x: 2, a: 1 }, a: 3 }), canonicalJSON({ a: 3, b: { a: 1, x: 2 } }))
})
test('fixture matches the existing canonical analyzer independently', { skip: !process.env.GTA6_ANALYZER }, async () => {
  const actual = await exec('python3', [process.env.GTA6_ANALYZER, fileURLToPath(new URL('./fixtures/frames.synthetic.csv', import.meta.url)), '--telemetry', fileURLToPath(new URL('./fixtures/telemetry.synthetic.csv', import.meta.url)), '--kind', 'synthetic', '--source-commit', '1'.repeat(40), '--scenario', 'Synthetic pipeline fixture; not gameplay'], { encoding: 'utf8' })
  assert.deepEqual(JSON.parse(actual.stdout), JSON.parse(await readFile(fixture('analysis'), 'utf8')))
})
