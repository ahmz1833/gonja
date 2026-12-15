import { Fragment } from 'preact'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type StateUpdater,
} from 'preact/hooks'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronRight,
  CloudUpload,
  Copy,
  Download,
  Ellipsis,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Info,
  LayoutGrid,
  Link,
  List,
  Menu as MenuIcon,
  Pencil,
  RefreshCw,
  Search,
  SearchX,
  Trash,
  X,
  CircleX,
  Funnel,
} from 'lucide-preact'
import type { Asset, Listing } from '@gonja/core/contracts'
import { useApp, type MenuEntry } from './context.js'
import { useActions } from './actions.js'
import { FolderInspector, Inspector } from './inspector.js'
import type { UploadQueue } from './uploads.js'
import { Checkbox, Empty, IconButton, Ltr, MiniThumb, Name, Spinner, Thumb } from './ui.js'
import {
  basename,
  errorInfo,
  isFolderKey,
  matchesAccept,
  matchesAcceptFile,
  mimeOf,
  parentPrefix,
  rootFor,
  scopeRoots,
} from './util.js'

export type Layout = 'grid' | 'list'
export type SortField = 'name' | 'size' | 'date'
export interface ViewPrefs {
  layout: Layout
  sort: SortField
  order: 'asc' | 'desc'
}

export interface PickState {
  multiple: boolean
  accept?: string
  picked: Map<string, Asset>
  setPicked: (next: StateUpdater<Map<string, Asset>>) => void
  acceptedOnly: boolean
  setAcceptedOnly: (next: boolean) => void
  confirm: (assets: Asset[]) => void
}

interface ListState extends Listing {
  loading: boolean
  more: 'idle' | 'loading' | 'failed'
  error: string | null
}
const EMPTY: ListState = {
  folders: [],
  files: [],
  cursor: undefined,
  loading: true,
  more: 'idle',
  error: null,
}
const PAGE = 120

export const pickId = (asset: { profileId: string; bucket: string; key: string }) =>
  `${asset.profileId}\u0000${asset.bucket}\u0000${asset.key}`

type Inspected = { type: 'file'; asset: Asset } | { type: 'folder'; key: string } | null

