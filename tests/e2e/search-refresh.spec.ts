import { test, expect } from './fixtures/extension'
import { UltraForcePage } from './pages/ultraforce.page'
import { waitForContentScript } from './helpers/content-script'

test('opens a cold profile submenu and searches fields / 首次搜索简档子菜单及字段', async ({
  extensionPage: page,
  extensionContext,
  baseUrl
}) => {
  await waitForContentScript(extensionContext, page)
  const input = page.locator('[data-ultraforce-input]')
  const uf = new UltraForcePage(page, extensionContext, baseUrl)
  await uf.ensureModalClosed()
  try {
    await uf.openModal()
    // Insert once so a retry cannot paste the prefix into an active scope. / 仅插入一次，避免重试时在已选范围内重复输入命令前缀。
    await expect(input).toBeFocused()
    await expect(input).toHaveValue('')
    await page.keyboard.insertText(':p System Administrator.')
    await expect(input).toHaveValue('System Administrator.')
    const names = page.locator('[data-ultraforce-result-item] .result-name')
    await expect(names.filter({ hasText: 'Object Permissions' })).toBeVisible({ timeout: 20000 })
    await input.fill('')
    await input.press('Backspace')
    await expect(input).not.toHaveAttribute('data-command-prefix', /.+/)
    await input.fill('Account.Name')
    await expect(names.filter({ hasText: 'Name' }).first()).toBeVisible({ timeout: 20000 })
  } finally {
    // The next spec may reuse this browser page. / 下一个测试文件可能复用此页面。
    await uf.ensureModalClosed()
  }
})
