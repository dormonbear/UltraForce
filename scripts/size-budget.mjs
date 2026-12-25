import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const dir = 'build/chrome-mv3-prod'
const bytes = (path) => statSync(path).size
const total = readdirSync(dir, { recursive: true })
  .map((file) => join(dir, file))
  .filter((file) => statSync(file).isFile())
  .reduce((size, file) => size + bytes(file), 0)
const packed = bytes(dir + '.zip')
process.stdout.write(JSON.stringify({ total, packed }) + '\n')
assert(total > 0 && total <= 1_150_000, 'Unpacked size budget exceeded / 解压体积超出预算')
assert(packed > 0 && packed <= 480_000, 'ZIP size budget exceeded / 压缩体积超出预算')
