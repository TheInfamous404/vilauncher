// Optional browser acceptance. Use an existing Vite server and external Playwright
// test tooling; adds no runtime dependency to VILauncher.
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { exportResults } from '../scripts/export-lab-results.mts'
import { guiFixtures } from '../scripts/gui-acceptance/fixtures.mjs'

const { chromium, expect } = await import(process.env.PLAYWRIGHT_PACKAGE ? pathToFileURL(join(process.env.PLAYWRIGHT_PACKAGE, 'index.mjs')).href : '@playwright/test')
const scratch = await mkdtemp(join(tmpdir(), 'vilauncher-browser-'))
const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}.synthetic.json`, import.meta.url))
const baseURL = process.env.BENCHMARK_BASE_URL ?? 'http://127.0.0.1:4173'
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
// No community services / external resources can be reached during this test.
await page.route('**/*', (route) => new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort())
const importRawFile = async (buffer, name = 'synthetic-results.json') => {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import benchmark JSON', exact: true }).click()
  await (await chooser).setFiles({ name, mimeType: 'application/json', buffer })
}
const importFile = (bundle) => importRawFile(Buffer.from(JSON.stringify(bundle)))
try {
  const out = join(scratch, 'result.json')
  await exportResults({ analysis: fixture('analysis'), metadata: fixture('metadata'), configuration: fixture('configuration'), worker: fixture('worker'), out })
  const bundle = JSON.parse(await readFile(out, 'utf8'))
  await page.goto(`${baseURL}/?state=ready`)
  await expect(page.getByRole('heading', { name: 'Belobug', exact: true })).toBeVisible()
  await expect(page.getByText('Community-reported FPS', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByText('Updates are off in this development build', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Check now', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Update and restart', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  // Keyboard tab navigation opens the new panel through the existing tablist.
  await page.getByRole('tab', { name: 'Activity', exact: true }).click()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Benchmarks', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('No local results imported for this project.')).toBeVisible()
  // All import / rendering assertions run with the browser fully offline.
  await context.setOffline(true)
  await importFile(bundle)
  await expect(page.getByRole('status').filter({ hasText: 'Imported 1' })).toBeVisible()
  await expect(page.getByText('SYNTHETIC — pipeline test, no gameplay performance claim')).toBeVisible()
  await expect(page.getByText('21.622 fps', { exact: true })).toBeVisible()
  await expect(page.getByText('22 fps', { exact: true })).toBeVisible()
  await expect(page.getByText(/Statistical screening: not passed; target NOT accepted/)).toBeVisible()
  await page.getByText('Provenance, hardware and individual checks', { exact: true }).click()
  await expect(page.getByText('1'.repeat(40), { exact: true }).first()).toBeVisible()
  await expect(page.getByText('5'.repeat(64), { exact: true }).first()).toBeVisible()
  await page.getByText('Worker outcome: build / passed (build/test evidence)', { exact: true }).click()
  await expect(page.getByText(/peak job commit:.*not gameplay RAM\/VRAM/)).toBeVisible()
  await importFile(bundle)
  await expect(page.getByRole('alert')).toContainText('already imported')
  const wrong = structuredClone(bundle); wrong.runs[0].project_repo = 'other/project'
  await importFile(wrong); await expect(page.getByRole('alert')).toContainText('selected project ID')
  const unsafe = structuredClone(bundle); unsafe.runs[0].command = 'not-executed'
  await importFile(unsafe); await expect(page.getByRole('alert')).toContainText('unknown fields')
  const nativeFiles = await guiFixtures()
  await importRawFile(nativeFiles['malformed.json'], 'malformed.json')
  await expect(page.getByRole('alert')).toHaveText('Import refused: Invalid benchmark JSON')
  await importRawFile(nativeFiles['oversized.json'], 'oversized.json')
  await expect(page.getByRole('alert')).toContainText('1 MiB')
  const falseAcceptance = structuredClone(bundle); falseAcceptance.runs[0].analysis.target_accepted = true
  await importFile(falseAcceptance); await expect(page.getByRole('alert')).toContainText('target_accepted')
  await expect(page.getByText('synthetic-pipeline-001', { exact: true })).toHaveCount(1)
  const script = structuredClone(bundle)
  script.runs[0].run_id = 'synthetic-script-text'
  script.runs[0].analysis.scenario = '<img src=x onerror="window.__benchmarkExecuted=true">'
  await importFile(script)
  await expect(page.getByText(script.runs[0].analysis.scenario, { exact: true })).toBeVisible()
  assert.equal(await page.evaluate(() => window.__benchmarkExecuted), undefined)
  const gameplay = structuredClone(bundle), r = gameplay.runs[0]
  r.run_id = 'gameplay-label-fixture'; r.analysis.evidence_kind = 'gameplay'; r.analysis.screening_checks.gameplay = true
  r.analysis.peak_dedicated_gpu_bytes = null; r.analysis.telemetry_sample_counts.dedicated_gpu_bytes = 0; r.analysis.screening_checks.dedicated_memory_within_10gib = null
  r.worker.status = 'failed'; r.worker.steps[0].exit_code = 1
  await importFile(gameplay)
  await expect(page.getByText('Locally measured gameplay — imported, operator-supplied evidence')).toBeVisible()
  await expect(page.getByText(/dedicated GPU: Unmeasured/)).toBeVisible()
  await expect(page.getByText('Worker outcome: build / failed (build/test evidence)')).toBeVisible()
  // Import state survives navigation, but screenshot mode hides private evidence.
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('switch', { name: 'Screenshot mode' }).click()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByText('Hidden in Screenshot mode.', { exact: true })).toBeVisible()
  await expect(page.getByText('synthetic-pipeline-001', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('switch', { name: 'Screenshot mode' }).click()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByText('synthetic-pipeline-001', { exact: true })).toBeVisible()
  await page.setViewportSize({ width: 1024, height: 680 })
  await page.getByRole('tab', { name: 'Overview', exact: true }).click()
  await page.getByRole('tab', { name: 'Benchmarks', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Import benchmark JSON', exact: true })).toBeVisible()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await page.setViewportSize({ width: 1440, height: 1000 })
  if (process.env.BENCHMARK_SCREENSHOT) await page.screenshot({ path: process.env.BENCHMARK_SCREENSHOT, fullPage: false })
  await page.getByRole('button', { name: 'Clear all session results', exact: true }).click()
  await expect(page.getByText('No local results imported for this project.')).toBeVisible()
  // A delayed File.text cannot resurrect evidence after navigating away / clearing.
  await page.evaluate(() => {
    const original = File.prototype.text
    File.prototype.text = async function () {
      await new Promise((resolve) => { window.__releaseBenchmarkRead = resolve })
      const value = await original.call(this)
      window.__benchmarkReadCompleted = true
      return value
    }
  })
  await importFile(bundle)
  await page.waitForFunction(() => typeof window.__releaseBenchmarkRead === 'function')
  await page.getByRole('tab', { name: 'Overview', exact: true }).click()
  await page.getByRole('tab', { name: 'Benchmarks', exact: true }).click()
  await page.evaluate(() => window.__releaseBenchmarkRead())
  await page.waitForFunction(() => window.__benchmarkReadCompleted === true)
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await expect(page.getByText('No local results imported for this project.')).toBeVisible()
  await expect(page.getByText('synthetic-pipeline-001', { exact: true })).toHaveCount(0)
  assert.deepEqual(errors, [])
  console.log('PASS: offline file chooser/import, keyboard tabs, source/hash/worker display, FPS separation, duplicate/project/schema refusal, inert HTML, unknown telemetry, failed outcomes, screenshot privacy and clear.')
} finally {
  await browser.close()
  await rm(scratch, { recursive: true, force: true })
}
