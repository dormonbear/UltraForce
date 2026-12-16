import { accountRequest } from '~lib/account-client'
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
  const state = useSettingsStore()
  return (
    <div className="setting-section">
      <h3 className="section-title">{t('Recent searches')}</h3>
      <label className="query-toggle">
        <input
          type="checkbox"
          data-query-consent=""
          checked={!!history.items}
          disabled={!state.allowQueryHistory || history.items === undefined}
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
      <h3 className="section-title">{t('Privacy and security')}</h3>
      {(
        [
          ['recentItems', 'Keep recent items'],
          ['filterSensitive', 'Filter personal data'],
          ['cleanupLogout', 'Clear recent data on logout'],
          ['allowCustomSoql', 'Allow custom SOQL']
        ] as const
      ).map(([key, label]) => (
        <label key={key} className="query-toggle">
          <input
            type="checkbox"
            checked={state[key]}
            disabled={state.managedKeys.includes(key)}
            onChange={(e) => state.updateSettings({ [key]: e.target.checked })}
          />
          {t(label)}
        </label>
      ))}
      <label className="query-toggle">
        {t('Search retention in days')}
        <select
          disabled={state.managedKeys.includes('retentionDays')}
          value={state.retentionDays}
          onChange={(e) => state.updateSettings({ retentionDays: Number(e.target.value) })}
        >
          {[1, 7, 30].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <button
        className="cmd-btn cmd-btn-secondary"
        onClick={() => {
          if (
            window.confirm(
              t('Delete your settings, favorites, history and cache for this org? Refresh the page afterward.')
            )
          )
            void accountRequest({ message: 'privateStorage', operation: 'clear' })
        }}
      >
        {t('Clear my data for this org')}
      </button>
    </div>
  )
}
