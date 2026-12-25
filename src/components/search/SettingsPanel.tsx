import { CustomCommandSettings } from './CustomCommandSettings'
import { CacheSettings } from './CacheSettings'
import { t } from '~lib/i18n'
import React, { useState, useEffect, useMemo } from 'react'
import type { CustomCommand, NavigationMode } from '~types'
import type { SettingsState } from '~stores/settings-store'
import { BUILTIN_COMMANDS, filterCommandsBySupported } from '~lib/command-parser'
import { getUnsupportedTypes } from '~lib/salesforce-api'
import { logger } from '~lib/logger'

import { Personalization } from './Personalization'
import { Appearance, HistoryPreferences, type QueryHistory } from './SearchPreferences'

interface SettingsPanelProps {
  history?: QueryHistory
  showHeader?: boolean
  onClose: () => void
  selectedTypes: string[]
  onToggleType: (types: string[]) => void
  shortcutKey: string
  onShortcutChange: (key: string) => void
  closeOnNavigate: boolean
  onCloseOnNavigateChange: (value: boolean) => void
  autoLoadFields: boolean
  onAutoLoadFieldsChange: (value: boolean) => void
  fuzzySearch: boolean
  onFuzzySearchChange: (value: boolean) => void
  hideManagedPackage: boolean
  onHideManagedPackageChange: (value: boolean) => void
  maxResultsPerType: number
  onMaxResultsPerTypeChange: (value: number) => void
  /** Settings keys locked by enterprise policy; their fields render disabled */
  managedKeys: ReadonlyArray<keyof SettingsState>
  navigationMode: NavigationMode
  onNavigationModeChange: (mode: NavigationMode) => void
  sfHost: string | null
  customCommands: Record<string, CustomCommand>
  onCustomCommandsChange: (commands: Record<string, CustomCommand>) => void
}

const METADATA_TYPES = [
  { value: 'ApexClass,ApexTrigger', label: 'Apex Classes & Triggers' },
  { value: 'ApexPage,ApexComponent', label: 'Visualforce Pages & Components' },
  { value: 'AuraDefinitionBundle,LightningComponentBundle', label: 'Aura & Lightning Web Components' },
  { value: 'CustomObject,CustomField', label: 'Objects & Fields' },
  { value: 'Flow', label: 'Flows' },
  { value: 'CustomLabel', label: 'Custom Labels' },
  { value: 'CustomMetadataType', label: 'Custom Metadata Types' },
  { value: 'CustomSetting', label: 'Custom Settings' },
  { value: 'PermissionSet', label: 'Permission Sets' },
  { value: 'Profile', label: 'Profiles' },
  { value: 'Queue,Group', label: 'Queues & Public Groups' },
  { value: 'Report,Dashboard', label: 'Reports & Dashboards' }
]

const NAVIGATION_MODES = [
  { value: 'auto', label: 'Auto (Follow User)' },
  { value: 'lightning', label: 'Lightning Experience' },
  { value: 'classic', label: 'Salesforce Classic' }
]

const MANAGED_NOTE = 'Managed by your organization'

const getAppVersion = () => {
  try {
    return chrome.runtime.getManifest().version
  } catch {
    return t('unknown')
  }
}
const PRIVACY_URL = 'https://github.com/dormonbear/UltraForce/blob/main/PRIVACY.md'
const DOCS_URL = 'https://ultraforce.dormon.net/'

