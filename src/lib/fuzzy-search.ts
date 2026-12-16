import type { SearchRanking } from './search-ranking'
import { initialPositions } from './search-initials'
import MiniSearch from 'minisearch'
import type { SearchResult } from '~types'
import { logger } from './logger'

interface IndexedRecord {
  id: string
  name: string
  label?: string
  apiName?: string
  description?: string
  searchTerms?: string
  type: string
  originalRecord: any
}

interface SearchIndexEntry {
  miniSearch: MiniSearch<IndexedRecord>
  records: Map<string, IndexedRecord>
  recent?: Map<string, SearchResult[]>
  lastUpdated: number
}

// Object browsing should not evict whole metadata types. Limits apply per content script.
// 浏览对象时不应挤出整类元数据。每个内容脚本独立限制索引数量。
const metadataIndexes = new Map<string, SearchIndexEntry>()
const childIndexes = new Map<string, SearchIndexEntry>()
const MAX_METADATA_INDEXES = 64
const MAX_CHILD_INDEXES = 32
const CHILD_TTL_MS = 2 * 60 * 60 * 1000

function indexPool(type: string) {
  return type.includes(':') ? childIndexes : metadataIndexes
}

function readIndex(type: string, host: string) {
  const pool = indexPool(type)
  const key = host + ':' + type
  const index = pool.get(key)
  if (!index) return
  // Move hits to the end without extending their lifetime. / 命中时移到末尾，保留原过期时间。
  pool.delete(key)
  if (pool === childIndexes) {
    const age = Date.now() - index.lastUpdated
    if (age < 0 || age >= CHILD_TTL_MS) return
  }
  pool.set(key, index)
  return index
}

const FIELD_BOOST = {
  name: 2.0,
  label: 1.5,
  apiName: 1.2,
  searchTerms: 1.0,
  description: 0.8
}

function createMiniSearchInstance(): MiniSearch<IndexedRecord> {
  return new MiniSearch<IndexedRecord>({
    fields: ['name', 'label', 'apiName', 'searchTerms', 'description'],
    searchOptions: {
      boost: FIELD_BOOST,
      fuzzy: 0.2,
      prefix: true,
      combineWith: 'AND'
    },
    tokenize: (text) => {
      if (!text) return []
      return text
        .toLowerCase()
        .split(/[\s_\-.,;|:/\\]+/)
        .filter((token) => token.length > 0)
    }
  })
}

function generateSearchTerms(name: string, label: string, apiName: string): string {
  const terms: string[] = []
  const seen = new Set<string>()

  const addTerm = (term: string) => {
    const normalized = term.toLowerCase().trim()
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized)
      terms.push(normalized)
    }
  }

  // Add original terms
  addTerm(name)
  addTerm(label)
  addTerm(apiName)

  // Add concatenated versions (remove spaces, underscores, hyphens)
  const concat = (str: string) => str.replace(/[\s_-]+/g, '').toLowerCase()
  addTerm(concat(name))
  addTerm(concat(label))
  addTerm(concat(apiName))

  // Add CamelCase split versions (e.g., "VendorContract" -> "vendor contract")
  const splitCamelCase = (str: string) => {
    return str
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .toLowerCase()
  }
  for (const value of new Set([name, apiName, label])) {
    if (!value) continue
    const words = splitCamelCase(value.replace(/__(c|mdt|r)$/i, ''))
    addTerm(words)
    const positions = initialPositions(value)
    if (positions.length >= 2) addTerm(positions.map((i) => value[i]).join(''))
  }

  return terms.join(' ')
}

