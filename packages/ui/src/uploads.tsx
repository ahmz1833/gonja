import { useEffect, useState } from 'preact/hooks'
import {
  ChevronDown,
  CircleCheck,
  CircleExclamationPoint,
  CloudUpload,
  RotateCcw,
  TriangleExclamationPoint,
  X,
} from 'lucide-preact'
import type { Asset, Location } from '@gonja/core/contracts'
import type { GonjaClient } from './contracts.js'
import { useApp } from './context.js'
import { IconButton, MiniThumb, Name, Progress } from './ui.js'
import { errorInfo, isConflict, uid } from './util.js'

export type UploadStatus = 'queued' | 'uploading' | 'done' | 'error' | 'conflict' | 'canceled'

export interface UploadItem {
  id: string
  file: File
  location: Location
  key: string
  progress: number
  status: UploadStatus
  overwrite: boolean
  error?: string
  asset?: Asset
}

/** Upload queue shared by the explorer and picker; survives folder navigation. */
export class UploadQueue {
  items: UploadItem[] = []
  private controllers = new Map<string, AbortController>()
  private listeners = new Set<() => void>()
  private completeListeners = new Set<(asset: Asset) => void>()
  private active = 0

  constructor(
    private client: GonjaClient,
    private concurrency = 3,
  ) {}

  subscribe(listener: () => void) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  onComplete(listener: (asset: Asset) => void) {
    this.completeListeners.add(listener)
    return () => {
      this.completeListeners.delete(listener)
    }
  }

  add(files: File[], location: Location, prefix: string) {
    const added = files.map<UploadItem>((file) => ({
      id: uid(),
      file,
      location: { ...location },
      key: prefix + file.name,
      progress: 0,
      status: 'queued',
      overwrite: false,
    }))
    this.items = [...this.items, ...added]
    this.emit()
    this.pump()
  }

  cancel(id: string) {
    const item = this.items.find((entry) => entry.id === id)
    if (!item) return
    if (item.status === 'uploading') this.controllers.get(id)?.abort()
    else if (item.status === 'queued' || item.status === 'conflict' || item.status === 'error')
      this.patch(id, { status: 'canceled' })
  }

  retry(id: string, overwrite = false) {
    this.patch(id, { status: 'queued', progress: 0, error: undefined, overwrite })
    this.pump()
  }

  clearFinished() {
    this.items = this.items.filter(
      (item) =>
        item.status === 'uploading' ||
        item.status === 'queued' ||
        item.status === 'conflict' ||
        item.status === 'error',
    )
    this.emit()
  }

  dismiss() {
    for (const item of this.items)
      if (item.status === 'uploading' || item.status === 'queued') this.cancel(item.id)
    this.items = []
    this.emit()
  }

  cancelAll() {
    for (const controller of this.controllers.values()) controller.abort()
    this.items = this.items.map((item) =>
      item.status === 'queued' ? { ...item, status: 'canceled' } : item,
    )
    this.emit()
  }

  private emit() {
    for (const listener of this.listeners) listener()
  }

  private patch(id: string, patch: Partial<UploadItem>) {
    this.items = this.items.map((item) => (item.id === id ? { ...item, ...patch } : item))
    this.emit()
  }

  private pump() {
    while (this.active < this.concurrency) {
      const next = this.items.find((item) => item.status === 'queued')
      if (!next) return
      this.active++
      this.patch(next.id, { status: 'uploading', progress: 0 })
      void this.run(next).finally(() => {
        this.active--
        this.pump()
      })
    }
  }

  private async run(item: UploadItem) {
    const controller = new AbortController()
    this.controllers.set(item.id, controller)
    try {
      let last = 0
      const asset = await this.client.upload(
        item.file,
        (percent) => {
          if (percent - last >= 1 || percent >= 100) {
            last = percent
            this.patch(item.id, { progress: percent })
          }
        },
        {
          ...item.location,
          key: item.key,
          signal: controller.signal,
          overwrite: item.overwrite || undefined,
        },
      )
      this.patch(item.id, { status: 'done', progress: 100, asset })
      for (const listener of this.completeListeners) listener(asset)
    } catch (error) {
      const info = errorInfo(error)
      if (controller.signal.aborted || info.aborted) this.patch(item.id, { status: 'canceled' })
      else if (isConflict(error) && !item.overwrite)
        this.patch(item.id, { status: 'conflict', error: info.message })
      else this.patch(item.id, { status: 'error', error: info.message })
    } finally {
      this.controllers.delete(item.id)
    }
  }
}

export function useQueue(queue: UploadQueue) {
  const [items, setItems] = useState(queue.items)
  useEffect(() => {
    setItems(queue.items)
    return queue.subscribe(() => setItems(queue.items))
  }, [queue])
  return items
}

