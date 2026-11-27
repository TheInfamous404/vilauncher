// Reuses the interrupted session's fixture and the product's canonical validator.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { parseBenchmarks, appendBenchmarks, MAX_IMPORT_BYTES } from '../../src/lib/benchmarks.ts'

export const PROJECT = 'local://gta6-benchmark-validation'
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
export async function guiFixtures() {
  const original = await readFile(new URL('./benchmark-import.synthetic.json', import.meta.url))
  const bundle = JSON.parse(original)
  const valid = parseBenchmarks(original.toString('utf8'), PROJECT)
  if (valid.length !== 1 || valid[0].analysis.evidence_kind !== 'synthetic' || valid[0].analysis.target_accepted !== false) throw new Error('Expected one synthetic run')
  const files = { 'benchmark-import.synthetic.json': original }
  const mutate = (name, fn, error) => {
    const copy = structuredClone(bundle); fn(copy.runs[0])
    const bytes = Buffer.from(JSON.stringify(copy, null, 2) + '\n')
    try { parseBenchmarks(bytes.toString('utf8'), PROJECT) } catch (e) {
      if (!error?.test(e.message)) throw e
      files[name] = bytes; return
    }
    if (error) throw new Error(`Negative case unexpectedly accepted: ${name}`)
    files[name] = bytes
  }
  mutate('wrong-project.json', (r) => { r.project_repo = 'local://wrong-project' }, /selected project ID/)
  mutate('unknown-field.json', (r) => { r.command = 'SYNTHETIC: never execute' }, /unknown fields/)
  mutate('false-acceptance.json', (r) => { r.analysis.target_accepted = true }, /target_accepted/)
  mutate('inert-text.json', (r) => { r.run_id = 'synthetic-inert-text'; r.analysis.scenario = '<img src=x onerror="window.__benchmarkExecuted=true">' })
  mutate('unknown-telemetry-failed-worker.json', (r) => {
    r.run_id = 'synthetic-unknown-failed'
    r.analysis.peak_dedicated_gpu_bytes = null
    r.analysis.telemetry_sample_counts.dedicated_gpu_bytes = 0
    r.analysis.screening_checks.dedicated_memory_within_10gib = null
    r.worker.status = 'failed'; r.worker.steps[0].exit_code = 1
  })
  files['malformed.json'] = Buffer.from('SYNTHETIC_PRIVATE_MARKER invalid JSON\n')
  files['oversized.json'] = Buffer.alloc(MAX_IMPORT_BYTES + 1, 32)
  for (const [name, expected] of [['malformed.json', 'Invalid benchmark JSON'], ['oversized.json', 'Import exceeds 1 MiB']]) {
    try { parseBenchmarks(files[name].toString('utf8'), PROJECT); throw new Error('Unexpected acceptance') }
    catch (e) { if (e.message !== expected) throw e }
  }
  try { appendBenchmarks(valid, valid); throw new Error('Duplicate accepted') }
  catch (e) { if (!/already imported/.test(e.message)) throw e }
  return files
}

export async function writeGuiFixtures(directory) {
  const files = await guiFixtures()
  await mkdir(directory, { recursive: false })
  for (const [name, bytes] of Object.entries(files)) await writeFile(join(directory, name), bytes, { flag: 'wx' })
  return Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, sha256(bytes)]))
}
