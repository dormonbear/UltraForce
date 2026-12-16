import { t } from '~lib/i18n'
import React, { useState } from 'react'
import { getMetadataTypeLabel } from './metadata-type-label'

interface EmptyStateProps {
  type: 'loading' | 'empty' | 'no-session' | 'start' | 'command' | 'error' | 'id-navigation'
  query?: string
  scope?: string
  commandTypes?: string[]
  commandDescription?: string
  selectedTypes?: string[]
  errorMessage?: string
}

const SEARCH_HINTS = [
  'Type : for commands (e.g., :c for Apex, :o for Objects)',
  'Use "quotes" for exact match (e.g., "Account")',
  'Use | to filter results (e.g., Account | test)',
  'Use dot-notation for fields (e.g., Account.Name)',
  'Use dot-notation for CMDT records (e.g., My_Setting__mdt.Record)',
  'Press Tab to autocomplete object names',
  'Press Enter to open the selected result',
  'Use Up/Down arrows to navigate results',
  'Toggle fuzzy search in Settings for typo-tolerant matching',
  'Hide managed package items in Settings'
]

const EmptyState: React.FC<EmptyStateProps> = ({
  type,
  query,
  scope,
  commandTypes,
  commandDescription,
  selectedTypes,
  errorMessage
}) => {
  const [randomHint] = useState(() => {
    return SEARCH_HINTS[Math.floor(Math.random() * SEARCH_HINTS.length)]
  })

  if (type === 'loading') {
    return (
      <div className="loading-container" role="status" aria-live="polite">
        <div className="spinner" />
        <span>{t('Searching...')}</span>
      </div>
    )
  }

  if (type === 'command') {
    const title =
      commandTypes && commandTypes.length > 0
        ? t('Searching {types}', { types: commandTypes.map(getMetadataTypeLabel).join(', ') })
        : commandDescription || t('Custom Search')
    return (
      <div className="search-empty">
        <div className="empty-icon">
          <svg
            width="36"
            height="36"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </div>
        <div className="empty-title">{title}</div>
        <div className="empty-desc">{t('Type to search')}</div>
      </div>
    )
  }

  if (type === 'start') {
    const typeLabels = selectedTypes?.map(getMetadataTypeLabel).join(', ') || t('metadata')
    return (
      <div className="search-empty">
        <div className="empty-title">{t('Searching {types}', { types: typeLabels })}</div>
        <div className="empty-desc">
          <span style={{ fontSize: '11px', opacity: 0.6, display: 'block' }}>
            {t('Tip: {hint}', { hint: t(randomHint) })}
          </span>
        </div>
      </div>
    )
  }

  if (type === 'id-navigation') {
    return (
      <div className="search-empty">
        <div className="empty-title">{t('Salesforce Record ID')}</div>
        <div className="empty-desc">
          {t('Press')}{' '}
          <kbd
            style={{ padding: '2px 6px', background: 'rgba(255,255,255,0.1)', borderRadius: '4px', fontSize: '12px' }}
          >
            Enter
          </kbd>{' '}
          {t('to open record {id}', { id: query || '' })}
        </div>
      </div>
    )
  }

  if (type === 'empty') {
    const text = query ?? ''
    const description = scope
      ? t('No {scope} found for "{text}"', { scope, text })
      : t('No results for "{query}"', { query: text })
    return (
      <div className="search-empty">
        <div className="empty-title">{t('No Results Found')}</div>
        <div className="empty-desc">{description}</div>
        <div className="empty-hint">
          {t(
            text.includes('|')
              ? 'Try removing the filter after |.'
              : /^".+"$/.test(text)
                ? 'Remove the quotes to allow partial matches.'
                : 'Try fewer letters or the API name.'
          )}
        </div>
      </div>
    )
  }

  if (type === 'no-session') {
    return (
      <div className="search-empty">
        <div className="empty-icon">
          <svg
            width="36"
            height="36"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        </div>
        <div className="empty-title">{t('Not Logged In')}</div>
        <div className="empty-desc">
          {t('Please log in to Salesforce in this browser to use UltraForce.')}
          <br />
          <span style={{ fontSize: '12px', opacity: 0.7, marginTop: '8px', display: 'block' }}>
            {t('UltraForce uses your browser session to access Salesforce APIs.')}
          </span>
        </div>
      </div>
    )
  }

  if (type === 'error') {
    const lines = t(errorMessage || 'An error occurred').split('\n')
    return (
      <div className="search-empty search-error" role="alert">
        <div className="empty-icon">
          <svg
            width="36"
            height="36"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
        </div>
        <div className="empty-title">{t('Search Error')}</div>
        <div className="empty-desc error-message">
          {lines.map((line, i) => (
            <React.Fragment key={i}>
              {line}
              {i < lines.length - 1 && <br />}
            </React.Fragment>
          ))}
        </div>
      </div>
    )
  }

  return null
}

export default EmptyState
