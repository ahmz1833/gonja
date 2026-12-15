import { PdfPreview } from './pdf.js'
import { Fragment } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import {
  Ban,
  Check,
  Copy,
  Download,
  ExternalLink,
  Folder,
  FolderInput,
  FolderOpen,
  Globe,
  Hourglass,
  Link,
  Pencil,
  Plus,
  Share2,
  Trash,
  X,
} from 'lucide-preact'
import type { Asset, Details, Fields, Share } from '@gonja/core/contracts'
import { useApp } from './context.js'
import type { Actions } from './actions.js'
import {
  ConfirmDialog,
  Empty,
  Field,
  IconButton,
  KindIcon,
  Ltr,
  Name,
  Notice,
  Spinner,
  Switch,
} from './ui.js'
import { basename, errorInfo, isTextual, kindOf, mimeOf } from './util.js'

type Tab = 'overview' | 'metadata' | 'links'

export function FolderInspector({
  folderKey,
  actions,
  onOpen,
  onClose,
}: {
  folderKey: string
  actions: Actions
  onOpen: () => void
  onClose: () => void
}) {
  const { t, can, location } = useApp()
  return (
    <aside class="inspector" aria-label={t('details')}>
      <div class="inspector-head">
        <div class="folder-icon" style={{ width: '34px', height: '34px' }}>
          <Folder size={18} aria-hidden="true" />
        </div>
        <div class="inspector-title">
          <Name>{basename(folderKey)}</Name>
        </div>
        <IconButton icon={X} label={t('close')} onClick={onClose} />
      </div>
      <div class="inspector-body">
        <div class="quick-actions">
          <button type="button" class="btn primary sm" onClick={onOpen}>
            <FolderOpen size={15} />
            {t('openFolder')}
          </button>
          {can('object:mutate') && (
            <button type="button" class="btn sm" onClick={() => actions.rename(folderKey)}>
              <Pencil size={15} />
              {t('rename')}
            </button>
          )}
          {can('object:mutate') && (
            <button type="button" class="btn sm" onClick={() => actions.move([folderKey])}>
              <FolderInput size={15} />
              {t('move')}
            </button>
          )}
          {can('object:delete') && (
            <button
              type="button"
              class="btn ghost sm danger-text"
              onClick={() => actions.remove([folderKey])}
            >
              <Trash size={15} />
              {t('delete')}
            </button>
          )}
        </div>
        <div class="tab-panel">
          <dl class="props">
            <dt>{t('type')}</dt>
            <dd>{t('folderInfo')}</dd>
            <dt>{t('bucket')}</dt>
            <dd>
              <Ltr class="mono">{location.bucket}</Ltr>
            </dd>
            <dt>{t('key')}</dt>
            <dd>
              <Ltr class="mono">{folderKey}</Ltr>
            </dd>
          </dl>
          <Notice>{t('folderInfoHint')}</Notice>
        </div>
      </div>
    </aside>
  )
}

