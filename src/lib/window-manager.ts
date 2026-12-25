import { guidance } from './search-guidance'
import { inContent, account } from './account-client'
import { openDestination, safeDestination } from '~lib/destination'
import React from 'react'
import { t } from './i18n'
import { isExtensionContextValid } from './extension-context'
import { MODAL_CONTAINER_PREFIX, MODAL_CONTAINER_SELECTOR } from './extension-updated-notice'
import { createPrivateRoot } from './react-root'
import SearchModal from '~components/search/SearchModal'
import type { ExitAnimationControl } from '~components/search/motion/useExitAnimation'
import ErrorBoundary from '~components/ErrorBoundary'
import { searchSalesforceMetadata, executeCustomCommand, type CustomCommandOptions } from '~lib/salesforce-api'
import { getSfHost, getSession } from '~lib/auth'
import { logger } from '~lib/logger'
import { useSettingsStore } from '~stores/settings-store'
import { useSessionStore } from '~stores/session-store'
import { useSearchStore } from '~stores/search-store'
import { rankingForHost } from './search-ranking'
import { useHistoryStore, setHistoryOrgScope } from '~stores/history-store'
import { setFavoritesOrgScope } from '~stores/favorites-store'
import { createKeyboardInterceptor } from '~lib/keyboard-interceptor'
import { TypedEventEmitter } from '~lib/typed-event-emitter'
import { buildSetupUrl, resolveSetupShortcutPath, getCurrentRecordFromUrl, shouldUseLightning } from '~lib/url-builder'
import { SETUP_SHORTCUTS } from '~lib/setup-shortcuts'
import { buildNavigationUrl, buildIdNavigationUrl, buildActionUrl } from '~lib/navigation'
import type { NavigationContext } from '~lib/navigation'
import { fetchRecordPreview } from '~lib/record-preview'
import {
  fetchRecordTypeId,
  resolveObjectApiNameFromRecord,
  getCurrentRecordLayoutUrl,
  fetchLightningPreference,
  handleFieldsNavigation,
  handlePageLayoutNavigation,
  handleRecordTypeNavigation
} from './record-setup-navigation'
import type { SearchResult, NavigationMode, RecordContext } from '~types'
import type { ObjectAction } from '~components/search/ResultItem'

/**
 * Composite state type for backward compatibility.
 * All state is now managed by Zustand stores; this interface
 * aggregates them for getState() / updateState() callers.
 */
interface WindowManagerState {
  isVisible: boolean
  isInitialized: boolean
  sfHost: string | null
  searchResults: Record<string, SearchResult[]>
  isLoading: boolean
  hasSession: boolean
  closeOnNavigate: boolean
  navigationMode: NavigationMode
  fuzzySearch: boolean
  searchError: string | null
  userLightningPreference: boolean | null
  recordContext: RecordContext | null
}

interface WindowManagerOptions {
  containerId?: string
  useShadowDOM?: boolean
  debugMode?: boolean
  isContextActive?: (event?: KeyboardEvent) => boolean
}

class UltraForceWindowManager {
  private static instance: UltraForceWindowManager | null = null
  private static initializationPromise: Promise<UltraForceWindowManager> | null = null

  private reactRoot: any = null
  private exitControl: { current: ExitAnimationControl | null } = { current: null }
  private containerElement: HTMLElement | null = null
  private shadowRoot: ShadowRoot | null = null
  private cleanupFunctions: (() => void)[] = []
  private activeSearch?: AbortController

  private _isInitialized = false

  private options: Required<WindowManagerOptions> = {
    containerId: `${MODAL_CONTAINER_PREFIX}-${Date.now()}`,
    useShadowDOM: true,
    debugMode: false,
    isContextActive: isExtensionContextValid
  }

  private eventEmitter = new TypedEventEmitter<Record<string, any>>()
  private keyboardInterceptor: ((e: KeyboardEvent) => void) | null = null

