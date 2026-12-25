// Search orchestration - coordinates metadata search across types, dot-notation, and realtime queries

import { rememberFailure, indexFailure } from './search-guidance'
import type { SearchResult } from '~types'
import { getSession, API_VERSION } from './auth'
import { logger } from './logger'
import { t } from './i18n'
import { normalizeHost, escapeSoql } from './domain-utils'
import { rankLiveResults, type SearchRanking } from './search-ranking'
import { searchIndex, hasSearchIndex } from './fuzzy-search'
import {
  parseProfileDotNotation,
  buildProfileSubMenu,
  queryProfileUsers,
  queryProfileObjectPermissions,
  queryProfileFieldPermissions,
  queryProfileCustomPermissions,
  queryProfileApexClassAccess,
  queryProfileVFPageAccess,
  queryProfileConnectedApps,
  queryProfileAssignedApps,
  filterProfileSubData
} from './profile-search'
import {
  fetchAllPages,
  ensureCMDTRecordIndex,
  ensureCustomSettingRecordIndex,
  ensureFieldIndex,
  ensureMetadataIndex
} from './metadata-fetcher'

interface SfUserSearchRecord extends Record<string, unknown> {
  Id: string
  Name: string
  Username: string
  Email: string
  FederationIdentifier: string | null
  IsActive: boolean
  Profile: { Name: string } | null
  UserRole: { Name: string } | null
}

interface SfGroupSearchRecord extends Record<string, unknown> {
  Id: string
  Name: string
  DeveloperName: string
  Email?: string
}

interface SearchContext {
  apiHost: string
  signal?: AbortSignal
  limit?: number
  ranking?: SearchRanking
  useFuzzy: boolean
  hideManagedPackage: boolean
}

interface DotNotationResult {
  objectName: string
  fieldQuery: string
  isCMDT: boolean
}

function parseDotNotation(query: string): DotNotationResult | null {
  const dotIndex = query.indexOf('.')
  if (dotIndex === -1) return null
  const objectName = query.substring(0, dotIndex).trim()
  const fieldQuery = query.substring(dotIndex + 1).trim()
  if (objectName.length === 0) return null
  return { objectName, fieldQuery, isCMDT: objectName.toLowerCase().endsWith('__mdt') }
}

/**
 * Main search entry point - dispatches to dot-notation, realtime, or cached index search
 * based on query format and selected metadata types.
 */
export async function searchSalesforceMetadata(
  query: string,
  selectedTypes: string[],
  sfHost: string,
  options: {
    ranking?: SearchRanking
    limit?: number
    signal?: AbortSignal
    useFuzzy?: boolean
    hideManagedPackage?: boolean
  } = {}
): Promise<Record<string, SearchResult[]>> {
  const { ranking, limit, signal, useFuzzy = true, hideManagedPackage = true } = options

  if (!sfHost) {
    logger.error('searchSalesforceMetadata: missing sfHost')
    return {}
  }

  if (signal?.aborted) return {}
  const session = await getSession(sfHost)
  if (signal?.aborted) return {}
  if (!session) {
    rememberFailure(signal, 401)
    logger.error('searchSalesforceMetadata: no session', { host: sfHost })
    return {}
  }

  const apiHost = normalizeHost(session.hostname)
  const types = [...new Set(selectedTypes)]
  const realtime = types.filter((type) => ['User', 'Queue', 'Group'].includes(type))
  const indexed = types.filter((type) => !realtime.includes(type))
  const [live, metadata] = await Promise.all([
    Promise.all(
      query.trim()
        ? realtime.map(async (type) => {
            try {
              const rows =
                type === 'User'
                  ? await searchUsersRealtime(query, apiHost, signal)
                  : await searchGroupsRealtime(query, type === 'Queue' ? 'Queue' : 'Regular', apiHost, signal)
              return [type, rankLiveResults(rows, query, ranking)] as const
            } catch (error) {
              logger.error('search:realtime', { type, error })
              return [type, [] as SearchResult[]] as const
            }
          })
        : []
    ),
    searchIndexedTypes(query, indexed, { apiHost, signal, useFuzzy, hideManagedPackage, limit, ranking })
  ])
  if (signal?.aborted) return {}
  return { ...Object.fromEntries(live), ...metadata }
}

