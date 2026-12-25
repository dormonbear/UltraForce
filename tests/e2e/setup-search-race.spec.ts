import { createHash } from 'node:crypto'
import { chromium, type Route } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test as extensionTest, expect } from './fixtures/extension'
import { SettingsPage } from './pages/settings.page'
import { waitForContentScript } from './helpers/content-script'

const baseUrl = 'https://race.my.salesforce.com'
const prefix = 'uf2_' + createHash('sha256').update('race.my.salesforce.com\nsynthetic-session').digest('hex') + '_'
const recordPath = '/lightning/r/Account/001000000000001AAA/view'
const apiPattern = '**/services/data/**'

// Reuse the extension fixtures with an isolated synthetic org. No org login or
// Salesforce network access is needed; the real built content scripts still run.
const test = extensionTest.extend({
  extensionContext: async ({}, use) => {
    const profile = mkdtempSync(path.join(tmpdir(), 'ultraforce-race-'))
    const extensionPath = path.resolve('build/chrome-mv3-prod')
    const context = await chromium.launchPersistentContext(profile, {
      headless: false,
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
    })
    try {
      await context.addCookies([{ name: 'sid', value: 'synthetic-session', url: baseUrl }])
      await context.route('https://**/*', async (route) => {
        const request = route.request()
        if (request.url().startsWith(`${baseUrl}/lightning/`)) {
          await route.fulfill({ contentType: 'text/html', body: '<html><body>Search race fixture</body></html>' })
        } else if (request.url().includes('/services/data/')) {
          await route.fulfill({ json: { records: [], totalSize: 0, done: true } })
        } else {
          await route.abort()
        }
      })
      await new SettingsPage(context).setCustomCommands({
        race: {
          key: 'race',
          description: 'Race regression',
          soql: "SELECT Id, Name FROM RaceResult__c WHERE Name LIKE '%{query}%'",
          useToolingApi: false,
          isBuiltin: false,
          nameField: 'Name'
        }
      })
      await use(context)
    } finally {
      await context.close()
      rmSync(profile, { recursive: true, force: true })
    }
  },
  extensionPage: async ({ extensionContext }, use) => {
    const page = await extensionContext.newPage()
    await page.goto(`${baseUrl}/lightning/page/home`)
    await expect(page.locator('[id^="ultraforce-modal"]')).toBeAttached()
    await waitForContentScript(extensionContext, page)
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+b' : 'Control+b')
    await expect(page.locator('[data-ultraforce-input]')).toBeVisible()
    await use(page)
  }
})

function gate() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

async function respondWithResult(route: Route) {
  await route.fulfill({
    json: { records: [{ Id: 'a00000000000001AAA', Name: 'Newest race result' }], totalSize: 1, done: true }
  })
}

test('newer Setup search survives an older custom response', async ({ extensionPage: page }) => {
  const entered = gate()
  const response = gate()
  await page.context().route(apiPattern, async (route) => {
    if (!decodeURIComponent(route.request().url()).includes('RaceResult__c')) return route.fallback()
    entered.release()
    await response.promise
    await respondWithResult(route)
  })
  try {
    const input = page.locator('[data-ultraforce-input]')
    const cancelled = page
      .context()
      .waitForEvent('requestfailed', (request) => decodeURIComponent(request.url()).includes('RaceResult__c'))
    await input.fill(':race old')
    await entered.promise
    await input.fill('')
    await input.press('Backspace')
    await input.fill(':g debug')
    const names = page.locator('[data-ultraforce-result-item] .result-name')
    await expect(names).toHaveText(['Debug Logs'])

    response.release()
    expect((await cancelled).failure()?.errorText).toContain('ABORTED')
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    )
    await expect(names).toHaveText(['Debug Logs'])
    await expect(input).toHaveValue('debug')
  } finally {
    response.release()
  }
})

