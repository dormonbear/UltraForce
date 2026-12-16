import { normalizeHost, isSalesforceDomain } from './domain-utils'
import { useSessionStore } from '~stores/session-store'

export function safeDestination(raw: string | null | undefined, host = useSessionStore.getState().sfHost) {
  if (!raw || !host || !isSalesforceDomain(host) || /[\x00-\x20\\]/.test(raw) || !/^(https:\/\/|\/(?!\/))/i.test(raw))
    return ''
  try {
    const url = new URL(raw, 'https://' + host)
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      !isSalesforceDomain(url.hostname) ||
      normalizeHost(url.hostname) !== normalizeHost(host)
    )
      return ''
    return url.href
  } catch {
    return ''
  }
}

export function openDestination(raw: string) {
  const url = safeDestination(raw)
  if (url) window.open(url, '_blank', 'noopener,noreferrer')
}
