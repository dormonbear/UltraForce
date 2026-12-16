import { test as base, chromium, type BrowserContext, type Page } from '@playwright/test'
import { execFileSync } from 'child_process'
import path from 'path'
import { fileURLToPath } from 'url'
import fs from 'fs'
import os from 'os'
import { synthetic, fixtureOrg, installSyntheticOrg } from './synthetic-org'
import { waitForContentScript } from '../helpers/content-script'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

export interface OrgInfo {
  accessToken: string
  instanceUrl: string
  username: string
}

function stripAnsi(str: string): string {
  return str.replace(/[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g, '')
}

const testOrg = process.env.UF_TEST_ORG || 'ultraforce'

export function queryFixtureId(query: string): string {
  const out = execFileSync('sf', ['data', 'query', '--query', query, '--target-org', testOrg, '--json'], {
    encoding: 'utf-8',
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' }
  })
  return JSON.parse(stripAnsi(out)).result.records[0].Id
}

export function getOrgInfo(targetOrg: string): OrgInfo {
  const result = execFileSync('sf', ['org', 'display', '--target-org', targetOrg, '--json'], {
    encoding: 'utf-8',
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' }
  })
  const cleanResult = stripAnsi(result)
  const json = JSON.parse(cleanResult)
  return {
    accessToken: json.result.accessToken,
    instanceUrl: json.result.instanceUrl,
    username: json.result.username
  }
}

export function getFrontdoorUrl(orgInfo: OrgInfo): string {
  const encodedToken = encodeURIComponent(orgInfo.accessToken)
  return `${orgInfo.instanceUrl}/secur/frontdoor.jsp?sid=${encodedToken}`
}

// Shared state across all tests in a worker
let sharedContext: BrowserContext | null = null
let sharedPage: Page | null = null
let sharedBaseUrl: string = ''
let sharedOrgInfo: OrgInfo | null = null
let sharedUserDataDir: string = ''

async function ensureContext() {
  if (sharedContext) return { context: sharedContext, page: sharedPage!, baseUrl: sharedBaseUrl, orgInfo: sharedOrgInfo! }

  sharedOrgInfo = synthetic ? fixtureOrg : getOrgInfo(testOrg)
  const extensionPath = path.resolve(__dirname, '../../../build/chrome-mv3-prod')
  sharedUserDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ultraforce-test-'))

  sharedContext = await chromium.launchPersistentContext(sharedUserDataDir, {
    // MV3 extensions only load in the real browser, but with channel:
    // 'chromium' (the full Chromium build, new headless mode) they load in
    // headless too - so runs are invisible by default and E2E_VISIBLE=1 (or
    // the CLI --headed flag, which overrides use.headless in the config) opts
    // into an on-screen run for debugging.
    channel: 'chromium',
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      '--no-sandbox',
      '--disable-gpu'
    ]
  })

  // Forward the extension service worker's console (background logs land there,
  // not on the page). Attach on every registration - MV3 workers can restart.
  const attachSwConsole = (sw: import('@playwright/test').Worker) => {
    sw.on('console', (msg) => {
      console.log(`[extension-sw] ${msg.text().slice(0, 300)}`)
    })
  }
  sharedContext.on('serviceworker', attachSwConsole)
  const swProbe = sharedContext.serviceWorkers()[0]
  if (swProbe) attachSwConsole(swProbe)

  sharedPage = await sharedContext.newPage()

  if (synthetic) {
    sharedBaseUrl = fixtureOrg.instanceUrl
    await installSyntheticOrg(sharedContext)
    await sharedPage.goto(sharedBaseUrl + '/lightning/page/home')
    await waitForContentScript(sharedContext, sharedPage)
    return { context: sharedContext, page: sharedPage, baseUrl: sharedBaseUrl, orgInfo: sharedOrgInfo }
  }

  // Login to Salesforce
  const frontdoorUrl = getFrontdoorUrl(sharedOrgInfo)
  await sharedPage.goto(frontdoorUrl)
  // Wait for redirect to complete - URL may use salesforce.com or force.com (Enhanced Domains)
  await sharedPage.waitForURL(/.*(?:salesforce|force)\.com/, { timeout: 30000 }).catch(() => {})
  await sharedPage.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {})

  // Navigate to home page
  const currentUrl = sharedPage.url()
  const match = currentUrl.match(/https:\/\/([^/]+)/)
  if (match) {
    const domain = match[1].replace('salesforce-setup.com', 'lightning.force.com')
    sharedBaseUrl = `https://${domain}`
    const homeUrl = `${sharedBaseUrl}/lightning/page/home`
    await sharedPage.goto(homeUrl, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {})
  }

  await sharedPage.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {})
  await sharedPage.waitForTimeout(5000)

  return { context: sharedContext, page: sharedPage, baseUrl: sharedBaseUrl, orgInfo: sharedOrgInfo }
}

export type TestFixtures = {
  extensionPage: Page
  extensionContext: BrowserContext
  baseUrl: string
  orgInfo: OrgInfo
}

export const test = base.extend<TestFixtures>({
  // The fixture callbacks below receive Playwright's positional `use` argument,
  // not a React hook. rules-of-hooks misfires on the identifier - the pattern
  // is the documented Playwright fixture contract.
  extensionContext: async ({}, use) => {
    const { context } = await ensureContext()
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use(context)
  },
  extensionPage: async ({}, use) => {
    const { page } = await ensureContext()
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use(page)
  },
  baseUrl: async ({}, use) => {
    const { baseUrl } = await ensureContext()
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use(baseUrl)
  },
  orgInfo: async ({}, use) => {
    const { orgInfo } = await ensureContext()
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use(orgInfo)
  }
})

export { expect } from '@playwright/test'

// Cleanup hook - called when the worker is done
test.afterAll(async () => {
  if (sharedContext) {
    await sharedContext.close()
    sharedContext = null
    sharedPage = null
  }
  if (sharedUserDataDir) {
    try {
      fs.rmSync(sharedUserDataDir, { recursive: true, force: true })
    } catch (error) {
      console.warn('Failed to remove temp profile dir', error)
    }
  }
})
