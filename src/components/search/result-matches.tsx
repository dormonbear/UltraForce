import React from 'react'
import { initialPositions } from '~lib/search-initials'

export interface MatchPattern {
  literal: RegExp
  initials?: string
}

// Build one literal pattern per query. Never interpret user input as regex syntax.
// 每次查询只构建一个字面匹配模式，不将用户输入解释为正则语法。
export function matchPattern(query: string): MatchPattern | null {
  if (query.length > 256) return null
  const terms = query.split(/[\s."|]+/).filter(Boolean)
  if (!terms.length || terms.length > 12) return null
  const alternatives = [...new Set(terms)]
    .sort((a, b) => b.length - a.length)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const leaf = query.split('|')[0].trim().split('.').pop() ?? ''
  return {
    literal: new RegExp('(' + alternatives.join('|') + ')', 'iu'),
    initials: /^[a-z]{2,}$/i.test(leaf) ? leaf.toLowerCase() : undefined
  }
}

export function highlightMatches(value: string, pattern?: MatchPattern | null) {
  if (!pattern) return value
  const parts = value.split(pattern.literal)
  if (parts.length > 1) return parts.map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))
  if (!pattern.initials) return value
  const positions = initialPositions(value).slice(0, pattern.initials.length)
  if (
    positions
      .map((i) => value[i])
      .join('')
      .toLowerCase() !== pattern.initials
  )
    return value
  return positions.map((i, n) => (
    <React.Fragment key={i}>
      {n === 0 && value.slice(0, i)}
      <mark>{value[i]}</mark>
      {value.slice(i + 1, positions[n + 1])}
    </React.Fragment>
  ))
}
