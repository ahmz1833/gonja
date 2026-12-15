import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { Fragment, type ComponentChildren } from 'preact'
import {
  ChevronRight,
  CircleCheck,
  Folder,
  FolderInput,
  House,
  Trash,
  TriangleExclamationPoint,
  File as FileIcon,
} from 'lucide-preact'
import type { Location } from '@gonja/core/contracts'
import type { GonjaClient } from './contracts.js'
import { useApp, type IconType } from './context.js'
import { Dialog, Ltr, Name, Notice, Progress, Spinner } from './ui.js'
import {
  basename,
  errorInfo,
  isConflict,
  isFolderKey,
  isNotFound,
  parentPrefix,
  rootFor,
  scopeRoots,
  validName,
} from './util.js'

/* ---------------- Operations ---------------- */

export interface Sink {
  ok: (count?: number) => void
  fail: (key: string, message: string) => void
  current: (key: string) => void
  total: (count: number) => void
}

export type Operation = (sink: Sink, signal: AbortSignal) => Promise<void>

export async function moveFolder(
  client: GonjaClient,
  location: Location,
  key: string,
  destination: string,
  sink: Sink,
  signal: AbortSignal,
) {
  let after: string | undefined
  do {
    if (signal.aborted) return
    sink.current(key)
    const result = await client.request(
      'moveFolder',
      { ...location, key, destination, after, limit: 12 },
      signal,
    )
    sink.ok(result.moved.length)
    for (const failure of result.failures) sink.fail(failure.key, failure.message)
    after = result.nextAfter
  } while (after)
}

export function moveOperation(
  client: GonjaClient,
  location: Location,
  keys: string[],
  destination: string,
): Operation {
  return async (sink, signal) => {
    const files = keys.filter((key) => !isFolderKey(key))
    if (files.length === keys.length) sink.total(files.length)
    for (const key of keys) {
      if (signal.aborted) return
      const target = destination + basename(key) + (isFolderKey(key) ? '/' : '')
      try {
        if (isFolderKey(key)) await moveFolder(client, location, key, target, sink, signal)
        else {
          sink.current(key)
          await client.request('move', { ...location, key, destination: target }, signal)
          sink.ok()
        }
      } catch (error) {
        if (signal.aborted) return
        sink.fail(key, errorInfo(error).message)
      }
    }
  }
}

async function deleteTree(
  client: GonjaClient,
  location: Location,
  prefix: string,
  sink: Sink,
  signal: AbortSignal,
) {
  let cursor: string | undefined
  do {
    if (signal.aborted) return
    sink.current(prefix)
    const listing = await client.request('list', { ...location, prefix, cursor, limit: 500 }, signal)
    for (const file of listing.files) {
      if (signal.aborted) return
      sink.current(file.key)
      try {
        await client.request('remove', { ...location, key: file.key }, signal)
        sink.ok()
      } catch (error) {
        if (!signal.aborted) sink.fail(file.key, errorInfo(error).message)
      }
    }
    for (const folder of listing.folders) {
      if (folder !== prefix) await deleteTree(client, location, folder, sink, signal)
    }
    cursor = listing.cursor
  } while (cursor)
  if (signal.aborted) return
  try {
    await client.request('remove', { ...location, key: prefix }, signal)
  } catch (error) {
    if (!isNotFound(error) && !signal.aborted) sink.fail(prefix, errorInfo(error).message)
  }
}

export function deleteOperation(client: GonjaClient, location: Location, keys: string[]): Operation {
  return async (sink, signal) => {
    if (keys.every((key) => !isFolderKey(key))) sink.total(keys.length)
    for (const key of keys) {
      if (signal.aborted) return
      try {
        if (isFolderKey(key)) await deleteTree(client, location, key, sink, signal)
        else {
          sink.current(key)
          await client.request('remove', { ...location, key }, signal)
          sink.ok()
        }
      } catch (error) {
        if (signal.aborted) return
        sink.fail(key, errorInfo(error).message)
      }
    }
  }
}

/* ---------------- Progress ---------------- */

