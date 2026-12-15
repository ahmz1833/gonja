import { copyFileSync, readdirSync } from 'node:fs'

for (const name of readdirSync('packages')) {
  copyFileSync('NOTICE', `packages/${name}/dist/NOTICE`)
  copyFileSync('LICENSE', `packages/${name}/dist/LICENSE`)
}
