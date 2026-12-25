import { useSettingsStore } from '~stores/settings-store'
import { aliasText, palette } from '~lib/portable-settings'
import { splitCommandChip } from '~lib/command-chip'
import { t } from '~lib/i18n'
import type { SearchCommand } from '~types'
import React, { forwardRef, useEffect, useLayoutEffect, useId, useRef, useCallback } from 'react'
import { ActionIcon } from './SearchChrome'
import { getScopeDetails } from './command-scope'

type OrgType = 'production' | 'sandbox' | 'scratch' | 'developer' | 'unknown'

interface SearchInputProps {
  query: string
  scopeFilter?: string
  commands: Readonly<Record<string, SearchCommand>>
  onQueryChange: (query: string) => void
  onKeyDown: (e: React.KeyboardEvent) => void
  sfHost: string | null
  /** False when the browser UI holds focus and only a click can return it to the page. */
  pageHasFocus?: boolean
  /** Whether the results listbox is currently shown; drives aria-expanded. */
  expanded?: boolean
  /** id of the results listbox; drives aria-controls. */
  controlsId?: string
  /** id of the highlighted option; drives aria-activedescendant. */
  activeDescendantId?: string | null
}

function detectOrgType(sfHost: string | null): OrgType {
  if (!sfHost) {
    return 'unknown'
  }

  const host = sfHost.toLowerCase()

  if (host.includes('.scratch.') || host.includes('scratch.my.salesforce')) {
    return 'scratch'
  }

  if (
    host.includes('.sandbox.') ||
    host.includes('--') ||
    host.includes('.cs') ||
    /--\w+\./.test(host) ||
    host.includes('sandbox.my.salesforce')
  ) {
    return 'sandbox'
  }

  if (host.includes('-dev.') || host.includes('developer.')) {
    return 'developer'
  }

  // Production - includes Alibaba domains (.sfcrmproducts.cn / .sfcrmapps.cn)
  if (
    host.includes('.my.salesforce.') ||
    host.includes('.lightning.force.') ||
    host.includes('.sfcrmproducts.cn') ||
    host.includes('.sfcrmapps.cn')
  ) {
    return 'production'
  }

  return 'unknown'
}

function getOrgTypeLabel(orgType: OrgType): string {
  switch (orgType) {
    case 'production':
      return t('PROD')
    case 'sandbox':
      return t('SANDBOX')
    case 'scratch':
      return t('SCRATCH')
    case 'developer':
      return t('DEV')
    default:
      return t('ORG')
  }
}

function getSearchPlaceholder(scope: string | null, displayName: string | null, pageHasFocus: boolean): string {
  if (scope !== null) return t('Search {scope}...', { scope })
  if (!pageHasFocus) return t('Click here to focus, then type to search')
  if (displayName) return t('Search {org} metadata...', { org: displayName })
  return t('Search Salesforce metadata...')
}

