import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const p = await browser.newPage({ offline: true, viewport: { width: 1280, height: 800 } })
p.setDefaultTimeout(5000)
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (e) => {
  if (e.type() === 'error') errors.push(e.text())
})
const pick = () => p.locator('.law-name').click()
const click = (name) => p.getByRole('button', { name, exact: true }).click()
try {
  await p.goto(pathToFileURL('Statisticaz.html').href)
  await click('Distributions')
  await pick()
  const names = await p
    .locator('.family-list button')
    .evaluateAll((nodes) => nodes.map((b) => b.querySelector('span').firstChild.textContent))
  assert.equal(names.length, 24)
  for (const name of names) {
    const q = p.getByPlaceholder('Search distributions')
    await q.fill(name)
    await q.press('Enter')
    await p.locator('.law-name').waitFor()
    assert.equal(await p.locator('.law-name span').textContent(), name)
    await click('Find bounds')
    await click('Apply bounds')
    await click('Cumulative')
    await click('Survival')
    const result = await p.locator('.result-num b').textContent()
    assert(Number(result) >= 0 && Number(result) <= 1, name + ' probability')
    const svg = await p.locator('[data-export]').innerHTML()
    assert(!/NaN|Infinity|undefined/.test(svg), name + ' plot')
    await p.locator('.switches button').first().click()
    await pick()
  }
  assert.deepEqual(errors, [])
  console.log(
    'PASS 24 distributions • search by name, apply quantiles, probability, CDF, survival, return to density or mass',
  )
} finally {
  await browser.close()
}
