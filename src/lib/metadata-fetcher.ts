import { failureStatus } from './search-guidance'
// Metadata fetching, pagination, and cache management
// Extracted from salesforce-api.ts for independent testability

import { sfRest, API_VERSION } from './auth'
import { MetadataCache } from './metadata-cache'
import { METADATA_TYPES } from './metadata-types'
import { logger } from './logger'
import { t } from './i18n'
import { markTypeUnsupported } from './unsupported-types'
import { normalizeHost, escapeSoqlLiteral } from './domain-utils'
import { buildSearchIndex, hasSearchIndex } from './fuzzy-search'

export interface FetchOptions {
  signal?: AbortSignal
  maxRecords?: number
  onBatch?: (records: Record<string, unknown>[]) => Promise<void>
  skipLocalCollection?: boolean
}

interface SfQueryResponse<T> {
  records: T[]
  totalSize?: number
  done: boolean
  nextRecordsUrl?: string
}

// Types that use regular REST API (not Tooling API)
const REST_API_TYPES = ['CustomObject', 'CustomSetting', 'User', 'Report', 'Dashboard']

// Types that should always fetch fresh data (no cache)
const REALTIME_TYPES: string[] = ['CustomLabel']

function isStaleCustomObjectCache(metadataType: string, data: Record<string, unknown>[]): boolean {
  return (
    metadataType === 'CustomObject' &&
    data.some((record) => !Object.prototype.hasOwnProperty.call(record, 'IsCustomSetting'))
  )
}

export async function fetchAllPages<T extends Record<string, unknown> = Record<string, unknown>>(
  sfHost: string,
  initialPath: string,
  options: FetchOptions = {}
): Promise<T[]> {
  const { maxRecords = Infinity, onBatch, skipLocalCollection = false } = options

  const allRecords: T[] = []
  let path: string | null = initialPath
  let totalSize: number | null = null
  let fetchedCount = 0

  while (path) {
    options.signal?.throwIfAborted()
    const data: SfQueryResponse<T> = await sfRest<SfQueryResponse<T>>(sfHost, path, { signal: options.signal })
    options.signal?.throwIfAborted()
    const records: T[] = data.records || []

    if (totalSize === null && data.totalSize !== undefined) {
      totalSize = data.totalSize
      logger.debug('fetch:start', { total: totalSize })
    }

    if (records.length > 0) {
      const remaining = maxRecords - fetchedCount
      const batchToProcess = records.slice(0, Math.min(records.length, remaining))
      fetchedCount += batchToProcess.length

      if (onBatch) {
        await onBatch(batchToProcess as unknown as Record<string, unknown>[])
      }

      if (!skipLocalCollection) {
        allRecords.push(...batchToProcess)
      }

      if (totalSize && totalSize > 2000) {
        logger.debug('fetch:progress', {
          fetched: fetchedCount,
          total: totalSize,
          percent: Math.round((fetchedCount / totalSize) * 100)
        })
      }

      if (fetchedCount >= maxRecords) {
        logger.debug('fetch:limit-reached', { fetched: fetchedCount, max: maxRecords })
        break
      }
    }

    path = data.nextRecordsUrl || null
  }

  logger.debug('fetch:complete', { total: fetchedCount })
  return allRecords
}

