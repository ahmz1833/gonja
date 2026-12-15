# @gonja/ui

A browser client, Shadow DOM explorer and modal asset picker with English and Persian interfaces.

```sh
npm install @gonja/ui
```

Connect a browser bundle to a mounted Gonja handler. Give the host element a height, for example `<div id="assets" style="height: 640px"></div>`.

```ts
import { createClient, mountExplorer } from '@gonja/ui'

const client = createClient({ baseUrl: '/api/gonja', locale: 'en' })
const dispose = mountExplorer(document.getElementById('assets')!, client)
client.setLocale('fa')
```

Call `dispose()` when the view unmounts. For an upload or picker button alone, import `createClient` from `@gonja/ui/client`. The optional `@gonja/ui/payload.css` stylesheet maps Payload admin theme variables to Gonja.

[Embedding guide](https://github.com/ahmz1833/gonja/blob/main/docs/embedding.md) · [Gonja](https://ahmz1833.github.io/gonja/) · [GPL-3.0-only](https://github.com/ahmz1833/gonja/blob/main/LICENSE)