function recordToIndexedRecord(record: any, metadataType: string): IndexedRecord {
  let name = ''
  let label = ''
  let apiName = ''
  let description = ''
  let actualType = metadataType

  if (metadataType.startsWith('Field:')) {
    actualType = 'CustomField'
    name = record.MasterLabel || record.Label || record.QualifiedApiName || ''
    label = record.MasterLabel || record.Label || ''
    apiName = record.QualifiedApiName || ''
    description = `${record.ObjectApiName || 'Object'}.${apiName} (${record.DataType || 'Field'})`
  } else if (metadataType.startsWith('CMDTRecord:')) {
    actualType = 'CustomMetadataType'
    name = record.MasterLabel || record.DeveloperName || ''
    label = record.MasterLabel || ''
    apiName = record.DeveloperName || ''
    description = record._parentLabel || record._parentType || ''
  } else if (metadataType.startsWith('CustomSettingRecord:')) {
    actualType = 'CustomSetting'
    name = record.Name || ''
    label = record.Name || ''
    apiName = record.Name || ''
    description = record._parentLabel || record._parentType || ''
  } else {
    switch (metadataType) {
      case 'ApexClass':
      case 'ApexTrigger':
        name = record.Name || ''
        apiName = record.Name || ''
        break
      case 'LightningComponentBundle':
      case 'AuraDefinitionBundle':
        name = record.MasterLabel || record.DeveloperName || ''
        label = record.MasterLabel || ''
        apiName = record.DeveloperName || ''
        break
      case 'CustomObject':
        name = record.Label || record.QualifiedApiName || ''
        label = record.Label || ''
        apiName = record.QualifiedApiName || ''
        break
      case 'CustomField':
        name = record.MasterLabel || record.QualifiedApiName || ''
        label = record.MasterLabel || ''
        apiName = record.QualifiedApiName || ''
        description = `${record.DataType || ''} in ${record.ObjectApiName || ''}`
        break
      case 'Flow':
        name = record.MasterLabel || ''
        label = record.MasterLabel || ''
        description = `v${record.VersionNumber || ''} - ${record.Status || ''}`
        break
      case 'User':
        name = record.Name || ''
        label = record.Email || ''
        apiName = record.Username || ''
        description = record.FederationIdentifier || ''
        break
      case 'PermissionSet':
        name = record.Label || record.Name || ''
        label = record.Label || ''
        apiName = record.Name || ''
        break
      case 'Profile':
        name = record.Name || ''
        break
      case 'CustomLabel':
        name = record.MasterLabel || record.Name || ''
        label = record.MasterLabel || ''
        apiName = record.Name || ''
        // Store full Value for search indexing (truncate only for display in toSearchResult)
        description = record.Value || ''
        break
      case 'CustomMetadataType':
        if (record._isTypeDefinition) {
          // Custom Metadata Type definition (object)
          name = record.MasterLabel || record.DeveloperName || ''
          label = record.MasterLabel || ''
          apiName = record.QualifiedApiName || record.DeveloperName || ''
          description = 'Custom Metadata Type'
        } else {
          // Custom Metadata Type record
          name = record.MasterLabel || record.DeveloperName || ''
          label = record.MasterLabel || ''
          apiName = record.DeveloperName || ''
          description = record._parentLabel || record._parentType || ''
        }
        break
      case 'CustomSetting':
        name = record.Label || record.QualifiedApiName || ''
        label = record.Label || ''
        apiName = record.QualifiedApiName || record.DeveloperName || ''
        break
      case 'Report':
        name = record.Name || ''
        apiName = record.DeveloperName || ''
        description = record.FolderName || ''
        break
      case 'Dashboard':
        name = record.Title || ''
        apiName = record.DeveloperName || ''
        description = record.FolderName || ''
        break
      default:
        name = record.Name || record.QualifiedApiName || record.MasterLabel || ''
    }
  }

  // Generate unique ID based on type
  let id: string
  if (metadataType.startsWith('Field:')) {
    // Field ID: ObjectName.FieldName for uniqueness
    id = `${record.ObjectApiName || 'Unknown'}.${record.QualifiedApiName || name}`
  } else if (metadataType.startsWith('CMDTRecord:')) {
    // CMDT Record ID: ParentType.DeveloperName for uniqueness
    id = `${record._parentType || 'Unknown'}.${record.DeveloperName || name}`
  } else if (metadataType.startsWith('CustomSettingRecord:')) {
    // Custom Setting Record ID: use actual record Id
    id = record.Id || `${record._parentType || 'Unknown'}.${record.Name || name}`
  } else {
    id = record.Id || record.DurableId || record.QualifiedApiName || `${metadataType}-${name}`
  }

  const searchTerms = generateSearchTerms(name, label, apiName)
  return { id, name, label, apiName, description, searchTerms, type: actualType, originalRecord: record }
}

export function buildSearchIndex(metadataType: string, records: any[], sfHost: string): void {
  const indexKey = `${sfHost}:${metadataType}`
  const miniSearch = createMiniSearchInstance()
  const recordsMap = new Map<string, IndexedRecord>()

  for (const record of records) {
    const indexed = recordToIndexedRecord(record, metadataType)
    if (!recordsMap.has(indexed.id)) {
      recordsMap.set(indexed.id, indexed)
    }
  }

  miniSearch.addAll(Array.from(recordsMap.values()))

  const pool = indexPool(metadataType)
  const capacity = pool === childIndexes ? MAX_CHILD_INDEXES : MAX_METADATA_INDEXES
  pool.delete(indexKey)
  if (pool.size >= capacity) {
    const oldest = pool.keys().next()
    if (!oldest.done) pool.delete(oldest.value)
  }
  pool.set(indexKey, {
    miniSearch,
    records: recordsMap,
    lastUpdated: Date.now()
  })

  logger.debug('index:build', { type: metadataType, count: recordsMap.size })
}

