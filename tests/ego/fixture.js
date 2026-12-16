Object.defineProperty(navigator, 'languages', { value: [location.hash === '#zh' ? 'zh-CN' : 'en-US'] })
// Browser APIs for the loopback fixture only. / 仅用于本地测试页面的浏览器接口。
const host = 'fixture.my.salesforce.com'
const changes = new Set()
const data = new Map()
const identity = { marker: 'synthetic', owner: 'fixture' }
const event = {
  addListener(fn) {
    changes.add(fn)
  },
  removeListener(fn) {
    changes.delete(fn)
  }
}
Object.assign(window.chrome, {
  storage: { onChanged: event, managed: { get: async () => ({}) } },
  runtime: {
    id: 'ultraforce-ui',
    getManifest: () => ({ manifest_version: 3, version: '0.0.0' }),
    getURL: (path) => new URL(path, location.href).href,
    onMessage: {
      ...event,
      addListener(fn) {
        event.addListener(fn)
        window.openSearch = () => fn({ action: 'toggleModal' }, { id: chrome.runtime.id }, () => {})
      }
    },
    async sendMessage({ message, operation, key, value, keys, text }) {
      if (message === 'getSfHost') return host
      if (message === 'getSession') return { hostname: host, key: identity.marker }
      if (message === 'privateSession') return identity
      if (message === 'sfRead')
        return { status: 200, body: JSON.stringify({ records: [], sobjects: [], done: true, totalSize: 0 }) }
      if (message === 'queryHistory') {
        key = 'ultraforce_queries__' + host
        value = operation === 'disable' ? null : operation === 'append' ? [text] : []
        operation = 'set'
      }
      if (operation === 'get') return data.get(key)
      if (operation === 'scan') return {}
      if (operation === 'bytes') return 0
      if (operation === 'remove') keys.forEach((k) => data.delete(k))
      if (operation === 'set') {
        data.set(key, value)
        for (const listener of changes)
          listener({ action: 'privateChange', key, ...identity }, { id: chrome.runtime.id }, () => {})
      }
      return true
    }
  }
})
