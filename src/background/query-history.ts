import { entries, eligible } from '~lib/query-history'
import { queryHistoryKey, storageSet, storageGet } from '~lib/storage-service'
import { preferences } from '~lib/private-storage'

interface Mutation {
  host: string
  operation: string
  text?: string
}

// Serialize requests before resolving the sender so late reads cannot undo a clear.
// 在解析发件方前将操作排队，防止延迟读取恢复已清除的内容。
let pending = Promise.resolve(true)
export function updateQueries(host: string, owner: string, change: Mutation) {
  pending = pending
    .then(async () => {
      if (!host || change.host !== host) return false
      const prefix = 'uf2_' + owner + '_'
      const key = prefix + queryHistoryKey(host)
      const policy = await preferences(prefix)
      if (!policy.allowQueries && change.operation !== 'disable') return false
      const current = entries(await storageGet(key), policy.days, policy.filter)
      switch (change.operation) {
        case 'disable':
          await storageSet(key, null)
          break
        case 'enable':
          if (!current) await storageSet(key, [])
          break
        case 'clear':
          if (current) await storageSet(key, [])
          break
        case 'append': {
          const text = change.text
          if (!current) return true
          if (typeof text !== 'string' || !eligible(text, policy.filter)) return false
          await storageSet(
            key,
            [
              { text, at: Date.now() },
              ...current.filter((item) => item.text.toLowerCase() !== text.toLowerCase())
            ].slice(0, 10)
          )
          break
        }
        default:
          return false
      }
      return true
    })
    .catch(() => false)
  return pending
}
