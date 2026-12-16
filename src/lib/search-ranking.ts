import { useFavoritesStore } from '~stores/favorites-store'
import { calculateFrecency, useHistoryStore } from '~stores/history-store'
import { favoritesKey, historyKey } from './storage-service'
import type { SearchResult } from '~types'

export interface SearchRanking {
  weights: Map<string, Map<string, number>>
  objectApiName?: string
}

// Snapshot once per search so pinning a result never moves it under the cursor.
// 每次搜索只取一次快照，避免收藏时光标下的结果突然移动。
export function rankingForHost(host: string, objectApiName?: string | null): SearchRanking | undefined {
  const weights: SearchRanking['weights'] = new Map()
  const add = (type: string, id: string, amount: number) => {
    if (!id || !type || !Number.isFinite(amount) || amount <= 0) return
    let group = weights.get(type)
    if (!group) {
      group = new Map()
      weights.set(type, group)
    }
    group.set(id, (group.get(id) ?? 0) + amount)
  }
  const history = useHistoryStore.persist
  const favorites = useFavoritesStore.persist
  if (history.hasHydrated() && history.getOptions().name === historyKey(host)) {
    // Minute granularity keeps the ranking stable during a typing session. / 分钟级时间粒度保证连续输入期间排序稳定。
    const now = Math.floor(Date.now() / 60000) * 60000
    for (const item of useHistoryStore.getState().items) {
      const visits = calculateFrecency(item, now)
      add(item.type, item.id, Math.min(12, 3 * Math.log2(1 + visits)))
    }
  }
  if (favorites.hasHydrated() && favorites.getOptions().name === favoritesKey(host)) {
    for (const item of useFavoritesStore.getState().items) add(item.type, item.id, 16)
  }
  if (!weights.size && !objectApiName) return
  return { weights, objectApiName: objectApiName?.toLowerCase() }
}

// Preserve server order among equally relevant live results. / 实时结果相关性相同时保留服务端顺序。
export function rankLiveResults(rows: SearchResult[], query: string, ranking?: SearchRanking): SearchResult[] {
  const weights = ranking?.weights.get(rows[0]?.type)
  if (!weights?.size) return rows
  const term = query.toLowerCase().trim()
  const score = (row: SearchResult) => {
    const exact = [row.name, row.metadata?.DeveloperName, row.metadata?.Username, row.metadata?.Email].some(
      (value) => typeof value === 'string' && value.toLowerCase() === term
    )
    return (exact ? 100 : 0) + (weights.get(row.id) ?? 0)
  }
  return [...rows].sort((a, b) => score(b) - score(a))
}