export function FilesView({
  prefix,
  setPrefix,
  prefs,
  setPrefs,
  queue,
  pick,
  onUse,
  onOpenNav,
}: {
  prefix: string
  setPrefix: (prefix: string) => void
  prefs: ViewPrefs
  setPrefs: (prefs: ViewPrefs) => void
  queue: UploadQueue
  pick?: PickState
  onUse?: (asset: Asset) => void
  onOpenNav?: () => void
}) {
  const app = useApp()
  const { t, i18n, client, location, session, can, openMenu, toast } = app
  const roots = useMemo(() => scopeRoots(session), [session])
  const root = rootFor(prefix, roots)
  const virtualRoot = root === null
  const [list, setList] = useState<ListState>(EMPTY)
  const [searchInput, setSearchInput] = useState('')
  const [query, setQuery] = useState('')
  const [nonce, setNonce] = useState(0)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [anchor, setAnchor] = useState<string | null>(null)
  const [inspected, setInspected] = useState<Inspected>(null)
  const [dragDepth, setDragDepth] = useState(0)
  const acceptedOnly = pick?.acceptedOnly
  const fileInput = useRef<HTMLInputElement>(null)
  const sentinel = useRef<HTMLDivElement>(null)
  const requestId = useRef(0)
  const refresh = useCallback(() => setNonce((n) => n + 1), [])

  const canUpload = can('object:upload') && !virtualRoot
  const canMutate = can('object:mutate')
  const canDelete = can('object:delete')

  useEffect(() => {
    const handle = setTimeout(() => setQuery(searchInput.trim()), 280)
    return () => clearTimeout(handle)
  }, [searchInput])

  // Load the first page.
  useEffect(() => {
    const id = ++requestId.current
    if (virtualRoot) {
      setList({ ...EMPTY, folders: roots, loading: false })
      return
    }
    const controller = new AbortController()
    setList((previous) => ({ ...previous, loading: true, error: null }))
    client
      .request(
        'list',
        {
          ...location,
          prefix,
          search: query || undefined,
          sort: prefs.sort,
          order: prefs.order,
          limit: PAGE,
        },
        controller.signal,
      )
      .then((listing) => {
        if (id !== requestId.current) return
        const visible = new Set([...listing.folders, ...listing.files.map((file) => file.key)])
        setSelected((prev) => (prev.size ? new Set([...prev].filter((key) => visible.has(key))) : prev))
        setAnchor((key) => (key && visible.has(key) ? key : null))
        setInspected((current) => {
          if (!current) return null
          return visible.has(current.type === 'file' ? current.asset.key : current.key) ? current : null
        })
        setList({ ...listing, loading: false, more: 'idle', error: null })
      })
      .catch((error) => {
        const info = errorInfo(error)
        if (id !== requestId.current || info.aborted) return
        setSelected(new Set())
        setAnchor(null)
        setInspected(null)
        setList({
          ...EMPTY,
          loading: false,
          error: info.status === 403 ? t('forbidden') : info.message,
        })
      })
    return () => controller.abort()
  }, [location.profileId, location.bucket, prefix, query, prefs.sort, prefs.order, nonce, virtualRoot])

  const loadMore = useCallback(async () => {
    if (!list.cursor || list.more === 'loading' || list.loading) return
    const id = requestId.current
    setList((previous) => ({ ...previous, more: 'loading' }))
    try {
      const next = await client.request('list', {
        ...location,
        prefix,
        search: query || undefined,
        sort: prefs.sort,
        order: prefs.order,
        cursor: list.cursor,
        limit: PAGE,
      })
      if (id !== requestId.current) return
      setList((previous) => ({
        ...previous,
        more: 'idle',
        cursor: next.cursor,
        folders: [
          ...previous.folders,
          ...next.folders.filter((folder) => !previous.folders.includes(folder)),
        ],
        files: [
          ...previous.files,
          ...next.files.filter((file) => !previous.files.some((existing) => existing.key === file.key)),
        ],
      }))
    } catch (error) {
      if (id === requestId.current) {
        setList((previous) => ({ ...previous, more: 'failed' }))
        toast(errorInfo(error).message, 'error')
      }
    }
  }, [list.cursor, list.more, list.loading, location, prefix, query, prefs])

  // Infinite scroll.
  useEffect(() => {
    const element = sentinel.current
    if (
      !element ||
      !list.cursor ||
      list.loading ||
      list.more !== 'idle' ||
      typeof IntersectionObserver === 'undefined'
    )
      return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMore()
      },
      { rootMargin: '400px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [list.cursor, list.loading, list.more, loadMore])

  // Show finished uploads without a full reload.
  useLayoutEffect(
    () =>
      queue.onComplete((asset) => {
        if (asset.profileId !== location.profileId || asset.bucket !== location.bucket) return
        if (parentPrefix(asset.key) === prefix && !query) {
          setList((previous) => {
            const files = previous.files.filter((file) => file.key !== asset.key)
            return { ...previous, files: [asset, ...files] }
          })
        }
        if (pick && matchesAccept(asset, pick.accept)) {
          pick.setPicked((previous) => {
            const next = new Map(pick.multiple ? previous : [])
            next.set(pickId(asset), asset)
            return next
          })
        }
      }),
    [
      queue,
      location.profileId,
      location.bucket,
      prefix,
      query,
      pick?.setPicked,
      pick?.accept,
      pick?.multiple,
    ],
  )

  const visibleFiles = useMemo(
    () =>
      pick?.accept && acceptedOnly
        ? list.files.filter((file) => matchesAccept(file, pick.accept))
        : list.files,
    [list.files, pick?.accept, acceptedOnly],
  )
  const hiddenCount = list.files.length - visibleFiles.length
  const orderKeys = useMemo(
    () => [...list.folders, ...visibleFiles.map((file) => file.key)],
    [list.folders, visibleFiles],
  )
  const fileByKey = useMemo(() => new Map(list.files.map((file) => [file.key, file])), [list.files])

  const actions = useActions({
    prefix,
    refresh,
    onMoved: (from, _destination, renamedTo) => {
      setSelected(new Set())
      if (inspected?.type === 'file' && from.includes(inspected.asset.key)) {
        setInspected(
          renamedTo
            ? { type: 'file', asset: { ...inspected.asset, key: renamedTo, publicUrl: undefined } }
            : null,
        )
      } else if (inspected?.type === 'folder' && from.includes(inspected.key)) setInspected(null)
    },
    onDeleted: (keys) => {
      setSelected(new Set())
      if (
        (inspected?.type === 'file' && keys.includes(inspected.asset.key)) ||
        (inspected?.type === 'folder' && keys.includes(inspected.key))
      )
        setInspected(null)
    },
  })

  /* ---------- Selection ---------- */

  const isPicked = (asset: Asset) => !!pick?.picked.has(pickId(asset))
  const isSelected = (key: string) =>
    pick ? !isFolderKey(key) && !!fileByKey.get(key) && isPicked(fileByKey.get(key)!) : selected.has(key)
  const selectable = (key: string) =>
    !pick || (!isFolderKey(key) && matchesAccept(fileByKey.get(key) ?? { key }, pick.accept))

  const togglePick = (asset: Asset, only = false) => {
    if (!pick || !matchesAccept(asset, pick.accept)) return
    const id = pickId(asset)
    const next = new Map(pick.multiple && !only ? pick.picked : [])
    if (pick.picked.has(id) && (pick.multiple || only === false)) {
      if (pick.multiple) next.delete(id)
      else next.clear()
    } else next.set(id, asset)
    pick.setPicked(next)
  }

  const toggle = (key: string) => {
    if (pick) {
      const asset = fileByKey.get(key)
      if (asset) togglePick(asset)
      return
    }
    const next = new Set(selected)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    setSelected(next)
    setAnchor(key)
    if (next.size !== 1) setInspected(null)
  }

  const selectRange = (key: string) => {
    const from = orderKeys.indexOf(anchor ?? key),
      to = orderKeys.indexOf(key)
    if (from < 0 || to < 0) return toggle(key)
    const [start, end] = from < to ? [from, to] : [to, from]
    const range = orderKeys.slice(start, end + 1).filter(selectable)
    if (pick) {
      if (!pick.multiple) return
      const next = new Map(pick.picked)
      for (const rangeKey of range) {
        const asset = fileByKey.get(rangeKey)
        if (asset) next.set(pickId(asset), asset)
      }
      pick.setPicked(next)
      return
    }
    setSelected(new Set([...selected, ...range]))
  }

  const openFolder = (key: string) => {
    setPrefix(key)
    setInspected(null)
  }

  const onItemClick = (key: string, event: MouseEvent | KeyboardEvent) => {
    const folder = isFolderKey(key)
    if (event.shiftKey && anchor && (!pick || pick.multiple)) return selectRange(key)
    if ((event.metaKey || event.ctrlKey) && !virtualRoot) return toggle(key)
    if (folder) return openFolder(key)
    const asset = fileByKey.get(key)
    if (!asset) return
    if (pick) {
      togglePick(asset)
      setAnchor(key)
      return
    }
    setSelected(new Set())
    setAnchor(key)
    setInspected({ type: 'file', asset })
  }

  const onItemDouble = (key: string) => {
    const asset = fileByKey.get(key)
    if (!asset) return
    if (pick) {
      if (!matchesAccept(asset, pick.accept)) return
      if (!pick.multiple) pick.confirm([asset])
      return
    }
    if (onUse) onUse(asset)
  }

  const selectedKeys = pick ? [] : orderKeys.filter((key) => selected.has(key))
  const activeKey =
    inspected?.type === 'file'
      ? inspected.asset.key
      : inspected?.type === 'folder'
        ? inspected.key
        : null
  /** Keyboard actions apply to the explicit selection, or to the item open in the inspector. */
  const targetKeys = selectedKeys.length ? selectedKeys : activeKey && !pick ? [activeKey] : []
  const eligibleFiles = pick?.multiple
    ? visibleFiles.filter((file) => matchesAccept(file, pick.accept))
    : []
  const eligibleCount = pick ? eligibleFiles.length : orderKeys.length
  const selectedCount = pick ? eligibleFiles.filter(isPicked).length : selectedKeys.length
  const allSelected = eligibleCount > 0 && selectedCount === eligibleCount
  const partiallySelected = selectedCount > 0 && !allSelected
  const selectAll = () => {
    if (pick) {
      if (!pick.multiple) return
      const next = new Map(pick.picked)
      for (const file of eligibleFiles) {
        if (allSelected) next.delete(pickId(file))
        else next.set(pickId(file), file)
      }
      pick.setPicked(next)
      return
    }
    setSelected(allSelected ? new Set() : new Set(orderKeys))
    setInspected(null)
  }

  /* ---------- Menus ---------- */

  const itemMenu = (key: string): MenuEntry[] => {
    if (isFolderKey(key)) {
      const entries: MenuEntry[] = [
        { label: t('open'), icon: FolderOpen, onSelect: () => openFolder(key) },
      ]
      if (!virtualRoot && !pick)
        entries.push({
          label: t('details'),
          icon: Info,
          onSelect: () => setInspected({ type: 'folder', key }),
        })
      if (!virtualRoot && canMutate)
        entries.push(
          'separator',
          { label: t('rename'), icon: Pencil, onSelect: () => actions.rename(key) },
          { label: t('move'), icon: FolderInput, onSelect: () => actions.move([key]) },
        )
      if (!virtualRoot && canDelete)
        entries.push('separator', {
          label: t('delete'),
          icon: Trash,
          danger: true,
          onSelect: () => actions.remove([key]),
        })
      return entries
    }
    const asset = fileByKey.get(key)
    if (!asset) return []
    const entries: MenuEntry[] = []
    if (pick && matchesAccept(asset, pick.accept))
      entries.push({
        label: isPicked(asset) ? t('clearSelection') : t('select'),
        icon: Check,
        onSelect: () => togglePick(asset),
      })
    if (onUse) entries.push({ label: t('useFile'), icon: Check, onSelect: () => onUse(asset) })
    entries.push({
      label: t('details'),
      icon: Info,
      onSelect: () => setInspected({ type: 'file', asset }),
    })
    if (can('object:read'))
      entries.push({ label: t('download'), icon: Download, onSelect: () => actions.download(asset) })
    if (actions.canCopyLink(asset))
      entries.push({ label: t('copyLink'), icon: Link, onSelect: () => actions.copyLink(asset) })
    entries.push({ label: t('key'), icon: Copy, onSelect: () => app.copy(asset.key) })
    if (canMutate)
      entries.push(
        'separator',
        { label: t('rename'), icon: Pencil, onSelect: () => actions.rename(key) },
        { label: t('move'), icon: FolderInput, onSelect: () => actions.move([key]) },
      )
    if (canDelete)
      entries.push('separator', {
        label: t('delete'),
        icon: Trash,
        danger: true,
        onSelect: () => actions.remove([key]),
      })
    return entries
  }

  const onContextMenu = (key: string) => (event: MouseEvent) => {
    event.preventDefault()
    openMenu({ x: event.clientX, y: event.clientY }, itemMenu(key))
  }

  const sortMenu = (anchorElement: HTMLElement) =>
    openMenu(anchorElement, [
      { heading: t('sort') },
      ...(['name', 'size', 'date'] as SortField[]).map((field) => ({
        label: t(field === 'name' ? 'sortName' : field === 'size' ? 'sortSize' : 'sortDate'),
        checked: prefs.sort === field,
        onSelect: () => setPrefs({ ...prefs, sort: field }),
      })),
      'separator',
      {
        label: t('ascending'),
        icon: ArrowUp,
        checked: prefs.order === 'asc',
        onSelect: () => setPrefs({ ...prefs, order: 'asc' }),
      },
      {
        label: t('descending'),
        icon: ArrowDown,
        checked: prefs.order === 'desc',
        onSelect: () => setPrefs({ ...prefs, order: 'desc' }),
      },
    ])

  const sortBy = (field: SortField) =>
    setPrefs(
      prefs.sort === field
        ? { ...prefs, order: prefs.order === 'asc' ? 'desc' : 'asc' }
        : { ...prefs, sort: field, order: field === 'name' ? 'asc' : 'desc' },
    )

  /* ---------- Upload ---------- */

  const enqueue = (files: File[]) => {
    if (!canUpload || !files.length) return
    let accepted = files
    if (pick?.accept) {
      accepted = files.filter((file) => matchesAcceptFile(file, pick.accept))
      const rejected = files.filter((file) => !accepted.includes(file))
      if (rejected.length)
        toast(
          t('rejectedType', { name: rejected.map((file) => file.name).join(t('separator')) }),
          'error',
        )
    }
    if (accepted.length) queue.add(accepted, location, prefix)
  }

  const dragHasFiles = (event: DragEvent) =>
    !!event.dataTransfer && [...event.dataTransfer.types].includes('Files')
  const dropHandlers = canUpload
    ? {
        onDragEnter: (event: DragEvent) => {
          if (dragHasFiles(event)) {
            event.preventDefault()
            setDragDepth((depth) => depth + 1)
          }
        },
        onDragOver: (event: DragEvent) => {
          if (dragHasFiles(event)) {
            event.preventDefault()
            event.dataTransfer!.dropEffect = 'copy'
          }
        },
        onDragLeave: (event: DragEvent) => {
          if (dragHasFiles(event)) setDragDepth((depth) => Math.max(0, depth - 1))
        },
        onDrop: (event: DragEvent) => {
          if (!dragHasFiles(event)) return
          event.preventDefault()
          setDragDepth(0)
          enqueue([...(event.dataTransfer?.files ?? [])])
        },
      }
    : {}

  /* ---------- Keyboard ---------- */

  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.composedPath()[0] as HTMLElement | undefined
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
    if (event.key === 'Escape') {
      if (inspected) {
        event.preventDefault()
        setInspected(null)
      } else if (selected.size) {
        event.preventDefault()
        setSelected(new Set())
      }
    } else if ((event.key === 'a' || event.key === 'A') && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      selectAll()
    } else if (
      (event.key === 'Delete' || (event.key === 'Backspace' && event.metaKey)) &&
      canDelete &&
      targetKeys.length &&
      !virtualRoot
    ) {
      event.preventDefault()
      actions.remove(targetKeys)
    } else if (event.key === 'F2' && canMutate && targetKeys.length === 1 && !virtualRoot) {
      event.preventDefault()
      actions.rename(targetKeys[0]!)
    }
  }

  /* ---------- Breadcrumbs ---------- */

  const homePrefix = roots.length > 1 ? '' : roots[0]!
  const crumbs: { label: string; prefix: string; ltr?: boolean }[] = []
  crumbs.push({
    label: roots.length === 1 && root ? `${location.bucket}/${root.slice(0, -1)}` : location.bucket,
    prefix: homePrefix,
    ltr: true,
  })
  if (root !== null) {
    if (roots.length > 1 && root) crumbs.push({ label: root.slice(0, -1), prefix: root, ltr: true })
    let acc = root
    for (const part of prefix.slice(root.length).split('/').filter(Boolean)) {
      acc += `${part}/`
      crumbs.push({ label: part, prefix: acc })
    }
  }
  const collapsed = crumbs.length > 4 ? crumbs.slice(1, -2) : []
  const shownCrumbs = crumbs.length > 4 ? [crumbs[0]!, null, ...crumbs.slice(-2)] : crumbs

  /* ---------- Render helpers ---------- */

  const hasSelection = pick ? pick.picked.size > 0 : selected.size > 0
  const empty = !list.loading && !list.error && list.folders.length === 0 && visibleFiles.length === 0
  const sortLabel = t(
    prefs.sort === 'name' ? 'sortName' : prefs.sort === 'size' ? 'sortSize' : 'sortDate',
  )
  const itemCount = list.folders.length + visibleFiles.length

  const renderFolder = (key: string) => {
    const isSel = !pick && selected.has(key)
    const label = virtualRoot ? key.slice(0, -1) : basename(key)
    return (
      <div
        key={key}
        class={`folder-tile${isSel ? ' selected' : ''}${activeKey === key ? ' active' : ''}`}
        onContextMenu={onContextMenu(key)}
        title={label}
      >
        <button
          type="button"
          class="card-hit"
          aria-label={label}
          onClick={(event) => onItemClick(key, event)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') openFolder(key)
          }}
        />
        {!pick && !virtualRoot && (canMutate || canDelete) && (
          <span class="tile-check" style={{ position: 'relative', zIndex: 2 }}>
            <Checkbox
              checked={isSel}
              label={t('selectItem', { name: label })}
              onChange={() => toggle(key)}
            />
          </span>
        )}
        <div class="folder-icon">
          <Folder size={18} strokeWidth={1.75} aria-hidden="true" />
        </div>
        {virtualRoot ? (
          <Ltr class="name truncate">{label}</Ltr>
        ) : (
          <Name class="name truncate">{label}</Name>
        )}
        <div class="tile-actions" style={{ position: 'relative', zIndex: 2 }}>
          <IconButton
            icon={Ellipsis}
            label={t('more')}
            small
            onClick={(event) => openMenu(event.currentTarget as HTMLElement, itemMenu(key))}
          />
        </div>
      </div>
    )
  }

  const renderCard = (asset: Asset) => {
    const isSel = isSelected(asset.key)
    const allowed = selectable(asset.key)
    const name = basename(asset.key)
    return (
      <div
        key={asset.key}
        class={`card${isSel ? ' selected' : ''}${activeKey === asset.key ? ' active' : ''}${!allowed ? ' disabled' : ''}`}
        onContextMenu={onContextMenu(asset.key)}
        title={!allowed ? t('notAccepted') : undefined}
      >
        <button
          type="button"
          class="card-hit"
          aria-label={name}
          aria-pressed={isSel}
          onClick={(event) => onItemClick(asset.key, event)}
          onDblClick={() => onItemDouble(asset.key)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && pick && !pick.multiple) {
              event.preventDefault()
              onItemDouble(asset.key)
            }
          }}
        />
        {allowed && (pick || canMutate || canDelete) && (
          <div class="card-check">
            <Checkbox
              checked={isSel}
              round={!!pick && !pick.multiple}
              label={t('selectItem', { name })}
              onChange={() => toggle(asset.key)}
            />
          </div>
        )}
        <div class="card-menu">
          <IconButton
            icon={Ellipsis}
            label={t('more')}
            small
            onClick={(event) => openMenu(event.currentTarget as HTMLElement, itemMenu(asset.key))}
          />
        </div>
        <div class="card-media">
          <Thumb asset={asset} />
        </div>
        <div class="card-body">
          <Name class="card-name truncate" title={name}>
            {name}
          </Name>
          <div class="card-meta num">
            <span>{i18n.bytes(asset.size)}</span>
            <span class="date" aria-hidden="true">
              ·
            </span>
            <span class="date" title={i18n.dateTime(asset.lastModified)}>
              {i18n.relative(asset.lastModified)}
            </span>
          </div>
        </div>
      </div>
    )
  }

  const renderRow = (key: string) => {
    const folder = isFolderKey(key)
    const asset = folder ? null : fileByKey.get(key)!
    const isSel = isSelected(key)
    const allowed = selectable(key)
    const name = virtualRoot ? key.slice(0, -1) : basename(key)
    const checkable = folder
      ? !pick && !virtualRoot && (canMutate || canDelete)
      : allowed && (!!pick || canMutate || canDelete)
    return (
      <tr
        key={key}
        class={`${isSel ? 'selected' : ''}${activeKey === key ? ' active' : ''}${!allowed && !folder ? ' disabled' : ''}`}
        onContextMenu={onContextMenu(key)}
        onClick={(event) => onItemClick(key, event)}
        onDblClick={() => !folder && onItemDouble(key)}
        aria-selected={isSel}
      >
        <td class="col-check">
          {checkable && (
            <Checkbox
              checked={isSel}
              round={!!pick && !pick.multiple}
              label={t('selectItem', { name })}
              onChange={() => toggle(key)}
            />
          )}
        </td>
        <td>
          <div class="row-name">
            {folder ? (
              <div class="mini tone-folder">
                <Folder size={17} strokeWidth={1.75} />
              </div>
            ) : (
              <MiniThumb asset={asset!} />
            )}
            <div style={{ minWidth: 0 }}>
              <button
                type="button"
                class="link truncate"
                style={{ display: 'block', maxWidth: '100%' }}
                onClick={(event) => {
                  event.stopPropagation()
                  onItemClick(key, event)
                }}
              >
                {virtualRoot ? <Ltr>{name}</Ltr> : <Name>{name}</Name>}
              </button>
              {asset && (
                <div class="cell-sub num">
                  {i18n.bytes(asset.size)} · {i18n.relative(asset.lastModified)}
                </div>
              )}
            </div>
          </div>
        </td>
        <td class="col-size num">{asset ? i18n.bytes(asset.size) : '—'}</td>
        <td class="col-date num" title={asset ? i18n.dateTime(asset.lastModified) : undefined}>
          {asset ? i18n.date(asset.lastModified) : '—'}
        </td>
        <td class="col-type">
          {asset ? (
            <Ltr class="mono truncate" title={mimeOf(asset)}>
              {(mimeOf(asset) || '—').replace(/^application\//, '')}
            </Ltr>
          ) : (
            t('folder')
          )}
        </td>
        <td class="col-actions">
          <div class="row-actions">
            <IconButton
              icon={Ellipsis}
              label={t('more')}
              small
              onClick={(event) => openMenu(event.currentTarget as HTMLElement, itemMenu(key))}
            />
          </div>
        </td>
      </tr>
    )
  }

  const sortHeader = (field: SortField, label: string) => (
    <button
      type="button"
      class="sort-heading"
      onClick={() => sortBy(field)}
      aria-label={`${t('sort')}: ${label}`}
    >
      {label}
      {prefs.sort === field && (prefs.order === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
    </button>
  )

  const inspector =
    inspected?.type === 'file' ? (
      <Inspector
        key={inspected.asset.key}
        asset={inspected.asset}
        actions={actions}
        onClose={() => setInspected(null)}
        onUse={onUse}
        onChanged={(asset) => {
          setInspected({ type: 'file', asset })
          setList((previous) => ({
            ...previous,
            files: previous.files.map((file) => (file.key === asset.key ? { ...file, ...asset } : file)),
          }))
        }}
      />
    ) : inspected?.type === 'folder' ? (
      <FolderInspector
        folderKey={inspected.key}
        actions={actions}
        onOpen={() => openFolder(inspected.key)}
        onClose={() => setInspected(null)}
      />
    ) : null

  return (
    <div class={`workspace${inspector ? ' has-inspector' : ''}`}>
      <div class="main" onKeyDown={onKeyDown} {...dropHandlers}>
        <header class="header">
          <div class="header-row top">
            {onOpenNav && (
              <IconButton icon={MenuIcon} label={t('menu')} onClick={onOpenNav} class="only-narrow" />
            )}
            <nav class="crumbs" aria-label={t('folder')}>
              {shownCrumbs.map((crumb, index) => {
                const last = index === shownCrumbs.length - 1
                return (
                  <Fragment key={crumb ? crumb.prefix + index : 'ellipsis'}>
                    {index > 0 && <ChevronRight size={15} class="crumb-sep flip" aria-hidden="true" />}
                    {crumb === null ? (
                      <button
                        type="button"
                        class="crumb"
                        aria-label="…"
                        onClick={(event) =>
                          openMenu(
                            event.currentTarget as HTMLElement,
                            collapsed.map((hidden) => ({
                              label: hidden.label,
                              icon: Folder,
                              onSelect: () => openFolder(hidden.prefix),
                            })),
                          )
                        }
                      >
                        …
                      </button>
                    ) : last ? (
                      <span
                        class={`crumb current${index === 0 ? ' crumb-root' : ''}`}
                        aria-current="page"
                      >
                        {index === 0 && <FolderOpen size={18} aria-hidden="true" />}
                        {crumb.ltr ? <Ltr>{crumb.label}</Ltr> : <Name>{crumb.label}</Name>}
                      </span>
                    ) : (
                      <button
                        type="button"
                        class={`crumb${index === 0 ? ' crumb-root' : ''}`}
                        onClick={() => openFolder(crumb.prefix)}
                      >
                        {index === 0 && <FolderOpen size={16} aria-hidden="true" />}
                        {crumb.ltr ? <Ltr>{crumb.label}</Ltr> : <Name>{crumb.label}</Name>}
                      </button>
                    )}
                  </Fragment>
                )
              })}
            </nav>
            {!virtualRoot && (
              <div class="search" role="search">
                <Search size={16} class="lead" aria-hidden="true" />
                <input
                  type="search"
                  dir="auto"
                  placeholder={t('search')}
                  aria-label={t('search')}
                  value={searchInput}
                  onInput={(event) => setSearchInput(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape' && searchInput) {
                      event.stopPropagation()
                      setSearchInput('')
                    }
                  }}
                />
                {searchInput && (
                  <IconButton
                    icon={X}
                    small
                    size={15}
                    label={t('clearSearch')}
                    class="clear"
                    onClick={() => setSearchInput('')}
                  />
                )}
              </div>
            )}
            <IconButton icon={RefreshCw} label={t('refresh')} onClick={refresh} />
          </div>
          <div class="header-row">
            {!pick && selected.size > 0 ? (
              <div
                class="selection-bar"
                role="toolbar"
                aria-label={t('selected', { count: selected.size })}
              >
                <Checkbox
                  checked={allSelected}
                  mixed={partiallySelected}
                  label={t('selectAll')}
                  onChange={selectAll}
                />
                <span class="num" style={{ whiteSpace: 'nowrap' }}>
                  {t('selected', { count: selected.size })}
                </span>
                <span class="spacer" />
                {selectedKeys.length === 1 && !isFolderKey(selectedKeys[0]!) && can('object:read') && (
                  <button
                    type="button"
                    class="btn ghost sm"
                    aria-label={t('download')}
                    onClick={() => actions.download(fileByKey.get(selectedKeys[0]!)!)}
                  >
                    <Download size={15} />
                    <span class="btn-label">{t('download')}</span>
                  </button>
                )}
                {canMutate && !virtualRoot && (
                  <button
                    type="button"
                    class="btn ghost sm"
                    aria-label={t('move')}
                    onClick={() => actions.move(selectedKeys)}
                  >
                    <FolderInput size={15} />
                    <span class="btn-label">{t('move')}</span>
                  </button>
                )}
                {canDelete && !virtualRoot && (
                  <button
                    type="button"
                    class="btn ghost sm"
                    aria-label={t('delete')}
                    onClick={() => actions.remove(selectedKeys)}
                  >
                    <Trash size={15} />
                    <span class="btn-label">{t('delete')}</span>
                  </button>
                )}
                <IconButton
                  icon={X}
                  small
                  label={t('clearSelection')}
                  onClick={() => {
                    setSelected(new Set())
                    setInspected(null)
                  }}
                />
              </div>
            ) : (
              <>
                <div class="toolbar-meta num">
                  {list.loading ? (
                    <Spinner size={14} />
                  ) : (
                    <span>
                      {list.cursor
                        ? t('moreAvailable', { count: itemCount })
                        : t('items', { count: itemCount })}
                    </span>
                  )}
                  {pick?.multiple && eligibleCount > 0 && (
                    <button type="button" class="btn ghost sm" onClick={selectAll}>
                      {t(allSelected ? 'clearSelection' : 'selectAll')}
                    </button>
                  )}
                </div>
                <span class="spacer" />
                <button
                  type="button"
                  class="btn ghost sm"
                  onClick={(event) => sortMenu(event.currentTarget as HTMLElement)}
                  aria-label={`${t('sort')}: ${sortLabel}`}
                >
                  <ArrowUpDown size={15} />
                  <span class="btn-label">{sortLabel}</span>
                </button>
                <div class="segmented" role="group" aria-label={t('viewGrid')}>
                  <button
                    type="button"
                    aria-pressed={prefs.layout === 'grid'}
                    onClick={() => setPrefs({ ...prefs, layout: 'grid' })}
                    title={t('viewGrid')}
                    aria-label={t('viewGrid')}
                  >
                    <LayoutGrid size={15} />
                  </button>
                  <button
                    type="button"
                    aria-pressed={prefs.layout === 'list'}
                    onClick={() => setPrefs({ ...prefs, layout: 'list' })}
                    title={t('viewList')}
                    aria-label={t('viewList')}
                  >
                    <List size={15} />
                  </button>
                </div>
                {canMutate && !virtualRoot && !pick && (
                  <button
                    type="button"
                    class="btn icon-sm"
                    onClick={actions.newFolder}
                    aria-label={t('newFolder')}
                    title={t('newFolder')}
                  >
                    <FolderPlus size={16} />
                    <span class="btn-label">{t('newFolder')}</span>
                  </button>
                )}
                {canUpload && (
                  <button
                    type="button"
                    class="btn primary icon-sm"
                    onClick={() => fileInput.current?.click()}
                    aria-label={t('upload')}
                    title={t('upload')}
                  >
                    <CloudUpload size={16} />
                    <span class="btn-label">{t('upload')}</span>
                  </button>
                )}
              </>
            )}
            <input
              ref={fileInput}
              type="file"
              multiple={!pick || pick.multiple}
              accept={pick?.accept}
              hidden
              onChange={(event) => {
                enqueue([...(event.currentTarget.files ?? [])])
                event.currentTarget.value = ''
              }}
            />
          </div>
        </header>

        <div class={`content${hasSelection ? ' has-selection' : ''}`} tabIndex={-1}>
          {pick?.accept &&
            hiddenCount +
              (acceptedOnly
                ? 0
                : list.files.filter((file) => !matchesAccept(file, pick.accept)).length) >
              0 && (
              <div class="hint-bar">
                <Funnel size={15} aria-hidden="true" />
                <span class="truncate" style={{ flex: '1 1 auto' }}>
                  {acceptedOnly
                    ? t('hiddenByFilter', { count: hiddenCount })
                    : t('acceptHint', { types: pick.accept })}
                </span>
                <button
                  type="button"
                  class="chip"
                  aria-pressed={acceptedOnly}
                  onClick={() => pick.setAcceptedOnly(!acceptedOnly)}
                >
                  {t('acceptedOnly')}
                </button>
              </div>
            )}
          {list.error ? (
            <Empty
              icon={CircleX}
              tone="error"
              title={t('error')}
              text={list.error}
              action={
                <button type="button" class="btn" onClick={refresh}>
                  <RefreshCw size={15} />
                  {t('tryAgain')}
                </button>
              }
            />
          ) : list.loading && itemCount === 0 ? (
            <LoadingSkeleton layout={prefs.layout} />
          ) : empty ? (
            query ? (
              <Empty
                icon={SearchX}
                title={t('noResults', { q: query })}
                text={t('noResultsHint')}
                action={
                  <button type="button" class="btn" onClick={() => setSearchInput('')}>
                    {t('clearSearch')}
                  </button>
                }
              />
            ) : (
              <Empty
                icon={canUpload ? CloudUpload : FolderOpen}
                title={t('emptyFolder')}
                text={canUpload ? t('emptyFolderHint') : t('emptyFolderReadonly')}
                action={
                  canUpload ? (
                    <button type="button" class="btn primary" onClick={() => fileInput.current?.click()}>
                      <CloudUpload size={16} />
                      {t('upload')}
                    </button>
                  ) : undefined
                }
              />
            )
          ) : prefs.layout === 'grid' ? (
            <>
              {list.folders.length > 0 && (
                <section class="section">
                  <div class="section-head">
                    {virtualRoot ? t('virtualRoot') : t('foldersHeading')}{' '}
                    <span class="count num">{i18n.number(list.folders.length)}</span>
                  </div>
                  <div class="folder-grid">{list.folders.map(renderFolder)}</div>
                </section>
              )}
              {visibleFiles.length > 0 && (
                <section class="section">
                  <div class="section-head">
                    {t('filesHeading')}{' '}
                    <span class="count num">
                      {i18n.number(visibleFiles.length)}
                      {list.cursor ? '+' : ''}
                    </span>
                  </div>
                  <div class="file-grid">{visibleFiles.map(renderCard)}</div>
                </section>
              )}
            </>
          ) : (
            <table class="table">
              <thead>
                <tr>
                  <th class="col-check">
                    {(pick
                      ? pick.multiple && eligibleCount > 0
                      : (canMutate || canDelete) && !virtualRoot) && (
                      <Checkbox
                        checked={allSelected}
                        mixed={partiallySelected}
                        label={t('selectAll')}
                        onChange={selectAll}
                      />
                    )}
                  </th>
                  <th>{sortHeader('name', t('name'))}</th>
                  <th class="col-size">{sortHeader('size', t('size'))}</th>
                  <th class="col-date">{sortHeader('date', t('modified'))}</th>
                  <th class="col-type">{t('type')}</th>
                  <th class="col-actions">
                    <span class="sr">{t('more')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>{orderKeys.map(renderRow)}</tbody>
            </table>
          )}
          {list.cursor && !list.error && (
            <div class="load-more" ref={sentinel}>
              <button
                type="button"
                class="btn"
                onClick={loadMore}
                disabled={list.loading || list.more === 'loading'}
              >
                {list.more === 'loading' && <Spinner size={15} />}
                {list.more === 'failed' ? t('retry') : t('loadMore')}
              </button>
            </div>
          )}
        </div>
        {dragDepth > 0 && (
          <div class="drop-zone">
            <div class="drop-card">
              <div class="empty-art">
                <CloudUpload size={28} />
              </div>
              <span>{t('dropToUpload')}</span>
              <Ltr class="mono">{`${location.bucket}/${prefix}`}</Ltr>
            </div>
          </div>
        )}
      </div>
      {inspector}
    </div>
  )
}

function LoadingSkeleton({ layout }: { layout: Layout }) {
  if (layout === 'list') {
    return (
      <div class="stack" style={{ gap: '8px' }}>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} class="skeleton" style={{ height: '52px', borderRadius: 'var(--c-radius)' }} />
        ))}
      </div>
    )
  }
  return (
    <div class="file-grid" aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i} class="skeleton" style={{ aspectRatio: '4 / 4.1' }} />
      ))}
    </div>
  )
}