export async function fetchMetadataFromAPI(metadataType: string, sfHost: string): Promise<Record<string, unknown>[]> {
  const host = normalizeHost(sfHost)

  if (metadataType === 'CustomMetadataType') {
    return await fetchCustomMetadataTypes(host)
  }

  if (metadataType === 'CustomSetting') {
    return await fetchCustomSettings(host)
  }

  const config = METADATA_TYPES[metadataType]
  if (!config) {
    throw new Error(t('Unknown metadata type: {type}', { type: metadataType }))
  }

  const start = Date.now()
  const apiPath = REST_API_TYPES.includes(metadataType) ? 'query' : 'tooling/query'
  const queryPath = `/services/data/v${API_VERSION}/${apiPath}?q=${encodeURIComponent(config.query)}`

  logger.debug('fetch:soql', { type: metadataType, api: apiPath, query: config.query })

  try {
    const records = await fetchAllPages(host, queryPath)
    logger.debug('fetch:metadata', { type: metadataType, count: records.length, ms: Date.now() - start })
    return records
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes('INVALID_TYPE') || message.includes('not supported')) {
      logger.warn('fetch:metadata:unsupported', { type: metadataType, host })
      await markTypeUnsupported(host, metadataType)
      return []
    }
    throw error
  }
}

interface CmdtTypeRecord extends Record<string, unknown> {
  DurableId: string
  QualifiedApiName: string
  Label: string
}

async function fetchCustomMetadataTypes(sfHost: string): Promise<Record<string, unknown>[]> {
  const start = Date.now()
  const typeQuery = `SELECT DurableId, QualifiedApiName, Label, NamespacePrefix FROM EntityDefinition WHERE QualifiedApiName LIKE '%__mdt' ORDER BY QualifiedApiName ASC LIMIT 500`
  const queryPath = `/services/data/v${API_VERSION}/query?q=${encodeURIComponent(typeQuery)}`

  logger.debug('fetch:cmdt:types', { query: typeQuery })
  const types = await fetchAllPages<CmdtTypeRecord>(sfHost, queryPath)
  logger.debug('fetch:cmdt:types:result', { count: types.length, types: types.map((t) => t.QualifiedApiName) })

  const allRecords: Record<string, unknown>[] = []
  for (const t of types) {
    allRecords.push({
      ...t,
      Id: t.DurableId,
      MasterLabel: t.Label || t.QualifiedApiName.replace('__mdt', '').replace(/_/g, ' '),
      _isTypeDefinition: true,
      _recordType: 'TypeDefinition'
    })
  }

  logger.debug('fetch:metadata', { type: 'CustomMetadataType', count: allRecords.length, ms: Date.now() - start })
  return allRecords
}

interface CustomSettingRecord extends Record<string, unknown> {
  DurableId: string
  QualifiedApiName: string
  DeveloperName: string
  Label: string
  NamespacePrefix: string | null
}

async function fetchCustomSettings(sfHost: string): Promise<Record<string, unknown>[]> {
  const start = Date.now()
  const typeQuery = `SELECT DurableId, QualifiedApiName, DeveloperName, Label, NamespacePrefix FROM EntityDefinition WHERE IsCustomSetting = true ORDER BY QualifiedApiName ASC LIMIT 2000`
  const queryPath = `/services/data/v${API_VERSION}/query?q=${encodeURIComponent(typeQuery)}`

  logger.debug('fetch:custom-setting:types', { query: typeQuery })
  const types = await fetchAllPages<CustomSettingRecord>(sfHost, queryPath)
  logger.debug('fetch:custom-setting:types:result', { count: types.length })

  const allRecords: Record<string, unknown>[] = []
  for (const t of types) {
    allRecords.push({
      ...t,
      Id: t.DurableId,
      _isSettingDefinition: true,
      _recordType: 'SettingDefinition'
    })
  }

  logger.debug('fetch:metadata', { type: 'CustomSetting', count: allRecords.length, ms: Date.now() - start })
  return allRecords
}

interface FieldRecord extends Record<string, unknown> {
  Id: string
  DurableId: string
  QualifiedApiName: string
  Label: string
  DataType: string
  EntityDefinition: { QualifiedApiName: string } | null
}

