import { test, expect, queryFixtureId } from './fixtures/extension'
import { synthetic, userId } from './fixtures/synthetic-org'
import { UltraForcePage } from './pages/ultraforce.page'

function currentUserRecord(): { objectApiName: string; recordId: string } {
  if (synthetic) return { objectApiName: 'User', recordId: userId }
  const query = "SELECT Id FROM User WHERE Name = 'Dormon Zhou' LIMIT 1"
  return { objectApiName: 'User', recordId: queryFixtureId(query) }
}

test.describe('Record Context', () => {
  let uf: UltraForcePage
  let objectApiName: string
  let recordId: string
  let baseUrl: string

  test.beforeAll(async ({ extensionPage, extensionContext, baseUrl: url }) => {
    uf = new UltraForcePage(extensionPage, extensionContext, url)
    baseUrl = url
    const rec = currentUserRecord()
    objectApiName = rec.objectApiName
    recordId = rec.recordId
  })

  test.afterEach(async () => {
    await uf.ensureModalClosed()
    await uf.closeExtraTabs()
  })

  test('shows Record Actions for the current object when on a record page', async () => {
    // Navigate to the record's Lightning view page
    await uf.rawPage.goto(`${baseUrl}/lightning/r/${objectApiName}/${recordId}/view`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    })
    await uf.wait(5000)

    // Open modal with an empty query so the record-context home screen renders
    await uf.openModal()
    await uf.clearInput()
    await uf.wait(1500)

    // The record-actions block only renders when recordContext is set (record page)
    const recordActions = uf.rawPage.locator('.record-actions')
    await expect(recordActions).toBeVisible({ timeout: 8000 })

    // Header shows the current object api name
    await expect(uf.rawPage.locator('.record-object-name')).toHaveText(objectApiName)

    // At least one record action item is offered
    const items = uf.rawPage.locator('.record-action-item')
    expect(await items.count()).toBeGreaterThan(0)
  })
})