  private constructor(options: WindowManagerOptions = {}) {
    this.options = { ...this.options, ...options }
    this.log('WindowManager constructor called')

    this.toggle = this.toggle.bind(this)
    this.show = this.show.bind(this)
    this.hide = this.hide.bind(this)
    this.destroy = this.destroy.bind(this)
  }

  public static async getInstance(options?: WindowManagerOptions): Promise<UltraForceWindowManager> {
    if (UltraForceWindowManager.instance) {
      return UltraForceWindowManager.instance
    }

    if (UltraForceWindowManager.initializationPromise) {
      return UltraForceWindowManager.initializationPromise
    }

    UltraForceWindowManager.initializationPromise = UltraForceWindowManager.createInstance(options)
    return UltraForceWindowManager.initializationPromise
  }

  private static async createInstance(options?: WindowManagerOptions): Promise<UltraForceWindowManager> {
    await UltraForceWindowManager.cleanup()

    const instance = new UltraForceWindowManager(options)
    await instance.initialize()

    UltraForceWindowManager.instance = instance
    UltraForceWindowManager.initializationPromise = null

    return instance
  }

  private static async cleanup(): Promise<void> {
    logger.debug('Cleaning up existing UltraForce instances...')

    if (UltraForceWindowManager.instance) {
      await UltraForceWindowManager.instance.destroy()
      UltraForceWindowManager.instance = null
    }

    const staleContainers = document.querySelectorAll(MODAL_CONTAINER_SELECTOR)
    staleContainers.forEach((container) => {
      try {
        // Close pre-update modals so they release their keyboard interceptors. / 关闭旧版对话框以释放键盘拦截器。
        if (container instanceof HTMLElement) {
          const shadow = container.shadowRoot ?? chrome.dom?.openOrClosedShadowRoot(container)
          shadow?.querySelector('.ultraforce-backdrop')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
        }
      } catch {
        // The stale host can still be removed. / 仍可移除旧容器。
      }
      container.remove()
    })
    if (staleContainers.length) document.documentElement.removeAttribute('data-ultraforce-modal-open')
  }

  private async initialize(): Promise<void> {
    try {
      this.log('Initializing WindowManager...')

      if (!this.options.isContextActive()) return
      this.createContainer()
      this.setupEventListeners()
      await this.loadSession()

      if (!this.options.isContextActive()) return
      this._isInitialized = true
      this.log('WindowManager initialized successfully')

      this.emit('initialized', this.getState())
    } catch (error) {
      logger.error('WindowManager initialization failed:', error)
      throw error
    }
  }

