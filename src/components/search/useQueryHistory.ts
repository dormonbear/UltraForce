import { useEffect, useState, useCallback } from 'react'
import { queryHistoryKey, storageGet, onStorageChanged, offStorageChanged } from '~lib/storage-service'
import { clearPersistError, reportPersistError } from '~stores/persist-error-store'

import { eligible, readQueries } from '~lib/query-history'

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
        const ok = await chrome.runtime.sendMessage({
          message: 'queryHistory',
          host,
          operation: typeof next === 'string' ? 'append' : next === null ? 'disable' : items ? 'clear' : 'enable',
          text: typeof next === 'string' ? next : undefined
        })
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
      if (!items || !eligible(text)) return
      void save(text)
    },
    [items, save]
  )
  return { items, remember, save }
}
