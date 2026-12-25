import { spawn, spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
const base = 'http://127.0.0.1:4186'
const server = spawn(
  process.execPath,
  ['node_modules/vitepress/bin/vitepress.js', 'preview', '--host', '127.0.0.1', '--port', '4186'],
  { cwd: 'docs', stdio: 'inherit' }
)
try {
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw Error('Docs preview failed / 预览服务失败')
    if (
      await fetch(base)
        .then((r) => r.ok)
        .catch(() => false)
    )
      break
    await delay(250)
  }
  const result = spawnSync(
    process.execPath,
    ['node_modules/@playwright/test/cli.js', 'test', 'tests/e2e/docs-demo.spec.ts'],
    { stdio: 'inherit', env: { ...process.env, UF_DOCS_URL: base } }
  )
  process.exitCode = result.status ?? 1
} finally {
  server.kill()
}
