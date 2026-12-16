import { type BrowserContext } from '@playwright/test'

export type NavigationMode = 'auto' | 'lightning' | 'classic'

export class SettingsPage {
  constructor(private context: BrowserContext) {}

  /** Get the extension's service worker to access chrome.storage */
  private async getServiceWorker() {
    const workers = this.context.serviceWorkers()
    if (workers.length > 0) return workers[0]
    // Wait for service worker to be available
    return this.context.waitForEvent('serviceworker', { timeout: 5000 })
  }

  private async scopedKey(key: string) {
    const sw = await this.getServiceWorker()
    return sw.evaluate(async (key) => {
      const sessions = Object.values(await chrome.storage.session.get(null))
      let owner = sessions.find((value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value))
      if (!owner) {
        const cookies = await chrome.cookies.getAll({ name: 'sid' })
        const cookie = cookies.find((c) => c.domain.includes('.my.salesforce.com')) ?? cookies[0]
        if (!cookie) throw new Error('NO_TEST_SESSION')
        const bytes = new TextEncoder().encode(cookie.domain.replace(/^\./, '') + '\n' + cookie.value)
        owner = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
          b.toString(16).padStart(2, '0')
        ).join('')
      }
      return 'uf2_' + owner + '_' + key
    }, key)
  }
  private async patch(data: Record<string, unknown>) {
    const sw = await this.getServiceWorker()
    const key = await this.scopedKey('ultraforce_search_settings')
    await sw.evaluate(
      async ({ key, data }) => {
        const stored = (await chrome.storage.local.get(key))[key] as Record<string, unknown>
        await chrome.storage.local.set({ [key]: { ...stored, ...data } })
      },
      { key, data }
    )
  }
  async setNavigationMode(navigationMode: NavigationMode) {
    await this.patch({ navigationMode })
  }
  async setFuzzySearch(fuzzySearch: boolean) {
    await this.patch({ fuzzySearch })
  }
  async setCloseOnNavigate(closeOnNavigate: boolean) {
    await this.patch({ closeOnNavigate })
  }
  async setCustomCommands(customCommands: Record<string, unknown>) {
    await this.patch({ customCommands })
  }
  async getSettings(): Promise<Record<string, any>> {
    const sw = await this.getServiceWorker()
    return sw.evaluate(
      async (key) => (await chrome.storage.local.get(key))[key] || {},
      await this.scopedKey('ultraforce_search_settings')
    )
  }
  async resetToDefaults() {
    const sw = await this.getServiceWorker()
    await sw.evaluate((key) => chrome.storage.local.remove(key), await this.scopedKey('ultraforce_search_settings'))
  }
  async seedLastVersion(version: string) {
    const sw = await this.getServiceWorker()
    await sw.evaluate(
      ({ key, version }) => chrome.storage.local.set({ [key]: { lastVersion: version, hasShownNotification: false } }),
      { key: await this.scopedKey('ultraforce_version_check'), version }
    )
  }
  async getVersionCheckState() {
    const sw = await this.getServiceWorker()
    return sw.evaluate(
      async (key) =>
        (await chrome.storage.local.get(key))[key] as
          | { lastVersion: string; hasShownNotification: boolean }
          | undefined,
      await this.scopedKey('ultraforce_version_check')
    )
  }
  async getManifestVersion() {
    const sw = await this.getServiceWorker()
    return sw.evaluate(() => chrome.runtime.getManifest().version)
  }
  async clearVersionCheck() {
    const sw = await this.getServiceWorker()
    await sw.evaluate((key) => chrome.storage.local.remove(key), await this.scopedKey('ultraforce_version_check'))
  }
}
