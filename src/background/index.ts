import { fingerprint, workerRead } from '~lib/worker-read'
import { subscribeAccount, privateStorage, ownerFor, logout, notifyTabs } from '~lib/private-storage'
/** Cookie authentication and extension keyboard actions. */
import { STORAGE_KEYS, storageSet, storageRemove } from '~lib/storage-service'
import { logger } from '~lib/logger'
import { updateQueries } from './query-history'
import { reinjectContentScripts } from './reinject'
import { resolveDocumentSession, salesforceDocumentUrl, sessionTargetHost } from './session-resolution'

// Remove deprecated diagnostics by key without inspecting their contents.
function removeLegacyDiagnostics(): Promise<void> {
  return storageRemove(['ultraforce_error_logs', 'ultraforce_api_stats'])
}
void removeLegacyDiagnostics()
chrome.runtime.onStartup.addListener(() => {
  void removeLegacyDiagnostics()
})
chrome.runtime.onInstalled.addListener(async (details) => {
  await removeLegacyDiagnostics()
  if (details.reason === 'install') {
    await storageSet(STORAGE_KEYS.LEGACY_SETTINGS, { searchLimit: 1000, autoSearch: true, showDebug: false })
  }
  await reinjectContentScripts(details.reason)
})

// Authenticate the document, not its top-level tab or a payload URL.
// An opaque/missing document identity must fail closed.
function trustedDocument(sender: chrome.runtime.MessageSender): URL | null {
  if (!sender.id || sender.id !== chrome.runtime.id) return null
  let url = sender.url
  if (url === undefined) {
    // Chrome can omit sender.url in tabs opened by the extension. / Chrome 可能省略扩展打开的标签页的 sender.url。
    if (sender.frameId !== 0 || sender.origin === undefined) return null
    url = sender.tab?.url
  }
  const document = salesforceDocumentUrl(url)
  if (!document) return null
  if (sender.origin !== undefined && sender.origin !== document.origin) return null
  return document
}

void chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' })
chrome.cookies.onChanged?.addListener(({ cookie, removed }) => {
  if (removed && cookie.name === 'sid') void logout(cookie.domain.replace(/^\./, ''), cookie.value)
})
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return
  for (const key of Object.keys(changes)) {
    const match = /^uf2_([a-f0-9]{64})_(.+)$/.exec(key)
    if (match) void notifyTabs('privateChange', { owner: match[1], key: match[2] })
  }
})
const reads = new Map<string, AbortController>()
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  const readId = sender.documentId + ':' + request?.id
  if (request?.message === 'cancelRead' && trustedDocument(sender)) {
    reads.get(readId)?.abort()
    sendResponse(true)
    return false
  }
  if (['privateSession', 'privateStorage', 'sfRead', 'queryHistory'].includes(request?.message)) {
    const doc = trustedDocument(sender)
    if (!doc) {
      sendResponse(false)
      return false
    }
    const store = (sender.tab as { cookieStoreId?: string } | undefined)?.cookieStoreId
    const controller = new AbortController()
    if (request.message === 'sfRead') reads.set(readId, controller)
    void (async () => {
      const { host, cookie } = await resolveDocumentSession(doc, store)
      if (!cookie) return null
      const marker = await fingerprint(host, cookie.value)
      if (request.message === 'sfRead') {
        if (request.key !== marker || request.sfHost !== host) return null
        return workerRead(host, cookie.value, request.path, controller.signal)
      }
      if (request.message !== 'privateSession' && request.marker !== marker) return false
      const owner = await ownerFor(host, cookie.value, marker)
      if (request.message === 'privateSession') {
        await subscribeAccount(sender, marker, owner)
        await chrome.storage.session?.set({ [marker]: owner })
        return { marker, owner }
      }
      if (request.message === 'queryHistory') return updateQueries(host, owner, request)
      return privateStorage(owner, request)
    })()
      .then(sendResponse)
      .catch(() => sendResponse(false))
      .finally(() => {
        if (reads.get(readId) === controller) reads.delete(readId)
      })
    return true
  }
  if (request && (request.message === 'getSfHost' || request.message === 'getSession')) {
    const document = trustedDocument(sender)
    const targetUrl = request.message === 'getSfHost' ? salesforceDocumentUrl(request.url) : null
    const targetHost = request.message === 'getSession' ? sessionTargetHost(request.sfHost) : null
    if (!document || (request.message === 'getSfHost' ? targetUrl?.origin !== document.origin : !targetHost)) {
      sendResponse(null)
      return false
    }
    // @ts-expect-error Firefox container tab API
    const storeId = sender.tab?.cookieStoreId
    void resolveDocumentSession(document, storeId)
      .then(async (resolved) => {
        if (request.message === 'getSfHost') {
          sendResponse(resolved.host)
        } else if (targetHost === document.hostname || targetHost === resolved.host) {
          sendResponse(
            resolved.cookie
              ? { key: await fingerprint(resolved.host, resolved.cookie.value), hostname: resolved.host }
              : null
          )
        } else {
          sendResponse(null)
        }
      })
      .catch(() => {
        logger.error('Session resolution failed')
        sendResponse(null)
      })
    return true
  }
  if (request?.action === 'ping') {
    sendResponse({ success: true, message: 'Background script is running' })
    return false
  }
  sendResponse({ success: false, error: 'Unknown message' })
  return false
})

function isSalesforceTab(url: string): boolean {
  return salesforceDocumentUrl(url) !== null
}

chrome.action.onClicked.addListener(async (tab) => {
  if (tab.url && isSalesforceTab(tab.url)) {
    try {
      await chrome.tabs.sendMessage(tab.id!, { action: 'toggleModal' })
    } catch {
      // Content script not ready
    }
  }
})

chrome.commands?.onCommand.addListener((command) => {
  if (command === 'toggle-search') {
    chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
      const tab = tabs[0]
      if (tab?.id && tab.url && isSalesforceTab(tab.url)) {
        try {
          await chrome.tabs.sendMessage(tab.id, { action: 'toggleModal' })
        } catch {
          // Content script not ready
        }
      }
    })
  }
})
