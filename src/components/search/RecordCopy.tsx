import React, { useState } from 'react'
import { idVariants } from '~lib/id-utils'
import { t } from '~lib/i18n'
import type { SearchResult } from '~types'

export function resultQuery(row: SearchResult) {
  const m = row.metadata
  const field = row.type === 'CustomField'
  if (!field && row.type !== 'CustomObject') return ''
  const object = field ? m?.ObjectApiName : (m?.QualifiedApiName ?? m?.Name)
  const column = field ? (m?.QualifiedApiName ?? m?.DeveloperName) : 'Id'
  const valid = (value: unknown) => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_]*$/.test(value)
  if (!valid(object) || !valid(column)) return ''
  return 'SELECT ' + (column === 'Id' ? 'Id' : 'Id, ' + column) + ' FROM ' + object + ' LIMIT 50'
}

export function RecordCopy({ id }: { id: string }) {
  const [notice, setNotice] = useState('')
  const variants = idVariants(id)
  if (!variants) return null
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setNotice(t('Copied!'))
    } catch {
      setNotice(t('Copy failed'))
    }
  }
  return (
    <div className="uf-options" onClick={(e) => e.stopPropagation()}>
      <button onClick={() => void copy(variants.short)}>{t('Copy 15-character ID')}</button>
      <button onClick={() => void copy(variants.long)}>{t('Copy 18-character ID')}</button>
      <span aria-live="polite">{notice}</span>
    </div>
  )
}
