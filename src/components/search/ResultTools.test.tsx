import { useSessionStore } from '~stores/session-store'
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, renderHook, waitFor } from '@testing-library/react'
import { ResultPreview, ResultTools } from './ResultTools'
import { useOrgScope } from './useOrgScope'

const row = {
  id: 'Account.Name',
  name: 'Name',
  type: 'CustomField',
  url: 'https://example.my.salesforce.com/name',
  metadata: { QualifiedApiName: 'Name', ObjectApiName: 'Account', Length: 80, IsNillable: false, DataType: 'Text' }
}
afterEach(() => vi.restoreAllMocks())

describe('result tools / 结果工具', () => {
  it('shows known metadata without fetching previews / 预览复用已有元数据', () => {
    const fetch = vi.spyOn(globalThis, 'fetch')
    const view = render(<ResultPreview row={row} />)
    for (const label of ['Account.Name', '80', 'Text', 'Yes']) expect(screen.getByText(label)).toBeVisible()
    view.rerender(<ResultPreview row={{ ...row, type: 'Flow', metadata: { VersionNumber: 7, Status: 'Active' } }} />)
    expect(screen.getByText('Active')).toBeVisible()
    expect(screen.queryByText('Length')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })
  it('localizes copy actions and reports unavailable clipboard / 本地化复制操作并提示剪贴板不可用', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['zh-CN'])
    useSessionStore.getState().setSession('example.my.salesforce.com', true)
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('blocked'))
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    try {
      render(
        <ResultTools
          row={row}
          preview={false}
          pinned={false}
          onOpen={vi.fn()}
          onPreview={vi.fn()}
          onBack={vi.fn()}
          onPin={vi.fn()}
        />
      )
      fireEvent.click(screen.getByText('复制 API 名称'))
      expect(await screen.findByText('已复制！')).toBeVisible()
      expect(writeText).toHaveBeenCalledWith('Account.Name')
      fireEvent.click(screen.getByText('复制 Salesforce 链接'))
      expect(await screen.findByText('复制失败')).toBeVisible()
      expect(writeText).toHaveBeenCalledWith(row.url)
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor)
      else Reflect.deleteProperty(navigator, 'clipboard')
    }
  })
})
it('isolates selected search types by host / 按主机隔离默认搜索范围', async () => {
  chrome.storage.local.get.mockResolvedValue({ 'ultraforce_scope__demo.my.salesforce.com': ['Flow'] })
  const { result, rerender } = renderHook((host: string) => useOrgScope(host, ['CustomObject'], vi.fn()), {
    initialProps: 'demo.my.salesforce.com'
  })
  await waitFor(() => expect(result.current.types).toEqual(['Flow']))
  rerender('other.my.salesforce.com')
  expect(result.current.ready).toBe(false)
  await waitFor(() => expect(result.current.ready).toBe(true))
  expect(result.current.types).toEqual(['CustomObject'])
})

it('groups, reorders and opens favorites / 分组、排序并打开收藏', async () => {
  const { Collection } = await import('./Collection')
  const { useFavoritesStore } = await import('~stores/favorites-store')
  const items = ['A', 'B'].map((name) => ({ name, id: name, type: 'Flow', url: '/' + name, pinnedAt: 1 }))
  const onNavigate = vi.fn()
  const onToggle = vi.fn()
  useFavoritesStore.setState({ items })
  render(<Collection items={items} onNavigate={onNavigate} onToggle={onToggle} />)
  fireEvent.click(screen.getByText('A'))
  expect(onNavigate).toHaveBeenCalledWith('/A')
  fireEvent.click(screen.getAllByText('Unpin')[0])
  expect(onToggle).toHaveBeenCalledWith(items[0])
  fireEvent.click(screen.getAllByTitle('Move down')[0])
  expect(useFavoritesStore.getState().items[0].id).toBe('B')
  fireEvent.click(screen.getAllByText('Set group')[0])
  fireEvent.click(screen.getByText('Cancel'))
  fireEvent.click(screen.getAllByText('Set group')[1])
  fireEvent.change(screen.getByLabelText('Group name'), { target: { value: 'Dev' } })
  fireEvent.click(screen.getByText('Save'))
  expect(useFavoritesStore.getState().items[1].group).toBe('Dev')
})
