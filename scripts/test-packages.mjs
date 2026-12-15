import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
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
      '@types/react@19',
      '@types/node@24',
      'typescript@5.9.3',
    ],
    options,
  )
  writeFileSync(
    join(cwd, 'usage.ts'),
    `
import { createClient } from '@gonja/ui/client'
import { mountExplorer, type SelectedAsset } from '@gonja/ui'
import { GonjaExplorer, GonjaPickerModal } from '@gonja/react'
import { createElement } from 'react'
import { createStorage, type Profile } from '@gonja/core'
import { createHandler, withMetadataStore } from '@gonja/server'
import { createSqliteStore } from '@gonja/server/sqlite'
import { createPostgresStore } from '@gonja/server/postgres'

const profiles: Profile[] = [{ id:'qa', region:'us-east-1', buckets:[{name:'private-vault'}] }]
const storage = withMetadataStore(createStorage(profiles), {apply:async changes=>{}}, async error=>{})
const store = await createSqliteStore(':memory:')
const handler = createHandler({profiles,storage,store,resolveActor:async req=>({id:'user',permissions:['object:read']})})
const client = createClient({baseUrl:'/api/gonja'})
const dispose = mountExplorer(document.createElement('div'),client)
const selected: SelectedAsset[] | null = await client.openPicker({accept:'image/*'})
createElement(GonjaExplorer,{client})
createElement(GonjaPickerModal,{client,open:true,onClose:assets=>{}})
`,
  )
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
  for (const entry of [
    'core',
    'server',
    'server/sqlite',
    'server/postgres',
    'ui',
    'ui/client',
    'react',
  ]) {
    execFileSync(
      process.execPath,
      ['--input-type=module', '-e', `await import('@gonja/${entry}')`],
      options,
    )
  }
  console.log('Clean consumer imports and declarations passed.')
} finally {
  rmSync(cwd, { force: true, recursive: true })
}
