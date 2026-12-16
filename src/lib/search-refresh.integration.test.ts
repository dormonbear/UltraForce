import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { MetadataCache, CACHE_CONFIG } from './metadata-cache'
import { clearAllSearchIndexes, searchIndex, hasSearchIndex } from './fuzzy-search'
import { ensureMetadataIndex } from './metadata-fetcher'
import { searchSalesforceMetadata } from './search-orchestrator'
import { sfRest } from './auth'

const host = 'qa.my.salesforce.com'
let notify: Parameters<typeof chrome.storage.onChanged.addListener>[0]
chrome.storage.onChanged.addListener = vi.fn((listener) => {
  notify = listener
}) as typeof chrome.storage.onChanged.addListener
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

it('does not overwrite a concurrent cache fill / 不覆盖另一标签页先完成的缓存写入', async () => {
  const key = 'metadata_' + host + '_ApexClass'
  const current = {
    orgId: host,
    metadataType: 'ApexClass',
    timestamp: Date.now(),
    version: CACHE_CONFIG.VERSION,
    writeId: 'other',
    data: rows('Other')
  }
  rest.mockImplementationOnce(async () => {
    store[key] = current
    notify({ [key]: { newValue: current } }, 'local')
    return { records: rows('Late') }
  })
  await load()
  expect(names()).toEqual(['Other'])
  expect(chrome.storage.local.set).not.toHaveBeenCalled()
})

it('detects same-millisecond changes without evicting unrelated indexes / 识别同毫秒写入并保留无关索引', async () => {
  rest.mockResolvedValue({ records: rows('First') })
  await load()
  const key = 'metadata_' + host + '_ApexClass'
  const initial = store[key] as Record<string, unknown>
  notify({ [key]: { newValue: initial } }, 'local')
  notify({ ['metadata_' + host + '_Flow']: { newValue: { orgId: host, metadataType: 'Flow' } } }, 'local')
  expect(cache.isFresh(host, 'ApexClass')).toBe(true)
  store[key] = { ...initial, writeId: 'different', data: rows('Second') }
  notify({ [key]: { newValue: store[key] } }, 'local')
  expect(cache.isFresh(host, 'ApexClass')).toBe(false)
  await load()
  expect(names()).toEqual(['Second'])
  expect(rest).toHaveBeenCalledOnce()
})

it('cancels only the caller and shares the field build / 仅取消调用者并共享字段索引构建', async () => {
  const controller = new AbortController()
  rest.mockImplementationOnce(async () => {
    controller.abort()
    return { records: [{ Id: '1', Label: 'Name', QualifiedApiName: 'Name', DataType: 'Text' }] }
  })
  const [old, current] = await Promise.all([
    searchSalesforceMetadata('Account.N', ['CustomField'], host, { signal: controller.signal }),
    searchSalesforceMetadata('Account.Name', ['CustomField'], host)
  ])
  expect(old).toEqual({})
  expect(current.CustomField[0]?.name).toEqual('Name')
  expect(rest).toHaveBeenCalledOnce()
  expect(rest.mock.calls[0][2]?.signal).toBeUndefined()
})

it('stops pagination after cancellation / 取消后不继续请求下一页', async () => {
  const controller = new AbortController()
  rest.mockImplementationOnce(async (_host, _path, options) => {
    expect(options?.signal).toBe(controller.signal)
    controller.abort()
    return { records: rows('Late'), nextRecordsUrl: '/next' }
  })
  expect(await searchSalesforceMetadata('Sales', ['Queue'], host, { signal: controller.signal })).toEqual({})
  expect(rest).toHaveBeenCalledOnce()
})

it('keeps oversized results searchable in memory / 超出缓存预算的结果仍可在内存中搜索', async () => {
  rest.mockResolvedValue({ records: [{ Id: '1', Name: 'BigService', Description: '大'.repeat(2000000) }] })
  await load()
  await load()
  expect(names()).toEqual(['BigService'])
  expect(rest).toHaveBeenCalledOnce()
  expect(chrome.storage.local.set).not.toHaveBeenCalled()
})

it('refreshes expired fields once even with concurrent searches / 字段过期后并发搜索只刷新一次', async () => {
  const fields = (Label: string) => ({ records: [{ Id: '1', Label, QualifiedApiName: 'Name', DataType: 'Text' }] })
  rest.mockResolvedValueOnce(fields('Old')).mockResolvedValueOnce(fields('New'))
  const search = () => searchSalesforceMetadata('Account.', ['CustomField'], host)
  expect((await search()).CustomField[0].name).toBe('Old')
  vi.advanceTimersByTime(7200000 - 1)
  expect((await search()).CustomField[0].name).toBe('Old')
  vi.advanceTimersByTime(1)
  const results = await Promise.all([search(), search()])
  expect(results.map((r) => r.CustomField[0].name)).toEqual(['New', 'New'])
  expect(rest).toHaveBeenCalledTimes(2)
})