export function Inspector({
  asset,
  actions,
  onClose,
  onChanged,
  onUse,
}: {
  asset: Asset
  actions: Actions
  onClose: () => void
  onChanged: (asset: Asset) => void
  onUse?: (asset: Asset) => void
}) {
  const { t, i18n, client, location, can } = useApp()
  const [tab, setTab] = useState<Tab>('overview')
  const [details, setDetails] = useState<Details | null>(null)
  const [error, setError] = useState<string | null>(null)
  const target = { ...location, key: asset.key }
  const linkable = actions.publicAvailable(asset) || can('link:presign') || can('link:share')

  useEffect(() => {
    let alive = true
    setDetails(null)
    setError(null)
    client.request('stat', target).then(
      (value) => {
        if (alive) setDetails(value)
      },
      (e) => {
        if (alive) setError(errorInfo(e).message)
      },
    )
    return () => {
      alive = false
    }
  }, [asset.key, asset.etag, location.profileId, location.bucket])
  useEffect(() => {
    if (tab === 'links' && !linkable) setTab('overview')
  }, [linkable])

  const info = details ?? asset
  return (
    <aside class="inspector" aria-label={t('details')}>
      <div class="inspector-head">
        <div class={`mini tone-${kindOf(asset)}`}>
          <KindIcon asset={asset} size={17} />
        </div>
        <div class="inspector-title">
          <Name>{basename(asset.key)}</Name>
        </div>
        <IconButton icon={X} label={t('close')} onClick={onClose} />
      </div>
      <div class="inspector-body">
        <Preview asset={info} />
        <div class="quick-actions">
          {onUse && (
            <button type="button" class="btn primary sm" onClick={() => onUse(asset)}>
              <Check size={15} />
              {t('useFile')}
            </button>
          )}
          {can('object:read') && (
            <button
              type="button"
              class={`btn sm ${onUse ? '' : 'primary'}`}
              onClick={() => actions.download(asset)}
            >
              <Download size={15} />
              {t('download')}
            </button>
          )}
          {actions.canCopyLink(asset) && (
            <button type="button" class="btn sm" onClick={() => actions.copyLink(asset)}>
              <Link size={15} />
              {t('copyLink')}
            </button>
          )}
          {can('object:mutate') && (
            <IconButton
              icon={Pencil}
              label={t('rename')}
              small
              onClick={() => actions.rename(asset.key)}
            />
          )}
          {can('object:mutate') && (
            <IconButton
              icon={FolderInput}
              label={t('move')}
              small
              onClick={() => actions.move([asset.key])}
            />
          )}
          {can('object:delete') && (
            <IconButton
              icon={Trash}
              label={t('delete')}
              small
              danger
              onClick={() => actions.remove([asset.key])}
            />
          )}
        </div>
        <div class="tabs" role="tablist">
          <button
            type="button"
            role="tab"
            class="tab"
            aria-selected={tab === 'overview'}
            onClick={() => setTab('overview')}
          >
            {t('overview')}
          </button>
          <button
            type="button"
            role="tab"
            class="tab"
            aria-selected={tab === 'metadata'}
            onClick={() => setTab('metadata')}
          >
            {t('metadata')}
          </button>
          {linkable && (
            <button
              type="button"
              role="tab"
              class="tab"
              aria-selected={tab === 'links'}
              onClick={() => setTab('links')}
            >
              {t('sharing')}
            </button>
          )}
        </div>
        {error && (
          <div style={{ marginTop: '14px' }}>
            <Notice tone="danger">{error}</Notice>
          </div>
        )}
        {tab === 'overview' && (
          <div class="tab-panel" role="tabpanel">
            <dl class="props">
              <dt>{t('size')}</dt>
              <dd class="num">
                {i18n.bytes(info.size)}{' '}
                {info.size >= 1024 && (
                  <span class="faint">
                    · {i18n.number(info.size)} {t('bytes')}
                  </span>
                )}
              </dd>
              <dt>{t('type')}</dt>
              <dd>
                <Ltr class="mono">{info.contentType || mimeOf(info) || '—'}</Ltr>
              </dd>
              <dt>{t('modified')}</dt>
              <dd class="num" title={info.lastModified}>
                {i18n.dateTime(info.lastModified)}
              </dd>
              <dt>{t('bucket')}</dt>
              <dd>
                <Ltr class="mono">{location.bucket}</Ltr>
              </dd>
              <dt>{t('key')}</dt>
              <dd class="with-copy">
                <Ltr class="mono">{info.key}</Ltr>
                <CopyButton text={info.key} />
              </dd>
              <dt>{t('etag')}</dt>
              <dd>
                <Ltr class="mono faint">{info.etag.replace(/"/g, '')}</Ltr>
              </dd>
              {details?.cacheControl && (
                <>
                  <dt>{t('cacheControl')}</dt>
                  <dd>
                    <Ltr class="mono">{details.cacheControl}</Ltr>
                  </dd>
                </>
              )}
            </dl>
          </div>
        )}
        {tab === 'metadata' && (
          <div class="tab-panel" role="tabpanel">
            {details ? (
              <MetadataEditor
                details={details}
                onSaved={(value) => {
                  setDetails(value)
                  onChanged(value)
                }}
              />
            ) : error ? null : (
              <div class="empty compact">
                <Spinner />
              </div>
            )}
          </div>
        )}
        {tab === 'links' && linkable && (
          <div class="tab-panel" role="tabpanel">
            <LinksPanel asset={asset} actions={actions} />
          </div>
        )}
      </div>
    </aside>
  )
}

function CopyButton({ text }: { text: string }) {
  const { copy, t } = useApp()
  return <IconButton icon={Copy} label={t('copy')} small size={15} onClick={() => void copy(text)} />
}

/* ---------------- Preview ---------------- */

const TEXT_LIMIT = 96 * 1024

function Preview({ asset }: { asset: Asset }) {
  const { previews, location, can, t, i18n } = useApp()
  const kind = kindOf(asset)
  const textual = isTextual(asset)
  const previewable =
    can('object:read') &&
    (kind === 'image' || kind === 'video' || kind === 'audio' || kind === 'pdf' || textual)
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [text, setText] = useState<{ body: string; truncated: boolean } | null>(null)

  useEffect(() => {
    setUrl(null)
    setFailed(false)
    setText(null)
    if (!previewable) return
    let alive = true
    const controller = new AbortController()
    previews
      .get({ ...location, key: asset.key }, asset.etag)
      .then(async (value) => {
        if (!alive) return
        setUrl(value)
        if (!textual) return
        const response = await fetch(value, { signal: controller.signal })
        if (!response.ok || !response.body) throw new Error(String(response.status))
        const reader = response.body.getReader()
        const chunks: Uint8Array[] = []
        let received = 0
        while (received < TEXT_LIMIT) {
          const { done, value: chunk } = await reader.read()
          if (done) break
          chunks.push(chunk)
          received += chunk.byteLength
        }
        const truncated = received >= TEXT_LIMIT && asset.size > TEXT_LIMIT
        if (truncated) void reader.cancel().catch(() => {})
        const merged = new Uint8Array(Math.min(received, TEXT_LIMIT))
        let offset = 0
        for (const chunk of chunks) {
          const slice = chunk.subarray(0, Math.max(0, merged.length - offset))
          merged.set(slice, offset)
          offset += slice.length
        }
        if (alive)
          setText({ body: new TextDecoder('utf-8', { fatal: false }).decode(merged), truncated })
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
      controller.abort()
    }
  }, [asset.key, asset.etag, previewable])

  if (!previewable || failed) {
    return (
      <div class={`preview tone-${kind}`}>
        <div class="type-art" style={{ padding: '28px 0' }}>
          <div class="type-badge">
            <KindIcon asset={asset} size={28} />
          </div>
          <span class="muted" style={{ fontSize: '12.5px' }}>
            {failed ? t('previewFailed') : t('previewUnavailable')}
          </span>
        </div>
      </div>
    )
  }
  if (!url || (textual && !text))
    return (
      <div class="preview">
        <Spinner size={20} />
      </div>
    )
  return (
    <>
      <div class={`preview${kind === 'image' ? ' checker' : ''}`}>
        {kind === 'image' && (
          <img src={url} alt={basename(asset.key)} decoding="async" onError={() => setFailed(true)} />
        )}
        {kind === 'video' && <video src={url} controls preload="metadata" playsInline />}
        {kind === 'audio' && (
          <div class="audio-art">
            <div class="type-badge tone-audio">
              <KindIcon asset={asset} size={28} />
            </div>
            <audio src={url} controls preload="metadata" />
          </div>
        )}
        {kind === 'pdf' && <PdfPreview url={url} title={basename(asset.key)} />}
        {textual && text && <pre dir="auto">{text.body}</pre>}
      </div>
      <div class="preview-note" style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
        <span>{text?.truncated ? t('previewTruncated', { size: i18n.bytes(TEXT_LIMIT) }) : ''}</span>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            color: 'var(--c-accent)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            textDecoration: 'none',
          }}
        >
          <ExternalLink size={13} aria-hidden="true" />
          {t('openInNewTab')}
        </a>
      </div>
    </>
  )
}

/* ---------------- Metadata ---------------- */

interface Row {
  id: number
  key: string
  value: string
}
let rowId = 0
const toRows = (fields: Fields): Row[] =>
  Object.entries(fields).map(([key, value]) => ({ id: ++rowId, key, value }))
const toFields = (rows: Row[]): Fields =>
  Object.fromEntries(rows.filter((row) => row.key.trim()).map((row) => [row.key.trim(), row.value]))
const sameFields = (a: Fields, b: Fields) =>
  JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort())

