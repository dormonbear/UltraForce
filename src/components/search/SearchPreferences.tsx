import React from 'react'
import { t } from '~lib/i18n'
import { useSettingsStore, type Theme } from '~stores/settings-store'
import type { useQueryHistory } from './useQueryHistory'

export type QueryHistory = ReturnType<typeof useQueryHistory>

export function Appearance() {
  const theme = useSettingsStore((s) => s.theme)
  const update = useSettingsStore((s) => s.updateSettings)
  return (
    <div className="setting-section">
      <h3 className="section-title">{t('Appearance')}</h3>
      <div role="group" aria-label={t('Theme')} className="theme-options">
        {(['system', 'light', 'dark'] as Theme[]).map((value) => (
          <button key={value} aria-pressed={theme === value} onClick={() => update({ theme: value })}>
            <span className={'theme-swatch ' + value} aria-hidden="true" />
            {t(value === 'system' ? 'System' : value === 'light' ? 'Light' : 'Dark')}
          </button>
        ))}
      </div>
    </div>
  )
}

export function HistoryPreferences({ history }: { history: QueryHistory }) {
  return (
    <div className="setting-section">
      <h3 className="section-title">{t('Recent searches')}</h3>
      <label className="query-toggle">
        <input
          type="checkbox"
          checked={!!history.items}
          disabled={history.items === undefined}
          onChange={(e) => void history.save(e.target.checked ? [] : null)}
        />
        {t('Remember searches for this org on this device')}
      </label>
      <p className="section-desc">{t('Save up to 10 searches when opening results. Turning this off clears them.')}</p>
      <button
        className="cmd-btn cmd-btn-secondary"
        disabled={!history.items?.length}
        onClick={() => void history.save([])}
      >
        {t('Clear searches')}
      </button>
    </div>
  )
}
