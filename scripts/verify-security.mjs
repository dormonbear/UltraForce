import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const root = process.argv[2] || 'build/chrome-mv3-prod'
const read = (file) => readFileSync(file, 'utf8')
const manifest = JSON.parse(read(join(root, 'manifest.json')))
assert.deepEqual(manifest.permissions.sort(), ['cookies', 'scripting', 'storage'])
for (const prop of ['externally_connectable', 'optional_permissions', 'optional_host_permissions', 'update_url'])
  assert.equal(manifest[prop], undefined)
const hosts = [
  '*.salesforce.com',
  '*.salesforce-setup.com',
  '*.visual.force.com',
  '*.visualforce.com',
  '*.lightning.force.com',
  '*.my.salesforce.com',
  '*.force.com',
  '*.sfcrmapps.cn',
  '*.sfcrmproducts.cn',
  '*.setup.sfcrmproducts.cn',
  '*.setup.sfcrmapps.cn',
  'login.salesforce.com',
  'test.salesforce.com'
]
assert.deepEqual(manifest.host_permissions.sort(), hosts.map((host) => 'https://' + host + '/*').sort())
assert.deepEqual(manifest.content_security_policy, {
  extension_pages: "script-src 'self'; object-src 'none'; base-uri 'none'"
})
for (const entry of manifest.content_scripts) {
  for (const pattern of entry.matches)
    assert.match(
      pattern,
      /^https:\/\/\*\.(?:[\w.-]+\.)?(?:salesforce\.com|salesforce-setup\.com|force\.com|visualforce\.com|salesforce-sites\.com|salesforce-communities\.com|sfcrmapps\.cn|sfcrmproducts\.cn)\/(?:lightning\/setup\/)?\*$/
    )
  for (const file of entry.js)
    assert(!/X-SFDC-Session|Bearer |chrome\.cookies\./.test(read(join(root, file))), 'CONTENT_CREDENTIALS ' + file)
}
const secret =
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[a-zA-Z0-9]{36,}|github_pat_[\w]{70,}|00D[a-zA-Z0-9]{12,15}![\w.-]{65,}/
const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
for (const file of files) {
  if (!/\.(?:[cm]?[jt]sx?|md|json|ya?ml|env|html|css|sh)$|(?:^|\/)\.env(?:\.|$)/i.test(file)) continue
  const source = read(file)
  assert(!secret.test(source), 'SECRET_PATTERN ' + file)
  if (file.startsWith('.github/workflows/'))
    for (const match of source.matchAll(/uses:\s+[^@\s]+@(\S+)/g)) assert.match(match[1], /^[a-f0-9]{40}$/)
}
for (const file of readdirSync(root, { recursive: true })) {
  assert(!/\.map$|(?:^|[\\/])\.env|fixture\.js$/.test(file), 'PRIVATE_ARTIFACT ' + file)
  if (/\.(?:js|html|json)$/.test(file)) {
    const source = read(join(root, file))
    assert(
      !secret.test(source) && !/synthetic-session|fixture\.my\.salesforce\.com|PRIVATE-RESPONSE/.test(source),
      'PRIVATE_DATA ' + file
    )
  }
}
console.log('Extension security checks passed / 扩展安全检查通过')
