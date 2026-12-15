import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { confirmPublication, pendingArchives, verifyArchives } from './publish-npm.mjs'

const order = ['core', 'server', 'ui', 'react']
const version = '1.2.3'

function fixture(t, change = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), 'gonja-publish-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, 'package'))
  const sums = order.map((pkg) => {
    const manifest = JSON.parse(readFileSync(`packages/${pkg}/package.json`, 'utf8'))
    manifest.version = version
    for (const dep of Object.keys(manifest.dependencies)) {
      if (dep.startsWith('@gonja/')) manifest.dependencies[dep] = version
    }
    if (pkg === 'ui') change(manifest)
    writeFileSync(join(dir, 'package/package.json'), JSON.stringify(manifest))
    const file = `gonja-${pkg}-${version}.tgz`
    execFileSync('tar', ['-czf', file, 'package/package.json'], { cwd: dir })
    const digest = createHash('sha256')
      .update(readFileSync(join(dir, file)))
      .digest('hex')
    return `${digest}  ./${file}`
  })
  writeFileSync(join(dir, 'SHA256SUMS'), sums.join('\n'))
  return dir
}

test('checks all archives in dependency order and rejects modified bytes', (t) => {
  const dir = fixture(t)
  const archives = verifyArchives(version, dir)
  assert.deepEqual(
    archives.map((a) => a.name),
    order.map((pkg) => `@gonja/${pkg}`),
  )
  writeFileSync(archives.at(-1).path, 'changed')
  assert.throws(() => verifyArchives(version, dir), /Checksum mismatch/)
  assert.throws(() => verifyArchives('../bad', dir), /stable version/)
  appendFileSync(join(dir, 'SHA256SUMS'), '\nextra  ./gonja-other-1.2.3.tgz')
  assert.throws(() => verifyArchives(version, dir), /package list/)
})

test('rejects incorrect package identity, access and internal dependency pins', (t) => {
  for (const change of [
    (m) => (m.name = '@other/ui'),
    (m) => (m.private = true),
    (m) => (m.license = 'MIT'),
    (m) => (m.repository.directory = 'packages/server'),
    (m) => (m.publishConfig.access = 'restricted'),
    (m) => (m.publishConfig.provenance = false),
    (m) => (m.version = '1.2.4'),
    (m) => (m.publishConfig.registry = 'https://example.com'),
    (m) => (m.dependencies['@gonja/core'] = 'workspace:*'),
    (m) => (m.dependencies['@gonja/core'] = '^1.2.3'),
    (m) => (m.dependencies['@gonja/react'] = version),
  ]) {
    assert.throws(
      () => verifyArchives(version, fixture(t, change)),
      /Unexpected package|Invalid internal/,
    )
  }
})

const archives = order.map((pkg) => ({ name: `@gonja/${pkg}`, version, integrity: `sha512-${pkg}` }))
const published = ({ name, integrity }) =>
  Response.json({ name, versions: { [version]: { dist: { integrity } } } })

test('a retry skips only byte-identical packages and preserves order', async () => {
  const pending = await pendingArchives(archives, (url) => {
    const archive = archives.find(
      (a) => url === 'https://registry.npmjs.org/' + a.name.replace('/', '%2f'),
    )
    assert.ok(archive)
    if (archive === archives[1]) return new Response(null, { status: 404 })
    if (archive === archives[3]) return Response.json({ name: archive.name, versions: { '1.2.2': {} } })
    return published(archive)
  })
  assert.deepEqual(pending, [archives[1], archives[3]])
})

test('a conflict or a failed registry check aborts the entire plan', async () => {
  await assert.rejects(
    pendingArchives(archives, () => published({ ...archives[0], integrity: 'other' })),
    /conflict/,
  )
  await assert.rejects(
    pendingArchives(archives, () => Response.json({})),
    /Invalid registry metadata/,
  )
  for (const status of [401, 403, 429, 500]) {
    await assert.rejects(
      pendingArchives(archives, () => new Response(null, { status })),
      new RegExp(String(status)),
    )
  }
})

test('waits for public availability without re-publishing and fails if a version stays missing', async () => {
  const missing = () => new Response(null, { status: 404 })
  let attempts = 0
  await confirmPublication(
    [archives[0]],
    () => (++attempts === 1 ? missing() : published(archives[0])),
    () => {},
  )
  assert.equal(attempts, 2)
  await assert.rejects(
    confirmPublication([archives[0]], missing, () => {}),
    /Still unavailable on npm/,
  )
})
