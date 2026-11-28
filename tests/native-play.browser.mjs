// UI-only regression: no backend, runtime or game is launched.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const { chromium, expect } = await import(process.env.PLAYWRIGHT_PACKAGE ? pathToFileURL(join(process.env.PLAYWRIGHT_PACKAGE, 'index.mjs')).href : '@playwright/test')
const baseURL = process.env.BENCHMARK_BASE_URL ?? 'http://127.0.0.1:4173'
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await page.route('**/*', (route) => new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort())
try {
  await page.goto(`${baseURL}/?state=ready&select=fxceless/victory-fork`)
  await page.getByRole('tab', { name: 'Launch options', exact: true }).click()
  const toggle = page.getByRole('switch', { name: 'Use native F1 Play', exact: true })
  await expect(toggle).not.toBeChecked()
  await expect(page.getByText('Added to victory run. Arguments for the game itself go after --.', { exact: true })).toBeVisible()
  await toggle.click()
  await expect(toggle).toBeChecked()
  await expect(page.getByRole('textbox', { name: 'Launch arguments', exact: true })).toHaveAttribute('placeholder', '--series-s --dlss off --fps 30')
  await expect(page.getByText(/Unsupported arguments stop launch/)).toBeVisible()
  await page.getByRole('button', { name: /^Belobug/ }).click()
  await expect(toggle).not.toBeChecked()
  await page.getByRole('button', { name: /^hyphennn/ }).click()
  await expect(toggle).toBeChecked()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(toggle).toBeChecked()
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await expect(page.getByRole('textbox', { name: 'Launch arguments', exact: true })).toHaveAttribute('placeholder', '--strict -- -windowed')
  assert.deepEqual(errors, [])
  console.log('PASS: native Play defaults off, opt-in is per project, survives navigation and can be disabled; UI mock only, no runtime execution.')
} finally {
  await browser.close()
}