async function searchIndexedTypes(query: string, selectedTypes: string[], context: SearchContext) {
  const dot = parseDotNotation(query)
  if (dot) {
    const result = await handleDotNotationSearch(dot, query, selectedTypes, context)
    if (result) return result
  }
  return searchMetadataTypes(query, selectedTypes, context)
}

/** Returns null if the dot-notation doesn't match any special handler (falls through to normal search). */
async function handleDotNotationSearch(
  dotNotation: DotNotationResult,
  query: string,
  selectedTypes: string[],
  context: SearchContext
): Promise<Record<string, SearchResult[]> | null> {
  const { apiHost, signal, useFuzzy, hideManagedPackage, limit, ranking } = context
  const { objectName, fieldQuery, isCMDT } = dotNotation
  const results: Record<string, SearchResult[]> = {}

  // CMDT record search: "MyType__mdt.RecordName"
  if (isCMDT && selectedTypes.includes('CustomMetadataType')) {
    logger.debug('search:cmdt-record', { cmdt: objectName, query: fieldQuery })
    try {
      await ensureCMDTRecordIndex(objectName, apiHost)
      if (signal?.aborted) return {}
      results['CustomMetadataType'] = hasSearchIndex(`CMDTRecord:${objectName}`, apiHost)
        ? searchIndex(fieldQuery, `CMDTRecord:${objectName}`, apiHost, { useFuzzy, hideManagedPackage, limit, ranking })
        : []
    } catch (error) {
      indexFailure(signal, error)
      logger.error('search:cmdt-record failed', { cmdt: objectName, error })
      results['CustomMetadataType'] = []
    }
    await mergeOtherTypes(results, query, selectedTypes, 'CustomMetadataType', context)
    return results
  }

  // Custom Setting record search: "MySetting__c.RecordName"
  if (!isCMDT && selectedTypes.includes('CustomSetting')) {
    const isCustomSetting = await checkIsCustomSetting(objectName, apiHost)
    if (signal?.aborted) return {}
    if (isCustomSetting) {
      logger.debug('search:custom-setting-record', { setting: objectName, query: fieldQuery })
      try {
        await ensureCustomSettingRecordIndex(objectName, apiHost)
        if (signal?.aborted) return {}
        results['CustomSetting'] = hasSearchIndex(`CustomSettingRecord:${objectName}`, apiHost)
          ? searchIndex(fieldQuery, `CustomSettingRecord:${objectName}`, apiHost, {
              useFuzzy,
              hideManagedPackage,
              limit,
              ranking
            })
          : []
      } catch (error) {
        indexFailure(signal, error)
        logger.error('search:custom-setting-record failed', { setting: objectName, error })
        results['CustomSetting'] = []
      }
      await mergeOtherTypes(results, query, selectedTypes, 'CustomSetting', context)
      return results
    }
  }

  // Profile sub-data search: "System Administrator.Users.john"
  if (!isCMDT && selectedTypes.includes('Profile')) {
    const profileResult = await handleProfileDotSearch(query, selectedTypes, context)
    if (profileResult) return profileResult
  }

  // Field search: "Account.Name" or "account."
  if (!isCMDT && selectedTypes.includes('CustomField')) {
    logger.debug('search:field', { object: objectName, query: fieldQuery })
    try {
      await ensureFieldIndex(objectName, apiHost)
      if (signal?.aborted) return {}
      results['CustomField'] = hasSearchIndex(`Field:${objectName}`, apiHost)
        ? searchIndex(fieldQuery, `Field:${objectName}`, apiHost, { useFuzzy, hideManagedPackage, limit, ranking })
        : []
    } catch (error) {
      indexFailure(signal, error)
      logger.error('search:field failed', { object: objectName, error })
      results['CustomField'] = []
    }
    await mergeOtherTypes(results, query, selectedTypes, 'CustomField', context)
    return results
  }

  return null
}

