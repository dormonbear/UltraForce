import React from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Personalization, Welcome } from './Personalization'
import { RecordCopy } from './RecordCopy'
import { useSettingsStore } from '~stores/settings-store'
import { useFavoritesStore } from '~stores/favorites-store'
import { portable } from '~lib/portable-settings'
import * as client from '~lib/account-client'

const host = 'demo.my.salesforce.com'
const initial = useSettingsStore.getState()
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useSettingsStore.setState(initial)
  useFavoritesStore.setState({ items: [] })
})
it('dismisses onboarding after a choice / 选择示例后隐藏引导', () => {
  const choose = vi.fn()
  render(<Welcome choose={choose} />)
  fireEvent.click(screen.getByText(':g user'))
  expect(choose).toHaveBeenCalledWith(':g user')
  expect(screen.queryByText('Got it')).toBeNull()
})
it('edits and resets org presentation / 编辑与重置组织外观', () => {
  render(<Personalization host={host} />)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'QA' } })
  const blue = screen.getByRole('button', { name: 'Blue' })
  fireEvent.click(blue)
  expect(blue.getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByText('Reset color'))
  expect(useSettingsStore.getState()).toMatchObject({ orgAlias: 'QA', orgColor: '' })
})
it('requires verified access before exporting / 导出前验证身份', async () => {
  const identity = vi.spyOn(client, 'account').mockResolvedValue(null)
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const create = vi.fn(() => 'blob:local')
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = create
    }
  )
  render(<Personalization host={host} />)
  fireEvent.click(screen.getByText('Export preferences'))
  expect(await screen.findByText(/Sign in again/)).toBeTruthy()
  expect(click).not.toHaveBeenCalled()
  identity.mockResolvedValue({ owner: 'me', marker: 'session' })
  fireEvent.click(screen.getByText('Export preferences'))
  expect(await screen.findByText(/Favorites exported/)).toBeTruthy()
  expect(click).toHaveBeenCalledOnce()
})
it('requires confirmation and deduplicates favorites / 确认后合并并去重收藏', async () => {
  vi.spyOn(client, 'account').mockResolvedValue({ owner: 'me', marker: 'session' })
  const item = { type: 'SetupShortcut', name: 'Users', id: 'u', pinnedAt: 100, url: '/lightning/setup/Users/home' }
  useFavoritesStore.setState({ items: [item] })
  const data = portable('me', host, initial, [item, { ...item, id: 'v', name: 'Other' }])
  const { container } = render(<Personalization host={host} />)
  const load = (text: string) =>
    fireEvent.change(container.querySelector('input[type=file]')!, {
      target: { files: [{ size: text.length, text: async () => text }] }
    })
  load('bad')
  expect(await screen.findByText(/Invalid file/)).toBeTruthy()
  load(JSON.stringify(data))
  fireEvent.click(await screen.findByText('Cancel'))
  expect(useFavoritesStore.getState().items).toHaveLength(1)
  load(JSON.stringify(data))
  fireEvent.click(await screen.findByText('Apply'))
  expect(await screen.findByText('Preferences applied.')).toBeTruthy()
  expect(useFavoritesStore.getState().items).toHaveLength(2)
})
it('copies either ID length and reports denial / 复制两种长度的 ID 并提示权限错误', async () => {
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error())
  vi.stubGlobal('navigator', { clipboard: { writeText }, language: 'en-US' })
  render(<RecordCopy id="001A0000009z3ZI" />)
  fireEvent.click(screen.getByText('Copy 15-character ID'))
  expect(await screen.findByText('Copied!')).toBeTruthy()
  expect(writeText).toHaveBeenCalledWith('001A0000009z3ZI')
  fireEvent.click(screen.getByText('Copy 18-character ID'))
  expect(await screen.findByText('Copy failed')).toBeTruthy()
  expect(writeText).toHaveBeenCalledWith('001A0000009z3ZIIAY')
})
