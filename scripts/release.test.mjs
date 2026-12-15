import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bumpVersion, classify, prepare } from './release.mjs'

test('SemVer resets lower components, including pre-1.0 features', () => {
  assert.equal(bumpVersion('0.2.9', 'patch'), '0.2.10')
  assert.equal(bumpVersion('0.2.9', 'minor'), '0.3.0')
  assert.equal(bumpVersion('0.2.9', 'major'), '1.0.0')
  assert.throws(() => bumpVersion('1.2', 'minor'))
  assert.throws(() => bumpVersion('0.2.1', 'other'))
})

test('intent comes from conventional headers and breaking-change footers', () => {
  assert.equal(classify('fix(ui): restore selection'), 'patch')
  assert.equal(classify('fix a bug with feature toggles'), 'patch')
  assert.equal(classify('feat(core,ui): preview navigation'), 'minor')
  assert.equal(classify('feat!: remove compatibility layer'), 'major')
  assert.equal(classify('refactor(api): simplify', 'BREAKING CHANGE: removed field'), 'major')
  assert.equal(classify('chore: upgrade', 'BREAKING-CHANGE: new peer requirements'), 'major')
})

test('tag boundaries, empty reruns, PR merges, notes and synchronized manifests', () => {
  const cwd = process.cwd()
  const dir = mkdtempSync(join(tmpdir(), 'gonja-versions-'))
  const git = (...args) => execFileSync('git', args, { stdio: 'pipe' })
  const read = (path) => readFileSync(path, 'utf8')
  try {
    process.chdir(dir)
    git('init', '-q', '-b', 'main')
    git('config', 'user.name', 'Test')
    git('config', 'user.email', 'test@example.invalid')
    git('config', 'commit.gpgsign', 'false')
    git('config', 'tag.gpgsign', 'false')
    git('config', 'core.hooksPath', '/dev/null')
    for (const name of ['one', 'two']) {
      mkdirSync(`packages/${name}`, { recursive: true })
      writeFileSync(`packages/${name}/package.json`, JSON.stringify({ name, version: '0.1.0' }))
    }
    writeFileSync('CHANGELOG.md', '# Changelog\n\n## Unreleased\n\nHighlights.\n')
    git('add', '.')
    git('commit', '-m', 'feat: initial')
    assert.equal(prepare().version, '0.1.0')
    assert.equal(prepare('major').level, 'initial')
    assert(!read('CHANGELOG.md').includes('v0.1.0'))
    assert.equal(prepare('auto', true).version, '0.1.0')
    assert.match(read('CHANGELOG.md'), /## \[v0\.1\.0\].* — \d{4}-\d{2}-\d{2}/)
    assert(read('dist/release-notes.md').includes('Highlights.'))
    assert.throws(() => prepare(), /duplicate version/)
    git('add', '.')
    git('commit', '-m', 'chore(release): v0.1.0')
    git('tag', 'v0.1.0')
    assert.equal(prepare(), null)
    git('commit', '--allow-empty', '-m', 'fix: keep <script> as text')
    const patch = prepare()
    assert.equal(patch.version, '0.1.1')
    assert(!patch.notes.includes('initial'))
    assert(!patch.notes.includes('<script>'))
    assert.equal(prepare('major').version, '1.0.0')
    git('switch', '-c', 'topic')
    git('commit', '--allow-empty', '-m', 'implement a control')
    git('switch', 'main')
    git(
      'merge',
      '--no-ff',
      'topic',
      '-m',
      'Merge pull request #1 from topic',
      '-m',
      'feat: add an option',
    )
    const plan = prepare('auto', true)
    assert.equal(plan.version, '0.2.0')
    for (const name of ['one', 'two'])
      assert.equal(JSON.parse(read(`packages/${name}/package.json`)).version, plan.version)
    assert(read('CHANGELOG.md').includes('## [v0.2.0]'))
    assert(!read('dist/release-notes.md').includes('Highlights.'))
    assert.throws(() => prepare(), /does not match/)
    git('add', 'packages', 'CHANGELOG.md')
    git('commit', '-m', 'chore(release): v0.2.0')
    git('tag', 'v0.2.0')
    assert.equal(prepare(), null)
    git('commit', '--allow-empty', '-m', 'fix: another patch')
    assert.equal(prepare('auto', true).version, '0.2.1')
    assert(!read('dist/release-notes.md').includes('Highlights.'))
    assert(read('CHANGELOG.md').includes('## [v0.2.0]'))
  } finally {
    process.chdir(cwd)
    rmSync(dir, { recursive: true, force: true })
  }
})
