import { expect, it, vi } from 'vitest'
import { updateQueries } from './query-history'
import { queryHistoryKey } from '~lib/storage-service'
vi.mock('./session-resolution', () => ({ resolveDocumentSession: async () => ({ host: 'demo.my.salesforce.com' }) }))

it('serializes tab writes and rejects stale opt-in and foreign hosts / 串行写入并阻止过期授权及跨组织请求', async () => {
  const host = 'demo.my.salesforce.com'
  const key = 'uf2_user_' + queryHistoryKey(host)
  const db: Record<string, unknown> = { [key]: [] }
  chrome.storage.local.get.mockImplementation(async () => ({ ...db }))
  chrome.storage.local.set.mockImplementation(async (entries) => {
    Object.assign(db, entries)
  })
  const change = (operation: string, text?: string) => updateQueries(host, 'user', { host, operation, text })
  await Promise.all([change('append', 'one'), change('append', 'two')])
  expect((db[key] as { text: string }[]).map((e) => e.text)).toEqual(['two', 'one'])
  await Promise.all([change('append', 'three'), change('clear'), change('append', 'four')])
  expect((db[key] as { text: string }[]).map((e) => e.text)).toEqual(['four'])
  await Promise.all([change('disable'), change('append', 'five'), change('clear')])
  expect(db[key]).toBeNull()
  expect(await updateQueries(host, 'user', { host: 'other.my.salesforce.com', operation: 'enable' })).toBe(false)
  await change('enable')
  expect(await change('unknown')).toBe(false)
  expect(await change('append', '001000000000001AAA')).toBe(false)
  chrome.storage.local.set.mockRejectedValueOnce(new Error('quota'))
  expect(await change('append', 'one')).toBe(false)
  expect(await change('enable')).toBe(true)
  for (let i = 0; i < 12; i++) await change('append', 'term' + i)
  await change('append', 'TERM5')
  expect(db[key]).toHaveLength(10)
  expect((db[key] as { text: string }[])[0].text).toBe('TERM5')
})
