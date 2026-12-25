import { test, expect, chromium } from '@playwright/test'
import path from 'node:path'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { installSyntheticOrg, fixtureOrg, classId } from './fixtures/synthetic-org'
import { waitForContentScript } from './helpers/content-script'

for (const locale of ['en-US', 'zh-CN']) {
  test('First search, transfer and visual checks / 首次搜索、迁移和视觉验证 ' + locale, async ({}, info) => {
    const profile = mkdtempSync(path.join(tmpdir(), 'uf-ui-'))
    const extension = path.resolve('build/chrome-mv3-prod')
    const context = await chromium.launchPersistentContext(profile, {
      locale,
      headless: true,
      channel: 'chromium',
      reducedMotion: 'reduce',
      args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension]
    })
    try {
      await installSyntheticOrg(context)
      await context.route('**/chatter/users/me', (route) => route.fulfill({ json: { id: '005000000000001AAA' } }))
      const page = await context.newPage()
      const zh = locale === 'zh-CN'
      await page.goto(fixtureOrg.instanceUrl + '/lightning/page/home')
      await waitForContentScript(context, page)
      const start = Date.now()
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+b' : 'Control+b')
      const input = page.locator('[data-ultraforce-input]')
      await expect(input).toBeVisible()
      expect(Date.now() - start).toBeLessThan(2500)
      await page.locator('.uf-welcome button').first().click()
      await expect(page.locator('[data-ultraforce-result-item]').first()).toBeVisible()
      await input.selectText()
      await input.press('Backspace')
      await input.press('Backspace')
      await expect(page.locator('.uf-welcome')).toHaveCount(0)
      const settings = page.getByRole('button', { name: zh ? '设置' : 'Settings', exact: true })
      const close = page.getByRole('button', { name: zh ? '关闭设置' : 'Close settings', exact: true })
      await settings.click()
      const nickname = page.locator('.uf-personal input[type="file"]')
      await page.locator('.uf-personal input:not([type])').fill('QA')
      await page.locator('.uf-personal button').first().click()
      const download = page.waitForEvent('download')
      await page.getByRole('button', { name: zh ? '导出偏好' : 'Export preferences' }).click()
      const filename = await (await download).path()
      await page.locator('.uf-personal input:not([type])').fill('Changed')
      await nickname.setInputFiles(filename)
      await page
        .locator('.uf-personal')
        .getByRole('button', { name: zh ? '应用' : 'Apply', exact: true })
        .click()
      await close.click()
      await expect(page.locator('.org-badge')).toContainText('QA')
      for (const theme of ['light', 'dark']) {
        await settings.click()
        await page
          .locator('.theme-options button')
          .nth(theme === 'light' ? 1 : 2)
          .click()
        await close.click()
        await input.fill(':g user')
        await expect(page.locator('[data-ultraforce-result-item]').first()).toBeVisible()
        for (const width of [460, 1280]) {
          await page.setViewportSize({ width, height: 800 })
          await page.evaluate(async () => {
            await document.fonts.ready
          })
          await input.blur()
          const dialog = page.getByRole('dialog')
          await expect(dialog).toBeInViewport({ ratio: 0.98 })
          const name = locale + '-' + theme + '-' + width
          const png = await dialog.screenshot({
            animations: 'disabled',
            caret: 'hide',
            path: info.outputPath(name + '.png')
          })
          // Compare a luminance grid to avoid platform font noise. / 对比亮度网格以容忍跨平台字形差异。
          const cells = await page.evaluate(async (data) => {
            const img = new Image()
            img.src = 'data:image/png;base64,' + data
            await img.decode()
            const canvas = document.createElement('canvas')
            canvas.width = 24
            canvas.height = 18
            const ctx = canvas.getContext('2d')!
            ctx.imageSmoothingQuality = 'high'
            ctx.drawImage(img, 0, 0, 24, 18)
            return Array.from(ctx.getImageData(0, 0, 24, 18).data).filter((_, i) => i % 4 === 1)
          }, png.toString('base64'))
          const file = path.resolve('tests/e2e/baselines/' + name + '.json')
          if (process.env.UPDATE_UF_BASELINES === '1' && !process.env.CI)
            writeFileSync(file, JSON.stringify(cells) + '\n')
          const expected: number[] = JSON.parse(readFileSync(file, 'utf8'))
          expect(cells.length).toBe(expected.length)
          const errors = cells.map((v, i) => Math.abs(v - expected[i]))
          expect(errors.reduce((a, b) => a + b, 0) / errors.length).toBeLessThan(6)
          expect(errors.filter((n) => n > 40).length).toBeLessThan(15)
        }
        await input.selectText()
        await input.press('Backspace')
        await input.press('Backspace')
      }
      await input.fill(classId)
      await expect(page.locator('.id-preview .uf-options button')).toHaveCount(2)
    } finally {
      await context.close()
      rmSync(profile, { recursive: true, force: true })
    }
  })
}
