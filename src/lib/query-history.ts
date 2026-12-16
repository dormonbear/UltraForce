export function eligible(text: string, filter = true) {
  if (
    !text.trim() ||
    text.length > 120 ||
    /https?:\/\/|[\r\n]|\b[a-z0-9]{15}(?:[a-z0-9]{3})?\b|(?:password|passwd|secret|token|sid|api[_ -]?key)\s*[:=]|\bbearer\s+|[a-z0-9_-]{32,}/i.test(
      text
    )
  )
    return false
  return !filter || !/@|(?:\d[\s()+.-]*){7}/.test(text)
}
interface Entry {
  text: string
  at: number
}
export function entries(value: unknown, days = 7, filter = true): Entry[] | null {
  if (!Array.isArray(value)) return null
  const now = Date.now()
  return value
    .filter(
      (item) =>
        typeof item?.text === 'string' &&
        eligible(item.text, filter) &&
        Number.isFinite(item.at) &&
        item.at <= now &&
        item.at > now - days * 86400000
    )
    .slice(0, 10)
}
export function readQueries(value: unknown, days = 7, filter = true): string[] | null {
  return entries(value, days, filter)?.map((item) => item.text) ?? null
}
