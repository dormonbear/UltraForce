import { expect, it } from 'vitest'
import { portable, parsePortable } from './portable-settings'
import { idVariants } from './id-utils'
import { guidance, rememberFailure } from './search-guidance'
import { resultQuery } from '../components/search/RecordCopy'
import { useSettingsStore } from '../stores/settings-store'
it('restores case and rejects invalid suffixes / 恢复大小写并拒绝异常后缀', () => {
  const short = '001A0000009z3ZI'
  expect(idVariants(short)?.long).toBe(short + 'IAY')
  expect(idVariants((short + 'IAY').toLowerCase())?.short).toBe(short)
  expect(idVariants('001A0000009z3ZI999')).toBeNull()
  expect(idVariants('001A0000009z3ZIBAA')).toBeNull()
})
it('copies only valid field queries / 仅复制有效字段查询', () => {
  const field = {
    id: 'x',
    name: 'Name',
    type: 'CustomField',
    metadata: { ObjectApiName: 'Account', QualifiedApiName: 'Name' }
  }
  expect(resultQuery(field)).toBe('SELECT Id, Name FROM Account LIMIT 50')
  field.metadata.QualifiedApiName = 'Name FROM User'
  expect(resultQuery(field)).toBe('')
})
it('binds transfers to their account and filters secrets / 限制迁移账号并过滤敏感内容', () => {
  const host = 'demo.my.salesforce.com'
  const item = { type: 'SetupShortcut', name: 'Users', id: 'u', pinnedAt: 100, url: '/lightning/setup/Users/home' }
  const data = portable('me', host, useSettingsStore.getState(), [item, { ...item, url: item.url + '?sid=secret' }])
  const text = JSON.stringify(data)
  expect(text).not.toMatch(/secret|customCommands|allowCustomSoql|allowQueryHistory/)
  expect(parsePortable(text, 'me', host)?.favorites).toHaveLength(1)
  expect(parsePortable(text, 'other', host)).toBeNull()
  expect(parsePortable(text, 'me', 'another.my.salesforce.com')).toBeNull()
  expect(parsePortable(text.replace('/lightning/setup/', '/secur/'), 'me', host)).toBeNull()
  expect(parsePortable('{', 'me', host)).toBeNull()
})
it('keeps errors isolated per search / 分离不同搜索的错误提示', () => {
  const request = new AbortController()
  expect(guidance(request.signal)).toBe('')
  rememberFailure(request.signal, 403)
  expect(guidance(request.signal)).toMatch(/permissions/)
  rememberFailure(request.signal, 401)
  expect(guidance(request.signal)).toMatch(/Session/)
  request.abort()
  expect(guidance(request.signal)).toBe('')
  const other = new AbortController()
  rememberFailure(other.signal, 0)
  expect(guidance(other.signal)).toMatch(/connection/)
})
it('reports shared index failures per active search / 按当前搜索提示共享索引错误', async () => {
  const { indexFailure } = await import('./search-guidance')
  const request = new AbortController()
  indexFailure(request.signal, { status: 400 })
  expect(guidance(request.signal)).toBe('')
  indexFailure(request.signal, { status: 503 })
  expect(guidance(request.signal)).toMatch(/connection/)
  indexFailure(request.signal, { status: 401 })
  expect(guidance(request.signal)).toMatch(/Session/)
})
