# @gonja/react

React bindings for Gonja's explorer and asset picker. Use React and React DOM 18 or later.

```sh
npm install @gonja/react @gonja/ui
```

Point the client at your Gonja handler. The explorer mounts in the browser after hydration.

```tsx
'use client'

import { useState } from 'react'
import { GonjaExplorer } from '@gonja/react'
import { createClient } from '@gonja/ui/client'

export function Assets() {
  const [client] = useState(() => createClient({ baseUrl: '/api/gonja' }))
  return <GonjaExplorer client={client} height={640} />
}
```

Use `useGonjaPicker(client)` for a picker button or `GonjaPickerModal` for a controlled dialog. A cancelled selection resolves to `null`.

[Embedding guide](https://github.com/ahmz1833/gonja/blob/main/docs/embedding.md) · [Gonja](https://ahmz1833.github.io/gonja/) · [GPL-3.0-only](https://github.com/ahmz1833/gonja/blob/main/LICENSE)
