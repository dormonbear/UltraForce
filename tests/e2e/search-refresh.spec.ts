import { test, expect } from './fixtures/extension'
import { waitForContentScript } from './helpers/content-script'

test('opens a cold profile submenu and searches fields / 首次搜索简档子菜单及字段', async ({
  extensionPage: page,
  extensionContext
}) => {
  await waitForContentScript(extensionContext, page)
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+b' : 'Control+b')
  const input = page.locator('[data-ultraforce-input]')
  await expect(input).toBeVisible()
  await input.fill(':p System Administrator.')
  const names = page.locator('[data-ultraforce-result-item] .result-name')
  await expect(names.filter({ hasText: 'Object Permissions' })).toBeVisible({ timeout: 20000 })
  await input.fill('')
  await input.press('Backspace')
  await input.fill('Account.Name')
  await expect(names.filter({ hasText: 'Name' }).first()).toBeVisible({ timeout: 20000 })
})
