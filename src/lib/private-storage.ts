import { fingerprint, workerRead } from './worker-read'
import { readManagedPolicy } from './managed-policy'
import { entries } from './query-history'

const owners = new Map<string, Promise<string>>()
export function ownerFor(host: string, sid: string, marker: string) {
  let pending = owners.get(marker)
  if (!pending) {
    pending = (async () => {
      try {
        const previous = (await chrome.storage.session?.get(marker))?.[marker]
        if (typeof previous === 'string' && /^[a-f0-9]{64}$/.test(previous)) return previous
        const reply = await workerRead(host, sid, '/services/data/v62.0/chatter/users/me')
        const id = reply?.status === 200 && JSON.parse(reply.body)?.id
        if (typeof id === 'string' && /^005\w{12}(?:\w{3})?$/.test(id)) return await fingerprint(host, id)
      } catch {
        // Isolate unverified identities by session. / 无法确认身份时按会话隔离。
      }
      return marker
    })()
    if (owners.size >= 100) owners.clear()
    owners.set(marker, pending)
  }
  return pending
}

interface Subscriber {
  marker: string
  owner: string
  tabId: number
  documentId: string
}
export async function subscribeAccount(sender: chrome.runtime.MessageSender, marker: string, owner: string) {
  const tabId = sender.tab?.id
  const documentId = sender.documentId
  if (tabId === undefined || !documentId) return
  const subscriber: Subscriber = { tabId, documentId, marker, owner }
  await chrome.storage.session?.set({ ['tab_' + tabId]: subscriber })
}

export async function notifyTabs(action: string, details: { marker?: string; owner?: string; key?: string }) {
  const session = chrome.storage.session
  if (!session) return
  const state = await session.get(null)
  for (const [key, value] of Object.entries(state ?? {})) {
    if (!key.startsWith('tab_')) continue
    const subscriber = value as Subscriber
    if (details.marker ? subscriber.marker !== details.marker : subscriber.owner !== details.owner) continue
    try {
      await chrome.tabs.sendMessage(subscriber.tabId, { action, ...details }, { documentId: subscriber.documentId })
    } catch {
      // Closed or replaced document. / 文档已关闭或更换。
    }
  }
}

export async function preferences(prefix: string) {
  const key = prefix + 'ultraforce_search_settings'
  const stored = (await chrome.storage.local.get(key))[key] as Record<string, unknown> | undefined
  const values = { ...stored, ...(await readManagedPolicy()) }
  return {
    filter: values.filterSensitive !== false,
    days: [1, 7, 30].includes(Number(values.retentionDays)) ? Number(values.retentionDays) : 7,
    recent: values.recentItems !== false,
    cleanup: values.cleanupLogout !== false,
    allowQueries: values.allowQueryHistory !== false
  }
}

export async function erase(prefix: string, transient = false) {
  const keys = Object.keys(await chrome.storage.local.get(null)).filter(
    (k) =>
      k.startsWith(prefix) &&
      (!transient || /^(metadata_|ultraforce_(history|queries|unsupported_types))/.test(k.slice(prefix.length)))
  )
  if (keys.length) await chrome.storage.local.remove(keys)
}

interface Operation {
  operation: string
  key?: string
  keys?: string[]
  value?: unknown
}
export async function privateStorage(owner: string, request: Operation) {
  const prefix = 'uf2_' + owner + '_'
  const { key = '', operation, keys, value } = request
  const allowed = (k: unknown): k is string =>
    typeof k === 'string' &&
    /^(?:metadata_[\w.-]+|ultraforce_(?:search_settings|unsupported_types|version_check|(?:history|favorites|queries|scope)__[\w.-]+))$/.test(
      k
    )
  const writable = (k: unknown) => allowed(k) && !k.startsWith('ultraforce_queries__')
  const local = chrome.storage.local
  switch (operation) {
    case 'clear':
      await erase(prefix)
      await notifyTabs('accountCleared', { owner })
      return true
    case 'scan':
      return Object.fromEntries(
        Object.entries(await local.get(null))
          .filter(([k]) => k.startsWith(prefix + 'metadata_'))
          .map(([k, v]) => [k.slice(prefix.length), v])
      )
    case 'bytes':
      return local.getBytesInUse(null)
    case 'remove':
      if (!Array.isArray(keys) || !keys.every(writable)) return false
      await local.remove(keys.map((k) => prefix + k))
      return true
    case 'get': {
      if (!allowed(key)) return null
      const stored = (await local.get(prefix + key))[prefix + key]
      if (key.startsWith('ultraforce_queries__')) {
        const policy = await preferences(prefix)
        const retained = policy.allowQueries ? entries(stored, policy.days, policy.filter) : null
        if (Array.isArray(stored) && stored.length !== retained?.length) await local.set({ [prefix + key]: retained })
        return retained?.map((entry) => entry.text) ?? null
      }
      if (key.startsWith('ultraforce_history__') && !(await preferences(prefix)).recent) return null
      return stored ?? null
    }
    case 'set':
      if (!writable(key) || !value || typeof value !== 'object') return false
      if (key.startsWith('ultraforce_history__') && !(await preferences(prefix)).recent) return true
      await local.set({ [prefix + key]: value })
      return true
    default:
      return false
  }
}

export async function logout(host: string, sid: string) {
  const marker = await fingerprint(host, sid)
  const cached = owners.get(marker)
  owners.delete(marker)
  await notifyTabs('sessionEnded', { marker })
  const owner = (await cached) ?? (await chrome.storage.session?.get(marker))?.[marker]
  if (typeof owner !== 'string') return
  await chrome.storage.session?.remove(marker)
  const prefix = 'uf2_' + owner + '_'
  if ((await preferences(prefix)).cleanup) await erase(prefix, true)
}
