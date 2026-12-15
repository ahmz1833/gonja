---
title: Payload CMS v3
nav: Payload CMS v3
description: Embed Gonja as a Custom Admin View in Payload CMS v3 with native theme tokens, live FA/EN locale sync, and shared Postgres.
---

# Payload CMS v3

Payload CMS v3 runs directly on Next.js App Router and PostgreSQL (via Drizzle). Gonja fits into a Payload admin as a Custom Admin View at `/admin/assets`, sharing Payload's session, database pool, light/dark theme, and language switcher.

## 1. Share PostgreSQL without Drizzle conflicts

Payload manages your application tables with Drizzle. Put Gonja's two tables (`gonja_shares` and `gonja_audit`) in a dedicated `gonja` schema and restrict Drizzle's `schemaFilter` to `['public']` so Payload migrations never touch or prompt to drop Gonja's tables.

```ts title="payload.config.ts"
import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig } from 'payload'

export default buildConfig({
  db: postgresAdapter({
    pool: { connectionString: process.env.DATABASE_URL },
    schemaFilter: ['public'],
  }),
  admin: {
    components: {
      views: {
        assets: {
          Component: '@/components/admin/AssetsView#AssetsView',
          path: '/assets',
        },
      },
      afterNavLinks: ['@/components/admin/AssetsNavLink#AssetsNavLink'],
    },
  },
  // ...collections, i18n, etc.
})
```

> [!WARNING]
> Always set `schemaFilter: ['public']` on `postgresAdapter` (or `drizzle.config.ts`) when sharing a PostgreSQL database with `createPostgresStore(..., { schema: 'gonja' })`. Without it, `drizzle-kit` / Payload schema push may inspect the `gonja` schema as unmanaged tables.

## 2. Authenticate from Payload's session

Reuse Payload's built-in `payload.auth({ headers: request.headers })` inside `resolveActor`. Never trust a role from a request header or query parameter.

```ts title="lib/gonja.ts"
import { getPayload } from 'payload'
import config from '@payload-config'
import { createHandler } from '@gonja/server'
import { createPostgresStore } from '@gonja/server/postgres'
import { permissions, type Actor } from '@gonja/core/contracts'

function mapUser(user: { id: string | number; email?: string; role?: string } | null): Actor | null {
  if (!user) return null
  const id = String(user.id)
  if (user.role === 'admin') return { id, label: user.email, permissions }
  if (user.role === 'editor') {
    return {
      id,
      label: user.email,
      permissions: ['bucket:list', 'object:read', 'object:upload', 'object:mutate', 'link:share'],
      allowedBuckets: [{ profileId: 'origin', bucket: 'media' }],
      allowedPrefixes: ['editorial/'],
    }
  }
  return null
}

export const gonjaPromise = (async () => {
  const payload = await getPayload({ config })
  // Reuse Payload's pg.Pool when available, or pass process.env.DATABASE_URL
  const store = await createPostgresStore(process.env.DATABASE_URL!, { schema: 'gonja' })
  return createHandler({
    profiles: [
      {
        id: 'origin',
        label: 'Media',
        region: 'us-east-1',
        endpoint: process.env.S3_INTERNAL_ENDPOINT,
        presignEndpoint: process.env.S3_PUBLIC_ENDPOINT,
        forcePathStyle: true,
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID!,
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
        },
        buckets: [{ name: 'media', publicBaseUrl: process.env.CDN_MEDIA_URL }],
      },
    ],
    store,
    basePath: '/api/gonja',
    shareBaseUrl: process.env.NEXT_PUBLIC_SITE_URL + '/s',
    resolveActor: async (request) => {
      const { user } = await payload.auth({ headers: request.headers })
      return mapUser(user)
    },
    resolveShareCreator: async (actorId) => {
      const user = await payload.findByID({ collection: 'users', id: actorId }).catch(() => null)
      return mapUser(user)
    },
  })
})()
```

Mount `app/api/gonja/[...action]/route.ts` and `app/s/[token]/route.ts` exactly as shown in the [Next.js App Router guide](/docs/nextjs/).

## 3. Apply the Payload theme bridge

`@gonja/ui/payload.css` maps Payload's `--theme-elevation-*`, `--theme-bg`, `--theme-text`, `--theme-error-*`, and `--style-radius-*` CSS variables onto `--gonja-*` tokens, and automatically responds to Payload's `html[data-theme="dark"]`.

Import it in your Payload custom admin stylesheet (`app/(payload)/custom.scss` or `custom.css`):

```css title="app/(payload)/custom.scss"
@import '@gonja/ui/payload.css';

/* Optional: keep a branded accent instead of Payload's neutral primary */
html[data-theme],
.gonja-payload {
  --gonja-accent: #5146e5;
  --gonja-accent-hover: #4338ca;
  --gonja-accent-fg: #ffffff;
  --gonja-accent-soft: #eef0ff;
  --gonja-accent-ink: #3730a3;
}
```

## 4. Build the Custom Admin View with FA/EN sync

Render `DefaultTemplate` on the server so your `/admin/assets` view keeps Payload's navigation rail and header, then mount a Client Component that reads Payload's active UI language (`useTranslation`) and syncs it live with Gonja.

```tsx title="components/admin/AssetsView.tsx"
import type { AdminViewServerProps } from 'payload'
import { DefaultTemplate } from '@payloadcms/next/templates'
import { AssetsExplorer } from './AssetsExplorer'

export function AssetsView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  return (
    <DefaultTemplate
      i18n={initPageResult.req.i18n}
      locale={initPageResult.locale}
      params={params}
      payload={initPageResult.req.payload}
      permissions={initPageResult.permissions}
      searchParams={searchParams}
      user={initPageResult.req.user ?? undefined}
      visibleEntities={initPageResult.visibleEntities}
    >
      <div style={{ padding: '1.5rem' }}>
        <AssetsExplorer />
      </div>
    </DefaultTemplate>
  )
}
```

```tsx title="components/admin/AssetsExplorer.tsx"
'use client'
import { useEffect, useMemo } from 'react'
import { useTranslation } from '@payloadcms/ui'
import { createClient } from '@gonja/ui/client'
import { GonjaExplorer, type Locale } from '@gonja/react'

export function AssetsExplorer() {
  const { i18n } = useTranslation()
  const locale: Locale = i18n.language === 'fa' ? 'fa' : 'en'

  const client = useMemo(() => createClient({ baseUrl: '/api/gonja', locale }), [])

  useEffect(() => {
    client.setLocale(locale)
  }, [client, locale])

  return (
    <div className="gonja-payload">
      <GonjaExplorer client={client} height="calc(100dvh - 8rem)" />
    </div>
  )
}
```

Calling `client.setLocale(locale)` updates every mounted explorer and any open picker modal in place — flipping `dir`, `lang`, and all localized strings without losing the current folder, selection, or scroll position.

## 5. Use the picker inside custom Payload fields

To attach S3 assets to documents without duplicating media into Payload's local upload directory, store `{ profileId, bucket, key, mimeType, size, publicUrl }` in a JSON or group field and wire a custom field component to `useGonjaPicker(client)`. See the [Imperative client guide](/docs/client/) for the full field pattern.