export async function fetchFieldsForObject(objectApiName: string, sfHost: string): Promise<Record<string, unknown>[]> {
  const host = normalizeHost(sfHost)
  const start = Date.now()
  const escapedName = escapeSoqlLiteral(objectApiName)
  const query = `SELECT Id, DurableId, QualifiedApiName, Label, DataType, Length, IsNillable, EntityDefinition.QualifiedApiName FROM FieldDefinition WHERE EntityDefinition.QualifiedApiName = '${escapedName}' ORDER BY QualifiedApiName ASC`
  const queryPath = `/services/data/v${API_VERSION}/tooling/query?q=${encodeURIComponent(query)}`

  try {
    const records = await fetchAllPages<FieldRecord>(host, queryPath)
    const fields = records.map((field) => ({
      ...field,
      MasterLabel: field.Label,
      ObjectApiName: field.EntityDefinition?.QualifiedApiName || objectApiName
    }))

    logger.debug('fetch:fields', { object: objectApiName, count: fields.length, ms: Date.now() - start })
    return fields
  } catch (error) {
    if (failureStatus(error) !== undefined) throw error
    logger.error('fetch:fields failed', { object: objectApiName, error })
    return []
  }
}

interface CmdtRecord extends Record<string, unknown> {
  Id: string
  DeveloperName: string
  MasterLabel: string
  NamespacePrefix: string | null
}

async function fetchRecordsForCMDT(cmdtApiName: string, sfHost: string): Promise<Record<string, unknown>[]> {
  const host = normalizeHost(sfHost)
  const start = Date.now()
  const query = `SELECT Id, DeveloperName, MasterLabel, NamespacePrefix FROM ${cmdtApiName} ORDER BY MasterLabel ASC LIMIT 2000`
  const queryPath = `/services/data/v${API_VERSION}/query?q=${encodeURIComponent(query)}`

  try {
    const records = await fetchAllPages<CmdtRecord>(host, queryPath)
    const enrichedRecords = records.map((record) => ({
      ...record,
      _parentType: cmdtApiName,
      _parentLabel: cmdtApiName.replace('__mdt', '').replace(/_/g, ' '),
      _isTypeDefinition: false,
      _recordType: 'Record'
    }))

    logger.debug('fetch:cmdt-records', { cmdt: cmdtApiName, count: enrichedRecords.length, ms: Date.now() - start })
    return enrichedRecords
  } catch (error) {
    if (failureStatus(error) !== undefined) throw error
    logger.error('fetch:cmdt-records failed', { cmdt: cmdtApiName, error })
    return []
  }
}

interface CustomSettingDataRecord extends Record<string, unknown> {
  Id: string
  Name: string
  SetupOwnerId: string
}

async function fetchRecordsForCustomSetting(
  settingApiName: string,
  sfHost: string
): Promise<Record<string, unknown>[]> {
  const host = normalizeHost(sfHost)
  const start = Date.now()
  const query = `SELECT Id, Name, SetupOwnerId FROM ${settingApiName} ORDER BY Name ASC`
  const queryPath = `/services/data/v${API_VERSION}/query?q=${encodeURIComponent(query)}`

  try {
    const records = await fetchAllPages<CustomSettingDataRecord>(host, queryPath)
    const enrichedRecords = records.map((record) => ({
      ...record,
      _parentType: settingApiName,
      _parentLabel: settingApiName.replace('__c', '').replace(/_/g, ' '),
      _isSettingDefinition: false,
      _recordType: 'Record'
    }))

    logger.debug('fetch:custom-setting-records', {
      setting: settingApiName,
      count: enrichedRecords.length,
      ms: Date.now() - start
    })
    return enrichedRecords
  } catch (error) {
    if (failureStatus(error) !== undefined) throw error
    logger.error('fetch:custom-setting-records failed', { setting: settingApiName, error })
    return []
  }
}

const pendingIndexes = new Map<string, Promise<void>>()

// Index builds outlive the initiating query and can serve the next one. / 索引构建独立于发起查询，供后续查询复用。
function shareBuild(key: string, build: () => Promise<void>): Promise<void> {
  const pending = pendingIndexes.get(key)
  if (pending) return pending
  const load = build().finally(() => pendingIndexes.delete(key))
  pendingIndexes.set(key, load)
  return load
}