export function UploadTray({ queue }: { queue: UploadQueue }) {
  const { t, i18n, can } = useApp()
  const items = useQueue(queue)
  const [collapsed, setCollapsed] = useState(false)
  if (!items.length) return null
  const live = items.filter((item) => item.status !== 'canceled')
  const done = live.filter((item) => item.status === 'done').length
  const running = items.some((item) => item.status === 'uploading' || item.status === 'queued')
  const attention = items.some((item) => item.status === 'error' || item.status === 'conflict')
  const totalBytes = live.reduce((sum, item) => sum + item.file.size, 0) || 1
  const sentBytes = live.reduce(
    (sum, item) => sum + item.file.size * (item.status === 'done' ? 1 : item.progress / 100),
    0,
  )
  const overall = (sentBytes / totalBytes) * 100
  const title = running ? t('uploads') : attention ? t('uploadsWithErrors') : t('uploadsComplete')

  return (
    <section class="tray" aria-label={t('uploads')}>
      <div class="tray-head">
        <div
          class="mini tone-folder"
          style={
            attention && !running
              ? { '--tone': 'var(--c-warning)', '--tone-soft': 'var(--c-warning-soft)' }
              : undefined
          }
        >
          {running ? (
            <CloudUpload size={18} />
          ) : attention ? (
            <TriangleExclamationPoint size={18} />
          ) : (
            <CircleCheck size={18} />
          )}
        </div>
        <div class="tray-title">
          <strong>{title}</strong>
          <span class="num">{t('uploadingProgress', { done, total: live.length })}</span>
          {running && <Progress value={overall} label={t('uploads')} />}
        </div>
        <IconButton
          icon={ChevronDown}
          label={collapsed ? t('expand') : t('collapse')}
          small
          onClick={() => setCollapsed(!collapsed)}
          class={collapsed ? 'flip-y' : ''}
        />
        {!running && <IconButton icon={X} label={t('close')} small onClick={() => queue.dismiss()} />}
      </div>
      {!collapsed && (
        <ul class="tray-list">
          {items.map((item) => (
            <li key={item.id} class="tray-item">
              <MiniThumb asset={item.asset ?? { key: item.key, contentType: item.file.type }} />
              <div class="info">
                <Name class="fname truncate" title={item.key}>
                  {item.file.name}
                </Name>
                {item.status === 'uploading' ? (
                  <Progress value={item.progress} label={item.file.name} />
                ) : null}
                <div class="line">
                  <span
                    class={`truncate ${item.status === 'done' ? 'status-ok' : item.status === 'error' ? 'status-err' : item.status === 'conflict' ? 'status-warn' : ''}`}
                    title={item.error}
                  >
                    {item.status === 'uploading'
                      ? i18n.percent(item.progress)
                      : item.status === 'queued'
                        ? t('queued')
                        : item.status === 'done'
                          ? t('uploaded')
                          : item.status === 'canceled'
                            ? t('canceled')
                            : item.status === 'conflict'
                              ? t('conflictHint')
                              : (item.error ?? t('failed'))}
                  </span>
                  <span class="num">{i18n.bytes(item.file.size)}</span>
                </div>
              </div>
              <div class="actions">
                {item.status === 'uploading' && (
                  <IconButton
                    icon={X}
                    small
                    label={t('cancelUpload')}
                    onClick={() => queue.cancel(item.id)}
                  />
                )}
                {item.status === 'queued' && (
                  <IconButton
                    icon={X}
                    small
                    label={t('cancelUpload')}
                    onClick={() => queue.cancel(item.id)}
                  />
                )}
                {item.status === 'conflict' && (
                  <>
                    {can('object:mutate') && (
                      <button type="button" class="btn sm" onClick={() => queue.retry(item.id, true)}>
                        {t('replace')}
                      </button>
                    )}
                    <IconButton icon={X} small label={t('skip')} onClick={() => queue.cancel(item.id)} />
                  </>
                )}
                {item.status === 'error' && (
                  <IconButton
                    icon={RotateCcw}
                    small
                    label={t('retry')}
                    onClick={() => queue.retry(item.id)}
                  />
                )}
                {item.status === 'done' && (
                  <CircleCheck size={18} class="status-ok" aria-label={t('uploaded')} />
                )}
                {item.status === 'error' && (
                  <CircleExclamationPoint size={18} class="status-err" aria-hidden="true" />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!collapsed &&
        !running &&
        items.some((item) => item.status === 'done' || item.status === 'canceled') && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              padding: '6px 10px 10px',
              borderTop: '1px solid var(--c-border)',
            }}
          >
            <button type="button" class="btn ghost sm" onClick={() => queue.clearFinished()}>
              {t('clearFinished')}
            </button>
          </div>
        )}
    </section>
  )
}
