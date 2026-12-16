import { t } from '~lib/i18n'
import React, { useState, useEffect, useMemo, useCallback } from 'react'
import type { SearchResult } from '~types'
import type { FavoriteItem } from '~stores/favorites-store'
import ResultItem, { type ObjectAction } from './ResultItem'
import { matchPattern, type MatchPattern } from './result-matches'
import { useSlidingHighlight } from './motion/useSlidingHighlight'

interface ResultRowProps {
  result: SearchResult
  isSelected: boolean
  isFavorite?: boolean
  optionIndex: number
  pattern: MatchPattern | null
  total?: number
  onResultClick: (result: SearchResult) => void
  onActionClick?: (result: SearchResult, action: ObjectAction) => void
  onToggleFavorite?: (item: Omit<FavoriteItem, 'pinnedAt'>) => void
}

// Memoized row that derives a stable per-row onClick from the stable parent
// callback, so ResultItem's `onClick: () => void` interface stays intact while
// avoiding a fresh closure each render.
const ResultRow: React.FC<ResultRowProps> = React.memo(
  ({ result, isSelected, isFavorite, optionIndex, pattern, total, onResultClick, onActionClick, onToggleFavorite }) => {
    const handleClick = useCallback(() => onResultClick(result), [onResultClick, result])
    return (
      <ResultItem
        result={result}
        isSelected={isSelected}
        onClick={handleClick}
        onActionClick={onActionClick}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        optionId={`ultraforce-option-${optionIndex}`}
        entranceIndex={total ? undefined : optionIndex}
        pattern={pattern}
        position={total ? optionIndex + 1 : undefined}
        total={total}
      />
    )
  }
)

interface SearchResultsProps {
  query?: string
  results: Record<string, SearchResult[]>
  selectedIndex: number
  onResultClick: (result: SearchResult) => void
  onActionClick?: (result: SearchResult, action: ObjectAction) => void
  onVisibleCountChange?: (count: number) => void
  collapsedGroups?: Record<string, boolean>
  onToggleCollapse?: (type: string) => void
  onToggleFavorite?: (item: Omit<FavoriteItem, 'pinnedAt'>) => void
  isFavorite?: (id: string, type: string) => boolean
  /** id referenced by the combobox input's aria-controls. */
  listboxId?: string
}

// Fixed geometry only applies to long lists. / 仅长列表使用固定尺寸。
const ROW = 44
const HEADER = 32
const GAP = 4
const OVERSCAN = 5

const METADATA_LABELS: Record<string, string> = {
  ApexClass: 'Apex classes',
  ApexTrigger: 'Apex triggers',
  CustomObject: 'Custom objects',
  CustomField: 'Custom fields',
  Flow: 'Flows',
  PermissionSet: 'Permission sets',
  Profile: 'Profiles'
}

const SearchResults: React.FC<SearchResultsProps> = ({
  results,
  query = '',
  selectedIndex,
  onResultClick,
  onActionClick,
  onVisibleCountChange,
  collapsedGroups: externalCollapsedGroups,
  onToggleCollapse,
  onToggleFavorite,
  isFavorite,
  listboxId
}) => {
  const [internalCollapsedGroups, setInternalCollapsedGroups] = useState<Record<string, boolean>>({})

  const collapsedGroups = externalCollapsedGroups ?? internalCollapsedGroups

  const toggleGroupCollapse = (type: string) => {
    if (onToggleCollapse) {
      onToggleCollapse(type)
    } else {
      setInternalCollapsedGroups((prev) => ({
        ...prev,
        [type]: !prev[type]
      }))
    }
  }

  const pattern = useMemo(() => matchPattern(query), [query])
  const layout = useMemo(() => {
    let count = 0
    let top = 4
    const groups = Object.entries(results)
      .filter(([, rows]) => rows.length)
      .map(([type, rows]) => {
        const collapsed = !!collapsedGroups[type]
        const group = { type, rows, collapsed, start: count, top: top + HEADER }
        const length = collapsed ? 0 : rows.length
        count += length
        top += HEADER + length * ROW + GAP
        return group
      })
    return { count, groups }
  }, [results, collapsedGroups])

  useEffect(() => {
    onVisibleCountChange?.(layout.count)
  }, [layout.count, onVisibleCountChange])

  const { listRef, highlightStyle, noAnimate } = useSlidingHighlight(
    selectedIndex >= 0 && selectedIndex < layout.count ? `#ultraforce-option-${selectedIndex}` : null,
    layout
  )
  const virtual = layout.count > 80
  const [viewport, setViewport] = useState({ top: 0, height: 600 })
  React.useLayoutEffect(() => {
    const list = listRef.current
    if (!virtual || !list) return
    const measure = () => {
      const top = list.scrollTop
      const height = list.clientHeight || 600
      setViewport((prev) => (prev.top === top && prev.height === height ? prev : { top, height }))
    }
    measure()
    list.addEventListener('scroll', measure)
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    observer?.observe(list)
    return () => {
      observer?.disconnect()
      list.removeEventListener('scroll', measure)
    }
  }, [listRef, virtual, layout])

  return (
    <div
      className="search-results"
      ref={listRef}
      data-ultraforce-results
      data-virtual={virtual || undefined}
      id={listboxId}
      role="listbox"
      aria-label={t('Search results')}
    >
      <div className="sliding-highlight" aria-hidden="true" data-snap={noAnimate} style={highlightStyle} />
      {layout.groups.map(({ type, rows: typeResults, collapsed: isCollapsed, start, top }) => {
        const label = t(METADATA_LABELS[type] || type)
        const groupItems: React.ReactNode[] = []
        if (!isCollapsed) {
          const first = virtual ? Math.max(0, Math.floor((viewport.top - top) / ROW) - OVERSCAN) : 0
          const end = virtual
            ? Math.min(typeResults.length, Math.ceil((viewport.top + viewport.height - top) / ROW) + OVERSCAN)
            : typeResults.length
          // Keep the active descendant mounted even when manually scrolled away.
          // 手动滚离选中项后仍保留其节点，确保辅助技术可访问。
          const active = selectedIndex - start
          let cursor = 0
          const padTo = (i: number) => {
            if (i > cursor)
              groupItems.push(<div aria-hidden="true" key={'gap-' + cursor} style={{ height: (i - cursor) * ROW }} />)
          }
          const append = (i: number) => {
            padTo(i)
            const result = typeResults[i]
            groupItems.push(
              <ResultRow
                key={'row-' + result.id}
                result={result}
                pattern={pattern}
                total={virtual ? layout.count : undefined}
                isSelected={i === active}
                isFavorite={isFavorite?.(result.id, result.type)}
                optionIndex={start + i}
                onResultClick={onResultClick}
                onActionClick={onActionClick}
                onToggleFavorite={onToggleFavorite}
              />
            )
            cursor = i + 1
          }
          if (active >= 0 && active < typeResults.length && active < first) append(active)
          for (let i = first; i < end; i++) append(i)
          if (active >= 0 && active < typeResults.length && active >= end) append(active)
          padTo(typeResults.length)
        }

        return (
          <div key={type} className="result-group">
            <div className="result-group-header" onClick={() => toggleGroupCollapse(type)}>
              <span className={`group-chevron ${isCollapsed ? 'collapsed' : ''}`}>▼</span>
              <span className="group-title">{label}</span>
              <span className="group-count">{typeResults.length}</span>
            </div>

            {groupItems}
          </div>
        )
      })}
    </div>
  )
}

export default SearchResults
