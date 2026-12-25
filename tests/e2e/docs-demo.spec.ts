import { test, expect } from '@playwright/test'
for (const [locale, width] of [
  ['en-US', 1370],
  ['zh-CN', 375]
] as const) {
  test('Sample search without Salesforce / 无需登录的示例搜索 ' + locale, async ({ browser }, info) => {
    const base = process.env.UF_DOCS_URL
    test.skip(!base, 'Needs built documentation / 需要已构建的文档')
    const page = await browser.newPage({ locale, viewport: { width, height: 920 } })
    const external: string[] = []
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.origin === new URL(base!).origin) return route.continue()
      external.push(url.origin)
      return route.abort()
    })
    await page.goto(base!)
    const input = page.locator('.play input')
    await expect(input).toHaveAttribute('aria-label', locale === 'en-US' ? 'Search sample metadata' : '搜索示例元数据')
    await expect(page.locator('.hits [role=option]')).toHaveCount(3)
    await page.screenshot({ path: info.outputPath('landing.png') })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await input.press('ArrowDown')
    await input.press('Enter')
    await expect(page.locator('.detail')).toContainText('Permission Sets')
    await page.locator('.tools button').last().click()
    await expect(page.locator('.hits [role=option]').first()).toContainText('Permission Sets')
    await page.locator('.examples button').nth(2).click()
    await expect(page.locator('.hits')).toContainText('WeatherHistoryService')
    await input.fill('___')
    await expect(page.locator('.hits [role=option]')).toHaveCount(0)
    expect(external).toEqual([])
    await page.close()
  })
}