test('newer custom search survives an older Setup layout response', async ({ extensionPage: page }) => {
  const entered = gate()
  const response = gate()
  await page.context().route(apiPattern, async (route) => {
    if (route.request().url().includes('/sobjects/Account/')) {
      entered.release()
      await response.promise
      await route.fulfill({ json: {} })
    } else if (decodeURIComponent(route.request().url()).includes('RaceResult__c')) {
      await respondWithResult(route)
    } else {
      await route.fallback()
    }
  })
  try {
    // Change only the local URL so Setup resolves a layout without navigating or
    // triggering the modal's separate record-context initialization request.
    await page.evaluate((pathname) => history.pushState({}, '', pathname), recordPath)
    const input = page.locator('[data-ultraforce-input]')
    const cancelled = page
      .context()
      .waitForEvent('requestfailed', (request) => request.url().includes('/sobjects/Account/'))
    await input.fill(':g debug')
    await entered.promise
    await input.fill('')
    await input.press('Backspace')
    await input.fill(':race new')
    const names = page.locator('[data-ultraforce-result-item] .result-name')
    await expect(names).toHaveText(['Newest race result'])

    response.release()
    expect((await cancelled).failure()?.errorText).toContain('ABORTED')
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    )
    await expect(names).toHaveText(['Newest race result'])
    await expect(input).toHaveValue('new')
  } finally {
    response.release()
  }
})

test('mixed field and group searches use two bounded queries / 混合搜索字段与组时限制两次实时查询', async ({
  extensionPage: page
}) => {
  const requests: string[] = []
  await page.context().route(apiPattern, async (route) => {
    const query = new URL(route.request().url()).searchParams.get('q') || ''
    if (!query.includes('FROM Group') || query.endsWith('LIMIT 1')) return route.fallback()
    requests.push(query)
    const Name = query.includes("'Queue'") ? 'Account.Name Queue' : 'Account.Name Group'
    await route.fulfill({ json: { done: true, records: [{ Id: Name, Name, DeveloperName: 'AccountName' }] } })
  })
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const groups = page.getByText('Queues & Public Groups', { exact: true }).first()
  await groups.click()
  await expect(
    page.locator('.type-option').filter({ hasText: 'Queues & Public Groups' }).locator('input')
  ).toBeChecked()
  await page.getByRole('button', { name: 'Close settings' }).click()
  await page.locator('[data-ultraforce-input]').fill('Account.Name')
  await expect(page.locator('[data-ultraforce-result-item] .result-name')).toHaveText([
    'Account.Name Queue',
    'Account.Name Group'
  ])
  expect(requests).toHaveLength(2)
  for (const query of requests) expect(query).toMatch(/LIKE '%Account\.Name%'.* LIMIT 50$/)
})

test('refreshes stale search results in the same tab / 在同一标签页刷新过期搜索结果', async ({
  extensionPage: page,
  extensionContext
}) => {
  const worker = extensionContext.serviceWorkers()[0]
  const key = prefix + 'metadata_race.my.salesforce.com_Profile'
  await worker.evaluate(async (key) => {
    await chrome.storage.local.set({
      [key]: {
        version: '1.2',
        timestamp: Date.now() - 3 * 3600000,
        orgId: 'race.my.salesforce.com',
        metadataType: 'Profile',
        data: [{ Id: '00e000000000001AAA', Name: 'Review Old' }]
      }
    })
  }, key)
  let count = 0
  await page.context().route(apiPattern, async (route) => {
    const query = new URL(route.request().url()).searchParams.get('q') || ''
    if (!query.includes('FROM Profile ORDER BY')) return route.fallback()
    count++
    return route.fulfill({ json: { done: true, records: [{ Id: '00e000000000001AAA', Name: 'Review New' }] } })
  })
  const input = page.locator('[data-ultraforce-input]')
  const names = page.locator('[data-ultraforce-result-item] .result-name')
  await input.fill(':p Review')
  await expect(names).toHaveText(['Review Old'])
  await expect
    .poll(() =>
      worker.evaluate(async (key) => {
        const item = (await chrome.storage.local.get(key))[key] as { data: { Name: string }[] }
        return item?.data[0]?.Name
      }, key)
    )
    .toBe('Review New')
  await input.fill('Review New')
  await expect(names).toHaveText(['Review New'])
  expect(count).toBe(1)
})

