import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { resolve } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'

// Only ephemeral scratch orgs can supply the browser session. / 仅允许临时组织为浏览器提供会话。
function sf(args) {
  const output = execFileSync('sf', [...args, '--json'], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' })
  return JSON.parse(output).result
}
async function run() {
  const alias = process.env.UF_SCRATCH_ALIAS
  const target = sf(['org', 'list']).scratchOrgs.find((item) => item.alias === alias)
  assert(alias && target && target.status === 'Active')
  const org = sf(['org', 'display', '-o', alias])
  assert(org.id === target.orgId && org.accessToken)
  const base = new URL(org.instanceUrl)
  assert(base.protocol === 'https:' && base.hostname.endsWith('.my.salesforce.com'))
  const profile = mkdtempSync(resolve(tmpdir(), 'uf-scratch-'))
  const extension = resolve('build/chrome-mv3-prod')
  let context
  try {
    context = await chromium.launchPersistentContext(profile, {
      headless: true,
      channel: 'chromium',
      locale: 'en-US',
      args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension]
    })
    await context.addCookies([{ name: 'sid', value: org.accessToken, url: base.origin, secure: true, httpOnly: true }])
    const page = await context.newPage()
    // Keep customer content out of the test. API requests use the real org. / 使用固定页面，接口请求访问真实临时组织。
    const home = base.origin + '/lightning/page/home'
    await page.route(home, (r) => r.fulfill({ contentType: 'text/html', body: '<body>UltraForce</body>' }))
    await page.goto(home)
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
    await page.waitForSelector('[id^=ultraforce-modal]', { state: 'attached' })
    const ready = await worker.evaluate(async (url) => {
      const [tab] = await chrome.tabs.query({ url })
      for (let i = 0; i < 100; i++) {
        const pong = await chrome.tabs.sendMessage(tab.id, { action: 'ping' }).catch(() => null)
        if (pong?.success) return true
        await new Promise((r) => setTimeout(r, 100))
      }
      return false
    }, home)
    assert(ready)
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+b' : 'Control+b')
    await page.locator('[data-ultraforce-input]').fill(':o Account')
    await page
      .locator('[data-ultraforce-result-item]')
      .filter({ hasText: /Account/ })
      .first()
      .waitFor({ timeout: 60000 })
    process.stdout.write('Scratch metadata search passed / 临时组织元数据搜索通过\n')
  } finally {
    await context?.close()
    rmSync(profile, { recursive: true, force: true })
  }
}
run().catch(() => {
  process.stderr.write('Scratch verification failed / 临时组织验证失败\n')
  process.exitCode = 1
})
