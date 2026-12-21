import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
p.on('pageerror', (err) => console.error('PAGE', err))
p.on('console', (e) => {
  if (e.type() === 'error' || e.type() === 'warning') console.error(e.text().slice(0, 200))
})
p.setDefaultTimeout(5000)
const snap = async (name) => {
  await p.evaluate(() => document.fonts.ready)
  await p.waitForTimeout(250)
  await p.screenshot({ path: 'artifacts/' + name + '.png' })
}
await p.goto(process.env.APP_URL ?? pathToFileURL('Statisticaz.html').href)
await p.locator('.result-num').waitFor()
await snap('desktop')
console.log((await p.locator('body').innerText()).slice(0, 800))
for (const [width, height] of [
  [1280, 720],
  [1024, 768],
  [820, 740],
  [390, 844],
  [360, 740],
]) {
  await p.setViewportSize({ width, height })
  await snap('w' + width)
}
await p.setViewportSize({ width: 1366, height: 840 })
for (const [name, label] of [
  ['graph', 'Graphing'],
  ['data', 'Data & tests'],
  ['dist', 'Distributions'],
]) {
  await p.getByRole('navigation').getByText(label).click()
  await snap(name)
}
await browser.close()
