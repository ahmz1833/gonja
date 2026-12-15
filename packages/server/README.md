# @gonja/server

Web-standard Request and Response handlers for Gonja. Map a verified session to permissions, restrict access by bucket and prefix, record audit events and redeem revocable shares.

```sh
npm install @gonja/server
```

In a Node.js host, supply your own trusted storage profiles and session resolver. Mount the API on `/api/gonja/*` and the share GET handler on `/s/:token`.

```ts
import { createHandler, createShareHandler } from '@gonja/server'
import { createSqliteStore } from '@gonja/server/sqlite'
import { profiles, resolveActor } from './host.js'

const store = await createSqliteStore('gonja.sqlite')
export const api = createHandler({ profiles, store, resolveActor, shareBaseUrl: '/s' })
export const share = createShareHandler(api)
```

Protect cookie-authenticated actions against CSRF in your host. For shared database state use `createPostgresStore` from `@gonja/server/postgres`. Close the store on shutdown.

[Embedding guide](https://github.com/ahmz1833/gonja/blob/main/docs/embedding.md) · [Security](https://github.com/ahmz1833/gonja/blob/main/SECURITY.md) · [GPL-3.0-only](https://github.com/ahmz1833/gonja/blob/main/LICENSE)
