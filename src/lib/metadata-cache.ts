import { clearSearchIndex } from './fuzzy-search'
import { logger } from './logger'
import {
  metadataCacheKey as buildCacheKey,
  storageGet,
  storageSet,
  storageRemove,
  storageBytesInUse,
  storageGetAll
} from './storage-service'

/**
 * chrome.storage.local quota for extensions without the `unlimitedStorage`
 * permission (10 MiB). Exported so tests can assert the cache never claims
 * the whole pool.
 */
export const CHROME_STORAGE_QUOTA_BYTES = 10 * 1024 * 1024

export const CACHE_CONFIG = {
  TTL: 24 * 60 * 60 * 1000,
  REFRESH_THRESHOLD: 2 * 60 * 60 * 1000,
  // 50% of the extension's total storage quota. The cache is re-fetchable
  // derived data; favorites/history/settings are user data and must never be
  // starved by it. Measured large-org cache is ~8.3 MB - above the cap, so
  // cleanupIfNeeded evicts oldest entries down to 80% of this on the biggest
  // orgs and the rest of storage keeps >= 5 MB of headroom.
  MAX_CACHE_SIZE: CHROME_STORAGE_QUOTA_BYTES / 2,
  VERSION: '1.2'
}

interface CacheItem {
  data: Record<string, unknown>[]
  timestamp: number
  version: string
  orgId: string
  metadataType: string
  writeId?: string
}

function getCacheKey(orgId: string, metadataType: string): string {
  return buildCacheKey(orgId, metadataType)
}

function entryBytes(key: string, value: unknown): number {
  return new Blob([key, JSON.stringify(value)]).size
}

export class MetadataCache {
  private static instance: MetadataCache
  private refreshes = new Map<string, symbol>()
  private timestamps = new Map<string, number>()
  private generation = 0
  private revisions = new Map<string, number>()
  private localWrites = new Map<string, string>()

  revision(orgId: string, metadataType: string): number {
    return this.revisions.get(getCacheKey(orgId, metadataType)) ?? 0
  }

  get epoch() {
    return this.generation
  }

  isFresh(orgId: string, metadataType: string) {
    const key = getCacheKey(orgId, metadataType)
    const timestamp = this.timestamps.get(key)
    if (timestamp === undefined) return false
    const age = Date.now() - timestamp
    return age >= 0 && (age <= CACHE_CONFIG.REFRESH_THRESHOLD || (age <= CACHE_CONFIG.TTL && this.refreshes.has(key)))
  }

  private constructor() {
    chrome.storage.onChanged?.addListener((changes, area) => {
      if (area !== 'local') return
      for (const [key, change] of Object.entries(changes)) {
        if (!key.startsWith('metadata_')) continue
        // A timestamp alone cannot distinguish simultaneous writes. / 仅凭时间戳无法区分同时写入的缓存。
        const item = change.newValue as CacheItem | undefined
        if (item?.writeId && item.writeId === this.localWrites.get(key)) continue
        const source = item ?? (change.oldValue as CacheItem | undefined)
        if (source?.orgId && source.metadataType && getCacheKey(source.orgId, source.metadataType) === key) {
          clearSearchIndex(source.metadataType, source.orgId)
        }
        this.revisions.set(key, (this.revisions.get(key) ?? 0) + 1)
        this.timestamps.delete(key)
        this.refreshes.delete(key)
        this.localWrites.delete(key)
      }
    })
  }

  static getInstance(): MetadataCache {
    if (!MetadataCache.instance) {
      MetadataCache.instance = new MetadataCache()
    }
    return MetadataCache.instance
  }

  async get(
    orgId: string,
    metadataType: string,
    refresh?: (current: () => boolean) => Promise<void>,
    validate?: (data: Record<string, unknown>[]) => boolean
  ): Promise<Record<string, unknown>[] | null> {
    try {
      const key = getCacheKey(orgId, metadataType)
      const revision = this.revision(orgId, metadataType)
      const epoch = this.epoch
      const cacheItem = await storageGet<CacheItem>(key)
      if (epoch !== this.epoch || revision !== this.revision(orgId, metadataType)) return null

      if (!cacheItem) return null

      const age = Date.now() - cacheItem.timestamp
      if (
        cacheItem.version !== CACHE_CONFIG.VERSION ||
        !Number.isFinite(age) ||
        age < 0 ||
        age > CACHE_CONFIG.TTL ||
        !Array.isArray(cacheItem.data) ||
        (validate && !validate(cacheItem.data))
      ) {
        // Replace invalid data in one write when a loader owns the miss. / 有加载器时通过一次写入直接替换失效数据。
        this.timestamps.delete(key)
        this.refreshes.delete(key)
        if (!refresh) await this.delete(orgId, metadataType)
        return null
      }

      this.timestamps.set(key, cacheItem.timestamp)
      if (age > CACHE_CONFIG.REFRESH_THRESHOLD && refresh) {
        this.triggerBackgroundRefresh(key, refresh)
      }

      return cacheItem.data
    } catch (error) {
      logger.error('cache:get', { orgId, metadataType, error })
      return null
    }
  }

