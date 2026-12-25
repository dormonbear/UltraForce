import { createServer } from 'node:http'
import { spawnSync, spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { once } from 'node:events'

const guide = spawnSync('ego-browser', ['skill'], { encoding: 'utf8' })
if (guide.status !== 0 || !guide.stdout.includes('[ego-browser:skill] end of guide')) {
  throw new Error('Install Ego Lite and check ego-browser skill. / 请安装 Ego Lite 并检查 ego-browser skill。')
}
const build = resolve('build/chrome-mv3-prod')
const manifest = JSON.parse(await readFile(resolve(build, 'manifest.json'), 'utf8'))
const script = manifest.content_scripts
  .flatMap((entry) => entry.js)
  .find((file) => file.startsWith('salesforce-search.'))
const base = '/' + randomUUID() + '/'
const files = new Map([
  [
    '',
    [
      'text/html',
      '<!doctype html><meta charset="UTF-8"><title>UltraForce UI</title><body><script src="fixture.js"></script><script src="search.js"></script>'
    ]
  ],
  ['fixture.js', ['text/javascript', await readFile(new URL('fixture.js', import.meta.url))]],
  ['search.js', ['text/javascript', await readFile(resolve(build, script))]]
])
for (const name of ['inter-latin', 'inter-latin-ext']) {
  const path = 'assets/fonts/' + name + '.woff2'
  files.set(path, ['font/woff2', await readFile(resolve(build, path))])
}
const server = createServer((req, res) => {
  const file = req.url.startsWith(base) && files.get(req.url.slice(base.length))
  if (!file || req.headers.host !== '127.0.0.1:' + server.address().port) return res.writeHead(404).end()
  res.writeHead(200, {
    'Content-Type': file[0],
    'Cache-Control': 'no-store',
    'Content-Security-Policy':
      "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; font-src 'self'; img-src data:"
  })
  res.end(file[1])
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
async function run(source) {
  const child = spawn('ego-browser', ['nodejs'], { stdio: ['pipe', 'inherit', 'inherit'], timeout: 90000 })
  child.stdin.end(source)
  const [status] = await once(child, 'close')
  if (status !== 0) throw new Error('Ego UI check failed / Ego 界面验证失败')
}
try {
  const url = 'http://127.0.0.1:' + server.address().port + base
  const source = await readFile(new URL('ui.mjs', import.meta.url), 'utf8')
  await run('const fixtureUrl=' + JSON.stringify(url) + '\n' + source)
  if (!process.argv.includes('--keep-open'))
    await run(
      'const task=await (typeof useTaskSpace==="function"?useTaskSpace:taskSpace)("UltraForce UI verification");await task.finish({keep:[]})'
    )
} finally {
  server.close()
  server.closeAllConnections()
}