/** Profile dot-notation: returns null if the query doesn't match a cached profile name. */
async function handleProfileDotSearch(
  query: string,
  selectedTypes: string[],
  context: SearchContext
): Promise<Record<string, SearchResult[]> | null> {
  const { apiHost, signal } = context
  try {
    await ensureMetadataIndex('Profile', apiHost)
  } catch (error) {
    indexFailure(signal, error)
    logger.error('search:profile-index', { error })
    return null
  }
  if (signal?.aborted) return {}
  const cachedProfiles = searchIndex('', 'Profile', apiHost, { useFuzzy: false, hideManagedPackage: false }).map(
    (r) => ({ id: r.id, name: r.name })
  )

  const profileDot = parseProfileDotNotation(query, cachedProfiles)
  if (!profileDot) return null

  const { profileId, profileName, subCategory, filter } = profileDot
  const results: Record<string, SearchResult[]> = {}

  if (!subCategory) {
    logger.debug('search:profile-submenu', { profile: profileName })
    let subMenu = buildProfileSubMenu(profileId, profileName)
    if (filter) {
      subMenu = subMenu.filter((item) => item.name.toLowerCase().includes(filter.toLowerCase()))
    }
    results['Profile'] = subMenu
  } else {
    logger.debug('search:profile-subdata', { profile: profileName, subCategory, filter })
    let subResults = await dispatchProfileSubQuery(subCategory, profileId, apiHost, signal)
    subResults = subResults.map((r) => ({
      ...r,
      metadata: { ...r.metadata, profileName, _subCategory: subCategory }
    }))
    if (filter) {
      subResults = filterProfileSubData(subResults, filter)
    }
    results['Profile'] = subResults
  }

  await mergeOtherTypes(results, query, selectedTypes, 'Profile', context)
  return results
}

async function dispatchProfileSubQuery(
  subCategory: string,
  profileId: string,
  apiHost: string,
  signal?: AbortSignal
): Promise<SearchResult[]> {
  switch (subCategory) {
    case 'Users':
      return queryProfileUsers(profileId, apiHost, signal)
    case 'ObjectPermissions':
      return queryProfileObjectPermissions(profileId, apiHost, signal)
    case 'FieldPermissions':
      return queryProfileFieldPermissions(profileId, apiHost, signal)
    case 'CustomPermissions':
      return queryProfileCustomPermissions(profileId, apiHost, signal)
    case 'ApexClassAccess':
      return queryProfileApexClassAccess(profileId, apiHost, signal)
    case 'VFPageAccess':
      return queryProfileVFPageAccess(profileId, apiHost, signal)
    case 'ConnectedApps':
      return queryProfileConnectedApps(profileId, apiHost, signal)
    case 'AssignedApps':
      return queryProfileAssignedApps(profileId, apiHost, signal)
    default:
      return []
  }
}

async function mergeOtherTypes(
  results: Record<string, SearchResult[]>,
  query: string,
  selectedTypes: string[],
  excludeType: string,
  context: SearchContext
): Promise<void> {
  const otherTypes = selectedTypes.filter((t) => t !== excludeType)
  if (otherTypes.length > 0) {
    Object.assign(results, await searchMetadataTypes(query, otherTypes, context))
  }
}

async function searchUsersRealtime(searchTerm: string, sfHost: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const host = normalizeHost(sfHost)
  const start = Date.now()
  const escaped = escapeSoql(searchTerm)
  const searchPattern = `%${escaped}%`

  const query = `SELECT Id, Name, Username, Email, FederationIdentifier, IsActive, Profile.Name, UserRole.Name FROM User WHERE Name LIKE '${searchPattern}' OR Username LIKE '${searchPattern}' OR Email LIKE '${searchPattern}' OR FederationIdentifier LIKE '${searchPattern}' ORDER BY Name ASC LIMIT 50`
  const queryPath = `/services/data/v${API_VERSION}/query?q=${encodeURIComponent(query)}`

  logger.debug('search:user:soql', { query })

  try {
    const records = await fetchAllPages<SfUserSearchRecord>(host, queryPath, { signal })
    logger.debug('search:user', { term: searchTerm, count: records.length, ms: Date.now() - start })

    return records.map((record) => {
      const parts = [record.Username]
      if (record.Email) parts.push(record.Email)
      if (record.Profile?.Name) parts.push(record.Profile.Name)
      if (record.UserRole?.Name) parts.push(record.UserRole.Name)
      if (record.IsActive === false) parts.push(t('Inactive'))

      return {
        id: record.Id,
        name: record.Name,
        type: 'User',
        description: parts.join(' | '),
        metadata: record as Record<string, unknown>
      }
    })
  } catch (error) {
    if (signal?.aborted) return []
    logger.error('search:user failed', { term: searchTerm, error })
    return []
  }
}

