import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { readFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
await mkdir('artifacts', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({
  viewport: { width: 1376, height: 850 },
  acceptDownloads: true,
  offline: true,
})
const p = await context.newPage()
const errors = []
p.on('pageerror', (err) => errors.push(err.message))
p.on('console', (e) => {
  if (e.type() === 'error') errors.push(e.text().slice(0, 200))
})
p.on('request', (req) => {
  if (/^https?:/.test(req.url())) errors.push('Network request in standalone mode')
})
p.setDefaultTimeout(4500)
const snap = async (name) => {
  await p.evaluate(() => document.fonts.ready)
  await p.waitForTimeout(150)
  await p.screenshot({ path: 'artifacts/' + name + '.png' })
}
const btn = (name) => p.getByRole('button', { name, exact: true })
const click = async (name) => btn(name).click()
const tab = async (name) => p.getByRole('navigation').getByText(name).click()
const input = async (label, txt) => {
  const a = p.getByLabel(label, { exact: true })
  await a.fill(txt)
  await a.press('Enter')
}
const expect = async (txt) => p.getByText(txt, { exact: true }).first().waitFor()
const expectDefaultVariables = async () => {
  await expect('0.797748')
  assert.equal(await p.locator('.var-badge').innerText(), 'X')
  assert.deepEqual(await p.locator('.compare strong').allTextContents(), ['0.565309', '0.554214'])
  for (const name of ['X', 'Y', 'Z']) await btn('Hide ' + name).waitFor()
}
const saveCopy = async (label, name) => {
  await click('Project menu')
  const d = p.waitForEvent('download')
  await click(label)
  const download = await d
  const path = 'artifacts/' + name
  await download.saveAs(path)
  const bytes = await readFile(path)
  assert(bytes.length > 100, 'Expected nonempty download')
  return bytes
}
try {
  await p.goto(pathToFileURL('Statisticaz.html').href)
  await expectDefaultVariables()
  for (const [id, file] of [
    ['project-license', 'LICENSE'],
    ['third-party-licenses', 'dist/ThirdPartyNotices.txt'],
  ]) {
    const text = await p.locator('#' + id).evaluate((t) => t.content.textContent)
    assert.equal(text.trim(), (await readFile(file, 'utf8')).trim())
  }
  await tab('Distributions')
  await expect('0.682689')
  await click('Options for Normal')
  await click('Value calculator')
  await click('Find quantile')
  await expect('1.644853627')
  await click('Close dialog')
  await click('Options for Normal')
  await click('Mean & variance')
  await input('Variance σ²', '4')
  await click('Apply parameters')
  assert.equal(await p.getByLabel('Standard deviation', { exact: true }).inputValue(), '2')
  await click('Undo')
  assert.equal(await p.getByLabel('Standard deviation', { exact: true }).inputValue(), '1')
  await click('Left')
  await expect('0.841345')
  await click('Between')
  await click('Find bounds')
  await click('Apply bounds')
  await expect('0.950000')
  const low = p.getByRole('slider', { name: 'Lower cutoff' })
  const box = await low.boundingBox()
  await p.mouse.move(box.x + box.width / 2, box.y + box.height - 30)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width / 2 + 74, box.y + box.height - 30, { steps: 10 })
  await p.mouse.up()
  assert(Number(await low.getAttribute('aria-valuenow')) > -1.9)
  await input('Mean', '1.25')
  await input('Standard deviation', '0')
  await p.getByRole('alert').waitFor()
  await input('Standard deviation', '1.1')
  await click('Cumulative')
  await snap('cdf')
  await click('Survival')
  await click('Density')
  await click('Add')
  await snap('catalog')
  await p.getByPlaceholder('Search distributions').fill('Student')
  await p.locator('.family-list button').first().click()
  await snap('compare')
  await click('Distribution atlas')
  await snap('atlas')
  await click('Close dialog')
  await click('Options for Student’s t')
  await click('Remove curve')
  await click('Normal')
  await p.getByPlaceholder('Search distributions').fill('Binomial')
  await p.locator('.family-list button').first().click()
  await snap('binomial')
  await click('Options for Binomial')
  await click('Open in Graphing')
  await p.locator('.sg [data-export]').waitFor()
  await click('3D')
  await snap('3d')
  await tab('Distributions')
  await click('Add to Variables')
  await p
    .locator('.definition.current')
    .filter({ hasText: /binomial/i })
    .waitFor()
  await tab('Data & tests')
  await p.locator('.workspace [data-export]').first().waitFor()
  await click('Bootstrap')
  await click('Run bootstrap')
  await p.getByText(/95% percentile interval/).waitFor()
  await snap('bootstrap')
  await click('Inference')
  await snap('inference')
  await click('Bayes')
  await snap('bayes')
  await click('Explore posterior')
  await btn('Beta').waitFor()
  await click('Undo')
  await btn('Explore posterior').waitFor()
  await tab('Graphing')
  await click('2D')
  await click('Calculus')
  await p.getByLabel('Formula in x').fill('x^3 + 4x')
  await click('Calculate')
  await btn('Plot result').waitFor()
  await snap('calculus')
  await click('Close dialog')
  await click('3D')
  await tab('Variables')
  await click('Examples')
  await p.locator('.example-list button').filter({ hasText: 'Dependence and conditioning' }).click()
  await p.locator('.scalar').first().waitFor()
  await snap('shared')
  await tab('Data & tests')
  await click('Regression')
  await snap('regression')
  await click('Project menu')
  await click('Rename')
  await input('Project name', 'Offline test')
  await p.waitForTimeout(550)
  await p.reload()
  await expect('Offline test')
  const project = JSON.parse((await saveCopy('Save a copy as JSON', 'project.json')).toString())
  assert.equal(project.data.rows.length, 30)
  assert.match(project.sim.source, /corr\(X, Y\)/)
  assert.equal(project.dist.list[0].id, 'binomial')
  assert.equal(project.graph.mode, '3d')
  await click('Project menu')
  await click('New project')
  await click('Create project')
  await expectDefaultVariables()
  await click('Project menu')
  await click('Open project')
  await p.locator('dialog').getByText('Offline test', { exact: false }).first().click()
  await expect('Offline test')
  await click('Project menu')
  await p.locator('input[type=file]').first().setInputFiles('artifacts/project.json')
  await p.getByText('Imported as a new project').waitFor()
  await p
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'legacy.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          schema_version: '1.1',
          title: 'Earlier model',
          seed: 42,
          nodes: [
            { id: 'A', family: 'Normal', parameters: { mu: 0, sigma: 2 }, parents: [] },
            { id: 'Y', operation: 'square', parameters: {}, parents: ['A'] },
          ],
        }),
      ),
    })
  await expect('Earlier model')
  await p.locator('.result-num').waitFor()
  await tab('Distributions')
  await p.setViewportSize({ width: 390, height: 844 })
  await click('Add')
  await p.getByPlaceholder('Search distributions').fill('Poisson')
  await p.locator('.family-list button').first().click()
  await btn('Find bounds').scrollIntoViewIfNeeded()
  await click('Find bounds')
  await click('Apply bounds')
  await p.locator('.result').scrollIntoViewIfNeeded()
  await snap('mobile-result')
  for (const tabname of ['Distributions', 'Variables', 'Graphing', 'Data & tests']) {
    await tab(tabname)
    assert(
      await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'Horizontal mobile overflow',
    )
  }
  assert.deepEqual(errors, [])
  console.log(
    'PASS offline Chrome • probability, fitted bounds & drag, atlas, comparison, 3D, variables, bootstrap, inference, model transfers, save, reopen, file and legacy imports, mobile',
  )
} catch (error) {
  console.error(errors)
  await snap('failure')
  console.log((await p.locator('body').innerText()).slice(0, 950))
  throw error
} finally {
  await browser.close()
}
