export interface Snippet {
  lang: string
  title?: string
  code: string
}

export const snippets: Record<string, Snippet> = {
  install: {
    lang: 'bash',
    code: 'pnpm add @gonja/server @gonja/ui',
  },
  server: {
    lang: 'ts',
    title: 'lib/gonja.ts',
    code: `import { createHandler } from '@gonja/server'
import { createPostgresStore } from '@gonja/server/postgres'
import { permissions } from '@gonja/core/contracts'
import { getUser } from './auth'

export const gonja = createHandler({
  profiles: [
    {
      id: 'media',
      region: 'us-east-1',
      endpoint: 'http://minio:9000',
      presignEndpoint: 'https://s3.example.org',
      forcePathStyle: true,
      buckets: [{ name: 'images', publicBaseUrl: 'https://cdn.example.org/images' }],
    },
  ],
  store: await createPostgresStore(process.env.DATABASE_URL!, { schema: 'gonja' }),
  resolveActor: async (request) => {
    const user = await getUser(request)
    return user ? { id: user.id, permissions } : null
  },
  shareBaseUrl: 'https://example.org/s',
})`,
  },
  route: {
    lang: 'ts',
    title: 'app/api/gonja/[...action]/route.ts',
    code: `import { gonja } from '@/lib/gonja'

export const runtime = 'nodejs'
export { gonja as GET, gonja as POST }`,
  },
  browser: {
    lang: 'ts',
    title: 'assets.ts',
    code: `import { createClient, mountExplorer } from '@gonja/ui'

const client = createClient({ baseUrl: '/api/gonja', locale: 'en' })

// A full explorer, isolated in Shadow DOM
const handle = mountExplorer(document.querySelector('#assets')!, client)

// Switch locales live without losing folder or scroll state
client.setLocale('fa')

// Or a modal picker that resolves to the chosen assets
const picked = await client.openPicker({ accept: 'image/*', multiple: true })
const url = picked && (await client.resolveUrl(picked[0], { mode: 'public' }))`,
  },
  react: {
    lang: 'tsx',
    title: 'MediaField.tsx',
    code: `'use client'
import { useMemo, useState } from 'react'
import { createClient } from '@gonja/ui/client'
import { GonjaPickerModal, type SelectedAsset } from '@gonja/react'

export function MediaField({ onChange }: { onChange: (asset: SelectedAsset) => void }) {
  const client = useMemo(() => createClient({ baseUrl: '/api/gonja' }), [])
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Choose image</button>
      <GonjaPickerModal
        client={client}
        open={open}
        accept="image/*"
        onClose={(selection) => {
          setOpen(false)
          if (selection?.[0]) onChange(selection[0])
        }}
      />
    </>
  )
}`,
  },
  docker: {
    lang: 'bash',
    code: `docker build -t gonja:local -f apps/standalone/Dockerfile .
docker run --rm -p 127.0.0.1:4311:4311 \\
  -e GONJA_ORIGIN=https://assets.example.org \\
  -e GONJA_PROFILES_FILE=/run/secrets/profiles.json \\
  -e GONJA_ADMIN_PASSWORD_FILE=/run/secrets/password \\
  -v "$PWD/profiles.json:/run/secrets/profiles.json:ro" \\
  -v "$PWD/password:/run/secrets/password:ro" \\
  -v gonja-data:/data gonja:local`,
  },
}