  async set(orgId: string, metadataType: string, data: Record<string, unknown>[]): Promise<void> {
    const key = getCacheKey(orgId, metadataType)
    const epoch = this.epoch
    const writeId = crypto.randomUUID()
    const item: CacheItem = {
      data: metadataType === 'CustomLabel' ? data.map(({ Value: _Value, ...rest }) => rest) : data,
      timestamp: Date.now(),
      version: CACHE_CONFIG.VERSION,
      orgId,
      metadataType,
      writeId
    }
    this.localWrites.set(key, writeId)
    const current = () => epoch === this.epoch && this.localWrites.get(key) === writeId
    try {
      // Keep oversized results in memory without evicting other entries. / 超大结果仅保留在内存中，避免挤出其他缓存。
      if (entryBytes(key, item) > CACHE_CONFIG.MAX_CACHE_SIZE) {
        this.timestamps.set(key, item.timestamp)
        return
      }
      try {
        await storageSet(key, item)
      } catch (error) {
        if (!/quota/i.test(String(error))) throw error
        await this.cleanupForQuota()
        if (!current()) return
        await storageSet(key, item)
      }
      if (!current()) return
      this.timestamps.set(key, item.timestamp)
      await this.cleanupIfNeeded(key)
    } catch (error) {
      if (current()) {
        this.localWrites.delete(key)
        this.timestamps.delete(key)
      }
      logger.error('cache:set', { orgId, metadataType, error })
    }
  }

  private async cleanupForQuota(): Promise<void> {
    try {
      const stats = await this.getStats()
      // Remove oldest 50% of entries
      const entriesToRemove = stats.entries.slice(0, Math.ceil(stats.entries.length / 2))

      for (const entry of entriesToRemove) {
        await storageRemove(entry.key)
      }
      logger.debug('cache:quota-cleanup', { removed: entriesToRemove.length })
    } catch (error) {
      logger.error('cache:quota-cleanup-failed', { error })
    }
  }

  async delete(orgId: string, metadataType: string): Promise<void> {
    try {
      const key = getCacheKey(orgId, metadataType)
      this.timestamps.delete(key)
      this.refreshes.delete(key)
      await storageRemove(key)
    } catch (error) {
      logger.error('cache:delete', { orgId, metadataType, error })
    }
  }

  async clear(host?: string): Promise<void> {
    if (host) {
      this.generation++
      const keys = Object.keys(await storageGetAll()).filter((key) => key.startsWith('metadata_' + host + '_'))
      for (const key of new Set([...keys, ...this.timestamps.keys(), ...this.refreshes.keys()])) {
        if (!key.startsWith('metadata_' + host + '_')) continue
        this.timestamps.delete(key)
        this.refreshes.delete(key)
        this.localWrites.delete(key)
        this.revisions.set(key, (this.revisions.get(key) ?? 0) + 1)
      }
      if (keys.length) await storageRemove(keys)
      return
    }
    this.generation++
    this.localWrites.clear()
    this.revisions.clear()
    this.timestamps.clear()
    this.refreshes.clear()
    try {
      const result = await storageGetAll()
      const keysToRemove = Object.keys(result).filter((key) => key.startsWith('metadata_'))
      if (keysToRemove.length > 0) {
        await storageRemove(keysToRemove)
      }
    } catch (error) {
      logger.error('cache:clear', { error })
    }
  }

  async getStats(): Promise<{
    totalEntries: number
    totalSize: number
    entries: Array<{
      key: string
      orgId: string
      metadataType: string
      itemCount: number
      timestamp: number
      age: number
      size: number
    }>
  }> {
    try {
      const result = await storageGetAll()
      const cacheEntries = Object.entries(result)
        .filter(([key, value]) => key.startsWith('metadata_') && Array.isArray((value as CacheItem)?.data))
        .map(([key, value]) => {
          const cacheItem = value as CacheItem
          return {
            key,
            orgId: cacheItem.orgId,
            metadataType: cacheItem.metadataType,
            itemCount: cacheItem.data.length,
            timestamp: cacheItem.timestamp,
            age: Date.now() - cacheItem.timestamp,
            size: entryBytes(key, value)
          }
        })

      return {
        totalEntries: cacheEntries.length,
        totalSize: cacheEntries.reduce((sum, entry) => sum + entry.size, 0),
        entries: cacheEntries.sort((a, b) => b.age - a.age)
      }
    } catch (error) {
      logger.error('cache:stats', { error })
      return { totalEntries: 0, totalSize: 0, entries: [] }
    }
  }

  private triggerBackgroundRefresh(key: string, refresh: (current: () => boolean) => Promise<void>): void {
    if (this.refreshes.has(key)) return
    const token = Symbol()
    this.refreshes.set(key, token)
    const current = () => this.refreshes.get(key) === token
    setTimeout(async () => {
      if (!current()) return
      try {
        await refresh(current)
      } catch (error) {
        logger.error('cache:refresh', { error })
      } finally {
        if (current()) this.refreshes.delete(key)
      }
    }, 1000)
  }

  private async cleanupIfNeeded(writtenKey: string): Promise<void> {
    try {
      // Total usage is an upper bound for metadata. / 全部存储用量是元数据用量的上界。
      const bytes = await storageBytesInUse()
      if (bytes !== null && bytes <= CACHE_CONFIG.MAX_CACHE_SIZE) return
      const stats = await this.getStats()
      if (stats.totalSize <= CACHE_CONFIG.MAX_CACHE_SIZE) return

      let currentSize = stats.totalSize

      for (const entry of stats.entries) {
        if (currentSize <= CACHE_CONFIG.MAX_CACHE_SIZE * 0.8) break
        if (entry.key === writtenKey) continue
        await storageRemove(entry.key)
        currentSize -= entry.size
      }
    } catch (error) {
      logger.error('cache:cleanup', { error })
    }
  }
}
