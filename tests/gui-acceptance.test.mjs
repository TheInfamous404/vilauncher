import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { guiFixtures, writeGuiFixtures, PROJECT, sha256 } from '../scripts/gui-acceptance/fixtures.mjs'
import { exportResults } from '../scripts/export-lab-results.mts'
import { parseBenchmarks, appendBenchmarks, MAX_IMPORT_BYTES } from '../src/lib/benchmarks.ts'

const scratch = async (fn) => {
  const root = await mkdtemp(join(tmpdir(), 'vilauncher-gui-fixture-'))
  try { await fn(root) } finally { await rm(root, { recursive: true, force: true }) }
}
const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}.synthetic.json`, import.meta.url))

test('recovered GUI fixture matches the canonical exporter with only the project ID changed', () => scratch(async (root) => {
  const metadata = JSON.parse(await readFile(fixture('metadata'), 'utf8'))
  metadata.project_repo = PROJECT
  const metadataPath = join(root, 'metadata.json'); await writeFile(metadataPath, JSON.stringify(metadata))
  const out = join(root, 'result.json')
  await exportResults({ analysis: fixture('analysis'), metadata: metadataPath, configuration: fixture('configuration'), worker: fixture('worker'), out })
  const files = await guiFixtures()
  assert.deepEqual(JSON.parse(files['benchmark-import.synthetic.json']), JSON.parse(await readFile(out, 'utf8')))
  const [run] = parseBenchmarks(files['benchmark-import.synthetic.json'].toString(), PROJECT)
  assert.equal(run.analysis.evidence_kind, 'synthetic')
  assert.equal(run.analysis.target_accepted, false)
  assert.equal(run.analysis.average_fps.toFixed(3), '21.622')
}))

test('exact files shipped to the Windows picker fail safely and leave the imported session intact', async () => {
  const files = await guiFixtures()
  const original = parseBenchmarks(files['benchmark-import.synthetic.json'].toString(), PROJECT)
  const session = appendBenchmarks([], original)
  assert.throws(() => appendBenchmarks(session, original), /already imported/)
  const patterns = { 'wrong-project.json': /selected project ID/, 'unknown-field.json': /unknown fields/,
    'false-acceptance.json': /target_accepted/, 'malformed.json': /^Invalid benchmark JSON$/, 'oversized.json': /1 MiB/ }
  for (const [name, pattern] of Object.entries(patterns)) {
    assert.throws(() => appendBenchmarks(session, parseBenchmarks(files[name].toString(), PROJECT)), { message: pattern }, name)
    assert.deepEqual(session, original)
  }
  assert.equal(files['oversized.json'].byteLength, MAX_IMPORT_BYTES + 1)
  const mixed = JSON.parse(files['benchmark-import.synthetic.json'])
  mixed.runs.push({ ...mixed.runs[0], run_id: 'different', project_repo: 'local://wrong-project' })
  assert.throws(() => appendBenchmarks(session, parseBenchmarks(JSON.stringify(mixed), PROJECT)), /selected project ID/)
  assert.equal(session.length, 1)
})

test('GUI positive cases preserve inert text, unknown telemetry and failed worker outcomes', async () => {
  const files = await guiFixtures()
  const [text] = parseBenchmarks(files['inert-text.json'].toString(), PROJECT)
  assert.match(text.analysis.scenario, /^<img /) // React rendering is checked separately in the browser suite.
  const [unknown] = parseBenchmarks(files['unknown-telemetry-failed-worker.json'].toString(), PROJECT)
  assert.equal(unknown.analysis.peak_dedicated_gpu_bytes, null)
  assert.equal(unknown.worker.status, 'failed')
  assert.equal(unknown.worker.steps[0].exit_code, 1)
  assert.equal(unknown.analysis.target_accepted, false)
})

test('fixture generation refuses overwrite and hashes the exact picker file bytes', () => scratch(async (root) => {
  const directory = join(root, 'fixtures'), hashes = await writeGuiFixtures(directory)
  assert.equal(Object.keys(hashes).length, 8)
  for (const [name, hash] of Object.entries(hashes)) assert.equal(sha256(await readFile(join(directory, name))), hash)
  await assert.rejects(writeGuiFixtures(directory), { code: 'EEXIST' })
}))