const SettingsPanel: React.FC<SettingsPanelProps> = ({
  history,
  showHeader = true,
  onClose,
  selectedTypes,
  onToggleType,
  shortcutKey,
  onShortcutChange,
  closeOnNavigate,
  onCloseOnNavigateChange,
  autoLoadFields,
  onAutoLoadFieldsChange,
  fuzzySearch,
  onFuzzySearchChange,
  hideManagedPackage,
  onHideManagedPackageChange,
  maxResultsPerType,
  onMaxResultsPerTypeChange,
  managedKeys,
  navigationMode,
  onNavigationModeChange,
  sfHost,
  customCommands,
  onCustomCommandsChange
}) => {
  const displayName = sfHost ? sfHost.split('.')[0] : null
  const [unsupportedTypes, setUnsupportedTypes] = useState<string[]>([])
  const [section, setSection] = useState(0)

  useEffect(() => {
    if (sfHost) {
      getUnsupportedTypes(sfHost)
        .then(setUnsupportedTypes)
        .catch((error) => logger.warn('getUnsupportedTypes failed', { error }))
    }
  }, [sfHost])

  const supportedBuiltinCommands = useMemo(() => {
    return filterCommandsBySupported(BUILTIN_COMMANDS, unsupportedTypes)
  }, [unsupportedTypes])

  const isManaged = (key: keyof SettingsState) => managedKeys.includes(key)

  const renderManagedNote = (key: keyof SettingsState) =>
    isManaged(key) ? (
      <p className="managed-note">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 3.1 1.39 3.1 3.1v2z" />
        </svg>
        {t(MANAGED_NOTE)}
      </p>
    ) : null

  return (
    <div data-ultraforce-settings>
      {showHeader && (
        <div className="settings-header">
          <button className="back-button" onClick={onClose} aria-label={t('Back')}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M19 12H6m0 0l6 6m-6-6l6-6" />
            </svg>
          </button>
          <h2 className="settings-title">{t('Settings')}</h2>
        </div>
      )}

      <nav className="settings-jumps" aria-label={t('Jump to settings')}>
        {['Appearance', 'Search preferences', 'Commands', 'Local data'].map((label, i) => (
          <button
            key={label}
            aria-current={section === i ? 'location' : undefined}
            onClick={(event) => {
              setSection(i)
              const target = event.currentTarget
                .closest('[data-ultraforce-settings]')
                ?.querySelectorAll<HTMLElement>('[data-section]')[i]
              target?.focus({ preventScroll: true })
              target?.scrollIntoView({ block: 'start' })
            }}
          >
            {t(label)}
          </button>
        ))}
      </nav>
      <div
        className="settings-content"
        onScroll={(event) => {
          const el = event.currentTarget
          const top = el.getBoundingClientRect().top + 30
          const targets = [...el.querySelectorAll('[data-section]')]
          const active = targets.filter((node) => node.getBoundingClientRect().top <= top).length - 1
          setSection(el.scrollHeight - el.scrollTop - el.clientHeight < 2 ? targets.length - 1 : Math.max(0, active))
        }}
      >
        <div data-section tabIndex={-1}>
          <Appearance />
        </div>
        <div className="setting-section" data-section tabIndex={-1}>
          <h3 className="section-title">{t('Search Types')}</h3>
          <p className="section-desc">
            {t('Select metadata types to include in search.')} {sfHost && t('Saved for this org only.')}
          </p>
          <div className="type-grid">
            {METADATA_TYPES.map((type) => {
              const types = type.value.split(',')
              const isChecked = types.every((t) => selectedTypes.includes(t))
              const handleToggle = () => {
                const next = isChecked
                  ? selectedTypes.filter((value) => !types.includes(value))
                  : [...new Set([...selectedTypes, ...types])]
                if (next.length) onToggleType(next)
              }
              return (
                <label key={type.value} className="type-option">
                  <input type="checkbox" checked={isChecked} onChange={handleToggle} className="type-checkbox" />
                  <span className="type-label">{t(type.label)}</span>
                </label>
              )
            })}
          </div>
        </div>

        <div className="setting-section">
          <h3 className="section-title">{t('Keyboard Shortcut')}</h3>
          <p className="section-desc">
            {t(
              'You can set a custom keyboard shortcut for UltraForce in Chrome Extension Keyboard Shortcuts (default:'
            )}{' '}
            <strong>Ctrl/Cmd + B</strong>).
            <br />
            <span style={{ fontSize: '11px', color: 'var(--muted)' }}>
              {t('Customize at chrome://extensions/shortcuts')}
            </span>
          </p>
          <div className="shortcut-config">
            <div className="shortcut-display">
              {shortcutKey === 'escape' ? (
                <span>ESC</span>
              ) : shortcutKey.startsWith('alt+') ? (
                <>
                  <span>Alt</span>
                  <span>+</span>
                </>
              ) : (
                <>
                  <span>Cmd/Ctrl</span>
                  <span>+</span>
                </>
              )}
              <select
                value={shortcutKey}
                onChange={(e) => onShortcutChange(e.target.value)}
                className="shortcut-key-select"
              >
                <option value="escape">ESC</option>
                <optgroup label="Ctrl/Cmd +">
                  <option value="b">B</option>
                  <option value="i">I</option>
                  <option value="m">M</option>
                </optgroup>
                <optgroup label="Alt +">
                  <option value="alt+b">B</option>
                  <option value="alt+i">I</option>
                  <option value="alt+m">M</option>
                  <option value="alt+s">S</option>
                  <option value="alt+z">Z</option>
                </optgroup>
              </select>
            </div>
          </div>
          <p className="section-hint" style={{ marginTop: '8px', fontSize: '11px', color: 'var(--muted)' }}>
            {t(
              'This shortcut may not work on some pages (e.g. Visualforce, iframes). Use the global shortcut for reliable access.'
            )}
          </p>
        </div>

        <div className="setting-section">
          <h3 className="section-title">{t('Behavior')}</h3>
          <label className="toggle-option">
            <input
              type="checkbox"
              checked={closeOnNavigate}
              onChange={(e) => onCloseOnNavigateChange(e.target.checked)}
              className="toggle-checkbox"
            />
            <span className="toggle-label">{t('Close modal after opening result')}</span>
          </label>
          <label className="toggle-option">
            <input
              type="checkbox"
              checked={autoLoadFields}
              onChange={(e) => onAutoLoadFieldsChange(e.target.checked)}
              className="toggle-checkbox"
            />
            <span className="toggle-label">{t('Auto-load all fields on Setup pages')}</span>
          </label>
          <label className="toggle-option">
            <input
              type="checkbox"
              checked={fuzzySearch}
              onChange={(e) => onFuzzySearchChange(e.target.checked)}
              className="toggle-checkbox"
            />
            <span className="toggle-label">{t('Fuzzy search (typo-tolerant matching)')}</span>
          </label>
          <label className="toggle-option">
            <input
              type="checkbox"
              checked={hideManagedPackage}
              onChange={(e) => onHideManagedPackageChange(e.target.checked)}
              disabled={isManaged('hideManagedPackage')}
              className="toggle-checkbox"
            />
            <span className="toggle-label">{t('Hide managed package items')}</span>
          </label>
          {renderManagedNote('hideManagedPackage')}
          <div className="toggle-option">
            <span className="toggle-label">{t('Max results per type')}</span>
            <select
              value={maxResultsPerType}
              onChange={(e) => onMaxResultsPerTypeChange(Number(e.target.value))}
              disabled={isManaged('maxResultsPerType')}
              className="shortcut-key-select"
              style={{ marginLeft: 'auto', width: 'auto' }}
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={200}>200</option>
              <option value={500}>500</option>
            </select>
          </div>
          {renderManagedNote('maxResultsPerType')}
        </div>

        <div className="setting-section">
          <h3 className="section-title">{t('Navigation Mode')}</h3>
          <p className="section-desc">{t('Choose how to open Salesforce pages.')}</p>
          <div className="type-grid">
            {NAVIGATION_MODES.map((mode) => (
              <label key={mode.value} className="type-option">
                <input
                  type="radio"
                  name="navigationMode"
                  checked={navigationMode === mode.value}
                  onChange={() => onNavigationModeChange(mode.value as NavigationMode)}
                  disabled={isManaged('navigationMode')}
                  className="type-checkbox"
                />
                <span className="type-label">{t(mode.label)}</span>
              </label>
            ))}
          </div>
          {renderManagedNote('navigationMode')}
        </div>

        <div className="setting-section">
          <h3 data-section tabIndex={-1} className="section-title">
            {t('Built-in Commands')}
          </h3>
          <p className="section-desc">{t('Type : followed by a command to filter search.')}</p>
          <div className="commands-list">
            {Object.values(supportedBuiltinCommands).map((cmd) => (
              <div key={cmd.key} className="command-row command-row-builtin">
                <span className="command-key">:{cmd.key}</span>
                <span className="command-desc">{t(cmd.description)}</span>
                <span className="command-lock">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z" />
                  </svg>
                </span>
              </div>
            ))}
          </div>
        </div>

        <CustomCommandSettings customCommands={customCommands} onCustomCommandsChange={onCustomCommandsChange} />
        <div data-section tabIndex={-1}>
          {sfHost && history && <HistoryPreferences history={history} />}
          {sfHost && (
            <div className="setting-section">
              <h3 className="section-title">{t('Organization')}</h3>
              <Personalization host={sfHost} key={sfHost} />
              <div className="shortcut-config">
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div style={{ color: 'inherit', fontWeight: 500 }}>{displayName}</div>
                  <div style={{ color: 'var(--muted)', fontSize: '11px' }}>{sfHost}</div>
                </div>
              </div>
            </div>
          )}

          <CacheSettings key={sfHost} host={sfHost} onTypes={setUnsupportedTypes} />
        </div>
        <div className="settings-meta">
          <span className="meta-item">UltraForce v{getAppVersion()}</span>
          <a className="meta-link" href={DOCS_URL} target="_blank" rel="noreferrer">
            {t('Documentation')}
          </a>
          <a className="meta-link" href={PRIVACY_URL} target="_blank" rel="noreferrer">
            {t('Privacy')}
          </a>
        </div>
      </div>
    </div>
  )
}

export default SettingsPanel
