const limit = 10
export function eligible(text: string) {
  return !!text && text.length <= 120 && !/https?:\/\/|[\r\n]|\b[a-z0-9]{15}(?:[a-z0-9]{3})?\b/i.test(text)
}

// Only an array indicates explicit consent for this org. / 仅数组表示已为该组织开启记录。
export function readQueries(value: unknown): string[] | null {
  return Array.isArray(value)
    ? value.filter((item) => typeof item === 'string' && eligible(item)).slice(0, limit)
    : null
}
