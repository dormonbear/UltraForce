import { getSession, getSfHost } from '~lib/auth'
import { checkMetadataPermissions, validateSalesforceSession, warmupMetadataCache } from '~lib/salesforce-api'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { render, unmount } = vi.hoisted(() => ({ render: vi.fn(), unmount: vi.fn() }))
vi.mock('~lib/react-root', () => ({ createPrivateRoot: () => ({ render, unmount }) }))
vi.mock('~components/search/SearchModal', () => ({ default: () => null }))
vi.mock('~lib/auth', () => ({
  getSfHost: vi.fn().mockResolvedValue(null),
  getSession: vi.fn().mockResolvedValue(null)
}))
vi.mock('~lib/salesforce-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~lib/salesforce-api')>()),
  validateSalesforceSession: vi.fn(),
  checkMetadataPermissions: vi.fn().mockResolvedValue([]),
  warmupMetadataCache: vi.fn().mockResolvedValue(undefined)
}))

const runtime = chrome.runtime as Omit<typeof chrome.runtime, 'id'> & { id: string | undefined }
const messages = runtime.onMessage as typeof runtime.onMessage & {
  callListeners: (request: { action: string }, sender: object, respond: () => void) => void
  clearListeners: () => void
}

const modalSelector = '[id^="ultraforce-modal"]'

function shortcut(modifier: 'ctrlKey' | 'metaKey' = 'ctrlKey'): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: 'b', [modifier]: true, bubbles: true, cancelable: true })
  document.body.dispatchEvent(event)
  return event
}

async function loadContentScript(): Promise<void> {
  vi.resetModules()
  await import('./salesforce-search')
  await vi.waitFor(() => expect(messages.hasListeners()).toBe(true))
}

