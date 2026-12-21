import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const p = await browser.newPage({ offline: true })
p.setDefaultTimeout(5000)
const errors = []
p.on('pageerror', (err) => errors.push(err.message))
try {
  const files = process.argv.slice(2)
  assert(files.length, 'Pass one or more v1 model paths.')
  for (const file of files) {
    const v = JSON.parse(await readFile(file, 'utf8'))
    await p.goto(pathToFileURL('Statisticaz.html').href)
    await p.locator('input[type=file]').first().setInputFiles(file)
    await p.getByText(v.title, { exact: true }).waitFor()
    await p.locator('.result-num').waitFor()
    assert.equal(await p.locator('.definition').count(), v.nodes.length)
    await p.getByRole('button', { name: 'Calculation settings' }).click()
    assert.equal(await p.getByRole('textbox', { name: 'Seed', exact: true }).inputValue(), String(v.seed))
    console.log('PASS model with', v.nodes.length, 'variables')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
