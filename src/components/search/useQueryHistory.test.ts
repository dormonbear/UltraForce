import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { queryHistoryKey } from '~lib/storage-service'
import { usePersistErrorStore } from '~stores/persist-error-store'
import { useQueryHistory } from './useQueryHistory'

it('keeps consent and searches local to each org / 搜索词与开关按组织隔离', async () => {
  const host = 'demo.my.salesforce.com'
  const key = queryHistoryKey(host)
  chrome.storage.local.get.mockResolvedValue({ [key]: ['alpha', ...Array.from({ length: 12 }, (_, i) => 'term' + i)] })
  const { result, rerender } = renderHook((host: string) => useQueryHistory(host), { initialProps: host })
  await waitFor(() => expect(result.current.items).toHaveLength(10))
  const write = vi.mocked(chrome.runtime.sendMessage).mockResolvedValue(true)
  write.mockClear()
  for (const text of [' ', '001000000000001AAA', 'https://example.org', 'a'.repeat(121)]) result.current.remember(text)
  expect(write).not.toHaveBeenCalled()
  result.current.remember(' Alpha ')
  expect(write).toHaveBeenCalledWith({ message: 'queryHistory', host, operation: 'append', text: 'Alpha' })
  rerender('other.my.salesforce.com')
  expect(result.current.items).toBeUndefined()
  await waitFor(() => expect(result.current.items).toBeNull())
  result.current.remember('other')
  expect(write).toHaveBeenCalledTimes(1)
  write.mockRejectedValueOnce(new Error('quota'))
  await act(() => result.current.save([]))
  expect(usePersistErrorStore.getState().errors.queries).toBe('Could not update local search history.')
  await act(() => result.current.save(null))
  expect(usePersistErrorStore.getState().errors.queries).toBeUndefined()
})