describe('search content script lifecycle / 搜索内容脚本生命周期', () => {
  beforeEach(() => {
    runtime.id = 'fixture-extension'
    vi.clearAllMocks()
  })

  afterEach(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide'))
    messages.clearListeners()
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    runtime.id = undefined
    document.body.replaceChildren()
    document.documentElement.removeAttribute('data-ultraforce-modal-open')
  })

  it('drops account state on trusted logout / 在可信退出事件后清理账号状态', async () => {
    await loadContentScript()
    const client = await import('~lib/account-client')
    const handle = vi.spyOn(client, 'accountEvent').mockImplementation(async (_, destroy) => destroy())
    messages.callListeners({ action: 'sessionEnded' }, { id: 'foreign' }, vi.fn())
    expect(handle).not.toHaveBeenCalled()
    messages.callListeners({ action: 'sessionEnded' }, { id: runtime.id }, vi.fn())
    expect(handle).toHaveBeenCalledOnce()
    expect(messages.hasListeners()).toBe(false)
    expect(document.querySelector(modalSelector)).toBeNull()
  })

  it.each([{ modifier: 'ctrlKey' }, { modifier: 'metaKey' }] as const)(
    'keeps the $modifier shortcut after canceled navigation / 取消导航后保留 $modifier 快捷键',
    async ({ modifier }) => {
      await loadContentScript()
      window.addEventListener('beforeunload', (event) => event.preventDefault(), { once: true })
      expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)

      expect(shortcut(modifier).defaultPrevented).toBe(true)
      await vi.waitFor(() => expect(render).toHaveBeenCalledOnce())
    }
  )

  it('keeps one working search instance after a cached page returns / 缓存页面恢复后保留一个可用的搜索实例', async () => {
    await loadContentScript()
    const container = document.querySelector(modalSelector)

    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))

    expect([...document.querySelectorAll(modalSelector)]).toEqual([container])
    expect(shortcut().defaultPrevented).toBe(true)
    await vi.waitFor(() => expect(render).toHaveBeenCalledOnce())
  })

  it('shows the update notice once on the shortcut after an invalid cached restore / 失效的缓存页面恢复后按快捷键仅显示一次更新提示', async () => {
    await loadContentScript()
    vi.useFakeTimers()
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    runtime.id = undefined
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))

    expect(messages.hasListeners()).toBe(false)
    expect(document.querySelector(modalSelector)).toBeNull()
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))
    await vi.advanceTimersByTimeAsync(150)
    expect(document.querySelector(modalSelector)).toBeNull()

    expect(shortcut().defaultPrevented).toBe(false)
    await vi.advanceTimersByTimeAsync(150)
    const notice = document.querySelector(modalSelector)
    expect(notice?.shadowRoot?.querySelector('[role="alert"]')).toBeTruthy()
    notice?.remove()

    expect(shortcut().defaultPrevented).toBe(false)
    await vi.advanceTimersByTimeAsync(150)
    expect(document.querySelector(modalSelector)).toBeNull()
    expect(render).not.toHaveBeenCalled()
  })

  it('does not start search after discard before DOM readiness / 等待 DOM 就绪期间丢弃页面后不会启动搜索', async () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading')
    vi.resetModules()
    await import('./salesforce-search')

    window.dispatchEvent(new PageTransitionEvent('pagehide'))
    document.dispatchEvent(new Event('DOMContentLoaded'))
    expect(getSfHost).not.toHaveBeenCalled()
    expect(shortcut().defaultPrevented).toBe(false)
    expect(messages.hasListeners()).toBe(false)
    expect(document.querySelector(modalSelector)).toBeNull()
  })

  it('drops session initialization that resolves after discard / 丢弃页面后忽略延迟返回的会话初始化', async () => {
    let resolveHost!: (host: string) => void
    vi.mocked(getSfHost).mockImplementationOnce(() => new Promise((resolve) => (resolveHost = resolve)))
    vi.resetModules()
    await import('./salesforce-search')
    await vi.waitFor(() => expect(resolveHost).toBeDefined())
    expect(document.querySelector(modalSelector)).not.toBeNull()

    window.dispatchEvent(new PageTransitionEvent('pagehide'))
    resolveHost('example.my.salesforce.com')

    await vi.waitFor(() => expect(document.querySelector(modalSelector)).toBeNull())
    expect(getSession).not.toHaveBeenCalled()
    expect(messages.hasListeners()).toBe(false)
    expect(shortcut().defaultPrevented).toBe(false)
  })

  it('passes the first orphaned shortcut through and tears down once / 放行孤立脚本收到的首个快捷键并仅清理一次', async () => {
    await loadContentScript()
    shortcut()
    await vi.waitFor(() => expect(render).toHaveBeenCalledOnce())
    const container = document.querySelector(modalSelector)
    const remove = vi.spyOn(container!, 'remove')
    const reachedPage = vi.fn()
    document.body.addEventListener('keydown', reachedPage, { once: true })

    vi.useFakeTimers()
    runtime.id = undefined
    expect(shortcut().defaultPrevented).toBe(false)
    expect(reachedPage).toHaveBeenCalledOnce()
    expect(shortcut().defaultPrevented).toBe(false)
    await vi.waitFor(() => expect(remove).toHaveBeenCalledOnce())
    expect(unmount).toHaveBeenCalledOnce()
    expect(messages.hasListeners()).toBe(false)
    expect(document.querySelector(modalSelector)).toBeNull()
  })

  it('ignores messages after invalidation even when listener removal throws / 即使移除监听器抛出异常也忽略失效后的消息', async () => {
    await loadContentScript()
    const respond = vi.fn()
    const removeMessage = vi.spyOn(messages, 'removeListener')
    removeMessage.mockImplementationOnce(() => {
      throw new Error('Extension context invalidated')
    })

    vi.useFakeTimers()
    runtime.id = undefined
    messages.callListeners({ action: 'toggleModal' }, {}, respond)
    messages.callListeners({ action: 'ping' }, {}, respond)
    expect(respond).not.toHaveBeenCalled()
    expect(removeMessage).toHaveBeenCalledTimes(1)
    expect(render).not.toHaveBeenCalled()
    expect(document.querySelector(modalSelector)).toBeNull()
  })

  it('replaces stale containers and starts only once in a live context / 替换过期容器且在有效上下文中只启动一次', async () => {
    const stale = document.createElement('div')
    stale.id = 'ultraforce-modal-old'
    document.body.append(stale)

    const addMessage = vi.spyOn(messages, 'addListener')
    await loadContentScript()
    const container = document.querySelector(modalSelector)
    expect(stale.isConnected).toBe(false)
    expect(container).not.toBeNull()

    await loadContentScript()
    await new Promise((resolve) => setTimeout(resolve, 250))
    expect(addMessage).toHaveBeenCalledOnce()
    expect([...document.querySelectorAll(modalSelector)]).toEqual([container])
  })

  it('lets an orphan release its claim before taking over / 接管前让孤立脚本释放标记', async () => {
    const { claimExtensionScript } = await import('~lib/extension-context')
    const release = claimExtensionScript('search')!
    document.addEventListener('ultraforce:search-start', release, { once: true })
    try {
      await loadContentScript()
      expect(shortcut().defaultPrevented).toBe(true)
      await vi.waitFor(() => expect(render).toHaveBeenCalledOnce())
    } finally {
      document.removeEventListener('ultraforce:search-start', release)
      if (!messages.hasListeners()) release()
    }
  })

  it('opens search before the legacy document shortcut runs / 在旧版文档快捷键监听器运行前打开搜索', async () => {
    const legacyShortcut = vi.fn()
    document.addEventListener('keydown', legacyShortcut, { capture: true, once: true })
    try {
      await loadContentScript()
      expect(shortcut().defaultPrevented).toBe(true)
      await vi.waitFor(() => expect(render).toHaveBeenCalledOnce())
      expect(legacyShortcut).not.toHaveBeenCalled()
    } finally {
      document.removeEventListener('keydown', legacyShortcut, true)
    }
  })

  it('closes an open legacy modal before removing its host / 移除旧版容器前关闭其已打开的对话框', async () => {
    const stale = document.createElement('div')
    stale.id = 'ultraforce-modal-old'
    const shadow = stale.attachShadow({ mode: 'closed' })
    const backdrop = document.createElement('div')
    backdrop.className = 'ultraforce-backdrop'
    const close = vi.fn(() => expect(stale.isConnected).toBe(true))
    const hostClick = vi.fn()
    backdrop.addEventListener('click', close)
    document.addEventListener('click', hostClick, { capture: true, once: true })
    shadow.append(backdrop)
    document.body.append(stale)

    vi.stubGlobal('chrome', { ...chrome, dom: { openOrClosedShadowRoot: () => shadow } })
    try {
      await loadContentScript()
      expect(close).toHaveBeenCalledOnce()
      expect(hostClick).not.toHaveBeenCalled()
      expect(stale.isConnected).toBe(false)
    } finally {
      document.removeEventListener('click', hostClick, true)
    }
  })

  it('clears the keyboard shield on hide after external host removal / 容器被外部移除后关闭搜索会解除键盘屏蔽', async () => {
    await loadContentScript()
    shortcut()
    await vi.waitFor(() => expect(render).toHaveBeenCalledOnce())
    expect(document.documentElement).toHaveAttribute('data-ultraforce-modal-open')

    document.querySelector(modalSelector)!.remove()
    const { default: WindowManager } = await import('~lib/window-manager')
    const manager = await WindowManager.getInstance()
    await manager.hide()

    expect(document.documentElement).not.toHaveAttribute('data-ultraforce-modal-open')
  })

  it('answers runtime messages and toggles search through both action names / 响应运行时消息并通过两种操作名称切换搜索', async () => {
    await loadContentScript()
    const respond = vi.fn()
    messages.callListeners({ action: 'ping' }, {}, respond)
    messages.callListeners({ action: 'unknown' }, {}, respond)
    messages.callListeners({ action: 'toggleSearch' }, {}, respond)
    expect(respond.mock.calls).toEqual([
      [{ success: true, message: 'Content script is running' }],
      [{ success: false, error: 'Unknown action' }],
      [{ success: true }]
    ])
    await vi.waitFor(() => expect(render).toHaveBeenCalledOnce())
    expect(document.documentElement).toHaveAttribute('data-ultraforce-modal-open')

    respond.mockClear()
    messages.callListeners({ action: 'toggleModal' }, {}, respond)
    expect(respond).toHaveBeenCalledExactlyOnceWith({ success: true })
    await vi.waitFor(() => expect(document.documentElement).not.toHaveAttribute('data-ultraforce-modal-open'))
  })

  it.each([
    { valid: true, discard: false },
    { valid: true, discard: true },
    { valid: false, discard: false }
  ])(
    'refreshes the session with validity $valid and discard $discard / 刷新会话（有效 $valid，丢弃页面 $discard）',
    async ({ valid, discard }) => {
      await loadContentScript()
      vi.useFakeTimers()
      const host = 'example.my.salesforce.com'
      vi.mocked(getSfHost).mockResolvedValueOnce(host)
      vi.mocked(getSession).mockResolvedValueOnce({ key: 'synthetic', hostname: host })
      vi.mocked(validateSalesforceSession).mockResolvedValueOnce(valid)

      const respond = vi.fn()
      messages.callListeners({ action: 'refreshSession' }, {}, respond)
      expect(respond).toHaveBeenCalledExactlyOnceWith({ success: true })
      await vi.advanceTimersByTimeAsync(1999)
      expect(validateSalesforceSession).toHaveBeenCalledExactlyOnceWith(host)
      expect(warmupMetadataCache).not.toHaveBeenCalled()

      if (discard) window.dispatchEvent(new PageTransitionEvent('pagehide'))
      await vi.advanceTimersByTimeAsync(1)
      if (valid && !discard) expect(warmupMetadataCache).toHaveBeenCalledExactlyOnceWith(host)
      else expect(warmupMetadataCache).not.toHaveBeenCalled()
      if (valid) expect(checkMetadataPermissions).not.toHaveBeenCalled()
      else expect(checkMetadataPermissions).toHaveBeenCalledExactlyOnceWith(host)
    }
  )

  it('suppresses the refresh notice if a replacement appears in time / 新实例及时接管时不显示刷新提示', async () => {
    await loadContentScript()
    vi.useFakeTimers()
    runtime.id = undefined
    expect(shortcut().defaultPrevented).toBe(false)

    const replacement = document.createElement('div')
    replacement.id = 'ultraforce-modal-replacement'
    document.body.append(replacement)
    await vi.advanceTimersByTimeAsync(150)
    expect([...document.querySelectorAll(modalSelector)]).toEqual([replacement])
  })

  it.each([
    ['en-US', 'UltraForce was updated', 'Refresh this page to keep using it.', 'Refresh', 'Dismiss'],
    ['zh-CN', 'UltraForce 已更新', '刷新此页面即可继续使用。', '刷新', '关闭']
  ])(
    'offers localized refresh and dismiss actions in %s / 提供本地化刷新和关闭操作',
    async (locale, title, detail, action, dismiss) => {
      vi.spyOn(navigator, 'languages', 'get').mockReturnValue([locale])
      const reload = vi.fn()
      vi.stubGlobal('location', { reload })
      await loadContentScript()
      vi.useFakeTimers()
      runtime.id = undefined
      expect(shortcut().defaultPrevented).toBe(false)

      await vi.advanceTimersByTimeAsync(149)
      expect(document.querySelector(modalSelector)).toBeNull()
      await vi.advanceTimersByTimeAsync(1)
      const dialog = document.querySelector(modalSelector)?.shadowRoot?.querySelector('[role="alert"]')
      expect(dialog).toBeTruthy()
      expect(dialog!.querySelector('h2')).toHaveTextContent(title)
      expect(dialog!.querySelector('p')).toHaveTextContent(detail)
      const button = dialog!.querySelector('button')!
      expect(button).toHaveTextContent(action)
      button.click()
      expect(reload).toHaveBeenCalledOnce()

      const dismissButton = dialog!.querySelectorAll('button')[1]
      expect(dismissButton).toHaveTextContent(dismiss)
      dismissButton.click()
      expect(document.querySelector(modalSelector)).toBeNull()
      expect(reload).toHaveBeenCalledOnce()
    }
  )
})
