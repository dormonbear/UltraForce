import { logger } from './logger'
import {
  metadataCacheKey as buildCacheKey,
  storageGet,
  storageSet,
  storageRemove,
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
  hash: string
}

function getCacheKey(orgId: string, metadataType: string): string {
  return buildCacheKey(orgId, metadataType)
}

function generateDataHash(data: Record<string, unknown>[]): string {
  const str = JSON.stringify(data.map((item) => ({ id: item.Id, name: item.Name })))
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = (hash << 5) - hash + char
    hash = hash & hash
  }
  return hash.toString(16)
}

export class MetadataCache {
  private static instance: MetadataCache
  private refreshes = new Map<string, symbol>()
  private timestamps = new Map<string, number>()
  private generation = 0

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
        if (!change.newValue || (change.newValue as CacheItem).timestamp !== this.timestamps.get(key)) {
          this.timestamps.delete(key)
          this.refreshes.delete(key)
        }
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
    refresh?: (current: () => boolean) => Promise<void>
  ): Promise<Record<string, unknown>[] | null> {
    try {
      const key = getCacheKey(orgId, metadataType)
      const cacheItem = await storageGet<CacheItem>(key)

      if (!cacheItem) return null

      if (cacheItem.version !== CACHE_CONFIG.VERSION) {
        await this.delete(orgId, metadataType)
        return null
      }

      const age = Date.now() - cacheItem.timestamp

      if (!Number.isFinite(age) || age < 0 || age > CACHE_CONFIG.TTL) {
        await this.delete(orgId, metadataType)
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
    try {
      const key = getCacheKey(orgId, metadataType)

      // For CustomLabel, strip Value field to reduce storage size
      const cacheData =
        metadataType === 'CustomLabel' ? data.map(({ Value: _Value, ...rest }: Record<string, unknown>) => rest) : data

      const cacheItem: CacheItem = {
        data: cacheData,
        timestamp: Date.now(),
        version: CACHE_CONFIG.VERSION,
        orgId,
        metadataType,
        hash: generateDataHash(data)
      }

      await storageSet(key, cacheItem)
      this.timestamps.set(key, cacheItem.timestamp)
      await this.cleanupIfNeeded()
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error)
      if (errorMessage.includes('quota') || errorMessage.includes('QUOTA')) {
        logger.warn('cache:quota-exceeded', { orgId, metadataType })
        await this.cleanupForQuota()
        try {
          const key = getCacheKey(orgId, metadataType)
          const cacheData =
            metadataType === 'CustomLabel'
              ? data.map(({ Value: _Value, ...rest }: Record<string, unknown>) => rest)
              : data
          const cacheItem: CacheItem = {
            data: cacheData,
            timestamp: Date.now(),
            version: CACHE_CONFIG.VERSION,
            orgId,
            metadataType,
            hash: generateDataHash(data)
          }
          await storageSet(key, cacheItem)
          this.timestamps.set(key, cacheItem.timestamp)
        } catch (retryError) {
          logger.error('cache:set-retry-failed', { orgId, metadataType, error: retryError })
        }
      } else {
        logger.error('cache:set', { orgId, metadataType, error })
      }
    }
  }

  private async cleanupForQuota(): Promise<void> {
    try {
      const stats = await this.getStats()
      // Remove oldest 50% of entries
      const sortedEntries = stats.entries.sort((a, b) => b.age - a.age)
      const entriesToRemove = sortedEntries.slice(0, Math.ceil(sortedEntries.length / 2))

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

  async clear(): Promise<void> {
    this.generation++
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
      age: number
      size: number
    }>
  }> {
    try {
      const result = await storageGetAll()
      const cacheEntries = Object.entries(result)
        .filter(([key]) => key.startsWith('metadata_'))
        .map(([key, value]) => {
          const cacheItem = value as CacheItem
          return {
            key,
            orgId: cacheItem.orgId,
            metadataType: cacheItem.metadataType,
            itemCount: cacheItem.data.length,
            age: Date.now() - cacheItem.timestamp,
            size: JSON.stringify(value).length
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

  private async cleanupIfNeeded(): Promise<void> {
    try {
      const stats = await this.getStats()
      if (stats.totalSize <= CACHE_CONFIG.MAX_CACHE_SIZE) return

      const sortedEntries = stats.entries.sort((a, b) => b.age - a.age)
      let currentSize = stats.totalSize

      for (const entry of sortedEntries) {
        if (currentSize <= CACHE_CONFIG.MAX_CACHE_SIZE * 0.8) break
        await storageRemove(entry.key)
        currentSize -= entry.size
      }
    } catch (error) {
      logger.error('cache:cleanup', { error })
    }
  }
}
