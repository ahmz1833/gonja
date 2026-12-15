import { FolderInput, FolderPlus, Pencil, Trash } from 'lucide-preact'
import type { Asset } from '@gonja/core/contracts'
import { useApp } from './context.js'
import {
  DeleteDialog,
  MoveDialog,
  NameDialog,
  ProgressDialog,
  deleteOperation,
  moveFolder,
  moveOperation,
} from './dialogs.js'
import { basename, errorInfo, isFolderKey, parentPrefix, triggerDownload } from './util.js'

export interface ActionHooks {
  /** Current folder; new folders are created here. */
  prefix: string
  refresh: () => void
  /** Called after keys were moved or renamed so selection and inspector can follow. */
  onMoved?: (from: string[], destinationPrefix: string | null, renamedTo?: string) => void
  onDeleted?: (keys: string[]) => void
}

export function useActions(hooks: ActionHooks) {
  const { client, location, t, toast, showDialog, can, copy, previews, session } = useApp()
  const bucket = session.profiles
    .find((profile) => profile.id === location.profileId)
    ?.buckets.find((entry) => entry.name === location.bucket)

  const newFolder = () =>
    showDialog((close) => (
      <NameDialog
        title={t('newFolderTitle')}
        icon={FolderPlus}
        label={t('folderName')}
        submitLabel={t('create')}
        onClose={close}
        keyFor={(name) => `${hooks.prefix}${name}/`}
        onSubmit={async (name) => {
          await client.request('folder', { ...location, key: `${hooks.prefix}${name}/` })
          toast(t('folderCreated'), 'success')
          hooks.refresh()
        }}
      />
    ))

  const rename = (key: string) => {
    const folder = isFolderKey(key)
    const parent = parentPrefix(key)
    const current = basename(key)
    showDialog((close) => (
      <NameDialog
        title={t('renameTitle')}
        icon={Pencil}
        label={t('newName')}
        initial={current}
        submitLabel={t('rename')}
        onClose={close}
        selectStem={!folder}
        keyFor={(name) => `${parent}${name}${folder ? '/' : ''}`}
        onSubmit={async (name) => {
          const destination = `${parent}${name}${folder ? '/' : ''}`
          if (!folder) {
            await client.request('move', { ...location, key, destination })
            previews.forget({ ...location, key })
            toast(t('renamed'), 'success')
            hooks.onMoved?.([key], null, destination)
            hooks.refresh()
            return
          }
          showDialog((closeProgress) => (
            <ProgressDialog
              title={t('moving')}
              icon={Pencil}
              run={(sink, signal) => moveFolder(client, location, key, destination, sink, signal)}
              onClose={(changed) => {
                closeProgress()
                if (changed) {
                  hooks.onMoved?.([key], null, destination)
                  hooks.refresh()
                }
              }}
            />
          ))
        }}
      />
    ))
  }

  const move = (keys: string[]) => {
    if (!keys.length) return
    showDialog((close) => (
      <MoveDialog
        keys={keys}
        startPrefix={parentPrefix(keys[0]!)}
        onClose={close}
        onMove={async (destination) => {
          if (keys.length === 1 && !isFolderKey(keys[0]!)) {
            try {
              await client.request('move', {
                ...location,
                key: keys[0]!,
                destination: destination + basename(keys[0]!),
              })
              toast(t('moved'), 'success')
              hooks.onMoved?.(keys, destination)
              hooks.refresh()
            } catch (error) {
              toast(errorInfo(error).message, 'error')
            }
            return
          }
          showDialog((closeProgress) => (
            <ProgressDialog
              title={t('moving')}
              icon={FolderInput}
              run={moveOperation(client, location, keys, destination)}
              onClose={(changed) => {
                closeProgress()
                if (changed) {
                  hooks.onMoved?.(keys, destination)
                  hooks.refresh()
                }
              }}
            />
          ))
        }}
      />
    ))
  }

  const remove = (keys: string[]) => {
    if (!keys.length) return
    showDialog((close) => (
      <DeleteDialog
        keys={keys}
        onClose={close}
        onConfirm={async () => {
          if (keys.length === 1 && !isFolderKey(keys[0]!)) {
            try {
              await client.request('remove', { ...location, key: keys[0]! })
              toast(t('deleted'), 'success')
              hooks.onDeleted?.(keys)
              hooks.refresh()
            } catch (error) {
              toast(errorInfo(error).message, 'error')
            }
            return
          }
          showDialog((closeProgress) => (
            <ProgressDialog
              title={t('deleting')}
              icon={Trash}
              run={deleteOperation(client, location, keys)}
              onClose={(changed) => {
                closeProgress()
                if (changed) {
                  hooks.onDeleted?.(keys)
                  hooks.refresh()
                }
              }}
            />
          ))
        }}
      />
    ))
  }

  const download = async (asset: Asset) => {
    try {
      const target = { ...location, key: asset.key }
      if (can('link:presign')) {
        const { url } = await client.request('signGet', {
          ...target,
          ttlSeconds: Math.min(300, session.maxPresignTtlSeconds),
          forceDownload: true,
          filename: basename(asset.key),
        })
        triggerDownload(url, basename(asset.key))
      } else {
        const url = await previews.get(target, asset.etag)
        window.open(url, '_blank', 'noopener')
      }
    } catch (error) {
      toast(errorInfo(error).message, 'error')
    }
  }

  const publicAvailable = (asset: Asset) => !!asset.publicUrl || !!bucket?.publicBaseUrl
  const canCopyLink = (asset: Asset) => publicAvailable(asset) || can('link:presign')

  const copyLink = async (asset: Asset) => {
    try {
      const target = { ...location, key: asset.key }
      const url =
        asset.publicUrl ??
        (bucket?.publicBaseUrl
          ? (await client.request('publicUrl', target)).url
          : (
              await client.request('signGet', {
                ...target,
                ttlSeconds: Math.min(3600, session.maxPresignTtlSeconds),
              })
            ).url)
      await copy(url)
    } catch (error) {
      toast(errorInfo(error).message, 'error')
    }
  }

  return { newFolder, rename, move, remove, download, copyLink, canCopyLink, publicAvailable, bucket }
}

export type Actions = ReturnType<typeof useActions>