test('blocks stale selection during a pending search / 等待搜索时禁止选择旧结果', async ({ extensionPage: page }) => {
  const response = gate()
  await page.context().route(apiPattern, async (route) => {
    const query = new URL(route.request().url()).searchParams.get('q') || ''
    if (!query.includes('RaceResult__c')) return route.fallback()
    if (query.includes('Second')) await response.promise
    await respondWithResult(route)
  })
  const input = page.locator('[data-ultraforce-input]')
  const items = page.locator('[data-ultraforce-result-item]')
  try {
    await input.fill(':race First')
    await expect(items).toHaveCount(1)
    const started = page.context().waitForEvent('request', (r) => r.url().includes('Second'))
    const cancelled = page.context().waitForEvent('requestfailed', (r) => r.url().includes('Second'))
    await input.fill('Second')
    await expect(items).toHaveCount(0)
    await expect(page.locator('.loading-container')).toContainText('Searching...')
    await input.press('Enter')
    await started
    await expect(input).toHaveValue('Second')
    await input.fill('')
    expect((await cancelled).failure()?.errorText).toContain('ABORTED')
    await expect(page.locator('.loading-container')).toHaveCount(0)
  } finally {
    response.release()
  }
})

test('uses the newer index from another tab / 使用另一标签页更新的索引', async ({
  extensionPage: page,
  extensionContext
}) => {
  const response = gate()
  const entered = gate()
  const other = await extensionContext.newPage()
  let firstRequest = true
  await extensionContext.route(apiPattern, async (route) => {
    const query = new URL(route.request().url()).searchParams.get('q') || ''
    if (!query.includes('FROM Profile ORDER BY')) return route.fallback()
    const first = firstRequest
    firstRequest = false
    if (first) {
      entered.release()
      await response.promise
    }
    const Name = first ? 'Review Old' : 'Review New'
    await route.fulfill({ json: { done: true, records: [{ Id: '00e000000000001AAA', Name }] } })
  })
  try {
    await page.locator('[data-ultraforce-input]').fill(':p Review')
    await entered.promise
    await other.goto(baseUrl + '/lightning/page/home')
    await waitForContentScript(extensionContext, other)
    await other.keyboard.press(process.platform === 'darwin' ? 'Meta+b' : 'Control+b')
    await other.locator('[data-ultraforce-input]').fill(':p Review')
    const names = '[data-ultraforce-result-item] .result-name'
    await expect(other.locator(names)).toHaveText(['Review New'])
    response.release()
    await page.bringToFront()
    await expect(page.locator(names)).toHaveText(['Review New'])
  } finally {
    response.release()
    await other.close()
  }
})

test('keeps oversized profiles searchable / 超出缓存预算时仍可搜索简档', async ({ extensionPage: page }) => {
  let count = 0
  await page.context().route(apiPattern, async (route) => {
    const query = new URL(route.request().url()).searchParams.get('q') || ''
    if (!query.includes('FROM Profile ORDER BY')) return route.fallback()
    count++
    await route.fulfill({
      json: {
        done: true,
        records: [{ Id: '00e000000000001AAA', Name: 'Review Large', Description: 'x'.repeat(5500000) }]
      }
    })
  })
  const input = page.locator('[data-ultraforce-input]')
  const names = page.locator('[data-ultraforce-result-item] .result-name')
  await input.fill(':p Review')
  await expect(names).toHaveText(['Review Large'])
  await input.fill('Review Large')
  await expect(names).toHaveText(['Review Large'])
  expect(count).toBe(1)
})

