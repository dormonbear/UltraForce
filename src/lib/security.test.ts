import { expect, it, vi } from 'vitest'
import { workerRead, fingerprint } from './worker-read'
import { allowedPath, validSelect, salesforceRead } from './secure-read'
import { eligible, readQueries } from './query-history'
import { subscribeAccount, privateStorage, erase, logout, ownerFor, notifyTabs } from './private-storage'
import { safeDestination } from './destination'

const host = 'a.my.salesforce.com'
const path = '/services/data/v62.0/'
it('limits destinations and templates / 限制目标地址和查询模板', async () => {
  for (const target of [
    '//other',
    'https://a.my.salesforce.com:8080/',
    'http://' + host,
    'https://b.my.salesforce.com',
    'https://user@' + host,
    'javascript:void(0)',
    'https://[',
    '/\\x'
  ]) {
    expect(safeDestination(target, host)).toBe('')
  }
  expect(safeDestination('/home', host)).toBe('https://' + host + '/home')
  expect(safeDestination('https://a.my.salesforce-setup.com/x', host)).toBeTruthy()
  for (const query of [
    'SELECT Id FROM Account FOR UPDATE',
    'SELECT Id FROM Account;',
    'SELECT Id FROM Account WHERE Name={query}',
    "SELECT Id FROM Account WHERE Name='x",
    'DELETE FROM Account'
  ]) {
    expect(validSelect(query, true)).toBe(false)
  }
  expect(validSelect("SELECT Id FROM Account WHERE Name LIKE '%{query}%'", true)).toBe(true)
  for (const query of [
    'query?q=SELECT+Id+FROM+User',
    'tooling/query/?q=SELECT+Id+FROM+Flow',
    'query/locator-2',
    'sobjects/Account/001000000000001AAA?fields=Name'
  ])
    expect(allowedPath(path + query)).toBe(true)
  for (const query of [
    'query?q=DELETE+FROM+User',
    'query?q=SELECT+Id+FROM+User&x=y',
    '../',
    'tooling/executeAnonymous/'
  ])
    expect(allowedPath(path + query)).toBe(false)
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('private'))
    .mockResolvedValueOnce(new Response('[{"errorCode":"INVALID_TYPE","message":"hidden"}]', { status: 403 }))
  expect(await workerRead(host, 'private', '/')).toBeNull()
  expect(await workerRead(host, 'private', path + 'sobjects/')).toBeNull()
  expect(await workerRead(host, 'private', path + 'sobjects/')).toEqual({ status: 403, body: 'INVALID_TYPE' })
  fetch.mockRestore()
  chrome.runtime.sendMessage.mockResolvedValueOnce(null)
  const controller = new AbortController()
  const request = salesforceRead(host, path, 'key', controller.signal)
  chrome.runtime.sendMessage.mockResolvedValueOnce(true)
  controller.abort()
  await expect(request).rejects.toThrow('API_READ_DENIED')
})

it('limits retention and rejects credentials / 限制保留时间并过滤凭据', () => {
  for (const text of ['a@b.com', '+1 (555) 123-4567', 'password=x', 'Bearer token', 'sid=private'])
    expect(eligible(text)).toBe(false)
  const at = Date.now()
  expect(
    readQueries(
      [
        { text: 'current', at },
        { text: 'a@b.com', at },
        { text: 'old', at: at - 86400000 }
      ],
      1
    )
  ).toEqual(['current'])
  expect(readQueries(null)).toBeNull()
})

it('isolates local records and cleanup / 隔离本地记录及清理范围', async () => {
  const key = 'ultraforce_search_settings'
  const db: Record<string, unknown> = {
    ['uf2_b_' + key]: { private: true },
    [key]: { legacy: true },
    uf2_a_metadata_test: {},
    uf2_a_ultraforce_history__test: {},
    uf2_a_ultraforce_queries__test: []
  }
  chrome.storage.local.get.mockImplementation(async () => ({ ...db }))
  chrome.storage.local.set.mockImplementation(async (changes) => {
    Object.assign(db, changes)
  })
  chrome.storage.local.remove.mockImplementation(async (keys) => {
    for (const k of [keys].flat()) delete db[k]
  })
  const call = (operation: string, k = key, value?: unknown) =>
    privateStorage('a', { operation, key: k, value, keys: [k] })
  expect(await call('get')).toBeNull()
  expect(await call('get', 'ultraforce_queries__test')).toEqual([])
  expect(await call('set', key, { recentItems: false })).toBe(true)
  expect(await call('get', 'ultraforce_history__test')).toBeNull()
  expect(await call('set', 'ultraforce_history__test', {})).toBe(true)
  expect(await call('set', 'ultraforce_queries__test', [])).toBe(false)
  expect(await call('scan')).toEqual({ metadata_test: {} })
  expect(await call('remove', 'uf2_b_' + key)).toBe(false)
  expect(await call('remove', 'metadata_test')).toBe(true)
  await call('bytes')
  expect(await call('unknown')).toBe(false)
  await erase('uf2_a_', true)
  expect(db['uf2_a_' + key]).toBeDefined()
  await call('clear')
  expect(Object.keys(db)).toEqual(['uf2_b_' + key, key])
  chrome.tabs.query.mockResolvedValue([{ id: 1 }] as chrome.tabs.Tab[])
  chrome.tabs.sendMessage.mockRejectedValue(new Error())
  const session = chrome.storage.session
  const dbSession: Record<string, unknown> = {}
  Object.assign(chrome.storage, {
    session: {
      get: async () => dbSession,
      set: async (values: object) => Object.assign(dbSession, values),
      remove: vi.fn()
    }
  })
  await subscribeAccount({ tab: { id: 1 } as chrome.tabs.Tab, documentId: 'doc' }, 'a', 'b')
  await notifyTabs('privateChange', { owner: 'b' })
  expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
    1,
    { action: 'privateChange', owner: 'b' },
    { documentId: 'doc' }
  )
  Object.assign(chrome.storage, { session })
  const marker = await fingerprint(host, 'x')
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error())
  expect(await ownerFor(host, 'x', marker)).toBe(marker)
  await logout(host, 'x')
  await logout(host, 'unknown')
  fetch.mockRestore()
})

it('invalidates stale clients / 失效会话停止写入', async () => {
  vi.resetModules()
  chrome.runtime.getManifest.mockReturnValue({ manifest_version: 3 } as chrome.runtime.Manifest)
  const { account, accountRequest, accountEvent, watchKeys } = await import('./account-client')
  const identity = { marker: 'a', owner: 'b' }
  chrome.runtime.sendMessage
    .mockReset()
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(identity)
    .mockResolvedValue(true)
  expect(await account()).toBeNull()
  expect(await accountRequest({})).toBe(true)
  const destroy = vi.fn()
  const changed = vi.fn()
  const stop = watchKeys(changed)
  await accountEvent({ ...identity, action: 'privateChange', key: 'test' }, destroy)
  expect(changed).toHaveBeenCalledWith('test')
  stop()
  await accountEvent({ ...identity, action: 'sessionEnded' }, destroy)
  expect(destroy).toHaveBeenCalled()
  expect(await accountRequest({})).toBeNull()
})
