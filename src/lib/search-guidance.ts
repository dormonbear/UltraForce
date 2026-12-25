// Keep failure categories per search, never raw API responses. / 按搜索记录失败类别，不保留接口响应。
const failures = new WeakMap<AbortSignal, number>()
export function rememberFailure(signal: AbortSignal | undefined, status: number) {
  if (!signal || signal.aborted) return
  if (status === 401 || !failures.has(signal)) failures.set(signal, status)
}
export function guidance(signal: AbortSignal) {
  if (signal.aborted) return ''
  switch (failures.get(signal)) {
    case 401:
      return 'Session expired. Sign in to Salesforce again and reload this tab.'
    case 403:
      return 'Access denied. Check your Salesforce permissions or contact your admin.'
    case 0:
      return 'Salesforce could not be reached. Check your connection and retry.'
    default:
      return ''
  }
}

// Shared index builds have no caller signal. / 共享索引构建不绑定单次查询。
export function failureStatus(error: unknown) {
  const status = (error as { status?: unknown } | null)?.status
  if (status === 401 || status === 403) return status
  if (status === 0 || (typeof status === 'number' && status >= 500)) return 0
  return undefined
}
export function indexFailure(signal: AbortSignal | undefined, error: unknown) {
  const status = failureStatus(error)
  if (status !== undefined) rememberFailure(signal, status)
}