function MetadataEditor({
  details,
  onSaved,
}: {
  details: Details
  onSaved: (details: Details) => void
}) {
  const { t, can, client, location, toast } = useApp()
  const editable = can('object:mutate')
  const [metadata, setMetadata] = useState(() => toRows(details.metadata))
  const [tags, setTags] = useState(() => toRows(details.tags))
  const [contentType, setContentType] = useState(details.contentType ?? '')
  const [cacheControl, setCacheControl] = useState(details.cacheControl ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reset = () => {
    setMetadata(toRows(details.metadata))
    setTags(toRows(details.tags))
    setContentType(details.contentType ?? '')
    setCacheControl(details.cacheControl ?? '')
    setError(null)
  }
  useEffect(reset, [details])

  const invalidMeta = metadata.some(
    (row) => row.key.trim() && !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(row.key.trim()),
  )
  const dirty =
    !sameFields(toFields(metadata), details.metadata) ||
    !sameFields(toFields(tags), details.tags) ||
    contentType !== (details.contentType ?? '') ||
    cacheControl !== (details.cacheControl ?? '')

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await client.request('edit', {
        ...location,
        key: details.key,
        metadata: sameFields(toFields(metadata), details.metadata) ? undefined : toFields(metadata),
        tags: sameFields(toFields(tags), details.tags) ? undefined : toFields(tags),
        contentType: contentType === (details.contentType ?? '') ? undefined : contentType.trim(),
        cacheControl: cacheControl === (details.cacheControl ?? '') ? undefined : cacheControl.trim(),
      })
      onSaved(result)
      toast(t('saved'), 'success')
    } catch (e) {
      setError(errorInfo(e).message)
    } finally {
      setBusy(false)
    }
  }

  if (!editable) {
    return (
      <>
        <section>
          <div class="group-title">{t('metadata')}</div>
          <StaticFields fields={details.metadata} empty={t('noMetadata')} />
        </section>
        <section>
          <div class="group-title">{t('tags')}</div>
          <StaticFields fields={details.tags} empty={t('noTags')} />
        </section>
      </>
    )
  }
  return (
    <>
      <section>
        <div class="group-title">{t('headers')}</div>
        <div class="stack" style={{ gap: '10px' }}>
          <Field label={t('contentType')}>
            <input
              class="input sm mono"
              dir="ltr"
              value={contentType}
              spellcheck={false}
              onInput={(e) => setContentType(e.currentTarget.value)}
              placeholder="application/octet-stream"
            />
          </Field>
          <Field label={t('cacheControl')}>
            <input
              class="input sm mono"
              dir="ltr"
              value={cacheControl}
              spellcheck={false}
              onInput={(e) => setCacheControl(e.currentTarget.value)}
              placeholder="public, max-age=31536000"
            />
          </Field>
        </div>
      </section>
      <section>
        <div class="group-title">{t('metadata')}</div>
        <KeyValueRows rows={metadata} onChange={setMetadata} addLabel={t('addField')} />
        {invalidMeta && (
          <div class="field-error" style={{ marginTop: '6px' }}>
            {t('invalidFieldKey')}
          </div>
        )}
      </section>
      <section>
        <div class="group-title">{t('tags')}</div>
        <KeyValueRows rows={tags} onChange={setTags} addLabel={t('addTag')} />
      </section>
      {error && <Notice tone="danger">{error}</Notice>}
      {dirty && (
        <div
          class="form-actions"
          style={{ position: 'sticky', bottom: '0', padding: '10px 0', background: 'var(--c-surface)' }}
        >
          <button type="button" class="btn sm" onClick={reset} disabled={busy}>
            {t('discard')}
          </button>
          <button type="button" class="btn primary sm" onClick={save} disabled={busy || invalidMeta}>
            {busy && <Spinner size={14} />}
            {t('saveChanges')}
          </button>
        </div>
      )}
    </>
  )
}