  private createContainer(): void {
    this.containerElement = document.createElement('div')
    this.containerElement.id = this.options.containerId
    this.containerElement.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 2147483647;
    `

    if (this.options.useShadowDOM) {
      try {
        // Production uses 'closed' to fully isolate the extension UI from the host page.
        // E2E builds (PLASMO_PUBLIC_E2E=true) use 'open' so Playwright can read/click
        // inside the modal; style isolation is identical for both modes.
        const shadowMode = process.env.PLASMO_PUBLIC_E2E === 'true' ? 'open' : 'closed'
        this.shadowRoot = this.containerElement.attachShadow({ mode: shadowMode })
        this.log('Shadow DOM created for style isolation')
      } catch {
        logger.warn('Shadow DOM not supported, falling back to regular DOM')
        this.options.useShadowDOM = false
      }
    }

    document.body.appendChild(this.containerElement)
    this.log(`Container created: ${this.options.containerId}`)
  }

  private setupEventListeners(): void {
    const handleVisibilityChange = () => {
      if (document.hidden && useSearchStore.getState().isVisible) {
        this.log('Page hidden, keeping modal state')
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    this.cleanupFunctions.push(() => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    })
  }

  /** Loads session info (sfHost, hasSession) into the session store. */
  private async loadSession(): Promise<void> {
    try {
      const sfHost = await getSfHost(window.location.href)
      if (sfHost && this.options.isContextActive()) {
        this.log('SF Host detected:', sfHost)

        // Scope per-org persisted stores BEFORE issuing any session-dependent reads
        // so recent/favorites cannot leak across orgs when multiple tabs are open.
        await Promise.all([setHistoryOrgScope(sfHost), setFavoritesOrgScope(sfHost)])

        if (!this.options.isContextActive()) return
        const session = await getSession(sfHost)
        if (!this.options.isContextActive()) return
        const hasSession = session !== null
        useSessionStore.getState().setSession(sfHost, hasSession)
        this.log('Session status:', hasSession ? 'Active' : 'None')

        if (hasSession) {
          fetchLightningPreference().catch((error) => logger.warn('fetchLightningPreference failed', { error }))
        }
      }
    } catch (error) {
      logger.warn('Failed to load session:', error)
    }
  }

  public async toggle(): Promise<void> {
    if (useSearchStore.getState().isVisible) {
      if (!this.exitControl.current?.cancel()) await this.hide()
    } else {
      await this.show()
    }
  }

  public async show(): Promise<void> {
    if (!this._isInitialized) {
      throw new Error('WindowManager not initialized')
    }

    if (useSearchStore.getState().isVisible) {
      this.exitControl.current?.cancel()
      this.log('Modal already visible')
      return
    }

    if (!this.options.isContextActive()) return
    await this.loadSession()
    if (!this.options.isContextActive()) return

    if (inContent && (!useSessionStore.getState().hasSession || !(await account()))) return
    // Detect record context
    const { objectApiName: urlObjectApiName, recordId } = getCurrentRecordFromUrl()
    if (recordId) {
      let objectApiName = urlObjectApiName
      if (!objectApiName) {
        objectApiName = await resolveObjectApiNameFromRecord(recordId)
        this.log('Resolved objectApiName from recordId:', objectApiName)
      }
      useSearchStore.getState().setRecordContext({ objectApiName, recordId })
      if (objectApiName) {
        fetchRecordTypeId(objectApiName, recordId)
      }
      this.log('Record context detected:', useSearchStore.getState().recordContext)
    } else {
      useSearchStore.getState().setRecordContext(null)
    }

    if (!this._isInitialized || !this.options.isContextActive()) return
    useSearchStore.getState().show()
    this.log('Showing modal')

    document.documentElement.setAttribute('data-ultraforce-modal-open', '')
    logger.debug('keyboard:shield activated')

    // A failing interceptor must never break the host page; degrade gracefully.
    try {
      const intercept = createKeyboardInterceptor({
        getInput: () => this.shadowRoot?.querySelector('[data-ultraforce-input]') as HTMLInputElement | null,
        getModal: () => this.shadowRoot?.querySelector('[data-ultraforce-modal]') as HTMLElement | null,
        getShadowRoot: () => this.shadowRoot ?? null,
        getToggleShortcut: () => useSettingsStore.getState().shortcutKey
      })

      this.keyboardInterceptor = (event) => {
        if (this.options.isContextActive(event)) intercept(event)
      }
      window.addEventListener('keydown', this.keyboardInterceptor, true)
      window.addEventListener('keyup', this.keyboardInterceptor, true)
      window.addEventListener('keypress', this.keyboardInterceptor, true)
      logger.debug('keyboard:interceptor added')
    } catch (error) {
      this.keyboardInterceptor = null
      logger.error('Failed to attach keyboard interceptor', { error })
    }

    await this.renderComponent()
    this.emit('show', this.getState())
  }

  public async hide(): Promise<void> {
    if (this.exitControl.current) {
      await this.exitControl.current.close()
    } else {
      this.finishHide()
    }
  }

  private finishHide(): void {
    this.cancelSearch()
    if (!useSearchStore.getState().isVisible) {
      this.log('Modal already hidden')
      return
    }

    useSearchStore.getState().hide()
    this.log('Hiding modal')

    if (this.keyboardInterceptor) {
      window.removeEventListener('keydown', this.keyboardInterceptor, true)
      window.removeEventListener('keyup', this.keyboardInterceptor, true)
      window.removeEventListener('keypress', this.keyboardInterceptor, true)
      this.keyboardInterceptor = null
    }

    if (this.containerElement?.isConnected || !document.querySelector(MODAL_CONTAINER_SELECTOR)) {
      document.documentElement.removeAttribute('data-ultraforce-modal-open')
    }
    logger.debug('keyboard:shield deactivated')

    if (this.reactRoot) {
      const root = this.reactRoot
      this.reactRoot = null
      root.unmount()
    }

    this.emit('hide', this.getState())
  }

  /** Mounts the React tree. Only called once per show(). Components self-update via stores. */
  private async renderComponent(): Promise<void> {
    if (!this.containerElement) {
      throw new Error('Container element not available')
    }

    const hide = () => this.hide()
    const mountPoint = this.shadowRoot || this.containerElement
    if (!this.reactRoot) {
      this.reactRoot = createPrivateRoot(mountPoint)
    }

    this.reactRoot.render(
      React.createElement(
        ErrorBoundary,
        {
          onError: (error: Error, errorInfo: any) => {
            this.log('React error caught by ErrorBoundary:', error)
            this.emit('error', { error, errorInfo })
          }
        },
        React.createElement(SearchModal, {
          onClose: () => this.finishHide(),
          exitControl: this.exitControl,
          onSearch: this.handleSearch.bind(this),
          onCancelSearch: this.cancelSearch,
          onSearchPending: () => useSearchStore.setState({ searchResults: {}, searchError: null, isLoading: true }),
          onCustomSearch: this.handleCustomSearch.bind(this),
          onSetupSearch: this.handleSetupShortcutSearch.bind(this),
          onResultClick: this.handleResultClick.bind(this),
          onIdNavigate: this.handleIdNavigate.bind(this),
          onActionClick: this.handleActionClick.bind(this),
          onNavigate: (url: string) => {
            this.handleDirectNavigate(url)
          },
          onPageLayoutClick: () => handlePageLayoutNavigation(this.getCurrentRecordLayoutUrl, hide),
          onRecordTypeClick: () => handleRecordTypeNavigation(hide),
          onFieldsClick: () => handleFieldsNavigation(hide)
        })
      )
    )

    this.log('React component rendered with error boundary')
  }

  private cancelSearch = () => {
    this.activeSearch?.abort()
    this.activeSearch = undefined
    useSearchStore.setState({ searchResults: {}, searchError: null, isLoading: false })
  }

  private beginSearch(): AbortSignal {
    this.activeSearch?.abort()
    this.activeSearch = new AbortController()
    return this.activeSearch.signal
  }

  private async handleSearch(
    query: string,
    selectedTypes: string[],
    useFuzzy: boolean,
    hideManagedPkg: boolean
  ): Promise<void> {
    this.log(
      `Search requested: "${query}" for types: ${selectedTypes.join(', ')}, fuzzy: ${useFuzzy}, hideManagedPkg: ${hideManagedPkg}`
    )

    const signal = this.beginSearch()
    const { sfHost } = useSessionStore.getState()
    if (!sfHost) {
      logger.error('No SF host available for search')
      useSearchStore.getState().setError('Not connected to Salesforce. Please refresh the page.')
      return
    }

    useSearchStore.getState().setLoading(true)
    this.emit('searchStart', { query, selectedTypes })

    try {
      const results = await searchSalesforceMetadata(query, selectedTypes, sfHost, {
        useFuzzy,
        limit: useSettingsStore.getState().maxResultsPerType,
        ranking: rankingForHost(sfHost, useSearchStore.getState().recordContext?.objectApiName),
        signal,
        hideManagedPackage: hideManagedPkg
      })

      if (signal.aborted) return

      if (guidance(signal) && !Object.values(results).some((rows) => rows.length)) {
        useSearchStore.getState().setError(guidance(signal))
        return
      }
      useSearchStore.getState().setResults(results)
      this.emit('searchSuccess', results)
    } catch (error) {
      if (signal.aborted) return
      logger.error('Search failed:', error)
      useSearchStore.getState().setError(guidance(signal) || (error instanceof Error ? error.message : 'Search failed'))
      this.emit('searchError', error)
    }
  }

  private async handleCustomSearch(
    soqlTemplate: string,
    query: string,
    useToolingApi: boolean,
    nameField: string,
    descriptionFields?: string[]
  ): Promise<void> {
    if (useSettingsStore.getState().allowCustomSoql === false) return

    const signal = this.beginSearch()
    const { sfHost } = useSessionStore.getState()
    if (!sfHost) {
      logger.error('No SF host available for custom search')
      useSearchStore.getState().setError('Not connected to Salesforce. Please refresh the page.')
      return
    }

    useSearchStore.getState().setLoading(true)
    this.emit('searchStart', { query, customCommand: true })

    try {
      const options: CustomCommandOptions = {
        signal,
        soqlTemplate,
        searchQuery: query,
        useToolingApi,
        nameField,
        descriptionFields
      }
      const results = await executeCustomCommand(options, sfHost)

      if (signal.aborted) return

      useSearchStore.getState().setResults({ CustomQuery: results })
      this.emit('searchSuccess', { CustomQuery: results })
    } catch (error) {
      if (signal.aborted) return
      logger.error('Custom search failed:', error)
      useSearchStore
        .getState()
        .setError(guidance(signal) || (error instanceof Error ? error.message : 'Custom search failed'))
      this.emit('searchError', error)
    }
  }

  private async handleSetupShortcutSearch(query: string): Promise<void> {
    const signal = this.beginSearch()
    const { sfHost } = useSessionStore.getState()
    const { navigationMode } = useSettingsStore.getState()
    const { userLightningPreference } = useSessionStore.getState()

    const normalized = query.trim().toLowerCase()
    const searchTerms = normalized.split(/\s+/).filter(Boolean)

    const matchesAllTerms = (text: string): boolean => {
      if (searchTerms.length === 0) {
        return true
      }
      const lowerText = text.toLowerCase()
      return searchTerms.every((term) => lowerText.includes(term))
    }

    if (!buildSetupUrl(sfHost, '')) {
      useSearchStore.setState({
        searchResults: { SetupShortcut: [] },
        searchError: 'Open a Salesforce tab to use setup shortcuts.',
        isLoading: false
      })
      return
    }

    const results: SearchResult[] = []

    const currentLayout = await this.getCurrentRecordLayoutUrl(signal)
    if (signal.aborted) return

    if (currentLayout) {
      const name = t('{object} Page Layout', { object: currentLayout.objectApiName })
      const desc = t('Open page layout used by current record')
      const combinedText = `${name} ${desc} ${currentLayout.objectApiName} Page Layout Open page layout used by current record current`
      if (matchesAllTerms(combinedText)) {
        results.push({
          id: 'current-record-layout',
          name,
          type: 'SetupShortcut',
          description: desc,
          url: currentLayout.url
        })
      }
    }

    const shortcuts = [...SETUP_SHORTCUTS]

    const useLightning = shouldUseLightning(navigationMode, userLightningPreference)

    const listResults = shortcuts
      .filter((shortcut) => {
        const combinedText = `${shortcut.name} ${shortcut.description} ${t(shortcut.name)} ${t(shortcut.description)}`
        return matchesAllTerms(combinedText)
      })
      .map((shortcut) => {
        let url: string | null = null

        if (useLightning) {
          const resolvedPath = resolveSetupShortcutPath(shortcut, sfHost)
          url = buildSetupUrl(sfHost, resolvedPath)
        } else if (shortcut.classicPath && sfHost) {
          url = `https://${sfHost}${shortcut.classicPath}`
        } else {
          const resolvedPath = resolveSetupShortcutPath(shortcut, sfHost)
          url = buildSetupUrl(sfHost, resolvedPath)
        }

