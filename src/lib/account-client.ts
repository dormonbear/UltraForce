export const inContent =
  typeof window !== 'undefined' &&
  typeof chrome !== 'undefined' &&
  chrome.runtime?.getManifest?.()?.manifest_version === 3
interface Binding {
  marker: string
  owner: string
}
let binding: Promise<Binding | null> | undefined
const listeners = new Set<(key: string) => void>()
let ended = false
export function account() {
  if (!inContent || ended) return Promise.resolve(null)
  return (binding ??= chrome.runtime
    .sendMessage({ message: 'privateSession' })
    .then((result: Binding | null) => {
      if (!result) binding = undefined
      return result
    })
    .catch(() => {
      binding = undefined
      return null
    }))
}
export function watchKeys(callback: (key: string) => void) {
  listeners.add(callback)
  return () => {
    listeners.delete(callback)
  }
}
export async function accountRequest(payload: Record<string, unknown>) {
  const identity = await account()
  if (!identity || ended) return null
  return chrome.runtime.sendMessage({ ...payload, marker: identity.marker })
}
export async function accountEvent(
  request: { action: string; marker?: string; owner?: string; key?: string },
  destroy: () => void
) {
  const identity = await binding
  if (!identity) return
  if (
    (request.action === 'sessionEnded' && request.marker === identity.marker) ||
    (request.action === 'accountCleared' && request.owner === identity.owner)
  ) {
    ended = true
    listeners.clear()
    destroy()
  } else if (request.action === 'privateChange' && request.owner === identity.owner && request.key) {
    for (const listener of listeners) listener(request.key)
  }
}
