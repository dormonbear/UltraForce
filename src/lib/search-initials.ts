// Keep indexed initials and highlighted letters in sync, excluding Salesforce suffixes.
// 索引与高亮使用同一套首字母规则，忽略 Salesforce 后缀。
export function initialPositions(value: string): number[] {
  const base = value.replace(/__(c|mdt|r)$/i, '')
  const positions: number[] = []
  for (const match of base.matchAll(/(?:^|(?<=[\s_-]))[a-zA-Z]|(?<=[a-z])[A-Z]|(?<=[A-Z])[A-Z](?=[a-z])/g)) {
    positions.push(match.index)
  }
  return positions
}
