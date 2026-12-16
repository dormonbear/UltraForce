import { useState, useEffect } from 'react'
import { normalizeHost } from '~lib/domain-utils'
import { storageGet, storageSet, onStorageChanged, offStorageChanged } from '~lib/storage-service'
import { clearPersistError, reportPersistError } from '~stores/persist-error-store'

export function useOrgScope(host: string | null, defaults: string[], setDefaults: (types: string[]) => void) {
  const key = host ? 'ultraforce_scope__' + normalizeHost(host) : ''
  const [scope, setScope] = useState<{ key: string; types?: string[] }>()
  useEffect(() => {
    if (!key) return
    let current = true
    const apply = (types: unknown) =>
      setScope({
        key,
        types: Array.isArray(types) && types.length && types.every((t) => typeof t === 'string') ? types : undefined
      })
    const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes[key]) {
        current = false
        apply(changes[key].newValue)
      }
    }
    onStorageChanged(changed)
    void storageGet(key).then((types) => {
      if (current) apply(types)
    })
    return () => {
      current = false
      offStorageChanged(changed)
    }
  }, [key])
  const save = (types: string[]) => {
    if (!key) return setDefaults(types)
    setScope({ key, types })
    void storageSet(key, types)
      .then(() => clearPersistError('scope'))
      .catch(() => reportPersistError('scope', 'Could not save search scope.'))
  }
  return { types: scope?.key === key && scope.types ? scope.types : defaults, save, ready: !key || scope?.key === key }
}
