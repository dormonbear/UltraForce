import { accountRequest, inContent } from '~lib/account-client'
import { useEffect, useState, useCallback } from 'react'
import { queryHistoryKey, storageGet, onStorageChanged, offStorageChanged } from '~lib/storage-service'
import { clearPersistError, reportPersistError } from '~stores/persist-error-store'

import { eligible } from '~lib/query-history'
import { useSettingsStore } from '~stores/settings-store'
function readQueries(value: unknown) {
  return Array.isArray(value) ? value.filter((x) => typeof x === 'string' && eligible(x, false)).slice(0, 10) : null
}

export function useQueryHistory(host: string | null) {
  const key = host ? queryHistoryKey(host) : ''
  const [snapshot, setSnapshot] = useState<{ key: string; items: string[] | null }>()
  const items = snapshot?.key === key ? snapshot.items : undefined
  useEffect(() => {
    if (!key) return
    let current = true
    const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes[key]) {
        current = false
        setSnapshot({ key, items: readQueries(changes[key].newValue) })
      }
    }
    onStorageChanged(changed)
    void storageGet(key).then((value) => {
      if (current) setSnapshot({ key, items: readQueries(value) })
    })
    return () => {
      current = false
      offStorageChanged(changed)
    }
  }, [key])

  const save = useCallback(
    async (next: string[] | null | string) => {
      if (!key || items === undefined) return
      try {
        const message = {
          message: 'queryHistory',
          host,
          operation: typeof next === 'string' ? 'append' : next === null ? 'disable' : items ? 'clear' : 'enable',
          text: typeof next === 'string' ? next : undefined
        }
        const ok = await (inContent ? accountRequest(message) : chrome.runtime.sendMessage(message))
        if (!ok) throw new Error('history-write')
        clearPersistError('queries')
      } catch {
        reportPersistError('queries', 'Could not update local search history.')
      }
    },
    [key, items, host]
  )
  const remember = useCallback(
    (query: string) => {
      const text = query.trim()
      if (!items || !eligible(text, useSettingsStore.getState().filterSensitive)) return
      void save(text)
    },
    [items, save]
  )
  return { items, remember, save }
}