export function ProgressDialog({
  title,
  icon,
  run,
  onClose,
}: {
  title: string
  icon: IconType
  run: Operation
  onClose: (changed: boolean) => void
}) {
  const { t, i18n } = useApp()
  const [state, setState] = useState({
    ok: 0,
    total: null as number | null,
    current: '',
    failures: [] as { key: string; message: string }[],
    finished: false,
    canceled: false,
  })
  const controller = useRef(new AbortController())
  useEffect(() => {
    const local = {
      ok: 0,
      total: null as number | null,
      current: '',
      failures: [] as { key: string; message: string }[],
    }
    let frame = 0
    const flush = () => {
      frame = 0
      setState((previous) => ({ ...previous, ...local, failures: [...local.failures] }))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(flush)
    }
    const sink: Sink = {
      ok: (count = 1) => {
        local.ok += count
        schedule()
      },
      fail: (key, message) => {
        local.failures.push({ key, message })
        schedule()
      },
      current: (key) => {
        local.current = key
        schedule()
      },
      total: (count) => {
        local.total = count
        schedule()
      },
    }
    run(sink, controller.current.signal)
      .catch((error) => {
        if (!controller.current.signal.aborted)
          local.failures.push({ key: '', message: errorInfo(error).message })
      })
      .finally(() => {
        cancelAnimationFrame(frame)
        setState({
          ...local,
          failures: [...local.failures],
          current: '',
          finished: true,
          canceled: controller.current.signal.aborted,
        })
      })
    return () => {
      controller.current.abort()
      cancelAnimationFrame(frame)
    }
  }, [])
  const { ok, total, failures, finished, canceled, current } = state
  const processed = ok + failures.length
  const percent = total ? (processed / total) * 100 : null
  return (
    <Dialog
      title={title}
      icon={finished ? (failures.length ? TriangleExclamationPoint : CircleCheck) : icon}
      tone={finished && failures.length ? 'danger' : undefined}
      onClose={() => finished && onClose(ok > 0)}
      busy={!finished}
      footer={
        finished ? (
          <button type="button" class="btn primary" onClick={() => onClose(ok > 0)}>
            {t('done')}
          </button>
        ) : (
          <button type="button" class="btn" onClick={() => controller.current.abort()}>
            {t('stop')}
          </button>
        )
      }
    >
      <div class="stat-line">
        <span>
          {total ? t('progressOf', { done: processed, total }) : t('progressCount', { count: ok })}
        </span>
        {!finished && <Spinner size={16} />}
      </div>
      <Progress
        value={finished ? 100 : percent}
        tone={finished ? (failures.length ? 'danger' : 'success') : undefined}
        label={title}
      />
      {!finished && current && (
        <div class="muted truncate" style={{ fontSize: '12.5px' }}>
          <Ltr class="mono">{current}</Ltr>
        </div>
      )}
      {finished &&
        (canceled ? (
          <Notice tone="warning">{t('finishedCanceled', { ok })}</Notice>
        ) : failures.length ? (
          <Notice tone="danger">{t('finishedPartial', { ok, failed: failures.length })}</Notice>
        ) : (
          <Notice tone="success">{t('finishedOk')}</Notice>
        ))}
      {failures.length > 0 && (
        <div>
          <div class="group-title">
            {t('failures')} <span class="chip danger num">{i18n.number(failures.length)}</span>
          </div>
          <ul class="failure-list">
            {failures.slice(0, 200).map((failure, index) => (
              <li key={index}>
                {failure.key && (
                  <div>
                    <Ltr class="mono">{failure.key}</Ltr>
                  </div>
                )}
                <div>{failure.message}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Dialog>
  )
}

/* ---------------- Name prompt ---------------- */

export function NameDialog({
  title,
  icon,
  label,
  initial = '',
  submitLabel,
  keyFor,
  onSubmit,
  onClose,
  selectStem,
}: {
  title: string
  icon: IconType
  label: string
  initial?: string
  submitLabel: string
  keyFor: (name: string) => string
  onSubmit: (name: string) => Promise<void>
  onClose: () => void
  selectStem?: boolean
}) {
  const { t } = useApp()
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const element = input.current
    if (!element) return
    element.focus()
    const dot = initial.lastIndexOf('.')
    if (selectStem && dot > 0) element.setSelectionRange(0, dot)
    else element.select()
  }, [])
  const valid = validName(name)
  const unchanged = name.trim() === initial
  const submit = async (event: Event) => {
    event.preventDefault()
    if (!valid || unchanged || busy) {
      if (!valid) setError(t('invalidName'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onSubmit(name.trim())
      onClose()
    } catch (e) {
      setError(isConflict(e) ? t('alreadyExists') : errorInfo(e).message)
      setBusy(false)
    }
  }
  return (
    <Dialog
      title={title}
      icon={icon}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" class="btn" onClick={onClose} disabled={busy}>
            {t('cancel')}
          </button>
          <button
            type="submit"
            form="gonja-name-form"
            class="btn primary"
            disabled={!valid || unchanged || busy}
          >
            {busy && <Spinner size={15} />}
            {submitLabel}
          </button>
        </>
      }
    >
      <form id="gonja-name-form" class="stack" style={{ gap: '12px' }} onSubmit={submit}>
        <Field2 label={label} error={error}>
          <input
            ref={input}
            class="input"
            type="text"
            dir="auto"
            value={name}
            aria-invalid={!!error || (!valid && name !== '')}
            spellcheck={false}
            autocomplete="off"
            onInput={(event) => {
              setName(event.currentTarget.value)
              setError(null)
            }}
          />
        </Field2>
        {valid && (
          <div class="field-hint">
            {t('resultingKey')}: <Ltr class="mono">{keyFor(name.trim())}</Ltr>
          </div>
        )}
      </form>
    </Dialog>
  )
}

function Field2({
  label,
  error,
  children,
}: {
  label: string
  error: string | null
  children: ComponentChildren
}) {
  return (
    <label class="field">
      <span class="field-label">{label}</span>
      {children}
      {error && (
        <span class="field-error" role="alert">
          {error}
        </span>
      )}
    </label>
  )
}

/* ---------------- Move destination ---------------- */

export function MoveDialog({
  keys,
  startPrefix,
  onMove,
  onClose,
}: {
  keys: string[]
  startPrefix: string
  onMove: (destination: string) => void
  onClose: () => void
}) {
  const { t, client, location, session, i18n } = useApp()
  const roots = useMemo(() => scopeRoots(session), [session])
  const [prefix, setPrefix] = useState(rootFor(startPrefix, roots) !== null ? startPrefix : roots[0]!)
  const [folders, setFolders] = useState<string[] | null>(null)
  const [cursor, setCursor] = useState<string | undefined>()
  const [error, setError] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const virtualRoot = roots.length > 1 && rootFor(prefix, roots) === null

  const load = async (target: string, after?: string) => {
    if (roots.length > 1 && rootFor(target, roots) === null) {
      setFolders(roots)
      setCursor(undefined)
      return
    }
    try {
      const listing = await client.request('list', {
        ...location,
        prefix: target,
        cursor: after,
        limit: 200,
      })
      setFolders((previous) => (after && previous ? [...previous, ...listing.folders] : listing.folders))
      setCursor(listing.cursor)
      setError(null)
    } catch (e) {
      setError(errorInfo(e).message)
      setFolders([])
    }
  }
  useEffect(() => {
    setFolders(null)
    void load(prefix)
  }, [prefix])

  const folderKeys = keys.filter(isFolderKey)
  const blocked = (candidate: string) => folderKeys.some((folder) => candidate.startsWith(folder))
  const insideSelf = blocked(prefix)
  const sameAsSource = keys.every((key) => parentPrefix(key) === prefix)
  const root = rootFor(prefix, roots)
  const crumbs: { label: string; prefix: string }[] = []
  if (root !== null) {
    const rest = prefix.slice(root.length).split('/').filter(Boolean)
    let acc = root
    for (const part of rest) {
      acc += part + '/'
      crumbs.push({ label: part, prefix: acc })
    }
  }
  const homePrefix = roots.length > 1 ? '' : roots[0]!
  const title =
    keys.length === 1
      ? t('moveTitle_one', { name: basename(keys[0]!) })
      : t('moveTitle', { count: keys.length })

  return (
    <Dialog
      title={title}
      icon={FolderInput}
      onClose={onClose}
      wide
      footer={
        <>
          <span class="lead">
            {insideSelf ? t('moveIntoSelf') : sameAsSource ? t('sameDestination') : null}
          </span>
          <button type="button" class="btn" onClick={onClose}>
            {t('cancel')}
          </button>
          <button
            type="button"
            class="btn primary"
            disabled={insideSelf || sameAsSource || virtualRoot}
            onClick={() => {
              onClose()
              onMove(prefix)
            }}
          >
            {t('moveHere')}
          </button>
        </>
      }
    >
      <div class="field">
        <span class="field-label">{t('destination')}</span>
        <div class="dest-browser">
          <nav class="dest-path" aria-label={t('destination')}>
            <button
              type="button"
              class={prefix === homePrefix ? 'current' : ''}
              onClick={() => setPrefix(homePrefix)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <House size={14} aria-hidden="true" />
              <Ltr>{root ? `${location.bucket}/${root.slice(0, -1)}` : location.bucket}</Ltr>
            </button>
            {crumbs.map((crumb) => (
              <Fragment key={crumb.prefix}>
                <ChevronRight size={14} class="flip faint" aria-hidden="true" />
                <button
                  type="button"
                  class={crumb.prefix === prefix ? 'current' : ''}
                  onClick={() => setPrefix(crumb.prefix)}
                >
                  <Name>{crumb.label}</Name>
                </button>
              </Fragment>
            ))}
          </nav>
          <div class="dest-list" role="list">
            {folders === null ? (
              <div class="empty compact">
                <Spinner />
              </div>
            ) : error ? (
              <Notice tone="danger">{error}</Notice>
            ) : folders.length === 0 ? (
              <div class="empty compact">
                <span class="muted">{t('noSubfolders')}</span>
              </div>
            ) : (
              folders.map((folder) => (
                <button
                  key={folder}
                  type="button"
                  role="listitem"
                  class="dest-item"
                  disabled={blocked(folder)}
                  onClick={() => setPrefix(folder)}
                >
                  <Folder size={17} class="folder" aria-hidden="true" />
                  <Name class="truncate">{virtualRoot ? folder.slice(0, -1) : basename(folder)}</Name>
                  <ChevronRight size={15} class="chev flip" aria-hidden="true" />
                </button>
              ))
            )}
            {cursor && folders && (
              <button
                type="button"
                class="dest-item muted"
                disabled={loadingMore}
                onClick={async () => {
                  setLoadingMore(true)
                  await load(prefix, cursor)
                  setLoadingMore(false)
                }}
              >
                {loadingMore ? <Spinner size={15} /> : null}
                {t('loadMore')}
              </button>
            )}
          </div>
        </div>
        <span class="field-hint">
          <Ltr class="mono">{`${location.bucket}/${prefix}`}</Ltr>
        </span>
      </div>
      {keys.length > 1 && <ItemList keys={keys} max={4} />}
      <span class="sr">{i18n.number(keys.length)}</span>
    </Dialog>
  )
}

export function ItemList({ keys, max = 5 }: { keys: string[]; max?: number }) {
  const { t } = useApp()
  return (
    <ul class="item-list">
      {keys.slice(0, max).map((key) => (
        <li key={key}>
          {isFolderKey(key) ? (
            <Folder size={15} aria-hidden="true" />
          ) : (
            <FileIcon size={15} aria-hidden="true" />
          )}
          <Name class="truncate">{basename(key)}</Name>
        </li>
      ))}
      {keys.length > max && <li class="muted">{t('andMore', { count: keys.length - max })}</li>}
    </ul>
  )
}

export function DeleteDialog({
  keys,
  onConfirm,
  onClose,
}: {
  keys: string[]
  onConfirm: () => void
  onClose: () => void
}) {
  const { t } = useApp()
  const title =
    keys.length === 1
      ? t('deleteTitle_one', { name: basename(keys[0]!) })
      : t('deleteTitle', { count: keys.length })
  return (
    <Dialog
      title={title}
      description={t('deleteBody')}
      icon={Trash}
      tone="danger"
      onClose={onClose}
      footer={
        <>
          <button type="button" class="btn" onClick={onClose}>
            {t('cancel')}
          </button>
          <button
            type="button"
            class="btn danger"
            data-autofocus
            onClick={() => {
              onClose()
              onConfirm()
            }}
          >
            {t('delete')}
          </button>
        </>
      }
    >
      <ItemList keys={keys} />
      {keys.some(isFolderKey) && <Notice tone="warning">{t('deleteFolderNote')}</Notice>}
    </Dialog>
  )
}
