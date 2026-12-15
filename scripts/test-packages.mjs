import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cwd = mkdtempSync(join(tmpdir(), 'gonja-pack-'))
const options = { cwd, stdio: 'inherit' }
try {
  execFileSync('pnpm', ['--filter', './packages/*', 'pack', '--pack-destination', cwd], {
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  const files = readdirSync(cwd)
    .filter((f) => f.endsWith('.tgz'))
    .map((f) => './' + f)
  if (files.length !== 4) throw Error('Expected four Gonja packages.')
  for (const file of files) {
    const extract = (path) =>
      execFileSync('tar', ['-xOzf', file, 'package/' + path], { cwd, encoding: 'utf8' })
    const json = extract('package.json')
    assert.doesNotMatch(json, /workspace:/, file)
    const manifest = JSON.parse(json)
    for (const [name, version] of Object.entries(manifest.dependencies ?? {})) {
      if (name.startsWith('@gonja/')) assert.equal(version, manifest.version, name)
    }
    assert.match(extract('dist/LICENSE'), /GNU GENERAL PUBLIC LICENSE/)
    if (manifest.name === '@gonja/react') assert.match(extract('dist/index.js'), /^'use client'/)
  }
  writeFileSync(
    join(cwd, 'package.json'),
    JSON.stringify({ name: 'gonja-consumer', type: 'module', private: true }),
  )
  execFileSync(
    'npm',
    [
      'install',
      '--no-audit',
      '--no-fund',
      '--ignore-scripts',
      ...files,
      'react@19',
      'react-dom@19',
      'pg@8',
      '@types/pg@8',
      '@types/react@19',
      '@types/node@24',
      'typescript@5.9.3',
    ],
    options,
  )
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import { accessSync } from 'node:fs'
    for (const pkg of ['core', 'server', 'ui', 'react']) {
      const name = '@gonja/' + pkg
      const { default: manifest } = await import(name + '/package.json', { with: { type: 'json' } })
      for (const path of Object.keys(manifest.exports)) {
        if (path.endsWith('.css') || path.endsWith('.json')) continue
        await import(name + path.slice(1))
      }
    }
    accessSync(new URL(import.meta.resolve('@gonja/ui/payload.css')))
  `,
    ],
    options,
  )
  console.log('Packed manifests, licenses, Node imports, React directive and CSS passed.')
  copyFileSync('scripts/fixtures/consumer.ts', join(cwd, 'usage.ts'))
  execFileSync(
    process.execPath,
    [
      'node_modules/typescript/bin/tsc',
      '--noEmit',
      '--module',
      'nodenext',
      '--target',
      'es2023',
      '--strict',
      'usage.ts',
    ],
    options,
  )
  console.log('Clean consumer imports and declarations passed.')
} finally {
  rmSync(cwd, { force: true, recursive: true })
}
