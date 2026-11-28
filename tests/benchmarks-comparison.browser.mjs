// Acceptance of the frozen M1 UI with two distinguishable synthetic runtime builds.
// External Playwright + existing local Vite server; no application dependency or native job.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseBenchmarks } from '../src/lib/benchmarks.ts'

const { chromium, expect } = await import(process.env.PLAYWRIGHT_PACKAGE
  ? pathToFileURL(join(process.env.PLAYWRIGHT_PACKAGE, 'index.mjs')).href : '@playwright/test')
const bundle = JSON.parse(await readFile(new URL('../scripts/gui-acceptance/benchmark-import.synthetic.json', import.meta.url), 'utf8'))
const project = 'Belobug/VIctory-Belobug-AMD' // existing browser mock's selected project
const baseline = structuredClone(bundle), candidate = structuredClone(bundle)
baseline.runs[0].project_repo = project; baseline.runs[0].run_id = 'synthetic-comparison-baseline'
const b = candidate.runs[0]
b.project_repo = project; b.run_id = 'synthetic-comparison-candidate'
b.analysis.source_commit = b.worker.source_commit = '6'.repeat(40)
b.build_sha256 = b.worker.executable_sha256 = '7'.repeat(64)
b.worker.run_id = 'synthetic-candidate-build'
// Four invented frame intervals [20, 20, 20, 100] ms. UI test data, not a measurement.
b.analysis.duration_seconds = 0.16; b.analysis.average_fps = 25
b.analysis.frame_time_ms = { mean: 40, p50: 20, p95: 100, p99: 100, max: 100 }
b.analysis.frames_over_100ms = 0; b.analysis.screening_checks.no_frame_over_100ms = true
for (const value of [baseline, candidate]) parseBenchmarks(JSON.stringify(value), project)

const baseURL = process.env.BENCHMARK_BASE_URL ?? 'http://127.0.0.1:4173'
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'en-US' })
const page = await context.newPage()
const errors = []; page.on('pageerror', (e) => errors.push(e.message))
await page.route('**/*', (route) => new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort())
const importFile = async (value) => {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import benchmark JSON', exact: true }).click()
  await (await chooser).setFiles({ name: 'synthetic-comparison.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) })
}
const record = (id) => page.locator('section').filter({ has: page.getByRole('heading', { name: id, exact: true }) })
try {
  await page.goto(`${baseURL}/?state=ready`)
  await page.getByRole('tab', { name: 'Benchmarks', exact: true }).click()
  await context.setOffline(true)
  await importFile(baseline); await importFile(candidate)
  const aCard = record(baseline.runs[0].run_id), bCard = record(b.run_id)
  for (const card of [aCard, bCard]) {
    await expect(card.getByText('SYNTHETIC — pipeline test, no gameplay performance claim', { exact: true })).toBeVisible()
    await card.getByText('Provenance, hardware and individual checks', { exact: true }).click()
    await expect(card.getByText(bundle.runs[0].configuration_sha256, { exact: true })).toBeVisible()
    await expect(card.getByText('synthetic-driver-1', { exact: true })).toBeVisible()
    await expect(card.getByText(/target NOT accepted/)).toBeVisible()
  }
  await expect(aCard.getByText('1'.repeat(40), { exact: true }).first()).toBeVisible()
  await expect(aCard.getByText('5'.repeat(64), { exact: true }).first()).toBeVisible()
  await expect(aCard.getByText('21.622 fps', { exact: true })).toBeVisible()
  await expect(aCard.getByText(/4 frames \/ 0.185 s; mean 46.25 ms; p50 25 ms; p95 110 ms; p99 110 ms; max 110 ms/)).toBeVisible()
  await expect(bCard.getByText('6'.repeat(40), { exact: true }).first()).toBeVisible()
  await expect(bCard.getByText('7'.repeat(64), { exact: true }).first()).toBeVisible()
  await expect(bCard.getByText('25 fps', { exact: true })).toBeVisible()
  await expect(bCard.getByText(/4 frames \/ 0.16 s; mean 40 ms; p50 20 ms; p95 100 ms; p99 100 ms; max 100 ms/)).toBeVisible()
  // Worker/build provenance must remain associated with its own measured-build card.
  await bCard.getByText('Worker outcome: build / passed (build/test evidence)', { exact: true }).click()
  await expect(bCard.getByText('synthetic-candidate-build', { exact: true })).toBeVisible()
  await expect(aCard.getByText('synthetic-candidate-build', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Community-reported FPS', { exact: true })).toBeVisible()
  await expect(page.getByText('22 fps', { exact: true })).toBeVisible()
  // A changed artifact with a reused run ID must never silently replace an earlier result.
  const replacement = structuredClone(candidate); replacement.runs[0].build_sha256 = replacement.runs[0].worker.executable_sha256 = '8'.repeat(64)
  await importFile(replacement)
  await expect(page.getByRole('alert')).toContainText('already imported')
  await expect(bCard.getByText('7'.repeat(64), { exact: true }).first()).toBeVisible()
  await expect(bCard.getByText('8'.repeat(64), { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Clear all session results', exact: true }).click()
  await expect(page.getByText('No local results imported for this project.', { exact: true })).toBeVisible()
  assert.deepEqual(errors, [])
  console.log('PASS: two synthetic build identities retain their FPS/frame-time/configuration/driver/worker provenance offline; duplicate replacement refused; community FPS separate.')
} finally { await browser.close() }
