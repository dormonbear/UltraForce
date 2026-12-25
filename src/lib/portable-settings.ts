import { safeDestination } from './destination'
import type { FavoriteItem } from '~stores/favorites-store'
import type { SettingsState } from '~stores/settings-store'

export const palette = ['#087e8b', '#3863d1', '#a348ba', '#b44c08', '#be2549']
export function aliasText(value: unknown) {
  return typeof value === 'string' ? value.replace(/[\p{C}]/gu, '').slice(0, 20) : ''
}

export function preferences(s: SettingsState) {
  const { theme, fuzzySearch, closeOnNavigate, autoLoadFields, orgAlias, orgColor } = s
  return {
    theme,
    fuzzySearch,
    closeOnNavigate,
    autoLoadFields,
    orgAlias: aliasText(orgAlias),
    orgColor: orgColor || ''
  }
}

function clean(item: FavoriteItem, host: string): FavoriteItem | null {
  if (
    !item ||
    ![item.name, item.id, item.type, item.group ?? ''].every(
      (x) => typeof x === 'string' && x.length <= 255 && !/\p{C}/u.test(x)
    ) ||
    !item.id ||
    !item.name ||
    !item.type ||
    typeof item.url !== 'string'
  )
    return null
  const url = safeDestination(item.url, host)
  if (
    !url ||
    !/^\/(?:lightning\/(?:setup|r|o|n)\/|[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?\/?$)/.test(new URL(url).pathname) ||
    /[?#]/.test(url)
  )
    return null
  return {
    name: item.name,
    id: item.id,
    type: item.type,
    url,
    group: item.group,
    pinnedAt: Number.isSafeInteger(item.pinnedAt) ? item.pinnedAt : 0
  }
}
export function portable(owner: string, host: string, s: SettingsState, items: FavoriteItem[]) {
  return {
    schema: 'ultraforce-preferences-1',
    owner,
    preferences: preferences(s),
    favorites: items.map((i) => clean(i, host)).filter(Boolean)
  }
}
export function parsePortable(text: string, owner: string, host: string) {
  try {
    const d = JSON.parse(text)
    if (
      !owner ||
      d?.owner !== owner ||
      d.schema !== 'ultraforce-preferences-1' ||
      !Array.isArray(d.favorites) ||
      d.favorites.length > 20
    )
      return null
    const s = d.preferences
    if (
      !['system', 'light', 'dark'].includes(s.theme) ||
      [s.fuzzySearch, s.closeOnNavigate, s.autoLoadFields].some((v) => typeof v !== 'boolean') ||
      aliasText(s.orgAlias) !== s.orgAlias ||
      !['', ...palette].includes(s.orgColor)
    )
      return null
    const favorites: FavoriteItem[] = []
    for (const item of d.favorites) {
      const safe = clean(item, host)
      if (!safe || favorites.some((i) => i.id === safe.id && i.type === safe.type)) return null
      favorites.push(safe)
    }
    return { preferences: preferences(s), favorites }
  } catch {
    return null
  }
}