interface SearchIndexOptions {
  useFuzzy?: boolean
  limit?: number
  ranking?: SearchRanking
  hideManagedPackage?: boolean
}

export interface ParsedQuery {
  searchTerm: string
  filterTerm: string | null
  isExactMatch: boolean
}

export function parseSearchQuery(query: string): ParsedQuery {
  let searchTerm = query.trim()
  let filterTerm: string | null = null
  let isExactMatch = false

  // Check for pipe filter: "search | filter"
  const pipeIndex = searchTerm.indexOf('|')
  if (pipeIndex !== -1) {
    filterTerm = searchTerm
      .slice(pipeIndex + 1)
      .trim()
      .toLowerCase()
    searchTerm = searchTerm.slice(0, pipeIndex).trim()
    if (!filterTerm) filterTerm = null
  }

  // Check for exact match: "term"
  if (searchTerm.startsWith('"') && searchTerm.endsWith('"') && searchTerm.length > 2) {
    isExactMatch = true
    searchTerm = searchTerm.slice(1, -1)
  }

  return { searchTerm, filterTerm, isExactMatch }
}

function matchesFilter(result: SearchResult, filter: string): boolean {
  const name = (result.name || '').toLowerCase()
  const description = (result.description || '').toLowerCase()
  return name.includes(filter) || description.includes(filter)
}

function isManagedPackage(record: any): boolean {
  const ns = record.NamespacePrefix
  return ns !== null && ns !== undefined && ns !== ''
}

export function searchIndex(
  query: string,
  metadataType: string,
  sfHost: string,
  useFuzzyOrOptions: boolean | SearchIndexOptions = true
): SearchResult[] {
  const options: SearchIndexOptions =
    typeof useFuzzyOrOptions === 'boolean' ? { useFuzzy: useFuzzyOrOptions } : useFuzzyOrOptions
  const { useFuzzy = true, hideManagedPackage = true } = options

  const index = readIndex(metadataType, sfHost)

  if (!index) {
    logger.debug('index:missing', { type: metadataType })
    return []
  }

  // Parse query for exact match and filter
  const { searchTerm, filterTerm, isExactMatch } = parseSearchQuery(query)

  const limit = options.limit ?? Infinity
  if (limit <= 0) return []
  const lower = searchTerm.toLowerCase()
  const ranking = options.ranking
  const weights = ranking?.weights.get(index.records.values().next().value?.type ?? metadataType)
  const context = metadataType === 'CustomObject' ? options.ranking?.objectApiName : undefined
  const bonus = (row: IndexedRecord) =>
    (weights?.get(row.id) ?? 0) + (context && row.apiName?.toLowerCase() === context ? 20 : 0)
  const include = (row: IndexedRecord) => !hideManagedPackage || !isManagedPackage(row.originalRecord)
  if (!searchTerm || isExactMatch) {
    const results: SearchResult[] = []
    for (const row of index.records.values()) {
      if (!include(row)) continue
      if (
        searchTerm &&
        row.name.toLowerCase() !== lower &&
        row.apiName?.toLowerCase() !== lower &&
        row.label?.toLowerCase() !== lower
      )
        continue
      const result = toSearchResult(row)
      if (filterTerm && !matchesFilter(result, filterTerm)) continue
      results.push(result)
      if (results.length >= limit) break
    }
    return results
  }

  // Reuse up to three broad searches per large index. Rebuilding the index drops these results.
  // 大型索引仅复用三次宽泛搜索的结果，重建索引时同步丢弃。
  const memoKey =
    index.records.size >= 5000 && limit <= 100 && query.length <= 128
      ? JSON.stringify([query, useFuzzy, hideManagedPackage, limit, context, weights && [...weights]])
      : undefined
  const cached = memoKey && index.recent?.get(memoKey)
  if (cached) return cached.map((row) => ({ ...row }))
  const hits = index.miniSearch.search(searchTerm, {
    fuzzy: useFuzzy ? (term) => (term.length <= 3 ? false : 0.2) : false,
    prefix: true,
    boost: FIELD_BOOST,
    combineWith: 'AND'
  })
  // Retain the first K ordinary hits per tier plus personalized candidates beyond the cutoff.
  // 每档保留前 K 条普通命中，并额外考虑截断位置之后的个性化候选项。
  const counts = new Map<number, number>()
  const ranked: SearchResult[] = []
  let promoted = false
  for (const hit of hits) {
    const row = index.records.get(hit.id)
    if (!row || !include(row)) continue
    const api = row.apiName?.toLowerCase()
    let boost = 0
    if (api === lower) boost = 10000
    else if (row.name.toLowerCase() === lower || row.label?.toLowerCase() === lower) boost = 5000
    else if (api?.startsWith(lower)) boost = 1000
    const count = counts.get(boost) ?? 0
    const extra = ranking && boost < 5000 ? bonus(row) : 0
    if (!extra && count >= limit) continue
    // Keep relevance below 900 so a local bonus cannot overtake the next tier.
    // 将相关性分数限制在 900 以下，确保本地加分不会跨越匹配层级。
    const result = toSearchResult(row, hit.score / (1 + hit.score / 900) + boost + extra)
    if (filterTerm && !matchesFilter(result, filterTerm)) continue
    if (extra) promoted = true
    else counts.set(boost, count + 1)
    ranked.push(result)
  }
  if (promoted || counts.size > 1) ranked.sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
  const page = ranked.length > limit ? ranked.slice(0, limit) : ranked
  if (memoKey && hits.length >= 1000) {
    const recent = (index.recent ??= new Map<string, SearchResult[]>())
    const oldest = recent.keys().next()
    if (recent.size >= 3 && !oldest.done) recent.delete(oldest.value)
    recent.set(
      memoKey,
      page.map((row) => ({ ...row }))
    )
  }
  return page
}

