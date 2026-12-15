import { mountExplorer } from '@gonja/ui'
import { createMockClient } from './mock-client.ts'
import { seedBuckets } from './seed.ts'

export async function mountHero(host: HTMLElement) {
  const client = createMockClient({
    profileId: 'demo',
    profileLabel: 'In-browser demo',
    buckets: await seedBuckets(),
    themeRoot: host,
  })
  host.querySelector('.explorer-skeleton')?.remove()
  mountExplorer(host, client, { locale: 'en' })
  host.dataset.state = 'ready'
}
