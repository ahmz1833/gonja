import type { Asset } from '@gonja/core/contracts'
import type { GonjaClient, SelectedAsset } from './contracts.js'
import { limiter } from './util.js'

const FALLBACK_MIME = 'application/octet-stream'

export function selectedAsset(asset: Asset): SelectedAsset {
  const { profileId, bucket, key, size, lastModified, etag, contentType, publicUrl } = asset
  const result: SelectedAsset = {
    profileId,
    bucket,
    key,
    size,
    lastModified,
    etag,
    mimeType: contentType || FALLBACK_MIME,
  }
  if (contentType) result.contentType = contentType
  if (publicUrl) result.publicUrl = publicUrl
  return result
}

/**
 * Listings come from ListObjectsV2, which carries no content type, so a stat fills it in before
 * the asset reaches a host that needs a real MIME type.
 */
export async function describeAssets(client: GonjaClient, assets: Asset[]): Promise<SelectedAsset[]> {
  const run = limiter(4)
  return Promise.all(
    assets.map(async (asset) => {
      if (asset.contentType) return selectedAsset(asset)
      try {
        const { profileId, bucket, key } = asset
        const stat = await run(() => client.request('stat', { profileId, bucket, key }))
        return selectedAsset({ ...asset, ...stat, publicUrl: stat.publicUrl ?? asset.publicUrl })
      } catch {
        return selectedAsset(asset)
      }
    }),
  )
}
