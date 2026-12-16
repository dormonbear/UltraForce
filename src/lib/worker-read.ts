import { allowedPath } from './secure-read'
export async function fingerprint(host: string, value: string) {
  const bytes = new TextEncoder().encode(host + '\n' + value)
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('')
}

export async function workerRead(host: string, sid: string, path: unknown, signal?: AbortSignal) {
  if (!allowedPath(path)) return null
  const response = await fetch('https://' + host + path, {
    method: 'GET',
    redirect: 'error',
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    headers: { Authorization: 'Bearer ' + sid, Accept: 'application/json' },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000)
  })
  const body = await response.text()
  if (body.includes(sid)) return null
  return {
    status: response.status,
    body: response.ok ? body : (body.match(/"errorCode"\s*:\s*"([A-Z_]+)"/)?.[1] ?? 'API_ERROR')
  }
}
