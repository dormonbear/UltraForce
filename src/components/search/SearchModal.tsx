import { Welcome } from './Personalization'
import { openDestination } from '~lib/destination'
import { useResultTools } from './useResultTools'
import { ResultTools, destination, modifier } from './ResultTools'
import { useOrgScope } from './useOrgScope'
import { useModalFocus } from './useModalFocus'
import { useQueryHistory } from './useQueryHistory'
import { browserLocale, t } from '~lib/i18n'
import React, { useState, useEffect, useRef, useMemo, useCallback, useImperativeHandle, type Ref } from 'react'
import type { SearchResult } from '~types'
import { useSearchDispatch, type SearchCallbacks } from './useSearchDispatch'
import SearchInput from './SearchInput'
import SearchBarActions, { SettingsBarTitle, type HomeSection } from './SearchBarActions'
import SearchResults from './SearchResults'
import SettingsPanel from './SettingsPanel'
import UpdateNotification from './UpdateNotification'
import EmptyState from './EmptyState'
import HomeScreen from './HomeScreen'
import IdPreview from './IdPreview'
import CommandHints from './CommandHints'
import CommandPanel, { COMMAND_LISTBOX_ID, getCommandOptionId } from './CommandPanel'
import { useCommandPanel } from './useCommandPanel'
import { getAutocompleteQuery } from './autocomplete-query'
import { getScopeDetails } from './command-scope'
import { RecordActions, SearchFooter, StorageWarning, type RecordAction } from './SearchChrome'
import { SEARCH_MODAL_STYLES } from './styles'
import { getInterFontFaces } from '~lib/font-loader'
import { isToggleShortcut } from '~lib/keyboard-interceptor'
import { logger } from '~lib/logger'
import { BUILTIN_COMMANDS, parseCommand, getMatchingCommands, mergeCommands } from '~lib/command-parser'
import { splitCommandChip } from '~lib/command-chip'
import { getUnsupportedTypes } from '~lib/salesforce-api'
import { extractSalesforceId, extractAllSalesforceIds } from '~lib/id-utils'
import { getRecordSuggestions, getSetupSuggestions, isSetupPage } from '~lib/contextual-suggestions'
import { SETUP_SHORTCUTS } from '~lib/setup-shortcuts'
import { checkForUpdate, markNotificationAsShown, RELEASE_NOTES_URL } from '~lib/version-check'
import { useSettingsStore, SETTINGS_DEFAULTS } from '~stores/settings-store'
import { useSessionStore } from '~stores/session-store'
import { useSearchStore } from '~stores/search-store'
import { useFavoritesStore } from '~stores/favorites-store'
import { useHistoryStore } from '~stores/history-store'
import { usePersistErrorStore, type PersistErrorSource } from '~stores/persist-error-store'
import type { ObjectAction } from './ResultItem'
import AnimatedPanel from './motion/AnimatedPanel'
import { useExitAnimation, type ExitAnimationControl } from './motion/useExitAnimation'

/** id of the results listbox; the combobox input references it via aria-controls. */
const RESULTS_LISTBOX_ID = 'ultraforce-results-listbox'

interface SearchModalProps extends SearchCallbacks {
  onClose: () => void
  exitControl?: Ref<ExitAnimationControl>
  onResultClick: (result: SearchResult) => void
  onIdNavigate?: (id: string) => void
  onActionClick?: (result: SearchResult, action: ObjectAction) => void
  onNavigate?: (url: string) => void
  onPageLayoutClick?: () => void
  onRecordTypeClick?: () => void
  onFieldsClick?: () => void
}

