import { t } from '~lib/i18n'
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { SearchResult } from '~types'
import type { FavoriteItem } from '~stores/favorites-store'
import { highlightMatches, type MatchPattern } from './result-matches'
import TypeBadge from './TypeBadge'
import { getMetadataTypeLabel } from './metadata-type-label'

export type ObjectAction = 'list' | 'fields' | 'layouts' | 'details' | 'preview' | 'recordtypes' | 'validationrules'

interface ResultItemProps {
  result: SearchResult
  isSelected: boolean
  onClick: () => void
  onActionClick?: (result: SearchResult, action: ObjectAction) => void
  isFavorite?: boolean
  onToggleFavorite?: (item: Omit<FavoriteItem, 'pinnedAt'>) => void
  /** Unique id for aria-activedescendant references from the combobox input. */
  optionId?: string
  entranceIndex?: number
  pattern?: MatchPattern | null
  position?: number
  total?: number
}

const ActionButton: React.FC<{
  icon: React.ReactNode
  title: string
  onClick: (e: React.MouseEvent) => void
}> = ({ icon, title, onClick }) => (
  <button className="object-action-btn" title={title} aria-label={title} onClick={onClick}>
    {icon}
  </button>
)

const ResultItem: React.FC<ResultItemProps> = ({
  result,
  isSelected,
  onClick,
  onActionClick,
  isFavorite,
  onToggleFavorite,
  optionId,
  entranceIndex,
  pattern,
  position,
  total
}) => {
  const itemRef = useRef<HTMLDivElement>(null)
  const [copied, setCopied] = useState(false)
  useLayoutEffect(() => {
    const row = itemRef.current
    // Keep the mount delay when a result moves. / 搜索结果换位时保留首次挂载的延迟。
    if (row && entranceIndex !== undefined && !row.style.getPropertyValue('--i')) {
      row.style.setProperty('--i', String(Math.min(entranceIndex, 10)))
    }
  }, [entranceIndex])

  useEffect(() => {
    if (isSelected && itemRef.current) {
      itemRef.current.scrollIntoView({
        block: 'nearest'
      })
    }
  }, [isSelected])

  const handleActionClick = (action: ObjectAction) => (e: React.MouseEvent) => {
    e.stopPropagation()
    onActionClick?.(result, action)
  }

  const handleCopyApiName = (e: React.MouseEvent) => {
    e.stopPropagation()
    const apiName = result.metadata?.QualifiedApiName || result.name
    navigator.clipboard.writeText(apiName).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  const isCustomObject = result.type === 'CustomObject'
  const isCustomField = result.type === 'CustomField'
  const isApex = result.type === 'ApexClass' || result.type === 'ApexTrigger'
  const isApexPage = result.type === 'ApexPage'

  const formatDate = (dateStr: string) => {
    if (!dateStr) return ''
    const date = new Date(dateStr)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

    if (diffDays === 0) return t('today')
    if (diffDays === 1) return t('yesterday')
    if (diffDays < 7) return t('{count}d ago', { count: diffDays })
    if (diffDays < 30) return t('{count}w ago', { count: Math.floor(diffDays / 7) })
    if (diffDays < 365) return t('{count}mo ago', { count: Math.floor(diffDays / 30) })
    return t('{count}y ago', { count: Math.floor(diffDays / 365) })
  }

  const localized = ['ProfileSubMenu', 'ProfileSetupLink', 'SetupShortcut'].includes(result.type)
  const name = localized ? t(result.name) : result.name
  const description = localized && result.description ? t(result.description) : result.description
  const lastModifiedBy = result.metadata?.LastModifiedBy?.Name
  const lastModifiedDate = result.metadata?.LastModifiedDate
  const showModified = isApex && lastModifiedDate
  const hasRightContent =
    onToggleFavorite || showModified || isApexPage || result.namespace || isCustomField || isCustomObject

  return (
    <div
      ref={itemRef}
      id={optionId}
      data-row-entrance={entranceIndex !== undefined || undefined}
      className={`result-item ${isSelected ? 'selected' : ''}`}
      data-ultraforce-result-item
      data-selected={isSelected}
      role="option"
      aria-selected={isSelected}
      aria-posinset={position}
      aria-setsize={total}
      onClick={onClick}
    >
      <TypeBadge type={result.type} />
      <div className="result-info">
        <div className="result-name" title={name}>
          {highlightMatches(name, pattern)}
        </div>
        {description && (
          <div className="result-description" title={description}>
            {highlightMatches(description, pattern)}
          </div>
        )}
      </div>

      <div className="result-actions">
        {!hasRightContent && <span className="result-type-label">{getMetadataTypeLabel(result.type)}</span>}
        {onToggleFavorite && (
          <div className="favorite-action">
            <ActionButton
              title={isFavorite ? t('Remove from favorites') : t('Pin to favorites')}
              onClick={(e: React.MouseEvent) => {
                e.stopPropagation()
                onToggleFavorite({
                  id: result.id,
                  name: result.name,
                  type: result.type,
                  url: result.url || '',
                  description: result.description
                })
              }}
              icon={
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill={isFavorite ? 'currentColor' : 'none'}
                  stroke="currentColor"
                  strokeWidth="2"
                  className={isFavorite ? 'pin-icon-filled' : 'pin-icon-outline'}
                >
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                </svg>
              }
            />
          </div>
        )}
        {showModified && (
          <div className="result-meta">
            {lastModifiedBy && <span className="meta-user">{lastModifiedBy}</span>}
            <span className="meta-date">{formatDate(showModified)}</span>
          </div>
        )}

        {isApexPage && (
          <div className="object-actions">
            <ActionButton
              title={t('Preview')}
              onClick={handleActionClick('preview')}
              icon={
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
              }
            />
          </div>
        )}

        {result.namespace && <div className="result-namespace">{result.namespace}</div>}

        {isCustomField && (
          <div className="object-actions">
            <ActionButton
              title={copied ? t('Copied!') : t('Copy API Name')}
              onClick={handleCopyApiName}
              icon={
                copied ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                )
              }
            />
          </div>
        )}

        {isCustomObject && (
          <div className="object-actions">
            <ActionButton
              title={t('Fields')}
              onClick={handleActionClick('fields')}
              icon={
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="3" width="7" height="7" rx="1" />
                  <rect x="3" y="14" width="7" height="7" rx="1" />
                  <rect x="14" y="14" width="7" height="7" rx="1" />
                </svg>
              }
            />
            <ActionButton
              title={t('Page Layouts')}
              onClick={handleActionClick('layouts')}
              icon={
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <line x1="3" y1="9" x2="21" y2="9" />
                  <line x1="9" y1="21" x2="9" y2="9" />
                </svg>
              }
            />
            <ActionButton
              title={t('Record Types')}
              onClick={handleActionClick('recordtypes')}
              icon={
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                  <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
                </svg>
              }
            />
            <ActionButton
              title={t('Validation Rules')}
              onClick={handleActionClick('validationrules')}
              icon={
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <polyline points="9 12 11 14 15 10" />
                </svg>
              }
            />
            <ActionButton
              title={t('Object Settings')}
              onClick={handleActionClick('details')}
              icon={
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M12 1v2m0 18v2M4.22 4.22l1.42 1.42m12.72 12.72l1.42 1.42M1 12h2m18 0h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
                </svg>
              }
            />
          </div>
        )}
      </div>
    </div>
  )
}

// Re-render only when displayed data or selection/favorite state changes.
// Callback props are intentionally excluded: SearchResults passes stable
// per-row callbacks (see ResultRow), so ignoring their identity here is safe
// and avoids re-rendering every row on each keystroke.
const arePropsEqual = (prev: ResultItemProps, next: ResultItemProps): boolean =>
  prev.pattern === next.pattern &&
  prev.optionId === next.optionId &&
  prev.result.url === next.result.url &&
  prev.result.id === next.result.id &&
  prev.isSelected === next.isSelected &&
  prev.isFavorite === next.isFavorite &&
  prev.result.name === next.result.name &&
  prev.result.description === next.result.description &&
  prev.result.type === next.result.type &&
  prev.result.namespace === next.result.namespace &&
  prev.result.metadata?.LastModifiedBy?.Name === next.result.metadata?.LastModifiedBy?.Name &&
  prev.result.metadata?.LastModifiedDate === next.result.metadata?.LastModifiedDate &&
  Boolean(prev.onToggleFavorite) === Boolean(next.onToggleFavorite)

export default React.memo(ResultItem, arePropsEqual)
