import { test, expect, queryFixtureId } from './fixtures/extension'
import { synthetic, classId } from './fixtures/synthetic-org'
import { UltraForcePage } from './pages/ultraforce.page'

function firstApexClassId(): string {
  if (synthetic) return classId
  const query = "SELECT Id FROM ApexClass WHERE Name = 'WeatherService' LIMIT 1"
  return queryFixtureId(query)
}

test.describe('ID Navigation', () => {
  let uf: UltraForcePage
  let recordId: string

  test.beforeAll(async ({ extensionPage, extensionContext, baseUrl }) => {
    uf = new UltraForcePage(extensionPage, extensionContext, baseUrl)
    recordId = firstApexClassId()
  })

  test.afterEach(async () => {
    await uf.ensureModalClosed()
    await uf.closeExtraTabs()
  })

  test('pasting a record id navigates to it on Enter', async () => {
    await uf.openModal()
    const input = uf.rawPage.locator('[data-ultraforce-input]')
    await input.fill(recordId)
    await expect(input).toHaveValue(recordId)
    // The id-preview list renders once the id search settles; Enter must wait
    // for it instead of a fixed sleep.
    await expect(uf.rawPage.locator('.id-preview-list')).toBeVisible({ timeout: 8000 })
    const nav = await uf.pressEnterAndWaitForNewTab()
    expect(nav.opened).toBe(true)
    expect(nav.url).toContain(recordId.substring(0, 15))
  })
})