function StaticFields({ fields, empty }: { fields: Fields; empty: string }) {
  const entries = Object.entries(fields)
  if (!entries.length)
    return (
      <div class="muted" style={{ fontSize: '13px' }}>
        {empty}
      </div>
    )
  return (
    <div class="kv-static">
      {entries.map(([key, value]) => (
        <Fragment key={key}>
          <div>
            <Ltr class="mono">{key}</Ltr>
          </div>
          <div>
            <bdi dir="auto">{value}</bdi>
          </div>
        </Fragment>
      ))}
    </div>
  )
}

function KeyValueRows({
  rows,
  onChange,
  addLabel,
}: {
  rows: Row[]
  onChange: (rows: Row[]) => void
  addLabel: string
}) {
  const { t } = useApp()
  const update = (id: number, patch: Partial<Row>) =>
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  return (
    <div class="kv">
      {rows.map((row) => (
        <div key={row.id} class="kv-row">
          <input
            class="input sm mono"
            dir="ltr"
            aria-label={t('fieldKey')}
            placeholder={t('fieldKey')}
            value={row.key}
            spellcheck={false}
            onInput={(e) => update(row.id, { key: e.currentTarget.value })}
          />
          <input
            class="input sm"
            dir="auto"
            aria-label={t('fieldValue')}
            placeholder={t('fieldValue')}
            value={row.value}
            onInput={(e) => update(row.id, { value: e.currentTarget.value })}
          />
          <IconButton
            icon={X}
            small
            size={15}
            label={t('removeField')}
            onClick={() => onChange(rows.filter((entry) => entry.id !== row.id))}
          />
        </div>
      ))}
      <div>
        <button
          type="button"
          class="btn ghost sm"
          onClick={() => onChange([...rows, { id: ++rowId, key: '', value: '' }])}
        >
          <Plus size={15} />
          {addLabel}
        </button>
      </div>
    </div>
  )
}

