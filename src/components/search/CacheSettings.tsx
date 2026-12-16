import React, { useState } from 'react'
import { MetadataCache } from '~lib/metadata-cache'
import { normalizeHost } from '~lib/domain-utils'
import {
  clearMetadataCache,
  warmupMetadataCache,
  getUnsupportedTypes,
  refreshMetadataCache,
  getAvailableMetadataTypes
} from '~lib/salesforce-api'
import { t, browserLocale } from '~lib/i18n'
import { getMetadataTypeLabel } from './metadata-type-label'

type Entries = Awaited<ReturnType<MetadataCache['getStats']>>['entries']
export function CacheSettings({ host, onTypes }: { host: string | null; onTypes: (types: string[]) => void }) {
  const [entries, setEntries] = useState<Entries>()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(false)
  const run = async (action: string, type?: string) => {
    if (!host || busy) return
    setBusy(action)
    setError(false)
    try {
      const org = normalizeHost(host)
      if (action === 'clear' || action === 'rebuild') await clearMetadataCache(host)
      if (action === 'rebuild') {
        await warmupMetadataCache(host)
        onTypes(await getUnsupportedTypes(host))
      }
      const started = Date.now()
      if (type) await refreshMetadataCache(type, host)
      const stats = await MetadataCache.getInstance().getStats()
      const rows = stats.entries.filter((e) => e.orgId === org)
      if (
        (action === 'clear' && rows.length) ||
        (type && !rows.some((e) => e.metadataType === type && e.timestamp >= started))
      )
        setError(true)
      setEntries(rows)
    } catch {
      setError(true)
    } finally {
      setBusy('')
    }
  }
  const disabled = !!busy || !host
  return (
    <div className="setting-section" aria-busy={!!busy}>
      <h3 className="section-title">{t('Cache')}</h3>
      <p className="section-desc">{t('Rebuild metadata cache for current org.')}</p>
      <div className="cache-tools">
        <button className="cmd-btn cmd-btn-secondary" onClick={() => void run('stats')} disabled={disabled}>
          {t('Cache details')}
        </button>
        <button className="cmd-btn cmd-btn-secondary" onClick={() => void run('rebuild')} disabled={disabled}>
          {busy === 'rebuild' ? t('Rebuilding...') : t('Rebuild Cache')}
        </button>
        <button className="cmd-btn cmd-btn-secondary" onClick={() => void run('clear')} disabled={disabled}>
          {t('Clear org cache')}
        </button>
      </div>
      {error && <p role="alert">{t('Cache operation failed.')}</p>}
      {entries && (
        <div className="cache-stats">
          <p>
            {t('Local cache')} · {(entries.reduce((sum, item) => sum + item.size, 0) / 1024).toFixed(1)} KiB
          </p>
          {entries.map((item) => (
            <div key={item.key}>
              <span>
                {getMetadataTypeLabel(item.metadataType)} · {item.itemCount}
              </span>
              <time>{new Date(item.timestamp).toLocaleString(browserLocale())}</time>
              {getAvailableMetadataTypes().includes(item.metadataType) && (
                <button
                  disabled={disabled}
                  className="cmd-btn cmd-btn-secondary"
                  onClick={() => void run('refresh', item.metadataType)}
                >
                  {t('Refresh')}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
