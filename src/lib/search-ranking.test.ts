import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useFavoritesStore, setFavoritesOrgScope, _resetFavoritesOrgScope } from '~stores/favorites-store'
import { useHistoryStore, setHistoryOrgScope, _resetHistoryOrgScope } from '~stores/history-store'
import { buildSearchIndex, clearAllSearchIndexes, searchIndex } from './fuzzy-search'
import { rankLiveResults, rankingForHost } from './search-ranking'

const host = 'demo.my.salesforce.com'
const item = (id: string, type = 'ApexClass') => ({ id, type, url: '/test', name: 'WeatherService' + id })

beforeEach(async () => {
  chrome.storage.local.get.mockResolvedValue({})
  await Promise.all([setHistoryOrgScope(host), setFavoritesOrgScope(host)])
})
afterEach(() => {
  clearAllSearchIndexes()
  _resetHistoryOrgScope()
  _resetFavoritesOrgScope()
})

it('promotes favorites before limiting without crossing filters or exact hits / 截断前提升收藏并保留过滤与精确匹配', () => {
  const records = Array.from({ length: 100 }, (_, i) => ({
    Id: String(i),
    Name: 'WeatherService' + i,
    NamespacePrefix: i === 99 ? 'pkg' : null
  }))
  buildSearchIndex('ApexClass', records, host)
  useFavoritesStore.getState().addFavorite(item('98'))
  useFavoritesStore.getState().addFavorite(item('99'))
  vi.clearAllMocks()
  const ranking = rankingForHost(host)
  const first = (q: string) => searchIndex(q, 'ApexClass', host, { ranking, limit: 1 })[0]?.id
  expect(first('Weather')).toBe('98')
  expect(first('WeatherService9')).toBe('9')
  expect(first('"WeatherService9"')).toBe('9')
  expect(first('Weather | absent')).toBeUndefined()
  expect(rankingForHost('other.my.salesforce.com')).toBeUndefined()
  expect(chrome.storage.local.get).not.toHaveBeenCalled()
  expect(chrome.storage.local.set).not.toHaveBeenCalled()
})

it('decays visits and respects type and live exact matches / 访问随时间衰减，区分类型并优先实时精确匹配', () => {
  const now = Date.now()
  const rows = ['1', '2', '3'].map((id) => item(id, 'User'))
  useHistoryStore.setState({
    items: rows.map((row, i) => ({
      ...row,
      visitCount: i === 0 ? 1 : 4,
      lastVisitedAt: now - (i === 1 ? 28 : 0) * 86400000,
      firstVisitedAt: now - 30 * 86400000
    }))
  })
  useFavoritesStore.getState().addFavorite(item('2'))
  const ranking = rankingForHost(host)
  expect(rankLiveResults(rows, 'Weather', ranking).map((r) => r.id)).toEqual(['3', '1', '2'])
  expect(rankLiveResults(rows, rows[1].name, ranking)[0]).toBe(rows[1])
  expect(rankLiveResults(rows, 'Weather')).toBe(rows)
})

it('uses the current record object below exact matches / 当前记录对象让位于精确匹配', () => {
  buildSearchIndex(
    'CustomObject',
    ['Account', 'AccountTeam'].map((name) => ({ QualifiedApiName: name, Label: name })),
    host
  )
  const ranking = rankingForHost(host, 'AccountTeam')
  expect(searchIndex('Acc', 'CustomObject', host, { ranking })[0].id).toBe('AccountTeam')
  expect(searchIndex('Account', 'CustomObject', host, { ranking })[0].id).toBe('Account')
})
