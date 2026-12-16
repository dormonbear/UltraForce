import { expect, it, vi } from 'vitest'
import { sfRest } from '~lib/auth'
import { buildSearchIndex, clearAllSearchIndexes, hasSearchIndex, searchIndex } from '~lib/fuzzy-search'
import { ensureMetadataIndex } from '~lib/metadata-fetcher'

vi.mock('~lib/auth', () => ({ API_VERSION: '62.0', sfRest: vi.fn() }))

it.each([10000, 50000, 100000])('measures %i metadata records / 测量元数据搜索', async (count) => {
  clearAllSearchIndexes()
  const host = 'bench' + count + '.my.salesforce.com'
  const rows = Array.from({ length: count }, (_, i) => ({ Id: String(i), Name: 'WeatherService' + i }))
  const rest = vi.mocked(sfRest)
  rest.mockReset().mockResolvedValue({ records: rows, done: true })
  const load = () => ensureMetadataIndex('ApexClass', host)
  const start = performance.now()
  await Promise.all([load(), load(), load()])
  const build = Math.round(performance.now() - start)
  expect(rest).toHaveBeenCalledOnce()
  chrome.storage.local.get.mockClear()
  const samples: number[] = []
  for (let i = 0; i < 30; i++) {
    const row = rows[count - 1 - i]
    const before = performance.now()
    await load()
    const found = searchIndex(row.Name, 'ApexClass', host, { limit: 50 })
    samples.push(performance.now() - before)
    expect(found[0].id).toBe(row.Id)
  }
  samples.sort((a, b) => a - b)
  const broadStart = performance.now()
  const pin = String(count - 1)
  const prefix = () =>
    searchIndex('Weather', 'ApexClass', host, {
      limit: 50,
      ranking: { weights: new Map([['ApexClass', new Map([[pin, 16]])]]) }
    })
  const broad = prefix()
  expect(broad[0].id).toBe(pin)
  const prefixMs = Math.round(performance.now() - broadStart)
  expect(broad).toHaveLength(50)
  const repeatStart = performance.now()
  const repeated = prefix()
  const repeatMs = performance.now() - repeatStart
  expect(repeated).toEqual(broad)
  expect(repeatMs).toBeLessThan(50)
  expect(prefixMs).toBeLessThan(1500)
  expect(searchIndex('Weather', 'ApexClass', host, { limit: 50 })[0].id).not.toBe(pin)
  const metrics = {
    repeatMs,
    prefixMs,
    count,
    buildMs: build,
    p50Ms: Math.round(samples[14]),
    p95Ms: Math.round(samples[28]),
    warmReads: chrome.storage.local.get.mock.calls.length,
    warmRequests: rest.mock.calls.length - 1
  }
  process.stdout.write(JSON.stringify(metrics) + '\n')
  expect(metrics.warmReads).toBe(0)
  expect(metrics.warmRequests).toBe(0)
  expect(metrics.p95Ms).toBeLessThan(650)
  rest.mockReset()
  clearAllSearchIndexes()
})

it('bounds retained indexes during prolonged browsing / 长时间浏览时限制驻留索引数量', () => {
  clearAllSearchIndexes()
  const host = 'retention.my.salesforce.com'
  const keys = Array.from({ length: 1000 }, (_, i) => 'Field:Object' + i)
  const rows = Array.from({ length: 100 }, (_, i) => ({ QualifiedApiName: 'Field' + i, Label: 'Field ' + i }))
  const start = performance.now()
  for (const key of keys) {
    buildSearchIndex(key, rows, host)
    expect(searchIndex('Field99', key, host, { limit: 1 })[0]?.name).toBe('Field 99')
  }
  const retained = keys.filter((key) => hasSearchIndex(key, host))
  process.stdout.write(
    JSON.stringify({
      objects: keys.length,
      retained: retained.length,
      elapsedMs: Math.round(performance.now() - start)
    }) + '\n'
  )
  expect(retained).toEqual(keys.slice(-32))
  clearAllSearchIndexes()
})