const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(
  (
    {
      query,
      scopeFilter,
      commands,
      onQueryChange,
      onKeyDown,
      sfHost,
      pageHasFocus = true,
      expanded,
      controlsId,
      activeDescendantId
    },
    ref
  ) => {
    const alias = useSettingsStore((s) => aliasText(s.orgAlias))
    const color = useSettingsStore((s) => s.orgColor)
    const displayName = sfHost ? sfHost.split('.')[0] : null
    const orgType = detectOrgType(sfHost)
    const inputId = useId()
    const scopeId = `${inputId}-scope`
    const { chip, remainder } =
      scopeFilter === undefined ? splitCommandChip(query, commands) : { chip: null, remainder: scopeFilter }
    const scope = chip && getScopeDetails(chip)

    // Internal ref to attach native event listener
    const internalRef = useRef<HTMLInputElement | null>(null)

    const pendingSelection = useRef<{
      value: string
      start: number
      end: number
      direction: HTMLInputElement['selectionDirection']
    } | null>(null)
    const rememberSelection = useCallback((input: HTMLInputElement, value: string) => {
      const { selectionStart: start, selectionEnd: end, selectionDirection: direction } = input
      pendingSelection.current =
        input.value === value && value.startsWith(':') && start !== null && end !== null
          ? { value, start, end, direction }
          : null
    }, [])

    useLayoutEffect(() => {
      const selection = pendingSelection.current
      pendingSelection.current = null
      if (!chip || selection?.value !== query) return

      const prefixLength = query.length - remainder.length
      internalRef.current?.setSelectionRange(
        Math.max(0, selection.start - prefixLength),
        Math.max(0, selection.end - prefixLength),
        selection.direction ?? undefined
      )
    }, [chip, query, remainder])

    // Stable callback ref to avoid re-registering listener on every render
    const onQueryChangeRef = useRef(onQueryChange)
    useEffect(() => {
      onQueryChangeRef.current = onQueryChange
    }, [onQueryChange])

    // Merge forwarded ref and internal ref
    const setRefs = useCallback(
      (el: HTMLInputElement | null) => {
        internalRef.current = el
        if (typeof ref === 'function') {
          ref(el)
        } else if (ref) {
          ;(ref as React.MutableRefObject<HTMLInputElement | null>).current = el
        }
      },
      [ref]
    )

    // Listen for custom 'ultraforce-input' events from the keyboard interceptor.
    // This bypasses React's event delegation which doesn't work reliably
    // in Shadow DOM for programmatically dispatched events.
    useEffect(() => {
      const el = internalRef.current
      if (!el) return

      const handler = (e: Event) => {
        const value = (e as CustomEvent).detail?.value ?? ''
        rememberSelection(el, value)
        onQueryChangeRef.current(value)
      }

      el.addEventListener('ultraforce-input', handler)
      return () => el.removeEventListener('ultraforce-input', handler)
    }, [rememberSelection])

    return (
      <div className="search-input-section">
        <svg className="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        {scope && (
          <React.Fragment key={scope.prefix}>
            <label
              className="command-scope-chip"
              htmlFor={inputId}
              aria-hidden="false"
              data-type={scope.type}
              title={scope.title}
            >
              <ActionIcon icon={scope.icon} />
              <span className="command-scope-text">{scope.label}</span>
            </label>
            <span id={scopeId} className="ultraforce-sr-only">
              {t('Scope: {scope}', { scope: scope.label })}
            </span>
          </React.Fragment>
        )}
        <input
          id={inputId}
          ref={setRefs}
          type="text"
          value={remainder}
          onChange={(e) => {
            const value = (scope?.prefix ?? '') + e.currentTarget.value
            rememberSelection(e.currentTarget, value)
            onQueryChange(value)
          }}
          onKeyDown={(e) => {
            e.stopPropagation()
            e.nativeEvent.stopImmediatePropagation()
            if (scope && e.key === 'Backspace' && !e.currentTarget.value && e.currentTarget.selectionStart === 0) {
              e.preventDefault()
              onQueryChange('')
              return
            }
            onKeyDown(e)
          }}
          onKeyUp={(e) => {
            e.stopPropagation()
            e.nativeEvent.stopImmediatePropagation()
          }}
          onKeyPress={(e) => {
            e.stopPropagation()
            e.nativeEvent.stopImmediatePropagation()
          }}
          placeholder={
            scopeFilter === undefined
              ? getSearchPlaceholder(scope?.label ?? null, displayName, pageHasFocus)
              : t('Filter scopes...')
          }
          aria-label={t('Search Salesforce metadata')}
          aria-describedby={scope ? scopeId : undefined}
          role="combobox"
          aria-expanded={expanded ? 'true' : 'false'}
          aria-controls={controlsId}
          aria-activedescendant={activeDescendantId ?? undefined}
          aria-autocomplete="list"
          autoComplete="off"
          className="search-input"
          data-ultraforce-input
          data-command-prefix={scope?.prefix}
          autoFocus
        />
        {displayName && (
          <div
            className={`org-badge org-badge-${orgType}`}
            title={sfHost || ''}
            style={color && palette.includes(color) ? { borderLeft: '5px solid ' + color } : undefined}
          >
            {alias && (
              <bdi
                style={{
                  maxWidth: 100,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  display: 'inline-block',
                  verticalAlign: 'bottom',
                  whiteSpace: 'nowrap',
                  textTransform: 'none'
                }}
              >
                {alias} ·{' '}
              </bdi>
            )}
            {getOrgTypeLabel(orgType)}
          </div>
        )}
      </div>
    )
  }
)

SearchInput.displayName = 'SearchInput'

export default SearchInput