const SearchModal: React.FC<SearchModalProps> = ({
  onClose,
  exitControl,
  onSearch,
  onSearchPending,
  onCancelSearch,
  onCustomSearch,
  onSetupSearch,
  onResultClick,
  onIdNavigate,
  onActionClick,
  onNavigate,
  onPageLayoutClick,
  onRecordTypeClick,
  onFieldsClick
}) => {
  // --- Store subscriptions ---
  const {
    selectedTypes: rawSelectedTypes,
    shortcutKey,
    closeOnNavigate,
    autoLoadFields,
    theme,
    navigationMode,
    fuzzySearch,
    hideManagedPackage,
    maxResultsPerType,
    allowCustomSoql,
    customCommands,
    managedKeys,
    setSelectedTypes,
    updateSettings,
    setNavigationMode: storeSetNavMode,
    setFuzzySearch: storeSetFuzzy,
    setCustomCommands
  } = useSettingsStore()

  // Guard against empty selectedTypes from corrupted storage or stale persist data
  const fallbackTypes = rawSelectedTypes?.length > 0 ? rawSelectedTypes : SETTINGS_DEFAULTS.selectedTypes

  const { sfHost, hasSession } = useSessionStore()
  const {
    types: selectedTypes,
    save: saveScope,
    ready: scopeReady
  } = useOrgScope(sfHost, fallbackTypes, setSelectedTypes)
  const { isVisible, searchResults, isLoading, searchError, recordContext } = useSearchStore()
  const [query, setQuery] = useState('')
  const history = useQueryHistory(sfHost)
  const { remember } = history
  const openResult = useCallback(
    (result: SearchResult) => {
      remember(query)
      onResultClick(result)
    },
    [remember, query, onResultClick]
  )
  const clearResults = useSearchStore((s) => s.clearResults)

  const { closing, close, cancel } = useExitAnimation(onClose)
  useImperativeHandle(exitControl, () => ({ close, cancel }), [close, cancel])

  // --- HomeScreen integration ---
  const toggleFavorite = useFavoritesStore((s) => s.toggleFavorite)
  const favoriteItems = useFavoritesStore((s) => s.items)
  const removeHistoryItem = useHistoryStore((s) => s.removeItem)

  // Both views show storage-write failures until dismissed or a successful retry.
  // 搜索和设置均展示存储写入失败，直至关闭提示或重试成功。
  const persistErrors = usePersistErrorStore((s) => s.errors)
  const clearPersistError = usePersistErrorStore((s) => s.clearPersistError)
  const storageWarnings = useMemo(
    () => Object.values(persistErrors).filter((m): m is string => Boolean(m)),
    [persistErrors]
  )
  const dismissStorageWarnings = useCallback(() => {
    for (const source of Object.keys(persistErrors) as PersistErrorSource[]) {
      clearPersistError(source)
    }
  }, [persistErrors, clearPersistError])

  const isFavoriteCheck = useCallback(
    (id: string, type: string) => favoriteItems.some((i) => i.id === id && i.type === type),
    [favoriteItems]
  )

  const handleToggleFavorite = useCallback(
    (item: Omit<import('~stores/favorites-store').FavoriteItem, 'pinnedAt'>) => {
      toggleFavorite(item)
    },
    [toggleFavorite]
  )

  const handleRemoveHistoryItem = useCallback(
    (id: string) => {
      removeHistoryItem(id)
    },
    [removeHistoryItem]
  )

  // Track whether settings store has hydrated from chrome.storage
  const [settingsReady, setSettingsReady] = useState(() => useSettingsStore.persist.hasHydrated())
  useEffect(() => {
    if (settingsReady) return
    const unsub = useSettingsStore.persist.onFinishHydration(() => setSettingsReady(true))
    return unsub
  }, [settingsReady])

  // --- Local UI state ---
  const [activeSection, setActiveSection] = useState<HomeSection | null>(null)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [previousResults, setPreviousResults] = useState(searchResults)
  const [showSettings, setShowSettings] = useState(false)
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const [unsupportedTypes, setUnsupportedTypes] = useState<string[]>([])
  const [showUpdateNotification, setShowUpdateNotification] = useState(false)
  const [updateVersion, setUpdateVersion] = useState('')
  const { inputRef, modalRef, pageHasFocus, trapFocus } = useModalFocus(isVisible, showSettings)

  const handleHomeNavigate = useCallback(
    (url: string, missing?: { type: string; id: string; name: string }) => {
      // Old pins may have no URL. Search for them without opening a blank tab.
      // 旧收藏可能没有地址，重新搜索以避免打开空白标签页。
      if (!url && missing) {
        const cmd = Object.values(BUILTIN_COMMANDS).find((c) => c.types.includes(missing.type))
        setActiveSection(null)
        setQuery((cmd ? ':' + cmd.key + ' ' : '') + (missing.type === 'CustomField' ? missing.id : missing.name))
        inputRef.current?.focus()
        return
      }
      if (onNavigate) {
        onNavigate(url)
      } else {
        openDestination(url)
      }
      if (closeOnNavigate) {
        void close()
      }
    },
    [onNavigate, closeOnNavigate, close, inputRef]
  )

  // Load unsupported types for current org
  useEffect(() => {
    if (sfHost) {
      getUnsupportedTypes(sfHost)
        .then(setUnsupportedTypes)
        .catch((error) => logger.warn('getUnsupportedTypes failed', { error }))
    }
  }, [sfHost])

  // Check for version updates (only on first mount)
  const hasCheckedUpdate = useRef(false)
  useEffect(() => {
    if (isVisible && !hasCheckedUpdate.current) {
      hasCheckedUpdate.current = true
      checkForUpdate()
        .then(({ hasUpdate, currentVersion }) => {
          if (hasUpdate) {
            setShowUpdateNotification(true)
            setUpdateVersion(currentVersion)
            markNotificationAsShown().catch((error) => logger.warn('markNotificationAsShown failed', { error }))
          }
        })
        .catch((error) => logger.warn('checkForUpdate failed', { error }))
    }
  }, [isVisible])

  // Merge builtin and custom commands
  const allCommands = useMemo(
    () => mergeCommands(allowCustomSoql ? customCommands : {}),
    [allowCustomSoql, customCommands]
  )

  const commandPanel = useCommandPanel(query, allCommands, unsupportedTypes, handleQueryChange, inputRef)
  const pickerOpen = commandPanel.isOpen
  const hasText = !showSettings && !pickerOpen && query.trim() !== ''

  // Parse command from query
  const { chip, remainder } = splitCommandChip(query, allCommands)
  const parsedCommand = useMemo(() => parseCommand(query, allCommands), [query, allCommands])
  const matchingCommands = useMemo(
    () => getMatchingCommands(query, allCommands, unsupportedTypes),
    [query, allCommands, unsupportedTypes]
  )
  const extractedId = useMemo(() => extractSalesforceId(query.trim()), [query])
  const extractedIds = useMemo(() => extractAllSalesforceIds(query.trim()), [query])
  const setupSuggestions = useMemo(
    () => (isSetupPage(window.location.pathname) ? getSetupSuggestions(window.location.pathname, SETUP_SHORTCUTS) : []),
    []
  )

  const showCommandHints = /^:\S*$/.test(query) && matchingCommands.length > 0

  useSearchDispatch({
    isVisible,
    closing,
    pickerOpen,
    showSettings,
    query,
    parsedCommand,
    selectedTypes,
    hasSession,
    fuzzySearch,
    hideManagedPackage,
    maxResultsPerType,
    settingsReady,
    scopeReady,
    onSearchPending,
    onCancelSearch,
    clearResults,
    onSearch,
    onCustomSearch,
    onSetupSearch
  })

  if (previousResults !== searchResults) {
    setPreviousResults(searchResults)
    setSelectedIndex(0)
    setCollapsedGroups({})
  }

  // Apply maxResultsPerType limit
  const limitedSearchResults = useMemo(() => {
    const limited: Record<string, SearchResult[]> = {}
    Object.entries(searchResults).forEach(([type, typeResults]) => {
      limited[type] = typeResults.slice(0, maxResultsPerType)
    })
    return limited
  }, [searchResults, maxResultsPerType])

  const visibleResults = useMemo(() => {
    const items: SearchResult[] = []
    Object.entries(limitedSearchResults).forEach(([type, typeResults]) => {
      if (typeResults.length === 0) return
      if (!collapsedGroups[type]) {
        items.push(...typeResults)
      }
    })
    return items
  }, [limitedSearchResults, collapsedGroups])

  const handleToggleCollapse = useCallback((type: string) => {
    setCollapsedGroups((prev) => {
      const newState = { ...prev, [type]: !prev[type] }
      return newState
    })
    setSelectedIndex(0)
  }, [])

  // Record actions available when on a record page
  const recordActions = useMemo(() => {
    if (!recordContext) return []
    const actions: RecordAction[] = []
    if (onPageLayoutClick) {
      actions.push({ id: 'page-layout', name: t('Page Layout'), handler: onPageLayoutClick, icon: 'layout' })
    }
    if (recordContext.recordTypeId && onRecordTypeClick) {
      actions.push({ id: 'record-type', name: t('Record Type'), handler: onRecordTypeClick, icon: 'type' })
    }
    if (onFieldsClick) {
      actions.push({ id: 'fields', name: t('Fields'), handler: onFieldsClick, icon: 'fields' })
    }
    // Contextual suggestions (URL-based, no API calls)
    if (sfHost) {
      const suggestions = getRecordSuggestions(recordContext, sfHost)
      for (const s of suggestions) {
        actions.push({
          id: s.id,
          name: s.name,
          handler: () => onNavigate?.(s.url),
          icon: s.icon,
          description: s.description
        })
      }
    }
    return actions
  }, [recordContext, sfHost, onPageLayoutClick, onRecordTypeClick, onFieldsClick, onNavigate])

  // Track selected record action index (separate from search results)
  const [selectedRecordActionIndex, setSelectedRecordActionIndex] = useState(-1)

  const handleDismissUpdate = useCallback(() => {
    setShowUpdateNotification(false)
  }, [])

  const { tool, setTool, arrowSelection, setArrowSelection, closeTool, toolKey } = useResultTools(modalRef, inputRef)
  const handleKeyDown = (event: React.KeyboardEvent) => {
    // When settings panel is open, only handle Escape to close it and Tab to trap focus
    if (showSettings) {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setShowSettings(false)
      } else if (event.key === 'Tab') {
        trapFocus(event, !event.shiftKey)
      }
      return
    }

    const focused =
      event.target === modalRef.current
        ? (modalRef.current.getRootNode() as ShadowRoot | Document).activeElement
        : event.target
    if (
      focused instanceof HTMLInputElement &&
      focused !== inputRef.current &&
      event.key !== 'Escape' &&
      event.key !== 'Tab'
    )
      return
    if (event.key === 'Enter' && focused instanceof HTMLElement && focused.closest('button, a')) return
    if (toolKey(event, focused, !!selected)) return
    if (commandPanel.handleKeyDown(event)) return
    if (selected && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) setArrowSelection(true)
    if (pickerOpen && event.key === 'Tab') {
      trapFocus(event, !event.shiftKey)
      return
    }

    const isInRecordActionsMode = !query.trim() && recordActions.length > 0 && hasSession && !isLoading

    switch (event.key) {
      case 'Escape':
        event.preventDefault()
        event.stopPropagation()
        void close()
        break

      case 'ArrowDown':
        event.preventDefault()
        if (isInRecordActionsMode) {
          setSelectedRecordActionIndex((prev) => Math.min(prev + 1, recordActions.length - 1))
        } else {
          setSelectedIndex((prev) => Math.max(0, Math.min(prev + 1, visibleResults.length - 1)))
        }
        break

      case 'ArrowUp':
        event.preventDefault()
        if (isInRecordActionsMode) {
          setSelectedRecordActionIndex((prev) => Math.max(prev - 1, 0))
        } else {
          setSelectedIndex((prev) => Math.max(prev - 1, 0))
        }
        break

      case 'Enter':
        event.preventDefault()
        if (isInRecordActionsMode && recordActions[selectedRecordActionIndex]) {
          recordActions[selectedRecordActionIndex].handler()
        } else if (extractedId && onIdNavigate) {
          onIdNavigate(extractedId)
        } else if (showListbox && visibleResults[selectedIndex]) {
          openResult(visibleResults[selectedIndex])
        }
        break

      case 'Tab':
        if (!event.shiftKey && focused === inputRef.current && canComplete) {
          event.preventDefault()
          setQuery(completion)
        } else {
          trapFocus(event, !event.shiftKey)
        }
        break

      default:
        if (isToggleShortcut(event, shortcutKey)) {
          event.preventDefault()
          event.stopPropagation()
          void close()
        }
        break
    }
  }

  function handleQueryChange(value: string) {
    setArrowSelection(false)
    setTool(null)
    if (value) setActiveSection(null)
    setQuery(value)
  }

  const handleToggleSection = (section: HomeSection) => {
    commandPanel.close()
    setActiveSection((previous) => (previous === section ? null : section))
    setQuery('')
    inputRef.current?.focus()
  }

  const handleTypeToggle = (types: string[]) => {
    saveScope(types)
    setSelectedIndex(0)
  }

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      void close()
    }
  }

  const hasResults = visibleResults.length > 0 || Object.values(limitedSearchResults).some((arr) => arr.length > 0)
  const isCommandEmptyState = parsedCommand.isCommand && !parsedCommand.query && parsedCommand.command
  const showListbox =
    !showSettings &&
    hasSession &&
    !isLoading &&
    !searchError &&
    query.trim() !== '' &&
    !isCommandEmptyState &&
    hasResults
  const selected = showListbox ? visibleResults[selectedIndex] : undefined
  const toolsOpen = !!selected && !!tool
  const toggleResult = useCallback(
    (item: Omit<import('~stores/favorites-store').FavoriteItem, 'pinnedAt'>) => {
      const row = visibleResults.find((r) => r.type === item.type && r.id === item.id)
      handleToggleFavorite({ ...item, url: item.url || (row ? destination(row) : '') })
    },
    [visibleResults, handleToggleFavorite]
  )
  const completion = selected ? getAutocompleteQuery(selected, parsedCommand) : undefined
  const canComplete = completion !== undefined && completion !== query
  const completionLabel = !canComplete
    ? undefined
    : selected?.type === 'CustomObject'
      ? 'Search fields'
      : selected?.type === 'Profile'
        ? 'Profile options'
        : selected?.metadata?._isTypeDefinition || selected?.metadata?._isSettingDefinition
          ? 'Search records'
          : 'Autocomplete'
  const activeDescendantId = showListbox && visibleResults[selectedIndex] ? `ultraforce-option-${selectedIndex}` : null
  // Keep live announcements free of query text. / 实时播报不包含查询文本。
  const liveStatusText = showListbox
    ? t(visibleResults.length === 1 ? '1 result' : '{count} results', { count: visibleResults.length })
    : hasSession &&
        !isLoading &&
        !searchError &&
        query.trim() !== '' &&
        !hasResults &&
        !showCommandHints &&
        !extractedId &&
        !isCommandEmptyState
      ? t('No results')
      : ''

  if (!isVisible) return null

  return (
    <>
      <style>
        {getInterFontFaces()}
        {SEARCH_MODAL_STYLES}
      </style>
      <div className="ultraforce-backdrop" data-closing={closing || undefined} onClick={handleBackdropClick}>
        <div
          className="ultraforce-search-modal"
          data-ultraforce-modal
          data-theme={theme}
          data-escape-dismisses-panel={showSettings || pickerOpen || toolsOpen || undefined}
          data-tools={toolsOpen ? tool : undefined}
          data-selected-result={selected ? 'true' : undefined}
          data-arrow-selection={arrowSelection || undefined}
          data-ui-mode={hasText ? 'results' : 'idle'}
          ref={modalRef}
          tabIndex={-1}
          role="dialog"
          lang={browserLocale()}
          aria-modal="true"
          aria-label={t('UltraForce search')}
          onKeyDown={handleKeyDown}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="search-surface">
            <div className="search-bar-row" data-settings-open={showSettings || undefined}>
              {showSettings ? (
                <SettingsBarTitle />
              ) : (
                <SearchInput
                  ref={inputRef}
                  query={query}
                  commands={allCommands}
                  scopeFilter={pickerOpen ? commandPanel.filter : undefined}
                  onQueryChange={pickerOpen ? commandPanel.changeFilter : handleQueryChange}
                  onKeyDown={(e) => {
                    if (
                      toolsOpen ||
                      e.key === ' ' ||
                      ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') ||
                      ['Escape', 'ArrowDown', 'ArrowUp', 'Enter', 'Tab'].includes(e.key)
                    ) {
                      handleKeyDown(e)
                    }
                  }}
                  sfHost={sfHost}
                  pageHasFocus={pageHasFocus}
                  expanded={!toolsOpen && (pickerOpen || showListbox)}
                  controlsId={pickerOpen ? COMMAND_LISTBOX_ID : RESULTS_LISTBOX_ID}
                  activeDescendantId={
                    toolsOpen ? null : pickerOpen ? getCommandOptionId(commandPanel.selectedKey) : activeDescendantId
                  }
                />
              )}
              <SearchBarActions
                activeSection={activeSection}
                hidden={hasText}
                settingsOpen={showSettings}
                onToggleSection={handleToggleSection}
                onSettings={() => {
                  commandPanel.close()
                  setShowSettings((open) => !open)
                }}
              />
            </div>
            <AnimatedPanel
              view={showSettings ? 'settings' : pickerOpen ? 'picker' : 'search'}
              footer={<StorageWarning messages={storageWarnings} onDismiss={dismissStorageWarnings} />}
            >
              {showSettings ? (
                <SettingsPanel
                  history={history}
                  showHeader={false}
                  onClose={() => setShowSettings(false)}
                  selectedTypes={selectedTypes}
                  onToggleType={handleTypeToggle}
                  shortcutKey={shortcutKey}
                  onShortcutChange={(key) => updateSettings({ shortcutKey: key })}
                  closeOnNavigate={closeOnNavigate}
                  onCloseOnNavigateChange={(val) => updateSettings({ closeOnNavigate: val })}
                  autoLoadFields={autoLoadFields}
                  onAutoLoadFieldsChange={(val) => updateSettings({ autoLoadFields: val })}
                  fuzzySearch={fuzzySearch}
                  onFuzzySearchChange={(val) => storeSetFuzzy(val)}
                  hideManagedPackage={hideManagedPackage}
                  onHideManagedPackageChange={(val) => updateSettings({ hideManagedPackage: val })}
                  maxResultsPerType={maxResultsPerType}
                  onMaxResultsPerTypeChange={(val) => updateSettings({ maxResultsPerType: val })}
                  managedKeys={managedKeys}
                  navigationMode={navigationMode}
                  onNavigationModeChange={(mode) => storeSetNavMode(mode)}
                  sfHost={sfHost}
                  customCommands={customCommands}
                  onCustomCommandsChange={setCustomCommands}
                />
              ) : toolsOpen && selected ? (
                <ResultTools
                  row={selected}
                  preview={tool === 'preview'}
                  onPreview={() => setTool('preview')}
                  onBack={closeTool}
                  pinned={isFavoriteCheck(selected.id, selected.type)}
                  onOpen={() => {
                    closeTool()
                    openResult(selected)
                  }}
                  onComplete={
                    selected.type === 'CustomObject' && completion
                      ? () => {
                          closeTool()
                          handleQueryChange(completion)
                        }
                      : undefined
                  }
                  onAction={
                    onActionClick
                      ? (row, action) => {
                          closeTool()
                          onActionClick(row, action)
                        }
                      : undefined
                  }
                  onPin={() => {
                    toggleResult({
                      id: selected.id,
                      name: selected.name,
                      type: selected.type,
                      url: destination(selected),
                      description: selected.description
                    })
                    closeTool()
                  }}
                />
              ) : pickerOpen ? (
                <CommandPanel
                  options={commandPanel.options}
                  selectedKey={commandPanel.selectedKey}
                  filter={commandPanel.filter}
                  onHighlight={commandPanel.highlight}
                  onChoose={commandPanel.choose}
                  onBack={commandPanel.close}
                />
              ) : (
                <>
                  <div className="search-container">
                    {showCommandHints && <CommandHints commands={matchingCommands} prefix={query} />}

                    {!hasSession && !activeSection ? (
                      <EmptyState type="no-session" />
                    ) : isLoading && !activeSection ? (
                      <EmptyState type="loading" />
                    ) : searchError && !activeSection ? (
                      <EmptyState type="error" errorMessage={searchError} />
                    ) : !query.trim() ? (
                      <>
                        {recordContext && recordActions.length > 0 && (
                          <RecordActions
                            actions={recordActions}
                            objectApiName={recordContext.objectApiName}
                            selectedIndex={selectedRecordActionIndex}
                          />
                        )}
                        {!activeSection && !!history.items?.length && (
                          <div className="query-history" role="group" aria-label={t('Recent searches')}>
                            <span>{t('Recent searches')}</span>
                            {history.items.map((text) => (
                              <button
                                key={text}
                                title={text}
                                onClick={() => {
                                  handleQueryChange(text)
                                  inputRef.current?.focus()
                                }}
                              >
                                {text}
                              </button>
                            ))}
                          </div>
                        )}
                        {!activeSection && !recordContext && (
                          <Welcome
                            choose={(value) => {
                              handleQueryChange(value)
                              inputRef.current?.focus()
                            }}
                          />
                        )}
                        <HomeScreen
                          onNavigate={handleHomeNavigate}
                          onToggleFavorite={handleToggleFavorite}
                          onRemoveHistoryItem={handleRemoveHistoryItem}
                          selectedTypes={selectedTypes}
                          section={activeSection ?? undefined}
                        />
                        {setupSuggestions.length > 0 && (
                          <div className="setup-suggestions">
                            <div className="setup-suggestions-header">{t('Related Setup Pages')}</div>
                            <div className="setup-suggestions-list">
                              {setupSuggestions.map((s) => (
                                <div
                                  key={s.id}
                                  className="setup-suggestion-item"
                                  onClick={() => onNavigate?.(sfHost ? `https://${sfHost}${s.path}` : s.path)}
                                  role="button"
                                  tabIndex={0}
                                  onKeyDown={(e) =>
                                    e.key === 'Enter' && onNavigate?.(sfHost ? `https://${sfHost}${s.path}` : s.path)
                                  }
                                >
                                  <span className="setup-suggestion-name">{t(s.name)}</span>
                                  <span className="setup-suggestion-category">{t(s.description)}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    ) : parsedCommand.isCommand && !parsedCommand.query && parsedCommand.command ? (
                      <EmptyState
                        type="command"
                        commandTypes={parsedCommand.types || []}
                        commandDescription={
                          parsedCommand.command.isBuiltin
                            ? t(parsedCommand.command.description)
                            : parsedCommand.command.description
                        }
                      />
                    ) : !hasResults && extractedIds.length > 0 && sfHost ? (
                      <div className="id-preview-list">
                        {extractedIds.map((id) => (
                          <IdPreview key={id} recordId={id} sfHost={sfHost} onNavigate={() => onIdNavigate?.(id)} />
                        ))}
                      </div>
                    ) : !hasResults && extractedId ? (
                      <EmptyState type="id-navigation" query={extractedId} />
                    ) : !hasResults ? (
                      !showCommandHints && (
                        <EmptyState
                          type="empty"
                          query={remainder}
                          scope={chip ? getScopeDetails(chip).label : undefined}
                        />
                      )
                    ) : (
                      <SearchResults
                        results={limitedSearchResults}
                        query={remainder}
                        selectedIndex={selectedIndex}
                        onResultClick={openResult}
                        onActionClick={onActionClick}
                        collapsedGroups={collapsedGroups}
                        onToggleCollapse={handleToggleCollapse}
                        onToggleFavorite={toggleResult}
                        isFavorite={isFavoriteCheck}
                        listboxId={RESULTS_LISTBOX_ID}
                      />
                    )}
                  </div>

                  <SearchFooter
                    liveStatusText={liveStatusText}
                    canOpenScopes={commandPanel.canOpen}
                    resultsMode={hasText}
                    canOpenResult={!!selected || !!(extractedId && onIdNavigate)}
                    completionLabel={completionLabel}
                    tools={
                      selected ? (
                        <>
                          <button onClick={() => setTool('preview')}>
                            {t('Preview')} {arrowSelection && <kbd>{t('Space')}</kbd>}
                          </button>
                          <button onClick={() => setTool('actions')}>
                            {t('Actions')} <kbd>{modifier} K</kbd>
                          </button>
                        </>
                      ) : undefined
                    }
                  />
                </>
              )}
            </AnimatedPanel>
          </div>
          {!showSettings && showUpdateNotification && (
            <UpdateNotification
              version={updateVersion}
              releaseNotesUrl={RELEASE_NOTES_URL}
              onDismiss={handleDismissUpdate}
            />
          )}
        </div>
      </div>
    </>
  )
}

export default SearchModal