async function searchGroupsRealtime(
  searchTerm: string,
  groupType: 'Queue' | 'Regular',
  sfHost: string,
  signal?: AbortSignal
): Promise<SearchResult[]> {
  const host = normalizeHost(sfHost)
  const start = Date.now()
  const escaped = escapeSoql(searchTerm)
  const searchPattern = `%${escaped}%`
  const resultType = groupType === 'Queue' ? 'Queue' : 'Group'

  const query =
    groupType === 'Queue'
      ? `SELECT Id, Name, DeveloperName, Email FROM Group WHERE Type = 'Queue' AND (Name LIKE '${searchPattern}' OR DeveloperName LIKE '${searchPattern}') ORDER BY Name ASC LIMIT 50`
      : `SELECT Id, Name, DeveloperName FROM Group WHERE Type = 'Regular' AND (Name LIKE '${searchPattern}' OR DeveloperName LIKE '${searchPattern}') ORDER BY Name ASC LIMIT 50`

  const queryPath = `/services/data/v${API_VERSION}/query?q=${encodeURIComponent(query)}`
  logger.debug(`search:${resultType.toLowerCase()}:soql`, { query })

  try {
    const records = await fetchAllPages<SfGroupSearchRecord>(host, queryPath, { signal })
    logger.debug(`search:${resultType.toLowerCase()}`, {
      term: searchTerm,
      count: records.length,
      ms: Date.now() - start
    })

    return records.map((record) => {
      const parts = [record.DeveloperName]
      if (record.Email) parts.push(record.Email)

      return {
        id: record.Id,
        name: record.Name,
        type: resultType,
        description: parts.join(' | '),
        metadata: record as Record<string, unknown>
      }
    })
  } catch (error) {
    if (signal?.aborted) return []
    logger.error(`search:${resultType.toLowerCase()} failed`, { term: searchTerm, error })
    return []
  }
}

async function checkIsCustomSetting(objectName: string, sfHost: string): Promise<boolean> {
  const host = normalizeHost(sfHost)
  try {
    await ensureMetadataIndex('CustomSetting', host)
    return searchIndex('', 'CustomSetting', host, { useFuzzy: false, hideManagedPackage: false }).some(
      (row) => row.metadata?.QualifiedApiName?.toLowerCase() === objectName.toLowerCase()
    )
  } catch (error) {
    logger.error('search:setting-index', { error })
    return false
  }
}

/** Searches cached metadata indexes for all requested types in parallel. */
async function searchMetadataTypes(
  query: string,
  selectedTypes: string[],
  context: SearchContext
): Promise<Record<string, SearchResult[]>> {
  const results: Record<string, SearchResult[]> = {}

  const { apiHost, signal, useFuzzy, hideManagedPackage, limit, ranking } = context
  if (signal?.aborted) return {}
  const searchPromises = selectedTypes
    .filter((type) => type !== 'CustomField')
    .map(async (metadataType) => {
      try {
        await ensureMetadataIndex(metadataType, apiHost)
        if (signal?.aborted) return { type: metadataType, results: [] }
        const searchResults = searchIndex(query, metadataType, apiHost, {
          useFuzzy,
          hideManagedPackage,
          limit,
          ranking
        })
        return { type: metadataType, results: searchResults }
      } catch (error) {
        indexFailure(signal, error)
        logger.error('search:metadata failed', { type: metadataType, error })
        return { type: metadataType, results: [] }
      }
    })

  const searchResults = await Promise.all(searchPromises)
  searchResults.forEach(({ type, results: typeResults }) => {
    results[type] = typeResults
  })

  return results
}