        return {
          id: shortcut.id,
          name: shortcut.name,
          type: 'SetupShortcut',
          description: shortcut.description,
          url: url || undefined
        } as SearchResult
      })

    useSearchStore.setState({
      searchResults: { SetupShortcut: [...results, ...listResults] },
      searchError: null,
      isLoading: false
    })
  }

  private getCurrentRecordLayoutUrl = getCurrentRecordLayoutUrl

  private handleResultClick(result: SearchResult): void {
    this.log(`Result clicked: ${result.name} (${result.type})`)
    this.emit('resultClick', result)

    const navContext = this.getNavigationContext()
    const targetUrl = safeDestination(result.url || buildNavigationUrl(result, navContext))
    if (targetUrl) {
      this.trackNavigation(result, targetUrl)
      openDestination(targetUrl)
    }
    if (useSettingsStore.getState().closeOnNavigate) {
      this.hide()
    }
  }

  private handleIdNavigate(id: string): void {
    this.log(`Direct ID navigation: ${id}`)
    const navContext = this.getNavigationContext()
    const targetUrl = safeDestination(buildIdNavigationUrl(id, navContext))
    if (targetUrl) {
      useHistoryStore.getState().recordVisit({
        id,
        name: id,
        type: 'Record',
        url: targetUrl
      })
      openDestination(targetUrl)

      // Enrich history entry with resolved record name (fire-and-forget)
      if (navContext.sfHost) {
        fetchRecordPreview(navContext.sfHost, id)
          .then((preview) => {
            if (preview && preview.name !== 'Record not found' && preview.name !== 'No access') {
              useHistoryStore.getState().recordVisit({
                id,
                name: `${preview.objectType}: ${preview.name}`,
                type: preview.objectType,
                url: targetUrl
              })
            }
          })
          .catch((error) => logger.warn('record preview enrichment failed', { error }))
      }
    }
    if (useSettingsStore.getState().closeOnNavigate) {
      this.hide()
    }
  }

  private handleActionClick(result: SearchResult, action: ObjectAction): void {
    this.log(`Action clicked: ${action} for ${result.name}`)
    this.emit('actionClick', { result, action })

    const navContext = this.getNavigationContext()
    const targetUrl = safeDestination(buildActionUrl(result, action, navContext))
    if (targetUrl) {
      this.trackNavigation({ ...result, name: `${result.name} - ${action}` }, targetUrl)
      openDestination(targetUrl)
      if (useSettingsStore.getState().closeOnNavigate) {
        this.hide()
      }
    }
  }

  /** Open a known URL and refresh its existing recent entry when present. */
  private handleDirectNavigate(url: string): void {
    if (!safeDestination(url)) return
    const historyItem = useHistoryStore.getState().items.find((item) => item.url === url)
    if (historyItem) {
      this.trackNavigation(historyItem, url)
    }
    openDestination(url)
  }

  /** Record a navigation event for history tracking. */
  private trackNavigation(result: Pick<SearchResult, 'id' | 'name' | 'type' | 'description'>, url: string): void {
    useHistoryStore.getState().recordVisit({
      id: result.id,
      name: result.name,
      type: result.type,
      url,
      description: result.description
    })
  }

  /** Builds NavigationContext from session + settings stores. */
  private getNavigationContext(): NavigationContext {
    const { sfHost, userLightningPreference } = useSessionStore.getState()
    const { navigationMode } = useSettingsStore.getState()
    return { sfHost, navigationMode, userLightningPreference }
  }

  /**
   * Backward-compatible state update. Writes to the appropriate store(s).
   */
  public updateState(updates: Partial<WindowManagerState>): void {
    const searchUpdates: Record<string, any> = {}
    const sessionUpdates: Record<string, any> = {}
    const settingsUpdates: Record<string, any> = {}

    for (const [key, value] of Object.entries(updates)) {
      switch (key) {
        case 'isVisible':
        case 'searchResults':
        case 'isLoading':
        case 'searchError':
        case 'recordContext':
          searchUpdates[key] = value
          break
        case 'sfHost':
        case 'hasSession':
        case 'userLightningPreference':
          sessionUpdates[key] = value
          break
        case 'closeOnNavigate':
        case 'navigationMode':
        case 'fuzzySearch':
          settingsUpdates[key] = value
          break
        case 'isInitialized':
          this._isInitialized = value as boolean
          break
      }
    }

    if (Object.keys(searchUpdates).length > 0) useSearchStore.setState(searchUpdates)
    if (Object.keys(sessionUpdates).length > 0) useSessionStore.setState(sessionUpdates)
    if (Object.keys(settingsUpdates).length > 0) useSettingsStore.setState(settingsUpdates)

    this.log('State updated', updates)
    this.emit('stateChange', { oldState: this.getState(), newState: this.getState(), updates })
  }

  /** Returns a composite snapshot of all stores for backward compatibility. */
  public getState(): Readonly<WindowManagerState> {
    const search = useSearchStore.getState()
    const session = useSessionStore.getState()
    const settings = useSettingsStore.getState()
    return {
      isVisible: search.isVisible,
      isInitialized: this._isInitialized,
      sfHost: session.sfHost,
      searchResults: search.searchResults,
      isLoading: search.isLoading,
      hasSession: session.hasSession,
      closeOnNavigate: settings.closeOnNavigate,
      navigationMode: settings.navigationMode,
      fuzzySearch: settings.fuzzySearch,
      searchError: search.searchError,
      userLightningPreference: session.userLightningPreference,
      recordContext: search.recordContext
    }
  }

  public isVisible(): boolean {
    return useSearchStore.getState().isVisible
  }

  public isInitialized(): boolean {
    return this._isInitialized
  }

  public on(event: string, handler: (data: any) => void): void {
    this.eventEmitter.on(event, handler)
  }

  public off(event: string, handler: (data: any) => void): void {
    this.eventEmitter.off(event, handler)
  }

  private emit(event: string, data?: any): void {
    this.eventEmitter.emit(event, data)
  }

  public async destroy(): Promise<void> {
    this.cancelSearch()
    this.log('Destroying WindowManager...')
    this._isInitialized = false

    try {
      try {
        if (useSearchStore.getState().isVisible) this.finishHide()
        this.reactRoot?.unmount()
      } catch (error) {
        logger.error('Modal cleanup failed:', error)
      }
      this.reactRoot = null
      this.containerElement?.remove()
      this.containerElement = null

      this.cleanupFunctions.forEach((cleanup) => {
        try {
          cleanup()
        } catch (error) {
          logger.warn('Cleanup function failed:', error)
        }
      })
      this.cleanupFunctions = []

      this.eventEmitter.clearAll()

      useSearchStore.getState().reset()
      useSessionStore.getState().reset()

      this.log('WindowManager destroyed successfully')
    } catch (error) {
      logger.error('Error during WindowManager destruction:', error)
    }
  }

  private log(message: string, ...args: any[]): void {
    if (this.options.debugMode) {
      logger.debug(`[WindowManager] ${message}`, ...args)
    }
  }

  public getDebugInfo(): object {
    return {
      containerId: this.options.containerId,
      useShadowDOM: this.options.useShadowDOM,
      state: this.getState(),
      hasContainer: !!this.containerElement,
      hasReactRoot: !!this.reactRoot,
      eventEmitter: 'TypedEventEmitter',
      cleanupFunctions: this.cleanupFunctions.length
    }
  }
}

export default UltraForceWindowManager
