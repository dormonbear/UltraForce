import { act, renderHook, waitFor, cleanup } from '@testing-library/react'
import { expect, it, vi, afterEach } from 'vitest'
import { useOrgScope } from './useOrgScope'
import { onStorageChanged } from '~lib/storage-service'
vi.mock('~lib/storage-service', () => ({
  storageGet: vi.fn(async () => undefined),
  storageSet: vi.fn(async () => undefined),
  onStorageChanged: vi.fn(),
  offStorageChanged: vi.fn()
}))
afterEach(cleanup)
it('ignores a delayed storage echo but accepts reordered scopes / 忽略延迟回传的相同范围并接受顺序变化', async () => {
  const host = 'race.my.salesforce.com'
  const { result } = renderHook(() => useOrgScope(host, [], vi.fn()))
  await waitFor(() => expect(result.current.ready).toBe(true))
  const types = ['Queue', 'Group']
  act(() => result.current.save(types))
  const notify = vi.mocked(onStorageChanged).mock.calls[0][0]
  const change = (newValue: string[]) => act(() => notify({ ['ultraforce_scope__' + host]: { newValue } }, 'local'))
  change([...types])
  expect(result.current.types).toBe(types)
  change(['Group', 'Queue'])
  expect(result.current.types).toEqual(['Group', 'Queue'])
})
