import React, { useState } from 'react'
import { account } from '~lib/account-client'
import { aliasText, palette, portable, parsePortable } from '~lib/portable-settings'
import { t } from '~lib/i18n'
import { useSettingsStore } from '~stores/settings-store'
import { useFavoritesStore } from '~stores/favorites-store'

export function Welcome({ choose }: { choose: (query: string) => void }) {
  const hidden = useSettingsStore((s) => s.welcomeDone)
  if (hidden) return null
  const finish = () => useSettingsStore.getState().updateSettings({ welcomeDone: true })
  return (
    <div className="uf-welcome">
      <strong>{t('Try your first search')}</strong>
      <div>{t('Cmd+B or Ctrl+B opens search. Use the arrow keys and Enter to open a result.')}</div>
      <div className="uf-options">
        {[':g user', 'Account.Name', ':c '].map((example) => (
          <button
            key={example}
            onClick={() => {
              finish()
              choose(example)
            }}
          >
            {example}
          </button>
        ))}
        <button onClick={finish}>{t('Got it')}</button>
      </div>
    </div>
  )
}
export function Personalization({ host }: { host: string }) {
  const s = useSettingsStore()
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState<{ data: NonNullable<ReturnType<typeof parsePortable>>; owner: string }>()
  async function identity() {
    const current = await account()
    if (current && current.owner !== current.marker) return current.owner
    setMessage(t('Sign in again to verify this account.'))
    return ''
  }
  async function save() {
    const owner = await identity()
    if (!owner) return
    const items = useFavoritesStore.getState().items
    const data = portable(owner, host, s, items)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
    a.download = 'ultraforce-preferences.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    setMessage(t('Favorites exported: {count}', { count: data.favorites.length }) + ' / ' + items.length)
  }
  async function load(file: File) {
    setPending(undefined)
    const owner = await identity()
    if (!owner) return
    const data = file.size <= 256 * 1024 ? parsePortable(await file.text().catch(() => ''), owner, host) : null
    if (!data) {
      setMessage(t('Invalid file or different Salesforce account.'))
      return
    }
    setMessage('')
    setPending({ data, owner })
  }
  async function apply() {
    if (!pending || (await identity()) !== pending.owner) return
    const items = [...useFavoritesStore.getState().items]
    for (const f of pending.data.favorites) if (!items.some((i) => i.id === f.id && i.type === f.type)) items.push(f)
    if (items.length > 20) {
      setMessage(t('Remove some favorites first. The limit is 20.'))
      return
    }
    s.updateSettings(pending.data.preferences)
    useFavoritesStore.setState({ items })
    setPending(undefined)
    setMessage(t('Preferences applied.'))
  }
  return (
    <div className="uf-personal">
      <label>
        {t('Org nickname')}{' '}
        <input
          maxLength={20}
          value={s.orgAlias ?? ''}
          onChange={(e) => s.updateSettings({ orgAlias: aliasText(e.target.value) })}
        />
      </label>
      <div className="uf-options">
        {palette.map((color, i) => (
          <button
            key={color}
            style={{ background: color, color: 'white' }}
            aria-label={t(['Teal', 'Blue', 'Purple', 'Orange', 'Red'][i])}
            aria-pressed={s.orgColor === color}
            onClick={() => s.updateSettings({ orgColor: color })}
          >
            {s.orgColor === color ? '✓' : '　'}
          </button>
        ))}
        <button onClick={() => s.updateSettings({ orgColor: '' })}>{t('Reset color')}</button>
      </div>
      <strong>{t('Transfer preferences and favorites')}</strong>
      <p>
        {t(
          'Same account only. Includes names and supported Lightning links. Keep the file private. History and commands are excluded.'
        )}
      </p>
      <div className="uf-options">
        <button onClick={() => void save()}>{t('Export preferences')}</button>
        <label>
          {t('Import preferences')}{' '}
          <input
            type="file"
            accept=".json"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void load(file)
            }}
          />
        </label>
      </div>
      {pending && (
        <div className="uf-options">
          {t('Replace preferences and merge {count} favorites?', { count: pending.data.favorites.length })}
          <button onClick={() => void apply()}>{t('Apply')}</button>
          <button onClick={() => setPending(undefined)}>{t('Cancel')}</button>
        </div>
      )}
      <div role="status">{message}</div>
    </div>
  )
}