/* ---------------- Links ---------------- */

const TTL_OPTIONS: { seconds: number; key: 'ttl5m' | 'ttl1h' | 'ttl24h' | 'ttl7d' | 'ttl30d' }[] = [
  { seconds: 300, key: 'ttl5m' },
  { seconds: 3600, key: 'ttl1h' },
  { seconds: 86400, key: 'ttl24h' },
  { seconds: 604800, key: 'ttl7d' },
  { seconds: 2592000, key: 'ttl30d' },
]

export type ShareWithUrl = Share & { url: string }

export function shareStatus(share: Share): 'revoked' | 'expired' | 'exhausted' | 'active' {
  if (share.revokedAt) return 'revoked'
  if (new Date(share.expiresAt).getTime() <= Date.now()) return 'expired'
  if (share.maxDownloads !== null && share.downloadCount >= share.maxDownloads) return 'exhausted'
  return 'active'
}

export function ShareStatusChip({ share }: { share: Share }) {
  const { t } = useApp()
  const status = shareStatus(share)
  const tone = status === 'active' ? 'success' : status === 'revoked' ? 'danger' : 'warning'
  return (
    <span class={`chip ${tone}`}>
      <span class="dot" />
      {t(status)}
    </span>
  )
}

function LinkBox({ url }: { url: string }) {
  const { t, copy } = useApp()
  const input = useRef<HTMLInputElement>(null)
  return (
    <div class="link-box">
      <input
        ref={input}
        class="input sm"
        dir="ltr"
        readOnly
        value={url}
        onFocus={() => input.current?.select()}
        aria-label={t('copyLink')}
      />
      <IconButton icon={Copy} small label={t('copy')} onClick={() => void copy(url)} />
      <a
        class="icon-btn sm"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('openInNewTab')}
        title={t('openInNewTab')}
      >
        <ExternalLink size={16} />
      </a>
    </div>
  )
}

