import React, { useRef, useState } from 'react'
import { t } from '~lib/i18n'
import { useFavoritesStore, type FavoriteItem } from '~stores/favorites-store'
import TypeBadge from './TypeBadge'

interface Props {
  items: FavoriteItem[]
  onNavigate: (url: string, missing?: FavoriteItem) => void
  onToggle: (item: FavoriteItem) => void
}
export function Collection({ items, onNavigate, onToggle }: Props) {
  const organize = useFavoritesStore((s) => s.organize)
  const drag = useRef<FavoriteItem | null>(null)
  const [edit, setEdit] = useState<FavoriteItem>()
  const groups = [...new Set(items.map((item) => item.group || ''))]
  function drop(event: React.DragEvent, group: string, before?: FavoriteItem) {
    if (!drag.current) return
    event.preventDefault()
    event.stopPropagation()
    organize(drag.current, group, before)
    drag.current = null
  }
  return (
    <div className="home-screen collections">
      <div className="home-section-header">{t('Favorites')}</div>
      <p className="section-desc">{t('Drag to reorder or move between groups.')}</p>
      {edit && (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            organize(edit, String(new FormData(event.currentTarget).get('group') || ''))
            setEdit(undefined)
          }}
          key={edit.type + ':' + edit.id}
        >
          <input
            autoFocus
            name="group"
            className="command-input"
            maxLength={40}
            list="favorite-groups"
            aria-label={t('Group name')}
            placeholder={t('Ungrouped')}
            defaultValue={edit.group || ''}
          />
          <datalist id="favorite-groups">
            {groups.filter(Boolean).map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <button className="cmd-btn cmd-btn-primary">{t('Save')}</button>
          <button type="button" className="cmd-btn cmd-btn-secondary" onClick={() => setEdit(undefined)}>
            {t('Cancel')}
          </button>
        </form>
      )}
      {groups.map((group) => {
        const rows = items.filter((item) => (item.group || '') === group)
        return (
          <section key={group} onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, group)}>
            <h3 className="section-title">
              {group || t('Ungrouped')} · {rows.length}
            </h3>
            {rows.map((item, i) => (
              <div
                key={item.type + ':' + item.id}
                className="home-item"
                draggable
                onDragStart={(event) => {
                  drag.current = item
                  event.dataTransfer.effectAllowed = 'move'
                }}
                onDragEnd={() => {
                  drag.current = null
                }}
                onDrop={(e) => {
                  const box = e.currentTarget.getBoundingClientRect()
                  drop(e, group, e.clientY > box.top + box.height / 2 ? rows[i + 1] : item)
                }}
              >
                <TypeBadge type={item.type} />
                <button
                  className="home-item-name"
                  onClick={() => (item.url ? onNavigate(item.url) : onNavigate('', item))}
                >
                  {item.name}
                </button>
                <button title={t('Move up')} disabled={!i} onClick={() => organize(item, group, rows[i - 1])}>
                  ↑
                </button>
                <button
                  title={t('Move down')}
                  disabled={i === rows.length - 1}
                  onClick={() => organize(item, group, rows[i + 2])}
                >
                  ↓
                </button>
                <button onClick={() => setEdit(item)}>{t('Set group')}</button>
                <button onClick={() => onToggle(item)}>{t('Unpin')}</button>
              </div>
            ))}
          </section>
        )
      })}
    </div>
  )
}
