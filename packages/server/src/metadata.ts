import type { Asset, Details, StorageService, Target } from '@gonja/core/contracts'

export type MetadataChange =
  | { type: 'upsert'; asset: Asset | Details }
  | { type: 'remove' | 'folder'; target: Target }
  | { type: 'move'; source: Target; destination: Target }

export interface MetadataStore {
  apply(changes: readonly MetadataChange[]): Promise<void>
}

/** Mirror successful operations into a host index. S3 remains authoritative. */
export function withMetadataStore(
  storage: StorageService,
  index: MetadataStore,
  onError: (error: unknown, changes: readonly MetadataChange[]) => void | Promise<void>,
): StorageService {
  async function apply(changes: MetadataChange[]) {
    if (!changes.length) return
    try {
      await index.apply(structuredClone(changes))
    } catch (error) {
      await onError(error, changes)
    }
  }
  return {
    ...storage,
    async stat(input) {
      const asset = await storage.stat(input)
      await apply([{ type: 'upsert', asset }])
      return asset
    },
    async edit(input) {
      const asset = await storage.edit(input)
      await apply([{ type: 'upsert', asset }])
      return asset
    },
    async finishMultipart(input) {
      const asset = await storage.finishMultipart(input)
      await apply([{ type: 'upsert', asset }])
      return asset
    },
    async folder(target) {
      await storage.folder(target)
      await apply([{ type: 'folder', target }])
    },
    async remove(target) {
      await storage.remove(target)
      await apply([{ type: 'remove', target }])
    },
    async move(input) {
      const asset = await storage.move(input)
      const { profileId, bucket, key } = input
      await apply([
        {
          type: 'move',
          source: { profileId, bucket, key },
          destination: { profileId, bucket, key: asset.key },
        },
      ])
      return asset
    },
    async moveFolder(input) {
      const result = await storage.moveFolder(input)
      const { profileId, bucket } = input
      await apply(
        result.moved.map((key) => ({
          type: 'move',
          source: { profileId, bucket, key: input.key + key.slice(input.destination.length) },
          destination: { profileId, bucket, key },
        })),
      )
      return result
    },
  }
}
