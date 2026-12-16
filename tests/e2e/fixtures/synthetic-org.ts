import type { BrowserContext } from '@playwright/test'
import classes from '../../../src/lib/__fixtures__/salesforce-responses/apex-classes.json' with { type: 'json' }
import objects from '../../../src/lib/__fixtures__/salesforce-responses/entity-definitions.json' with { type: 'json' }
import fields from '../../../src/lib/__fixtures__/salesforce-responses/field-definitions.json' with { type: 'json' }
import flows from '../../../src/lib/__fixtures__/salesforce-responses/flow-definitions.json' with { type: 'json' }

export const synthetic = process.env.UF_SYNTHETIC === '1'
export const fixtureOrg = {
  instanceUrl: 'https://fixture.my.salesforce.com',
  username: 'qa@example.test',
  accessToken: 'synthetic-session'
}
export const classId = classes[0].Id
export const userId = '005000000000001AAA'

const records: Record<string, unknown[]> = {
  ApexClass: classes,
  EntityDefinition: objects.map((row) => ({ ...row, IsCustomSetting: false })),
  FieldDefinition: fields,
  Flow: flows,
  Profile: [{ Id: '00e000000000001AAA', Name: 'System Administrator' }],
  User: [{ Id: userId, Name: 'Dormon Zhou', Username: fixtureOrg.username, Email: fixtureOrg.username, IsActive: true }]
}

export async function installSyntheticOrg(context: BrowserContext) {
  await context.addCookies([{ name: 'sid', value: fixtureOrg.accessToken, url: fixtureOrg.instanceUrl }])
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.protocol === 'chrome-extension:') return route.continue()
    if (url.protocol !== 'https:' || !url.hostname.startsWith('fixture.')) return route.abort()
    if (!url.pathname.startsWith('/services/data/'))
      return route.fulfill({
        contentType: 'text/html;charset=utf-8',
        body: '<html><body>Salesforce fixture / 模拟组织</body></html>'
      })
    if (url.pathname.endsWith('/sobjects/')) {
      return route.fulfill({ json: { sobjects: [{ keyPrefix: '01p', name: 'ApexClass' }] } })
    }
    if (url.pathname.endsWith('/ApexClass/' + classId)) return route.fulfill({ json: classes[0] })
    const query = url.searchParams.get('q') || ''
    const type = query.match(/FROM (\w+)/i)?.[1] || ''
    let rows = records[type] || []
    if (type === 'FieldDefinition' && query.includes('ASR_Hotel__c'))
      rows = ['City', 'Location'].map((Label) => ({
        Label,
        QualifiedApiName: Label + '__c',
        DurableId: 'ASR_Hotel__c.' + Label + '__c',
        DataType: 'Text'
      }))
    if (type === 'EntityDefinition' && !query.includes('IsCustomSetting = false')) rows = []
    if (type === 'Group')
      rows = [
        {
          Id: '00G000000000001AAA',
          Name: query.includes("'Queue'") ? 'Sales Queue' : 'Sales Group',
          DeveloperName: 'Sales'
        }
      ]
    return route.fulfill({ json: { records: rows, totalSize: rows.length, done: true } })
  })
}
