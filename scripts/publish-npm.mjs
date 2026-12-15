import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const registry = 'https://registry.npmjs.org/'
const packages = ['core', 'server', 'ui', 'react']
const digest = (algorithm, data, encoding) => createHash(algorithm).update(data).digest(encoding)

export function verifyArchives(version, directory) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Expected a stable version')
  const sums = readFileSync(resolve(directory, 'SHA256SUMS'), 'utf8').split('\n')
  if (sums.filter((line) => line.endsWith('.tgz')).length !== packages.length)
    throw Error('The release package list does not match the npm publish list')
  const verified = new Set()
  return packages.map((pkg) => {
    const name = `@gonja/${pkg}`
    const file = `gonja-${pkg}-${version}.tgz`
    const path = resolve(directory, file)
    const bytes = readFileSync(path)
    if (!sums.includes(`${digest('sha256', bytes, 'hex')}  ./${file}`))
      throw Error(`Checksum mismatch for ${file}`)
    const manifest = JSON.parse(
      execFileSync('tar', ['-xOzf', path, 'package/package.json'], { encoding: 'utf8' }),
    )
    if (
      manifest.name !== name ||
      manifest.version !== version ||
      manifest.private ||
      manifest.license !== 'GPL-3.0-only' ||
      JSON.stringify(manifest).includes('workspace:') ||
      manifest.publishConfig?.access !== 'public' ||
      manifest.publishConfig.provenance !== true ||
      manifest.publishConfig.registry ||
      manifest.repository?.directory !== `packages/${pkg}` ||
      manifest.repository?.url !== 'git+https://github.com/ahmz1833/gonja.git'
    )
      throw Error(`Unexpected package metadata in ${file}`)
    for (const [dep, range] of Object.entries(manifest.dependencies ?? {})) {
      if (dep.startsWith('@gonja/') && (range !== version || !verified.has(dep))) {
        throw Error(`Invalid internal dependency ${dep}@${range} in ${file}`)
      }
    }
    verified.add(name)
    return { name, version, path, integrity: `sha512-${digest('sha512', bytes, 'base64')}` }
  })
}

export async function pendingArchives(archives, request = fetch) {
  const pending = []
  // Check the whole release before writing anything. npm versions are immutable.
  for (const archive of archives) {
    const { name, version, integrity } = archive
    const response = await request(registry + name.replace('/', '%2f'), {
      cache: 'no-cache',
      signal: AbortSignal.timeout(30000),
    })
    if (response.status === 404) {
      pending.push(archive)
      continue
    }
    if (!response.ok) throw Error(`npm lookup for ${name} failed with HTTP ${response.status}`)
    const metadata = await response.json()
    if (metadata.name !== name || !metadata.versions)
      throw Error(`Invalid registry metadata for ${name}`)
    const published = metadata.versions[version]
    if (!published) pending.push(archive)
    else if (published.dist?.integrity !== integrity)
      throw Error(`Integrity conflict for ${name}@${version}`)
    else console.log(`Already published and verified ${name}@${version}`)
  }
  return pending
}

export async function confirmPublication(archives, request = fetch, pause = wait) {
  // New versions can take several minutes to reach the public registry.
  let missing = archives
  for (let attempt = 0; missing.length && attempt < 21; attempt++) {
    if (attempt) await pause(30000)
    missing = await pendingArchives(missing, request)
  }
  if (missing.length) throw Error(`Still unavailable on npm: ${missing.map((a) => a.name).join(', ')}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { publish: { type: 'boolean' } },
  })
  if (positionals.length !== 2)
    throw Error('Usage: node scripts/publish-npm.mjs VERSION DIRECTORY [--publish]')
  const pending = await pendingArchives(verifyArchives(...positionals))
  if (!values.publish) console.log('Dry run. No npm versions will be published.')
  for (const { path } of pending) {
    const args = ['publish', path, '--access=public', '--ignore-scripts', `--registry=${registry}`]
    if (!values.publish) args.push('--dry-run')
    execFileSync('npm', args, { stdio: 'inherit' })
  }
  if (values.publish) await confirmPublication(pending)
}
