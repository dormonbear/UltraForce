import { rememberFailure } from './search-guidance'
import { normalizeHost } from './domain-utils'

export function validSelect(query: unknown, template = false): query is string {
  if (
    typeof query !== 'string' ||
    query.length > 32000 ||
    !/^\s*select\s/i.test(query) ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(query)
  )
    return false
  const grammar = query.replace(/'(?:\\[\s\S]|[^'\\])*'/g, 'literal')
  return (
    /\bfrom\s+\w+/i.test(grammar) &&
    !/[';{}\\]|--|\/[*/]|\b(?:for\s+(?:update|view|reference)|update\s+(?:tracking|viewstat))\b/i.test(grammar) &&
    (!template || !/\\(?:\\\\)*\{query\}/i.test(query))
  )
}

export function allowedPath(path: unknown): path is string {
  if (typeof path !== 'string' || path.length > 100000 || !path.startsWith('/services/data/v62.0/')) return false
  const tail = path.slice('/services/data/v62.0/'.length)
  if (
    /^(?:chatter\/users\/me|sobjects\/|sobjects\/[A-Za-z]\w*\/[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?\?fields=(?:Name|RecordTypeId)|(?:tooling\/)?query\/[\w-]+)$/.test(
      tail
    )
  )
    return true
  if (!/^(?:tooling\/)?query\/?\?q=[^&#\r\n]+$/.test(tail)) return false
  return validSelect(new URLSearchParams(tail.split('?').slice(1).join('?')).get('q'))
}

export async function salesforceRead(host: string, path: string, key: string, signal?: AbortSignal) {
  const id = crypto.randomUUID()
  const cancel = () => {
    void chrome.runtime.sendMessage({ message: 'cancelRead', id }).catch(() => undefined)
  }
  signal?.addEventListener('abort', cancel, { once: true })
  const reply = await chrome.runtime
    .sendMessage({ message: 'sfRead', sfHost: normalizeHost(host), path, key, id })
    .catch((error) => {
      rememberFailure(signal, 0)
      throw Object.assign(new Error('API_READ_FAILED', { cause: error }), { status: 0 })
    })
    .finally(() => signal?.removeEventListener('abort', cancel))
  if (reply === null || reply?.status === 401) rememberFailure(signal, 401)
  else if (reply?.status === 403) rememberFailure(signal, 403)
  else if (reply === false || reply?.status >= 500) rememberFailure(signal, 0)
  if (!reply || typeof reply.body !== 'string')
    throw Object.assign(new Error('API_READ_DENIED'), { status: reply === null ? 401 : 0 })
  return new Response(reply.body, { status: reply.status })
}