test('ranks initials and navigates virtual matches / 简称搜索与虚拟列表导航', async ({ extensionPage: page }) => {
  const records = Array.from({ length: 600 }, (_, i) => ({
    Id: 'p' + i,
    Name: 'Review Team ' + String(i).padStart(3, '0')
  }))
  await page.context().route(apiPattern, async (route) => {
    const query = new URL(route.request().url()).searchParams.get('q') || ''
    if (!query.includes('FROM Profile ORDER BY')) return route.fallback()
    await route.fulfill({ json: { done: true, records } })
  })
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page
    .locator('select')
    .filter({ has: page.locator('option[value="500"]') })
    .selectOption('500')
  await page.getByRole('button', { name: 'Close settings' }).click()
  const input = page.locator('[data-ultraforce-input]')
  await input.fill(':p RT')
  const list = page.locator('[data-ultraforce-results]')
  await expect(list.locator('.group-count')).toHaveText('500')
  await input.fill('review')
  await expect(list.locator('.result-name mark').first()).toHaveText('Review')
  const options = list.getByRole('option')
  expect(await options.count()).toBeLessThan(40)
  for (let i = 0; i < 26; i++) await input.press('ArrowDown')
  await expect(input).toHaveAttribute('aria-activedescendant', 'ultraforce-option-26')
  await expect(list.locator('#ultraforce-option-26')).toBeInViewport()
  await list.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await expect(list.locator('#ultraforce-option-499')).toBeInViewport()
  await expect(list.locator('#ultraforce-option-26')).toHaveAttribute('aria-selected', 'true')
  await input.press('ArrowUp')
  await expect(list.locator('#ultraforce-option-25')).toBeInViewport()
})

test('reuses hot field indexes and reloads evicted objects / 保留常用字段索引并重新加载被淘汰的对象', async ({
  extensionPage: page
}) => {
  const requests: string[] = []
  await page.context().route(apiPattern, async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q') || ''
    const object = q.match(/FROM FieldDefinition WHERE EntityDefinition.QualifiedApiName = '(Object\d+)'/)?.[1]
    if (!object) return route.fallback()
    requests.push(object)
    await route.fulfill({
      json: {
        done: true,
        records: [{ Id: object, QualifiedApiName: 'Name', Label: object + ' Name', DataType: 'Text' }]
      }
    })
  })
  const input = page.locator('[data-ultraforce-input]')
  const names = page.locator('[data-ultraforce-result-item] .result-name')
  async function search(i: number) {
    const object = 'Object' + i
    await input.fill(object + '.Name')
    await expect(names).toHaveText([object + ' Name'])
  }
  for (let i = 0; i < 32; i++) await search(i)
  await search(0)
  await search(32)
  await search(0)
  await search(1)
  expect(requests).toEqual([...Array.from({ length: 33 }, (_, i) => 'Object' + i), 'Object1'])
})