function toSearchResult(indexed: IndexedRecord, score?: number): SearchResult {
  const record = indexed.originalRecord

  const result: SearchResult = {
    id: indexed.id,
    name: indexed.name,
    type: indexed.type,
    namespace: record.NamespacePrefix || undefined,
    lastModified: record.LastModifiedDate || undefined,
    metadata: record,
    score
  }

  switch (indexed.type) {
    case 'CustomObject':
      result.description = record.QualifiedApiName !== record.Label ? record.QualifiedApiName : undefined
      break
    case 'CustomField':
      result.description = indexed.description
      break
    case 'User': {
      const parts = [record.Username]
      if (record.Email) parts.push(record.Email)
      if (record.Profile?.Name) parts.push(record.Profile.Name)
      if (record.UserRole?.Name) parts.push(record.UserRole.Name)
      if (record.IsActive === false) parts.push('Inactive')
      result.description = parts.join(' | ')
      break
    }
    case 'Flow':
      result.description = indexed.description
      break
    case 'PermissionSet':
      result.description = record.Name !== record.Label ? record.Name : undefined
      break
    case 'LightningComponentBundle':
    case 'AuraDefinitionBundle':
      result.description = record.DeveloperName !== record.MasterLabel ? record.DeveloperName : undefined
      break
    case 'CustomLabel': {
      const value = indexed.description || ''
      result.description = value.length > 80 ? value.substring(0, 80) + '...' : value
      break
    }
    case 'CustomMetadataType':
      if (record._isTypeDefinition) {
        result.description =
          record.QualifiedApiName !== record.MasterLabel ? record.QualifiedApiName : 'Custom Metadata Type'
      } else {
        result.description = indexed.description
      }
      break
    case 'CustomSetting':
      if (record._isSettingDefinition) {
        // Always show QualifiedApiName for Tab autocomplete
        result.description = record.QualifiedApiName || 'Custom Setting'
      } else {
        result.description = indexed.description
      }
      break
    case 'Report': {
      const parts: string[] = []
      if (record.FolderName) parts.push(record.FolderName)
      if (record.LastModifiedBy?.Name) parts.push(record.LastModifiedBy.Name)
      result.description = parts.join(' | ') || undefined
      break
    }
    case 'Dashboard': {
      const parts: string[] = []
      if (record.FolderName) parts.push(record.FolderName)
      if (record.LastModifiedBy?.Name) parts.push(record.LastModifiedBy.Name)
      result.description = parts.join(' | ') || undefined
      break
    }
  }

  return result
}

export function clearSearchIndex(metadataType: string, sfHost: string): void {
  const indexKey = `${sfHost}:${metadataType}`
  indexPool(metadataType).delete(indexKey)
  const children: Record<string, string> = {
    CustomObject: 'Field',
    CustomMetadataType: 'CMDTRecord',
    CustomSetting: 'CustomSettingRecord'
  }
  const child = children[metadataType]
  if (child) {
    for (const key of childIndexes.keys()) {
      if (key.startsWith(sfHost + ':' + child + ':')) childIndexes.delete(key)
    }
  }
}

export function clearAllSearchIndexes(host?: string): void {
  if (host) {
    for (const pool of [metadataIndexes, childIndexes]) {
      for (const key of pool.keys()) if (key.startsWith(host + ':')) pool.delete(key)
    }
    return
  }
  metadataIndexes.clear()
  childIndexes.clear()
}

export function hasSearchIndex(metadataType: string, sfHost: string): boolean {
  return readIndex(metadataType, sfHost) !== undefined
}
