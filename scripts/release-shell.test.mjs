import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'

test('release scripts reject invalid versions before building or publishing', () => {
  for (const script of ['bundle-release', 'publish-release']) {
    assert.throws(() => execFileSync('bash', [`scripts/${script}.sh`, '../other']))
  }
})

function simulate(t, env = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'gonja-release-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  for (const command of ['gh', 'git']) {
    writeFileSync(
      join(cwd, command),
      `#!/bin/bash
echo "${command} $*" >> calls
case "$*" in
  'show-ref '*) [[ "$RETRY" == true ]] ;;
  'rev-parse '*) echo "$PARENT" ;;
  'log '*) echo "chore(release): v0.1.0" ;;
  'release view '*) echo "$DRAFT" ;;
esac
`,
      { mode: 0o755 },
    )
  }
  const run = () =>
    execFileSync('bash', [resolve('scripts/publish-release.sh'), '0.1.0'], {
      cwd,
      env: {
        PATH: cwd + ':' + process.env.PATH,
        GITHUB_REF: 'refs/heads/main',
        GITHUB_SHA: 'abc',
        GITHUB_ACTIONS: 'true',
        PARENT: 'abc',
        ...env,
      },
    })
  return { run, calls: () => readFileSync(join(cwd, 'calls'), 'utf8') }
}

test('a moved branch, mismatched tag or non-main dispatch cannot publish', (t) => {
  for (const env of [
    { PARENT: 'other' },
    { RETRY: 'true', PARENT: 'other' },
    { GITHUB_REF: 'refs/heads/topic' },
  ]) {
    const { run } = simulate(t, env)
    assert.throws(run)
  }
})

test('the atomic push precedes draft uploads and retries preserve published assets', (t) => {
  const draft = simulate(t, { DRAFT: 'true' })
  draft.run()
  assert.match(
    draft.calls(),
    /git push --atomic origin HEAD:refs\/heads\/main refs\/tags\/v0\.1\.0.*gh release upload.*gh release edit/s,
  )
  const retry = simulate(t, { RETRY: 'true', DRAFT: 'false' })
  retry.run()
  assert.match(retry.calls(), /gh release download v0\.1\.0 --pattern SHA256SUMS/)
  assert.doesNotMatch(retry.calls(), /git push|gh release (upload|edit|create)/)
})
