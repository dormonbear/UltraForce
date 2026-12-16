import { accountRequest, inContent, watchKeys } from './account-client'
const stops = new WeakMap<StorageChangeCallback, () => void>()
// Centralized storage service - single typed gateway for chrome.storage.local

import { logger } from './logger'
import { normalizeHost } from './domain-utils'

// --- Storage key constants ---

export const STORAGE_KEYS = {
  SEARCH_SETTINGS: 'ultraforce_search_settings',
  UNSUPPORTED_TYPES: 'ultraforce_unsupported_types',
  VERSION_CHECK: 'ultraforce_version_check',
  HISTORY: 'ultraforce_history',
  FAVORITES: 'ultraforce_favorites',
  LEGACY_SETTINGS: 'settings'
} as const

// Placeholder names used by stores before sfHost is known; storage layer no-ops on these.
export const PENDING_HISTORY_KEY = 'ultraforce_history__pending'
export const PENDING_FAVORITES_KEY = 'ultraforce_favorites__pending'

/** Builds the dynamic cache key for a metadata type in an org. */
export function metadataCacheKey(orgId: string, metadataType: string): string {
  return `metadata_${orgId}_${metadataType}`
}

/** Builds the per-org history persistence key. Host (sfHost) is preferred over orgId since it is known earlier. */
export function historyKey(host: string): string {
  return `ultraforce_history__${normalizeHost(host)}`
}

export function queryHistoryKey(host: string): string {
  return `ultraforce_queries__${normalizeHost(host)}`
}

/** Builds the per-org favorites persistence key. */
export function favoritesKey(host: string): string {
  return `ultraforce_favorites__${normalizeHost(host)}`
}

// --- Value interfaces ---

export interface UnsupportedTypesState {
  [host: string]: {
    types: string[]
    checkedAt: number
    sessionHash?: string
  }
}

export interface VersionCheckState {
  lastVersion: string
  hasShownNotification: boolean
}

// --- Storage operations ---

/** Reads a value from chrome.storage.local by key. Returns undefined if not found. */
export async function storageGet<T>(key: string): Promise<T | undefined> {
  try {
    if (inContent) return (await accountRequest({ message: 'privateStorage', operation: 'get', key })) ?? undefined
    const result = await chrome.storage.local.get([key])
    return result[key] as T | undefined
  } catch (error) {
    logger.error('storage:get failed', { key, error })
    return undefined
  }
}

/** Writes a value to chrome.storage.local. Throws on failure so callers can handle quota errors. */
export async function storageSet(key: string, value: unknown): Promise<void> {
  if (inContent) {
    if (!(await accountRequest({ message: 'privateStorage', operation: 'set', key, value })))
      throw new Error('STORAGE_WRITE')
    return
  }
  await chrome.storage.local.set({ [key]: value })
}

/** Removes one or more keys from chrome.storage.local. */
export async function storageRemove(keys: string | string[]): Promise<void> {
  try {
    if (inContent) {
      await accountRequest({
        message: 'privateStorage',
        operation: 'remove',
        keys: Array.isArray(keys) ? keys : [keys]
      })
      return
    }
    await chrome.storage.local.remove(keys)
  } catch (error) {
    logger.error('storage:remove failed', { keys, error })
  }
}

// A missing measurement must not bypass quota cleanup. / 无法测量时仍需执行容量检查。
export async function storageBytesInUse(): Promise<number | null> {
  try {
    if (inContent) return accountRequest({ message: 'privateStorage', operation: 'bytes' })
    const bytes = await chrome.storage.local.getBytesInUse(null)
    return Number.isFinite(bytes) && bytes >= 0 ? bytes : null
  } catch (error) {
    logger.warn('storage:bytes failed', { error })
    return null
  }
}

/** Reads all entries from chrome.storage.local (for cache scans). */
export async function storageGetAll(): Promise<Record<string, unknown>> {
  try {
    if (inContent) return (await accountRequest({ message: 'privateStorage', operation: 'scan' })) || {}
    return await chrome.storage.local.get(null)
  } catch (error) {
    logger.error('storage:getAll failed', { error })
    return {}
  }
}

// --- Change listeners ---

type StorageChangeCallback = (changes: { [key: string]: chrome.storage.StorageChange }, areaName: string) => void

/** Adds a listener for chrome.storage.local changes. Filters to local area only. */
export function onStorageChanged(callback: StorageChangeCallback): void {
  if (inContent) {
    stops.set(
      callback,
      watchKeys((key) => {
        void storageGet(key).then((newValue) => callback({ [key]: { newValue } }, 'local'))
      })
    )
    return
  }
  const wrappedCallback = (changes: { [key: string]: chrome.storage.StorageChange }, areaName: string) => {
    if (areaName === 'local') {
      callback(changes, areaName)
    }
  }
  listenerMap.set(callback, wrappedCallback)
  chrome.storage.onChanged.addListener(wrappedCallback)
}

/** Removes a previously registered storage change listener. */
export function offStorageChanged(callback: StorageChangeCallback): void {
  if (inContent) {
    stops.get(callback)?.()
    stops.delete(callback)
    return
  }
  const wrappedCallback = listenerMap.get(callback)
  if (wrappedCallback) {
    chrome.storage.onChanged.removeListener(wrappedCallback)
    listenerMap.delete(callback)
  }
}

const listenerMap = new WeakMap<StorageChangeCallback, StorageChangeCallback>()
