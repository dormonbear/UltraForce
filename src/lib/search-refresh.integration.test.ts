import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { MetadataCache, CACHE_CONFIG } from './metadata-cache'
import { clearAllSearchIndexes, searchIndex, hasSearchIndex } from './fuzzy-search'
import { ensureMetadataIndex } from './metadata-fetcher'
import { searchSalesforceMetadata } from './search-orchestrator'
import { sfRest } from './auth'

const host = 'qa.my.salesforce.com'
const cache = MetadataCache.getInstance()
const rest = vi.mocked(sfRest)
vi.mock('./auth', () => ({
  getSession: async (hostname: string) => ({ key: 'test', hostname }),
  API_VERSION: '62.0',
  sfRest: vi.fn()
}))
const load = () => ensureMetadataIndex('ApexClass', host)
const rows = (name: string) => [{ Id: '1', Name: name }]
const names = () => searchIndex('', 'ApexClass', host).map((r) => r.name)
let store: Record<string, unknown>
beforeEach(async () => {
  vi.useFakeTimers()
  store = {}
  chrome.storage.local.get.mockImplementation(async () => structuredClone(store))
  chrome.storage.local.set.mockImplementation(async (data: Record<string, unknown>) => {
    Object.assign(store, data)
  })
  chrome.storage.local.remove.mockImplementation(async (keys: string | string[]) => {
    for (const key of [keys].flat()) delete store[key]
  })
  await cache.clear()
  clearAllSearchIndexes()
  vi.clearAllMocks()
  rest.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
})

it('opens a profile submenu on first paste / 首次粘贴即打开简档子菜单', async () => {
  rest.mockResolvedValue({ records: rows('System Administrator') })
  const result = await searchSalesforceMetadata('System Administrator.', ['Profile'], host)
  expect(result.Profile.map((r) => r.name)).toContain('Users')
  expect(rest).toHaveBeenCalledTimes(1)
})

it('starts both live queries alongside fields without indexing groups / 字段和实时查询并行且不索引组', async () => {
  let finish!: () => void
  const gate = new Promise<void>((resolve) => {
    finish = resolve
  })
  rest.mockImplementation(async () => {
    await gate
    return { records: [] }
  })
  const search = searchSalesforceMetadata('Account.Name', ['CustomField', 'Queue', 'Group', 'Queue'], host)
  await vi.advanceTimersByTimeAsync(0)
  const paths = rest.mock.calls.map(([, path]) => decodeURIComponent(path))
  finish()
  await search
  expect(paths).toHaveLength(3)
  expect(paths.filter((path) => path.includes('FROM Group') && path.includes('LIMIT 50'))).toHaveLength(2)
  expect(paths.some((path) => path.includes('FieldDefinition'))).toBe(true)
  expect(chrome.storage.local.set).not.toHaveBeenCalled()
})

it('shares cold requests and reuses 10k indexed records without storage reads / 合并冷启动请求并在内存中复用一万条索引记录', async () => {
  rest.mockResolvedValue({ records: Array.from({ length: 10000 }, (_, n) => ({ Id: String(n), Name: 'Service' + n })) })
  await Promise.all([load(), load(), load()])
  expect(rest).toHaveBeenCalledTimes(1)
  chrome.storage.local.get.mockClear()
  for (let i = 0; i < 25; i++) await load()
  expect(chrome.storage.local.get).not.toHaveBeenCalled()
  expect(searchIndex('Service9999', 'ApexClass', host)[0]?.name).toBe('Service9999')
  await ensureMetadataIndex('ApexClass', 'other.my.salesforce.com')
  expect(rest).toHaveBeenCalledTimes(2)
})

it('refreshes storage and the live index once after two hours / 两小时后仅刷新一次存储和内存索引', async () => {
  rest.mockResolvedValueOnce({ records: rows('Old') }).mockResolvedValueOnce({ records: rows('New') })
  await load()
  await vi.advanceTimersByTimeAsync(CACHE_CONFIG.REFRESH_THRESHOLD + 1)
  await load()
  await load()
  expect(names()).toEqual(['Old'])
  await vi.advanceTimersByTimeAsync(1100)
  expect(names()).toEqual(['New'])
  expect(await cache.get(host, 'ApexClass')).toEqual(rows('New'))
  expect(rest).toHaveBeenCalledTimes(2)
})

it('keeps stale results on failure and retries after expiry / 刷新失败保留旧结果并在过期后重试', async () => {
  rest
    .mockResolvedValueOnce({ records: rows('Old') })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ records: rows('Fresh') })
  await load()
  await vi.advanceTimersByTimeAsync(CACHE_CONFIG.REFRESH_THRESHOLD + 1)
  await load()
  await vi.advanceTimersByTimeAsync(1100)
  expect(names()).toEqual(['Old'])
  await vi.advanceTimersByTimeAsync(CACHE_CONFIG.TTL)
  await load()
  expect(names()).toEqual(['Fresh'])
})
it('discards an in-flight refresh after clearing / 清理后丢弃进行中的刷新', async () => {
  let finish!: (data: unknown) => void
  rest.mockResolvedValueOnce({ records: rows('Old') }).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  await load()
  await vi.advanceTimersByTimeAsync(CACHE_CONFIG.REFRESH_THRESHOLD + 1)
  await load()
  await vi.advanceTimersByTimeAsync(1100)
  await cache.clear()
  clearAllSearchIndexes()
  finish({ records: rows('Late') })
  await vi.advanceTimersByTimeAsync(0)
  expect(hasSearchIndex('ApexClass', host)).toBe(false)
  expect(store).toEqual({})
})
