import React from 'react'

// Build one literal pattern per query. Never interpret user input as regex syntax.
// 每次查询只构建一个字面匹配模式，不将用户输入解释为正则语法。
export function matchPattern(query: string): RegExp | null {
  const terms = query.split(/[\s."|]+/).filter(Boolean)
  if (!terms.length || terms.length > 12 || query.length > 256) return null
  const alternatives = [...new Set(terms)]
    .sort((a, b) => b.length - a.length)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return new RegExp('(' + alternatives.join('|') + ')', 'iu')
}

export function highlightMatches(value: string, pattern?: RegExp | null) {
  if (!pattern) return value
  return value.split(pattern).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))
}
