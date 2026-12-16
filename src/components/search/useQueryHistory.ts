import { useEffect, useState, useCallback } from 'react'
import { queryHistoryKey, storageGet, storageSet, onStorageChanged, offStorageChanged } from '~lib/storage-service'
import { clearPersistError, reportPersistError } from '~stores/persist-error-store'

const limit = 10
function eligible(text: string) {
  return !!text && text.length <= 120 && !/https?:\/\/|[\r\n]|\b[a-z0-9]{15}(?:[a-z0-9]{3})?\b/i.test(text)
}

// Only an array indicates explicit consent for this org. / 仅数组表示已为该组织开启记录。
function read(value: unknown): string[] | null {
  return Array.isArray(value)
    ? value.filter((item) => typeof item === 'string' && eligible(item)).slice(0, limit)
    : null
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
        setSnapshot({ key, items: read(changes[key].newValue) })
      }
    }
    onStorageChanged(changed)
    void storageGet(key).then((value) => {
      if (current) setSnapshot({ key, items: read(value) })
    })
    return () => {
      current = false
      offStorageChanged(changed)
    }
  }, [key])

  const save = useCallback(
    async (next: string[] | null) => {
      if (!key || items === undefined) return
      try {
        await storageSet(key, next)
        clearPersistError('queries')
      } catch {
        reportPersistError('queries', 'Could not update local search history.')
      }
    },
    [key, items]
  )
  const remember = useCallback(
    (query: string) => {
      const text = query.trim()
      if (!items || !eligible(text)) return
      void save([text, ...items.filter((item) => item.toLowerCase() !== text.toLowerCase())].slice(0, limit))
    },
    [items, save]
  )
  return { items, remember, save }
}
