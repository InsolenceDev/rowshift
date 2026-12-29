import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { AxeBuilder } from '@axe-core/playwright'
import Papa from 'papaparse'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

async function checkLayout(page) {
  for (const width of [1360, 1010, 820, 741, 700, 540, 415, 390, 360, 320]) {
    await page.setViewportSize({ width, height: width > 740 ? 925 : 840 })
    const overflow = await page.evaluate(() => {
      const selectors = 'html, button, .slots, .toolbar, .review, .match, .settings, .actions, .search, .tools, .heading, h1'
      return [...document.querySelectorAll(selectors)]
        .filter(el => el.scrollWidth > el.clientWidth + 1)
        .map(el => el.id || el.className || el.nodeName)
    })
    assert.deepEqual(overflow, [], 'Horizontal overflow at ' + width + 'px')
    if (width === 390 && process.argv.includes('--mobile-preview')) {
      await page.screenshot({ path: 'docs/mobile.png', fullPage: true })
    }
    if (width === 1360 || width === 390) {
      const { violations } = await new AxeBuilder({ page }).analyze()
      assert.deepEqual(violations.map(v => [v.id, v.nodes.map(n => n.target)]), [])
    }
  }
}

async function checkComparison(page) {
  const click = selector => page.locator(selector).first().click()
  const waitForText = (selector, hasText) => page.locator(selector).filter({ hasText }).waitFor()
  async function load(side, contents) {
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), click('#' + side)])
    await picker.setFiles({ name: side + '.csv', mimeType: 'text/csv', buffer: Buffer.from(contents) })
  }
  async function download(format) {
    await click('#export')
    const [file] = await Promise.all([page.waitForEvent('download'), click('#' + format)])
    assert.equal(file.suggestedFilename(), 'rowshift.' + format)
    return readFile(await file.path(), 'utf8')
  }
  async function csvRows() {
    const { data, errors } = Papa.parse(await download('csv'), { header: true })
    assert.deepEqual(errors, [])
    return data
  }

  await click('tbody tr button')
  await waitForText('#detail', 'TR-1041')
  await waitForText('#fields', '$48.00')
  await waitForText('#fields', '$42.00')
  await page.keyboard.press('Escape')
  await click('[data-kind=added]')
  await waitForText('#range', 'of 3 rows')
  await page.fill('#query', 'Trek')
  await waitForText('#range', 'of 1 row')
  const added = await csvRows()
  assert.equal(added.length, 5)
  assert(added.every(row => row.Key === 'TR-1042' && row.Change === 'added'))
  assert.equal(added.find(row => row.Column === 'Product').After, 'Trek daypack')
  const report = JSON.parse(await download('json'))
  assert.deepEqual([report.added.length, report.removed.length, report.changed.length, report.unchanged], [3, 2, 6, 30])
  await click('#swap')
  await waitForText('[data-kind=added] span', '2')
  await click('#reset')
  await waitForText('#message', 'shared ID')

  await load('before', 'id,value,old\r\n01,red,a\n02,blue,b\r\n')
  await load('after', 'id,value,new\n02,blue,b\n01,orange,c\n')
  await waitForText('#title', '1 change')
  await waitForText('#schema', 'Removed columns')
  await waitForText('#schema', 'Added columns')
  await waitForText('tbody', 'orange')
  await page.selectOption('#key', 'value')
  await waitForText('#title', '2 changes')
  await click('#swap')
  await page.locator('#results').waitFor()
  assert.equal(await page.inputValue('#key'), 'value')
  await click('#swap')
  await page.locator('#results').waitFor()
  await load('before', 'id,value\n1,A\n1,A')
  await waitForText('#message', 'duplicate')
  await load('before', 'x,y\n1,b')
  await waitForText('#message', 'No shared')

  const rows = Array.from({ length: 112 }, (_, i) => i + ',old').join('\n')
  await load('before', 'id,value\n' + rows)
  await load('after', 'id,value\n' + rows.replaceAll('old', 'new'))
  await waitForText('#range', '1–50 of 112 rows')
  await click('#next')
  await waitForText('#range', '51–100')
  await click('#next')
  await waitForText('#range', '101–112')
  // The export must include matches from all pages, even on the short final page.
  const exported = await csvRows()
  assert.deepEqual(exported.map(row => row.Key), Array.from({ length: 112 }, (_, i) => String(i)))
  await click('#prev')
  await waitForText('#range', '51–100')
  // Attempt to page synchronously while the new search is still debounced.
  await page.locator('#query').evaluate(input => {
    input.value = '111'
    input.dispatchEvent(new Event('input'))
    document.querySelector('#next').click()
  })
  await waitForText('#range', '1–1 of 1 row')
  await page.fill('#query', 'unmatched')
  await waitForText('#empty', 'No matches')
  await click('#restore')
  await waitForText('#title', '11 changes')
  await click('#explain')
  await waitForText('#help', 'Match records')
  await page.keyboard.press('Escape')
}

const server = process.env.BASE_URL ? null : await preview({
  base: '/rowshift/', preview: { host: '127.0.0.1', port: 0 },
})
let browser
try {
  const url = process.env.BASE_URL || server.resolvedUrls.local[0]
  const origin = new URL(url).origin
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chrome'),
  })
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => {
    if (response.status() >= 400) errors.push([response.status(), response.url()])
  })
  context.on('request', request => {
    const target = new URL(request.url())
    if (/^https?:$/.test(target.protocol) && target.origin !== origin) errors.push(target.href)
  })
  await page.goto(url, { timeout: 60000 })
  await page.locator('tbody tr').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.locator('#title').innerText(), '11 changes')
  await checkLayout(page)
  await checkComparison(page)
  assert.deepEqual(errors, [])
  console.log('Rowshift passed layout, accessibility, comparison, pagination and download checks.')
} finally {
  await browser?.close()
  await server?.close()
}