async function ensureChildIndex(
  type: string,
  name: string,
  host: string,
  fetchRows: (name: string, host: string) => Promise<Record<string, unknown>[]>
) {
  const index = type + ':' + name
  if (hasSearchIndex(index, host)) return
  const cache = MetadataCache.getInstance()
  const epoch = cache.epoch
  const parent = type === 'Field' ? 'CustomObject' : type === 'CMDTRecord' ? 'CustomMetadataType' : 'CustomSetting'
  const revision = cache.revision(host, parent)
  await shareBuild(JSON.stringify([host, index, epoch, revision]), async () => {
    const rows = await fetchRows(name, host)
    if (rows.length && epoch === cache.epoch && revision === cache.revision(host, parent))
      buildSearchIndex(index, rows, host)
  })
}

export function ensureFieldIndex(name: string, host: string) {
  return ensureChildIndex('Field', name, host, fetchFieldsForObject)
}

export function ensureCMDTRecordIndex(name: string, host: string) {
  return ensureChildIndex('CMDTRecord', name, host, fetchRecordsForCMDT)
}

export function ensureCustomSettingRecordIndex(name: string, host: string) {
  return ensureChildIndex('CustomSettingRecord', name, host, fetchRecordsForCustomSetting)
}

export async function ensureMetadataIndex(metadataType: string, sfHost: string): Promise<void> {
  const host = normalizeHost(sfHost)
  const cache = MetadataCache.getInstance()
  const epoch = cache.epoch
  const revision = cache.revision(host, metadataType)
  const key = JSON.stringify([host, metadataType, epoch, revision])
  const pending = pendingIndexes.get(key)
  if (pending) return pending
  if (!REALTIME_TYPES.includes(metadataType) && hasSearchIndex(metadataType, host) && cache.isFresh(host, metadataType))
    return
  await shareBuild(key, async () => {
    const { data } = await getMetadataWithCache(metadataType, host)
    if (cache.epoch !== epoch) return
    if (cache.revision(host, metadataType) !== revision) {
      // Prefer a concurrent writer's data over our older response. / 优先使用其他标签页刚写入的数据。
      const latest = await cache.get(host, metadataType)
      if (latest && cache.epoch === epoch) buildSearchIndex(metadataType, latest, host)
      return
    }
    buildSearchIndex(metadataType, data, host)
  })
}

export async function getMetadataWithCache(
  metadataType: string,
  sfHost: string,
  forceRefresh = false
): Promise<{ data: Record<string, unknown>[]; fromCache: boolean }> {
  const cache = MetadataCache.getInstance()
  const cacheKey = normalizeHost(sfHost)

  const epoch = cache.epoch
  const revision = cache.revision(cacheKey, metadataType)
  const currentRevision = () => cache.epoch === epoch && cache.revision(cacheKey, metadataType) === revision
  const skipCache = forceRefresh || REALTIME_TYPES.includes(metadataType)

  if (!skipCache) {
    const cachedData = await cache.get(
      cacheKey,
      metadataType,
      async (current) => {
        const fresh = await fetchMetadataFromAPI(metadataType, cacheKey)
        if (!current() || !currentRevision()) return
        await cache.set(cacheKey, metadataType, fresh)
        if (currentRevision()) buildSearchIndex(metadataType, fresh, cacheKey)
      },
      (data) => !isStaleCustomObjectCache(metadataType, data)
    )
    if (cachedData) return { data: cachedData, fromCache: true }
  }

  if (!currentRevision()) return { data: [], fromCache: false }
  const freshData = await fetchMetadataFromAPI(metadataType, sfHost)

  if (currentRevision() && !REALTIME_TYPES.includes(metadataType)) {
    await cache.set(cacheKey, metadataType, freshData)
  }

  return { data: freshData, fromCache: false }
}