function LinksPanel({ asset, actions }: { asset: Asset; actions: Actions }) {
  const { t, i18n, client, location, can, session, showDialog, toast, copy } = useApp()
  const target = { ...location, key: asset.key }
  const [publicUrl, setPublicUrl] = useState<string | null>(asset.publicUrl ?? null)
  const [signedTtl, setSignedTtl] = useState(Math.min(3600, session.maxPresignTtlSeconds))
  const [signedDownload, setSignedDownload] = useState(false)
  const [signed, setSigned] = useState<{ url: string; expires: number } | null>(null)
  const [shareTtl, setShareTtl] = useState(86400)
  const [shareLimit, setShareLimit] = useState('')
  const [shareDownload, setShareDownload] = useState(false)
  const [shares, setShares] = useState<ShareWithUrl[] | null>(null)
  const [busy, setBusy] = useState<'signed' | 'share' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const validSignedTtl =
    Number.isInteger(signedTtl) && signedTtl > 0 && signedTtl <= session.maxPresignTtlSeconds

  useEffect(() => {
    setSigned(null)
    setError(null)
    if (!asset.publicUrl && actions.publicAvailable(asset)) {
      client.request('publicUrl', target).then(
        (value) => setPublicUrl(value.url),
        () => setPublicUrl(null),
      )
    } else setPublicUrl(asset.publicUrl ?? null)
    if (can('link:share')) loadShares()
  }, [asset.key])

  function loadShares() {
    client.request('shares', { ...location, prefix: asset.key, limit: 50 }).then(
      (list) => setShares(list.filter((share) => share.key === asset.key)),
      () => setShares([]),
    )
  }

  const sign = async () => {
    setBusy('signed')
    setError(null)
    try {
      const { url } = await client.request('signGet', {
        ...target,
        ttlSeconds: signedTtl,
        forceDownload: signedDownload || undefined,
        filename: signedDownload ? basename(asset.key) : undefined,
      })
      setSigned({ url, expires: Date.now() + signedTtl * 1000 })
    } catch (e) {
      setError(errorInfo(e).message)
    } finally {
      setBusy(null)
    }
  }
  const share = async () => {
    setBusy('share')
    setError(null)
    try {
      const limit = Number.parseInt(shareLimit, 10)
      const created = await client.request('createShare', {
        ...target,
        ttlSeconds: shareTtl,
        maxDownloads: limit > 0 ? limit : undefined,
        forceDownload: shareDownload || undefined,
      })
      setShares((previous) => [created, ...(previous ?? [])])
      await copy(created.url)
    } catch (e) {
      setError(errorInfo(e).message)
    } finally {
      setBusy(null)
    }
  }
  const revoke = (token: string) =>
    showDialog((close) => (
      <ConfirmDialog
        title={t('revokeTitle')}
        body={t('revokeBody')}
        icon={Ban}
        confirmLabel={t('revoke')}
        onClose={close}
        onConfirm={async () => {
          await client.request('revokeShare', { token })
          toast(t('shareRevoked'), 'success')
          loadShares()
        }}
      />
    ))

  return (
    <>
      {error && <Notice tone="danger">{error}</Notice>}
      {publicUrl && (
        <section class="panel-card">
          <div class="group-title">
            <Globe size={16} class="muted" />
            {t('publicLink')}
          </div>
          <p class="group-hint">{t('publicLinkHint')}</p>
          <LinkBox url={publicUrl} />
        </section>
      )}
      {can('link:presign') && (
        <section class="panel-card">
          <div class="group-title">
            <Hourglass size={16} class="muted" />
            {t('signedLink')}
          </div>
          <p class="group-hint">{t('signedLinkHint')}</p>
          <div class="stack" style={{ gap: '10px' }}>
            <div class="row">
              <Field label={t('ttlSeconds')}>
                <input
                  class="input sm num"
                  type="number"
                  min={1}
                  max={session.maxPresignTtlSeconds}
                  step={1}
                  value={signedTtl || ''}
                  onInput={(e) => setSignedTtl(Number(e.currentTarget.value))}
                  aria-invalid={!validSignedTtl}
                />
              </Field>
              <button
                type="button"
                class="btn sm fixed"
                onClick={sign}
                disabled={busy === 'signed' || !validSignedTtl}
              >
                {busy === 'signed' ? <Spinner size={14} /> : <Link size={15} />}
                {t('generate')}
              </button>
            </div>
            <Switch checked={signedDownload} onChange={setSignedDownload} label={t('forceDownload')} />
            {signed && (
              <>
                <LinkBox url={signed.url} />
                <span class="field-hint">{t('expiresAt', { date: i18n.dateTime(signed.expires) })}</span>
              </>
            )}
          </div>
        </section>
      )}
      {can('link:share') && (
        <section class="panel-card">
          <div class="group-title">
            <Share2 size={16} class="muted" />
            {t('shareLink')}
          </div>
          <p class="group-hint">{t('shareLinkHint')}</p>
          <div class="stack" style={{ gap: '10px' }}>
            <div class="row">
              <Field label={t('expiresIn')}>
                <select
                  class="select sm"
                  value={shareTtl}
                  onChange={(e) => setShareTtl(Number(e.currentTarget.value))}
                >
                  {TTL_OPTIONS.map((option) => (
                    <option key={option.seconds} value={option.seconds}>
                      {t(option.key)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('maxDownloads')}>
                <input
                  class="input sm num"
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  placeholder={t('unlimited')}
                  value={shareLimit}
                  onInput={(e) => setShareLimit(e.currentTarget.value)}
                />
              </Field>
            </div>
            <Switch checked={shareDownload} onChange={setShareDownload} label={t('forceDownload')} />
            <button
              type="button"
              class="btn primary sm"
              onClick={share}
              disabled={busy === 'share' || (!!shareLimit && !/^[1-9][0-9]*$/.test(shareLimit))}
            >
              {busy === 'share' ? <Spinner size={14} /> : <Share2 size={15} />}
              {t('createShare')}
            </button>
          </div>
          <div style={{ marginTop: '16px' }}>
            <div class="group-title" style={{ fontSize: '12.5px' }}>
              {t('linkShares')}
            </div>
            {shares === null ? (
              <Spinner />
            ) : shares.length === 0 ? (
              <div class="muted" style={{ fontSize: '13px' }}>
                {t('noShares')}
              </div>
            ) : (
              <div class="share-list">
                {shares.map((item) => (
                  <div key={item.token} class="share-item">
                    <div class="meta">
                      <div
                        style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}
                      >
                        <ShareStatusChip share={item} />
                        <span class="muted num">
                          {item.maxDownloads !== null
                            ? t('downloadsOf', { count: item.downloadCount, max: item.maxDownloads })
                            : t('downloadsCount', { count: item.downloadCount })}
                        </span>
                      </div>
                      <span class="faint num">
                        {t(new Date(item.expiresAt).getTime() > Date.now() ? 'expiresAt' : 'expiredAt', {
                          date: i18n.relative(item.expiresAt),
                        })}
                      </span>
                    </div>
                    {shareStatus(item) === 'active' && (
                      <>
                        <IconButton
                          icon={Copy}
                          small
                          size={15}
                          label={t('copy')}
                          onClick={() => void copy(item.url)}
                        />
                        <IconButton
                          icon={Ban}
                          small
                          size={15}
                          danger
                          label={t('revoke')}
                          onClick={() => revoke(item.token)}
                        />
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
      {!publicUrl && !can('link:presign') && !can('link:share') && (
        <Empty icon={Link} title={t('noLinkPermission')} compact />
      )}
    </>
  )
}
