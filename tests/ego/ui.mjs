const task = await (typeof createTaskSpace === 'function' ? createTaskSpace : taskSpace)('UltraForce UI verification')
const page = task.page('p1')
console.log(task.spaceId, page.label)
await page.goto(fixtureUrl)
await page.waitForSelector('[id^=ultraforce-modal]', { state: 'attached', timeout: 5000 })
await page.waitForFunction(() => typeof window.openSearch === 'function')
await page.evaluate(() => window.openSearch())
await page.waitForSelector('[data-ultraforce-input]', { timeout: 5000 })
const assert = (await import('node:assert')).strict
const input = '[data-ultraforce-input]'
const click = (label) => page.click('button[aria-label="' + label + '"]')
await page.fill(input, ':g debug')
await page.waitForSelector('[data-ultraforce-result-item]')
assert.match(await page.snapshot(), /Debug Logs/)
await click('Pin to favorites')
await page.fill(input, '')
await page.keyboard.press('Backspace')
await click('Favorites')
assert.match(await page.snapshot(), /Debug Logs/)
await click('Settings')
await page.click('loc=role:button[name="Dark"]')
await page.waitForSelector('[data-theme=dark]')
await page.click('loc=role:button[name="Local data"]')
assert.match(await page.snapshot(), /PRIVACY AND SECURITY/i)
const retention = '.query-toggle select'
await page.selectOption(retention, '1')
await click('Close settings')
await click('Settings')
await page.click('loc=role:button[name="Local data"]')
const privacy = await page.evaluate(() => {
  const root = document.querySelector('[id^=ultraforce-modal]').shadowRoot
  return [
    root.querySelector('.query-toggle select').value,
    ...Array.from(root.querySelectorAll('.query-toggle input'), (el) => el.checked)
  ]
})
assert.deepEqual(privacy, ['1', false, true, true, true, true])
const consent = '[data-query-consent]'
await page.click(consent)
await page.waitForFunction(
  () => document.querySelector('[id^=ultraforce-modal]').shadowRoot.querySelector('[data-query-consent]')?.checked
)
await page.click(consent)
await page.waitForFunction(
  () =>
    document.querySelector('[id^=ultraforce-modal]').shadowRoot.querySelector('[data-query-consent]')?.checked === false
)
await page.click('loc=role:button[name="Commands"]')
await page.click('.cmd-btn-add')
await page.fill('input[placeholder="e.g. log"]', 'zz')
await page.fill('input[placeholder="e.g. My Logs"]', 'Fixture command')
await page.fill('.command-textarea', 'SELECT Id FROM Account')
await page.click('.cmd-btn-save')
assert.match(await page.snapshot(), /SOQL must contain/)
await page.fill('.command-textarea', 'SELECT Id FROM Account WHERE Name={query}')
await page.click('.cmd-btn-save')
assert.match(await page.snapshot(), /read-only SELECT/)
await page.fill('.command-textarea', "SELECT Id, Name FROM Account WHERE Name LIKE '%{query}%'")
await page.click('.cmd-btn-save')
await page.waitForSelector('.command-row:not(.command-row-builtin)')
assert.match(await page.snapshot(), /Fixture command/)
await page.click('.command-row button[title="Edit"]')
await page.fill('input[placeholder="e.g. My Logs"]', 'Updated command')
await page.click('.cmd-btn-save')
assert.match(await page.snapshot(), /Updated command/)
await page.click('.command-row button[title="Delete"]')
await page.acceptDialog()
await page.waitForSelector('.command-row:not(.command-row-builtin)', { state: 'detached' })
await click('Close settings')
await page.keyboard.press('Escape')
await page.waitForSelector(input, { state: 'hidden' })
console.log(
  'Search, favorites, appearance, privacy and keyboard checks passed. / 搜索、收藏、外观、隐私与键盘验证通过。'
)

await page.goto(fixtureUrl + '#zh')
await page.reload()
await page.waitForFunction(() => typeof window.openSearch === 'function')
await page.evaluate(() => window.openSearch())
await page.waitForSelector(input)
assert.match(await page.snapshot(), /搜索 Salesforce 元数据/)
await click('设置')
await page.click('loc=role:button[name="本地数据"]')
assert.match(await page.snapshot(), /隐私与安全/)
console.log('Chinese UI passed / 中文界面验证通过')
