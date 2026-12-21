import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ offline: true, viewport: { width: 1376, height: 850 } })
const errors = []
page.on('pageerror', (err) => errors.push(err.message))
page.on('console', (e) => {
  if (e.type() === 'error') errors.push(e.text().slice(0, 200))
})
page.on('request', (req) => {
  if (/^https?:/.test(req.url())) errors.push('Unexpected request')
})
page.setDefaultTimeout(7500)
const btn = (name) => page.getByRole('button', { name, exact: true })
const field = (name) => page.getByLabel(name, { exact: true })
const click = async (name) => btn(name).click()
const input = async (name, s) => {
  await field(name).fill(s)
  await field(name).press('Enter')
}
async function ready() {
  await page.locator('.chart-space[aria-busy=false]').waitFor()
  await page.waitForFunction(() => document.querySelector('.result-num b')?.textContent?.match(/[0-9]/))
}
const snap = async (name) => {
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'artifacts/' + name + '.png' })
}
const stats = () => page.locator('.stat-items b').allTextContents()
try {
  await page.goto(pathToFileURL('Statisticaz.html').href)
  await ready()
  assert.equal(await btn('Export').count(), 0)
  assert.equal(await btn('Sample').count(), 0)
  assert.deepEqual((await stats()).slice(0, 2), ['4', '10'])
  await snap('matched')
  const slider = await field('Mean slider').boundingBox()
  await page.mouse.move(slider.x + slider.width * 0.34, slider.y + slider.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(slider.x + slider.width * 0.6, slider.y + slider.height * 0.5, { steps: 18 })
  await page.mouse.up()
  await ready()
  const afterDrag = await field('Mean').inputValue()
  assert(Number(afterDrag) > 5)
  assert.equal((await stats())[0], afterDrag)
  await input('Mean', '4')
  await ready()
  await click('Parameterization')
  await click('Mean & dispersion')
  await snap('native-parameters')
  await input('Dispersion θ', '1')
  await click('Apply to X')
  await ready()
  assert.deepEqual((await stats()).slice(0, 2), ['4', '4'])
  await click('Parameterization')
  await click('Mean & variance')
  await page.getByLabel('Use shared controls m and v').check()
  await click('Apply to X')
  await ready()
  assert.deepEqual((await stats()).slice(0, 2), ['4', '10'])
  await input('Mean', '1')
  await input('Variance', '30')
  await page
    .getByText(/maximum CMP variance is 2/)
    .first()
    .waitFor()
  await ready()
  assert.deepEqual((await stats()).slice(0, 2), ['1', '30'])
  await snap('infeasible')
  await input('Mean', '6.1')
  await input('Variance', '8.6')
  await page
    .getByText(/θ = 1\.43904/)
    .first()
    .waitFor()
  await ready()
  assert.deepEqual((await stats()).slice(0, 2), ['6.1', '8.6'])
  await click('Cumulative')
  await click('Survival')
  await click('Mass')
  await click('Quantile')
  await input('Quantile probability', '0.5')
  await click('Set upper bound')
  await ready()
  await click('Select Y')
  await ready()
  assert.equal(await page.locator('.compare').count(), 0)
  await click('Parameterization')
  await click('Rate & exponent')
  await snap('cmp-parameters')
  await click('Cancel')
  await click('Show X')
  await page.locator('.compare').waitFor()
  await ready()
  assert.equal(await page.locator('.compare').count(), 1)
  await click('Edit all')
  await field('Model editor').fill('t = 2\nX ~ Density(x^t, 0, 1)\nY = X^2\nP(Y <= 0.25)\nE(Y)')
  await ready()
  await page.locator('.code-scalar').filter({ hasText: '0.125' }).waitFor()
  await click('Show rows')
  assert.equal(await page.locator('.scalar').count(), 2)
  await snap('transform')
  await page.getByTitle('Edit definition 1').click()
  await field('Definition 1').fill('t = 3')
  await field('Definition 1').press('Escape')
  await ready()
  await page.locator('.scalar').filter({ hasText: '0.0625' }).waitFor()
  await click('Add definition')
  await page.locator('.template-list button').filter({ hasText: 'Points and weights' }).click()
  await ready()
  await page.locator('.definition.current').filter({ hasText: 'Discrete' }).waitFor()
  await click('Expression')
  await page.locator('.row-input').fill('P(Z = 2)')
  await page.locator('.row-input').press('Escape')
  await ready()
  await page
    .locator('.scalar strong')
    .filter({ hasText: /^= 0\.6$/ })
    .waitFor()
  await click('Examples')
  const examples = await page.locator('.example-list b').allTextContents()
  assert(examples.length >= 14)
  for (const [i, name] of examples.entries()) {
    if (i !== 0) await click('Examples')
    await page.locator('.example-list button').nth(i).click()
    await ready()
    assert.equal(await page.locator('[role=alert]').count(), 0, name)
    assert(!/NaN|Infinity|undefined/.test(await page.locator('.plot > svg').innerHTML()), name)
    if (name === 'Build Gamma Difference from S') {
      assert.equal(await page.locator('.scalar strong').filter({ hasText: '2.825' }).count(), 2)
    }
    if (name === 'Fit a custom density') {
      assert.deepEqual((await stats()).slice(0, 2), ['0.4', '0.04'])
      assert.match(await page.locator('.definition.current small').innerText(), /a = 2 · b = 3/)
    }
    await snap('example-' + i)
  }
  await click('Edit all')
  await field('Model editor').fill('X ~ Discrete([-1, 0.25, 2.5], [2, 1, 1])\nP(X <= 0.25)')
  await page.locator('.code-scalar').filter({ hasText: '0.75' }).waitFor()
  await click('Show rows')
  await click('Left')
  await input('Upper bound', '0.25')
  await page.getByText('0.750000', { exact: true }).waitFor()
  await page.getByRole('slider', { name: 'Upper cutoff' }).press('ArrowRight')
  await page.getByText('1.000000', { exact: true }).waitFor()
  await click('Examples')
  await page.locator('.example-list button').first().click()
  await ready()
  await click('Syntax')
  await click('Close dialog')
  for (const w of [1280, 1024, 820, 390, 360, 320]) {
    await page.setViewportSize({ width: w, height: w > 760 ? 720 : 812 })
    await snap('matched-' + w)
    assert(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= window.innerWidth &&
          document.querySelector('.dist-shell').scrollWidth <= window.innerWidth + 1,
      ),
      'width ' + w,
    )
  }
  assert.deepEqual(errors, [])
  console.log(
    'PASS offline variable workflows • matched moments, impossible CMP, controls, quantile, query, editor, custom transforms, ' +
      examples.length +
      ' examples, discrete jumps, 6 viewport sizes',
  )
} catch (error) {
  console.error(errors)
  await snap('variable-failure')
  console.log((await page.locator('body').innerText()).slice(0, 1300))
  throw error
} finally {
  await browser.close()
}
