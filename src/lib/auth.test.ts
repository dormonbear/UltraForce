import { normalizeHost } from './domain-utils'
import { logger } from './logger'
import { API_VERSION, getSfHost, getSession, sfRest } from './auth'

vi.mock('./domain-utils', () => ({
  normalizeHost: vi.fn((host: string) => host)
}))

vi.mock('./logger', () => ({
  logger: {
    error: vi.fn(),
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn()
  }
}))

const mockFetch = vi.fn()

describe('auth', () => {
  const normalizeHostMock = vi.mocked(normalizeHost)
  const loggerErrorMock = vi.mocked(logger.error)

  beforeEach(() => {
    vi.clearAllMocks()
    normalizeHostMock.mockImplementation((h) => h)
    mockFetch.mockReset()
    globalThis.fetch = mockFetch
  })

  it('API_VERSION is exported correctly', () => {
    expect(API_VERSION).toBe('62.0')
  })

  describe('getSfHost', () => {
    it('sends message and returns host', async () => {
      chrome.runtime.sendMessage.mockResolvedValue('my-domain.my.salesforce.com')

      const host = await getSfHost('https://example.com/lightning')

      expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
        message: 'getSfHost',
        url: 'https://example.com/lightning'
      })
      expect(host).toBe('my-domain.my.salesforce.com')
    })

    it('returns null on error', async () => {
      const err = new Error('boom')
      chrome.runtime.sendMessage.mockRejectedValue(err)

      const host = await getSfHost('https://x')

      expect(host).toBeNull()
      expect(loggerErrorMock).toHaveBeenCalledWith('Failed to get SF host:', err)
    })

    it('returns null when response is empty', async () => {
      chrome.runtime.sendMessage.mockResolvedValue('')

      const host = await getSfHost('https://x')

      expect(host).toBeNull()
    })
  })

  describe('getSession', () => {
    it('sends message and returns session', async () => {
      const session = { key: 'sid', hostname: 'org.my.salesforce.com' }
      chrome.runtime.sendMessage.mockResolvedValue(session)

      const result = await getSession('org.my.salesforce.com')

      expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
        message: 'getSession',
        sfHost: 'org.my.salesforce.com'
      })
      expect(result).toEqual(session)
    })

    it('returns null on error', async () => {
      const err = new Error('no session')
      chrome.runtime.sendMessage.mockRejectedValue(err)

      const result = await getSession('h')

      expect(result).toBeNull()
      expect(loggerErrorMock).toHaveBeenCalledWith('Failed to get session:', err)
    })
  })

  describe('sfRest', () => {
    const session = { key: 'token-abc', hostname: 'ORG.example.com' }

    beforeEach(() => {
      chrome.runtime.sendMessage.mockResolvedValue(session)
    })

    it('throws when no session', async () => {
      chrome.runtime.sendMessage.mockResolvedValue(null)

      await expect(sfRest('host', '/services/data/v62.0/sobjects')).rejects.toThrow(
        'No valid session found. Please log in to Salesforce.'
      )
      expect(mockFetch).not.toHaveBeenCalled()
    })

    it('only delegates reads / 仅委托读取请求', async () => {
      chrome.runtime.sendMessage.mockResolvedValue({ hostname: 'a.my.salesforce.com', key: 'marker' })
      await expect(sfRest('a', '/', { method: 'POST' })).rejects.toThrow('READ_ONLY')
      for (const status of [200, 401, 403]) {
        chrome.runtime.sendMessage
          .mockResolvedValueOnce({ hostname: 'a.my.salesforce.com', key: 'marker' })
          .mockResolvedValueOnce({ status, body: '{}' })
        const request = sfRest('a', '/services/data/v62.0/sobjects/')
        if (status === 200) expect(await request).toEqual({})
        else await expect(request).rejects.toThrow(status === 401 ? 'Session expired' : 'API Error')
      }
      expect(mockFetch).not.toHaveBeenCalled()
      expect(chrome.storage.local.set).not.toHaveBeenCalled()
    })
  })
})
