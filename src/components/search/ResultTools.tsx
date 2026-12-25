import { resultQuery } from './RecordCopy'
import { idVariants } from '~lib/id-utils'
import { safeDestination } from '~lib/destination'
import React, { useState } from 'react'
import { t, browserLocale } from '~lib/i18n'
import { buildNavigationUrl } from '~lib/navigation'
import { useSessionStore } from '~stores/session-store'
import { useSettingsStore } from '~stores/settings-store'
import { getMetadataTypeLabel } from './metadata-type-label'
import type { SearchResult } from '~types'
import type { ObjectAction } from './ResultItem'

export const modifier = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'
export function destination(row: SearchResult) {
  const { sfHost, userLightningPreference } = useSessionStore.getState()
  return safeDestination(
    row.url ||
      buildNavigationUrl(row, {
        sfHost,
        userLightningPreference,
        navigationMode: useSettingsStore.getState().navigationMode
      }) ||
      ''
  )
}
function apiName(row: SearchResult) {
  const meta = row.metadata
  const name = meta?.QualifiedApiName || meta?.DeveloperName || meta?.Name
  if (row.type === 'CustomField' && meta?.ObjectApiName && name && !name.includes('.'))
    return meta.ObjectApiName + '.' + name
  return name
}

export function ResultPreview({ row }: { row: SearchResult }) {
  const m = row.metadata ?? {}
  const fields: [string, unknown][] = [
    ['Metadata type', getMetadataTypeLabel(row.type)],
    ['API name', apiName(row)],
    ['Object kind', row.type === 'CustomObject' ? t(apiName(row)?.endsWith('__c') ? 'Custom' : 'Standard') : undefined],
    ['Field type', m.DataType],
    ['Length', m.Length],
    ['Required', typeof m.IsNillable === 'boolean' ? t(m.IsNillable ? 'No' : 'Yes') : undefined],
    ['Namespace', row.namespace || m.NamespacePrefix],
    ['Modified by', m.LastModifiedBy?.Name],
    ['Last modified', m.LastModifiedDate && new Date(m.LastModifiedDate).toLocaleString(browserLocale())],
    ['Flow version', m.VersionNumber],
    ['Flow status', m.Status],
    ['Description', row.description === apiName(row) ? null : row.description]
  ]
  return (
    <dl className="result-preview">
      {fields.map(([label, value]) =>
        (typeof value === 'string' || typeof value === 'number') && value !== '' ? (
          <React.Fragment key={label}>
            <dt>{t(label)}</dt>
            <dd>{value}</dd>
          </React.Fragment>
        ) : null
      )}
    </dl>
  )
}

interface Props {
  row: SearchResult
  preview: boolean
  pinned: boolean
  onOpen: () => void
  onPreview: () => void
  onBack: () => void
  onPin: () => void
  onComplete?: () => void
  onAction?: (row: SearchResult, action: ObjectAction) => void
}
export function ResultTools({ row, preview, pinned, onOpen, onPreview, onBack, onPin, onComplete, onAction }: Props) {
  const [notice, setNotice] = useState('')
  const url = destination(row)
  const api = apiName(row)
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setNotice(t('Copied!'))
    } catch {
      setNotice(t('Copy failed'))
    }
  }
  const actions: [string, () => void, string?][] = [
    ['Open', onOpen, 'Enter'],
    ['Preview', onPreview, t('Space')]
  ]
  if (onComplete) actions.push(['Search fields', onComplete])
  if (api) actions.push(['Copy API Name', () => void copy(api), modifier + ' + C'])
  const query = resultQuery(row)
  if (query) actions.push(['Copy SOQL', () => void copy(query)])
  const id = row.metadata?.Id ?? row.id
  const variants = typeof id === 'string' && /[0-9]/.test(id) ? idVariants(id) : null
  if (variants)
    actions.push(
      ['Copy 15-character ID', () => void copy(variants.short)],
      ['Copy 18-character ID', () => void copy(variants.long)]
    )
  if (url)
    actions.push([
      'Copy Salesforce URL',
      () => void copy(new URL(url, location.origin).href),
      modifier + ' + Shift + C'
    ])
  if (row.type === 'CustomObject' && onAction)
    actions.push(
      ['Open Object Manager', () => onAction(row, 'details')],
      ['Page Layouts', () => onAction(row, 'layouts')],
      ['Record Types', () => onAction(row, 'recordtypes')]
    )
  actions.push([pinned ? 'Remove from favorites' : 'Pin to favorites', onPin])
  return (
    <section className="result-tools" aria-label={t(preview ? 'Preview' : 'Quick actions')}>
      <header>
        <strong>{row.name}</strong>
        <span role="status">{notice}</span>
        <button onClick={onBack}>
          {t('Back')} <kbd>Esc</kbd>
        </button>
      </header>
      {preview ? (
        <ResultPreview row={row} />
      ) : (
        <div className="tool-list">
          {actions.map(([label, run, key]) => (
            <button
              key={label}
              onClick={run}
              data-copy={label === 'Copy API Name' ? 'api' : label === 'Copy Salesforce URL' ? 'url' : undefined}
            >
              {t(label)}
              {key && <kbd>{key}</kbd>}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