test('personalizes scoped results and replays local searches / 范围内排序与本地搜索回放', async ({
  extensionPage: page,
  extensionContext
}) => {
  await page.context().route(apiPattern, async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q') || ''
    if (!q.includes('FROM Profile ORDER BY')) return route.fallback()
    await route.fulfill({
      json: {
        done: true,
        records: [
          { Id: 'p1', Name: 'WeatherHistoryService' },
          { Id: 'p2', Name: 'WeatherHistoryStore' }
        ]
      }
    })
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog')
  const input = page.locator('[data-ultraforce-input]')
  const toggle = page.getByLabel('Remember searches for this org on this device')
  await page.emulateMedia({ colorScheme: 'light' })
  await button('Settings').click()
  await expect(dialog).toHaveAttribute('data-theme', 'system')
  await button('Dark').click()
  await expect(dialog).toHaveCSS('color-scheme', 'dark')
  await button('Light').click()
  await expect(dialog).toHaveCSS('color-scheme', 'light')
  await button('Dark').click()
  await page.getByLabel('Close modal after opening result').uncheck()
  await button('Local data').click()
  await expect(toggle).toBeInViewport()
  await page.keyboard.press('Tab')
  await expect(toggle).toBeFocused()
  await expect(toggle).not.toBeChecked()
  await toggle.click()
  await expect(toggle).toBeChecked()
  await button('Close settings').click()
  await input.fill(':p WHS')
  const names = page.locator('[data-ultraforce-result-item] .result-name')
  await expect(names.first().locator('mark')).toHaveText(['W', 'H', 'S'])
  await expect(page.locator('.search-footer-pill')).toContainText('Profile options')
  await input.press('Shift+Tab')
  await expect(input).toHaveValue('WHS')
  await input.fill('Weather')
  await expect(names.first().locator('mark')).toHaveText('Weather')
  const [first, second] = await names.allTextContents()
  await page.getByTitle('Pin to favorites').last().click()
  await expect(names.first()).toHaveText(first)
  await input.fill('Weath')
  await expect(names.first()).toHaveText(second)
  await input.press('Enter')
  await input.fill('unfindable')
  await expect(page.getByText('Try fewer letters or the API name.')).toBeVisible()
  await input.fill('')
  await input.press('Backspace')
  const recent = page.locator('.query-history button')
  await expect(recent).toHaveText([':p Weath'])
  await page.reload()
  await expect(page.locator('[id^="ultraforce-modal"]')).toBeAttached()
  await waitForContentScript(extensionContext, page)
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+b' : 'Control+b')
  await expect(dialog).toHaveAttribute('data-theme', 'dark')
  await expect(recent).toHaveText([':p Weath'])
  await recent.click()
  await expect(input).toHaveValue('Weath')
  await input.fill('')
  await input.press('Backspace')
  await button('Settings').click()
  await button('Clear searches').click()
  await expect(button('Clear searches')).toBeDisabled()
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await button('Close settings').click()
  await expect(page.locator('.query-history')).toHaveCount(0)
})

test('previews objects, manages groups and maintains org settings / 对象预览、收藏分组与组织设置', async ({
  extensionPage: page,
  extensionContext
}) => {
  const input = page.locator('[data-ultraforce-input]')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const shortcut = process.platform === 'darwin' ? 'Meta' : 'Control'
  const records = ['Account', 'AccountTeam'].map((QualifiedApiName, i) => ({
    QualifiedApiName,
    Label: 'Account ' + i,
    DurableId: '01I00000000000' + i
  }))
  await page.context().route(apiPattern, async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q') || ''
    if (!q.includes('FROM EntityDefinition')) return route.fallback()
    await route.fulfill({ json: { done: true, records } })
  })
  await input.fill('Acc')
  const rows = page.locator('[data-ultraforce-result-item]')
  await expect(rows).toHaveCount(2)
  await input.press('ArrowDown')
  await expect(rows.last()).toHaveAttribute('aria-selected', 'true')
  const api = await rows.last().locator('.result-description').innerText()
  await input.press('Space')
  await expect(page.locator('.result-preview')).toContainText(api)
  await input.press('Escape')
  await input.press(shortcut + '+k')
  await expect(page.locator('.tool-list')).toBeVisible()
  await expect(button('Page Layouts')).toBeVisible()
  await expect(button('Copy SOQL')).toBeVisible()
  await input.press('ArrowDown')
  await expect(page.locator('.tool-list button').first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(input).toBeFocused()
  await rows.first().getByTitle('Pin to favorites').click()
  await rows.last().getByTitle('Pin to favorites').click()
  await input.fill('')
  await button('Favorites').click()
  await button('Set group').first().click()
  await page.getByLabel('Group name').fill('Dev')
  await button('Save').click()
  await expect(page.locator('.collections h3')).toHaveCount(2)
  const dev = page.locator('.collections section').filter({ hasText: 'Dev' })
  await page
    .locator('.collections section')
    .filter({ hasText: 'Ungrouped' })
    .locator('.home-item')
    .dragTo(dev.locator('h3'))
  await expect(dev.locator('.home-item')).toHaveCount(2)
  await button('Settings').click()
  const flows = page.getByLabel('Flows', { exact: true })
  await flows.check()
  await button('Local data').click()
  await button('Cache details').click()
  await expect(page.locator('.cache-stats')).toContainText('KiB')
  await button('Refresh').first().click()
  await expect(button('Clear org cache')).toBeEnabled()
  await button('Clear org cache').click()
  await expect(page.locator('.cache-stats')).toContainText('0.0 KiB')
  await page.reload()
  await waitForContentScript(extensionContext, page)
  await page.keyboard.press(shortcut + '+b')
  await button('Settings').click()
  await expect(flows).toBeChecked()
  await button('Close settings').click()
  await button('Favorites').click()
  await expect(dev.locator('.home-item')).toHaveCount(2)
  const opened = extensionContext.waitForEvent('page')
  await dev.locator('.home-item-name').first().click()
  await expect(await opened).toHaveURL(/lightning\/o\/Account(?:Team)?\/list/)
})

test('merges simultaneous searches and honors disabling in another tab / 合并并发搜索且遵守其他标签页的关闭操作', async ({
  extensionPage,
  extensionContext
}) => {
  const toggle = extensionPage.getByLabel('Remember searches for this org on this device')
  const settings = extensionPage.getByRole('button', { name: 'Settings', exact: true })
  await settings.click()
  await toggle.click()
  await expect(toggle).toBeChecked()
  await extensionPage.getByRole('button', { name: 'Close settings' }).click()
  const second = await extensionContext.newPage()
  await second.goto(baseUrl + '/lightning/page/other')
  await waitForContentScript(extensionContext, second)
  await second.keyboard.press(process.platform === 'darwin' ? 'Meta+b' : 'Control+b')
  const pages = [extensionPage, second]
  const inputs = pages.map((p) => p.locator('[data-ultraforce-input]'))
  await Promise.all(
    pages.map(async (p, i) => {
      await p
        .context()
        .route(apiPattern, async (route) =>
          route.fulfill({ json: { done: true, records: [{ Id: 'p1', Name: 'WarmupProfile' }] } })
        )
      await inputs[i].fill(i ? ':p Warmup' : ':p Warm')
      await expect(p.locator('.result-name').first()).toHaveText('WarmupProfile')
    })
  )
  await Promise.all(inputs.map((input) => input.press('Enter')))
  const worker = extensionContext.serviceWorkers()[0]
  const read = () =>
    worker.evaluate(async (prefix) => {
      const key = prefix + 'ultraforce_queries__race.my.salesforce.com'
      return (await chrome.storage.local.get(key))[key]
    }, prefix)
  await expect.poll(read).toHaveLength(2)
  await expect(extensionPage.locator('[data-ultraforce-modal]')).toHaveCount(0)
  await extensionPage.bringToFront()
  await extensionPage.keyboard.press(process.platform === 'darwin' ? 'Meta+b' : 'Control+b')
  await settings.click()
  await toggle.click()
  await expect.poll(read).toBeNull()
  await second.bringToFront()
  await second.keyboard.press(process.platform === 'darwin' ? 'Meta+b' : 'Control+b')
  await expect(inputs[1]).toBeVisible()
  await expect(second.locator('.query-history')).toHaveCount(0)
})

test('recovers old pins and distinguishes identical ids / 恢复旧收藏并区分相同标识的不同类型', async ({
  extensionContext,
  extensionPage: page
}) => {
  const key = prefix + 'ultraforce_favorites__race.my.salesforce.com'
  await extensionContext.serviceWorkers()[0].evaluate(async (key) => {
    await chrome.storage.local.set({
      [key]: { items: [{ name: 'Legacy', type: 'ApexClass', url: '', id: 'shared', pinnedAt: Date.now() }] }
    })
  }, key)
  await page.context().route(apiPattern, async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q') || ''
    if (!q.includes('FROM Profile ORDER BY')) return route.fallback()
    await route.fulfill({ json: { done: true, records: [{ Id: 'shared', Name: 'Second' }] } })
  })
  await page.reload()
  await waitForContentScript(extensionContext, page)
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+b' : 'Control+b')
  await page.locator('.home-item-name').filter({ hasText: 'Legacy' }).click()
  const input = page.locator('[data-ultraforce-input]')
  await expect(input).toHaveValue('Legacy')
  await input.fill('')
  await input.press('Backspace')
  await input.fill(':p Second')
  await page.getByTitle('Pin to favorites').click()
  await input.fill('')
  await input.press('Backspace')
  await page.getByRole('button', { name: 'Favorites', exact: true }).click()
  await expect(page.locator('.collections .home-item-name')).toHaveText(['Second', 'Legacy'])
})

test('explains missing permissions / 提示权限不足', async ({ extensionPage: page }) => {
  await page
    .context()
    .route(apiPattern, (route) => route.fulfill({ status: 403, json: [{ errorCode: 'INSUFFICIENT_ACCESS' }] }))
  await page.locator('[data-ultraforce-input]').fill(':c NoPermissionExample')
  await expect(page.getByText(/Access denied. Check your Salesforce permissions/)).toBeVisible({ timeout: 12000 })
})
