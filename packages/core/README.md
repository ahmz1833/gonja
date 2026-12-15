# @gonja/core

Gonja's Node.js storage service for S3-compatible buckets. List objects, sign direct uploads and downloads, edit metadata, copy and verify moves, and preview bucket policy changes.

```sh
npm install @gonja/core
```

Use a trusted server configuration. This example uses the AWS SDK credential provider chain.

```ts
import { createStorage } from '@gonja/core'

const storage = createStorage([
  { id: 'media', region: 'us-east-1', buckets: [{ name: 'example-images' }] },
])
const page = await storage.list({ profileId: 'media', bucket: 'example-images', prefix: 'articles/' })
console.log(page.files.map((file) => file.key))
```

Use `@gonja/core/contracts` for shared types. Core has no concept of a signed-in user. Use `@gonja/server` to authorize requests from a browser.

[Embedding guide](https://github.com/ahmz1833/gonja/blob/main/docs/embedding.md) · [Gonja](https://ahmz1833.github.io/gonja/) · [GPL-3.0-only](https://github.com/ahmz1833/gonja/blob/main/LICENSE)
