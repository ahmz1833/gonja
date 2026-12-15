import { useEffect, useMemo, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import {
  Activity,
  Ban,
  BrushCleaning,
  CircleCheck,
  CircleX,
  Copy,
  Globe,
  Lock,
  FolderOpen,
  RefreshCw,
  Share2,
  ShieldCheck,
  FileBraces,
  Trash,
} from 'lucide-preact'
import type {
  AuditEvent,
  HistoryCursor,
  Policy,
  PolicyChange,
  PolicyPreview,
  PendingUpload,
} from '@gonja/core/contracts'
import { useApp, type IconType } from './context.js'
import { ShareStatusChip, shareStatus, type ShareWithUrl } from './inspector.js'
import { Checkbox, ConfirmDialog, Empty, Field, IconButton, Ltr, Notice, Spinner } from './ui.js'
import { errorInfo, policyRisk } from './util.js'

function PageHead({
  title,
  description,
  actions,
}: {
  title: string
  description: string
  actions?: ComponentChildren
}) {
  return (
    <div class="page-head">
      <div class="titles">
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {actions && <div class="actions">{actions}</div>}
    </div>
  )
}

function useLoader<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    load().then(
      (value) => {
        if (alive) {
          setData(value)
          setLoading(false)
        }
      },
      (e) => {
        if (alive) {
          setError(errorInfo(e).message)
          setLoading(false)
        }
      },
    )
    return () => {
      alive = false
    }
  }, [...deps, nonce])
  return { data, error, loading, reload: () => setNonce((n) => n + 1), setData }
}

function RefreshButton({ onClick, loading }: { onClick: () => void; loading: boolean }) {
  const { t } = useApp()
  return (
    <button type="button" class="btn sm" onClick={onClick} disabled={loading}>
      {loading ? <Spinner size={14} /> : <RefreshCw size={15} />}
      <span class="btn-label">{t('refresh')}</span>
    </button>
  )
}

function Loading() {
  return (
    <div class="stack" style={{ gap: '8px' }}>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} class="skeleton" style={{ height: '48px', borderRadius: 'var(--c-radius)' }} />
      ))}
    </div>
  )
}

function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  const { t } = useApp()
  return (
    <Empty
      icon={CircleX}
      tone="error"
      title={t('error')}
      text={message}
      action={
        <button type="button" class="btn" onClick={retry}>
          <RefreshCw size={15} />
          {t('tryAgain')}
        </button>
      }
    />
  )
}

function useHistory<T extends AuditEvent | ShareWithUrl>(
  load: (limit: number, before?: HistoryCursor) => Promise<T[]>,
) {
  const { t } = useApp()
  const [data, setData] = useState<T[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(false)
  const [page, setPage] = useState<{ before?: HistoryCursor }>({})
  const size = 50
  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    load(size + 1, page.before).then(
      (rows) => {
        if (!active) return
        const items = rows.slice(0, size)
        setMore(rows.length > size)
        setData((prev) => (page.before ? [...(prev ?? []), ...items] : items))
        setLoading(false)
      },
      (error) => {
        if (!active) return
        setError(errorInfo(error).message)
        setLoading(false)
      },
    )
    return () => {
      active = false
    }
  }, [page])
  const last = data?.at(-1)
  const loadMore = last && more && !error && (
    <div class="load-more">
      <button
        type="button"
        class="btn"
        disabled={loading}
        onClick={() =>
          setPage({
            before:
              'token' in last ? { at: last.createdAt, id: last.token } : { at: last.at, id: last.id },
          })
        }
      >
        {loading && <Spinner size={14} />}
        {t('loadMore')}
      </button>
    </div>
  )
  return { data, error, loading, loadMore, reload: () => setPage({}) }
}

/* ---------------- Shares ---------------- */

export function SharesView({ prefix }: { prefix: string }) {
  const { t, i18n, client, location, showDialog, toast, copy, can } = useApp()
  const { data, error, loading, reload, loadMore } = useHistory((limit, before) =>
    client.request('shares', { ...location, prefix, limit, before }),
  )
  const [activeOnly, setActiveOnly] = useState(true)
  const list = (data ?? []).filter((share) => !activeOnly || shareStatus(share) === 'active')
  const revoke = (share: ShareWithUrl) =>
    showDialog((close) => (
      <ConfirmDialog
        title={t('revokeTitle')}
        body={t('revokeBody')}
        icon={Ban}
        confirmLabel={t('revoke')}
        onClose={close}
        onConfirm={async () => {
          await client.request('revokeShare', { token: share.token })
          toast(t('shareRevoked'), 'success')
          reload()
        }}
      />
    ))
  return (
    <>
      <PageHead
        title={t('sharesTitle')}
        description={t('sharesDescription')}
        actions={<RefreshButton onClick={reload} loading={loading} />}
      />
      <div class="filters">
        <button
          type="button"
          class="chip"
          aria-pressed={activeOnly}
          onClick={() => setActiveOnly(!activeOnly)}
        >
          {t('activeOnly')}
        </button>
        {data && (
          <span class="muted num" style={{ fontSize: '12.5px' }}>
            {t('items', { count: list.length })}
          </span>
        )}
      </div>
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : !data ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty icon={Share2} title={t('noShares')} />
      ) : (
        <table class="table data-table">
          <thead>
            <tr>
              <th>{t('object')}</th>
              <th>{t('status')}</th>
              <th class="hide-sm">{t('downloads')}</th>
              <th class="hide-sm">{t('expires')}</th>
              <th class="hide-sm">{t('createdBy')}</th>
              <th class="col-actions" />
            </tr>
          </thead>
          <tbody>
            {list.map((share) => (
              <tr key={share.token}>
                <td class="wrap">
                  <Ltr class="mono" title={share.key}>
                    {share.key.slice(prefix.length) || share.key}
                  </Ltr>
                  <div class="cell-sub num">
                    {t('created')} {i18n.relative(share.createdAt)}
                  </div>
                </td>
                <td>
                  <ShareStatusChip share={share} />
                </td>
                <td class="hide-sm num">
                  {share.maxDownloads !== null
                    ? t('downloadsOf', { count: share.downloadCount, max: share.maxDownloads })
                    : t('downloadsCount', { count: share.downloadCount })}
                </td>
                <td class="hide-sm num muted" title={i18n.dateTime(share.expiresAt)}>
                  {i18n.relative(share.expiresAt)}
                </td>
                <td class="hide-sm muted">
                  <Ltr>{share.createdBy}</Ltr>
                </td>
                <td class="col-actions">
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '2px' }}>
                    {shareStatus(share) === 'active' && (
                      <IconButton
                        icon={Copy}
                        small
                        size={15}
                        label={t('copy')}
                        onClick={() => void copy(share.url)}
                      />
                    )}
                    {shareStatus(share) === 'active' && can('link:share') && (
                      <IconButton
                        icon={Ban}
                        small
                        size={15}
                        danger
                        label={t('revoke')}
                        onClick={() => revoke(share)}
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {loadMore}
    </>
  )
}

/* ---------------- Audit ---------------- */

export function AuditView({ prefix }: { prefix: string }) {
  const { t, i18n, client, location } = useApp()
  const { data, error, loading, reload, loadMore } = useHistory((limit, before) =>
    client.request('audit', { ...location, prefix, limit, before }),
  )
  const [query, setQuery] = useState('')
  const list = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const all = [...(data ?? [])].sort((a, b) => b.at.localeCompare(a.at))
    return needle
      ? all.filter((event: AuditEvent) =>
          `${event.action} ${event.actorId} ${event.key ?? ''}`.toLowerCase().includes(needle),
        )
      : all
  }, [data, query])
  return (
    <>
      <PageHead
        title={t('auditTitle')}
        description={t('auditDescription')}
        actions={<RefreshButton onClick={reload} loading={loading} />}
      />
      <div class="filters">
        <input
          class="input sm"
          type="search"
          dir="auto"
          placeholder={t('filter')}
          aria-label={t('filter')}
          value={query}
          onInput={(e) => setQuery(e.currentTarget.value)}
        />
      </div>
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : !data ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty icon={Activity} title={t('noActivity')} />
      ) : (
        <table class="table data-table">
          <thead>
            <tr>
              <th>{t('time')}</th>
              <th>{t('action')}</th>
              <th>{t('target')}</th>
              <th class="hide-sm">{t('actor')}</th>
              <th>{t('result')}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((event) => (
              <tr key={event.id}>
                <td class="num muted" title={i18n.dateTime(event.at)} style={{ whiteSpace: 'nowrap' }}>
                  {i18n.relative(event.at)}
                </td>
                <td>
                  <span class="chip outline">
                    <Ltr class="mono">{event.action}</Ltr>
                  </span>
                </td>
                <td class="wrap">
                  {event.key ? <Ltr class="mono">{event.key}</Ltr> : <span class="faint">—</span>}
                  <div class="cell-sub">
                    <Ltr>{event.actorId}</Ltr>
                  </div>
                </td>
                <td class="hide-sm">
                  <Ltr>{event.actorId}</Ltr>
                </td>
                <td>
                  {event.success ? (
                    <span class="chip success">
                      <CircleCheck size={13} />
                      {t('success')}
                    </span>
                  ) : (
                    <span
                      class="chip danger"
                      title={event.detail ? JSON.stringify(event.detail) : undefined}
                    >
                      <CircleX size={13} />
                      {t('failure')}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {loadMore}
    </>
  )
}

/* ---------------- Policy ---------------- */

type Preset = PolicyChange['preset']
const PRESETS: {
  id: Preset
  icon: IconType
  title: 'presetPrivate' | 'presetPublic' | 'presetPrefix' | 'presetCustom'
  hint: 'presetPrivateHint' | 'presetPublicHint' | 'presetPrefixHint' | 'presetCustomHint'
}[] = [
  { id: 'private', icon: Lock, title: 'presetPrivate', hint: 'presetPrivateHint' },
  { id: 'public', icon: Globe, title: 'presetPublic', hint: 'presetPublicHint' },
  { id: 'prefix', icon: FolderOpen, title: 'presetPrefix', hint: 'presetPrefixHint' },
  { id: 'custom', icon: FileBraces, title: 'presetCustom', hint: 'presetCustomHint' },
]

const pretty = (policy: Policy) => (policy ? JSON.stringify(policy, null, 2) : '')

export function PolicyView() {
  const { t, client, location, can, toast } = useApp()
  const { data, error, loading, reload } = useLoader(
    () => client.request('policy', location),
    [location.profileId, location.bucket],
  )
  const writable = can('policy:write')
  const [preset, setPreset] = useState<Preset>('private')
  const [prefix, setPrefix] = useState('public/')
  const [json, setJson] = useState('')
  const [preview, setPreview] = useState<PolicyPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  useEffect(() => {
    setJson(pretty(data?.policy ?? null) || '{\n  "Version": "2012-10-17",\n  "Statement": []\n}')
    setPreview(null)
  }, [data])

  let jsonError: string | null = null
  let customPolicy: Policy = null
  if (preset === 'custom') {
    try {
      customPolicy = json.trim() ? JSON.parse(json) : null
      if (customPolicy !== null && (typeof customPolicy !== 'object' || Array.isArray(customPolicy)))
        throw new Error()
    } catch {
      jsonError = t('invalidJson')
    }
  }
  const prefixError =
    preset === 'prefix' && !(prefix.endsWith('/') && prefix.length > 1) ? t('prefixInvalid') : null
  const change = (): PolicyChange =>
    preset === 'custom'
      ? { preset, policy: customPolicy }
      : preset === 'prefix'
        ? { preset, prefix }
        : { preset }

  const review = async () => {
    setBusy(true)
    setFormError(null)
    try {
      setPreview(await client.request('previewPolicy', { ...location, change: change() }))
    } catch (e) {
      setFormError(errorInfo(e).message)
    } finally {
      setBusy(false)
    }
  }
  const apply = async () => {
    if (!preview) return
    setBusy(true)
    setFormError(null)
    try {
      await client.request('applyPolicy', { ...location, change: change(), revision: preview.revision })
      toast(t('policyApplied'), 'success')
      setPreview(null)
      reload()
    } catch (e) {
      setFormError(errorInfo(e).message)
    } finally {
      setBusy(false)
    }
  }
  const risk = preview ? policyRisk(preview.after) : null
  const unchanged = preview ? JSON.stringify(preview.before) === JSON.stringify(preview.after) : false

  return (
    <>
      <PageHead
        title={t('policyTitle')}
        description={t('policyDescription')}
        actions={<RefreshButton onClick={reload} loading={loading} />}
      />
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : !data ? (
        <Loading />
      ) : (
        <div class="stack">
          <section class="card-pad">
            <div class="group-title">
              <ShieldCheck size={16} class="muted" />
              {t('currentPolicy')}
              {data.policy ? (
                <span
                  class={`chip ${policyRisk(data.policy).publicWrite ? 'danger' : policyRisk(data.policy).publicRead ? 'warning' : 'success'}`}
                >
                  {policyRisk(data.policy).publicRead ? <Globe size={12} /> : <Lock size={12} />}
                  {policyRisk(data.policy).publicRead ? t('presetPublic') : t('presetPrivate')}
                </span>
              ) : (
                <span class="chip success">
                  <Lock size={12} />
                  {t('presetPrivate')}
                </span>
              )}
            </div>
            {data.policy ? (
              <pre class="code-block">{pretty(data.policy)}</pre>
            ) : (
              <Notice>{t('noPolicy')}</Notice>
            )}
          </section>
          {!writable ? (
            <Notice>{t('policyReadonly')}</Notice>
          ) : !preview ? (
            <section class="card-pad stack">
              <div class="group-title" style={{ margin: 0 }}>
                {t('changePolicy')}
              </div>
              <div class="preset-grid" role="radiogroup" aria-label={t('changePolicy')}>
                {PRESETS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    class="preset"
                    aria-checked={preset === item.id}
                    onClick={() => setPreset(item.id)}
                  >
                    <span class="p-title">
                      <item.icon size={16} />
                      {t(item.title)}
                    </span>
                    <span class="p-hint">{t(item.hint)}</span>
                  </button>
                ))}
              </div>
              {preset === 'prefix' && (
                <Field label={t('prefix')} error={prefixError}>
                  <input
                    class="input mono"
                    dir="ltr"
                    value={prefix}
                    spellcheck={false}
                    onInput={(e) => setPrefix(e.currentTarget.value)}
                    aria-invalid={!!prefixError}
                  />
                </Field>
              )}
              {preset === 'custom' && (
                <Field label={t('policyJson')} error={jsonError}>
                  <textarea
                    class="textarea"
                    dir="ltr"
                    spellcheck={false}
                    value={json}
                    onInput={(e) => setJson(e.currentTarget.value)}
                    aria-invalid={!!jsonError}
                  />
                </Field>
              )}
              {formError && <Notice tone="danger">{formError}</Notice>}
              <div class="form-actions">
                <button
                  type="button"
                  class="btn primary"
                  onClick={review}
                  disabled={busy || !!jsonError || !!prefixError}
                >
                  {busy && <Spinner size={15} />}
                  {t('reviewChanges')}
                </button>
              </div>
            </section>
          ) : (
            <section class="card-pad stack">
              <div class="group-title" style={{ margin: 0 }}>
                {t('changes')}
              </div>
              {unchanged ? <Notice>{t('noChanges')}</Notice> : <DiffView diff={preview.diff} />}
              {risk?.publicWrite && <Notice tone="danger">{t('publicWriteWarning')}</Notice>}
              {!risk?.publicWrite && risk?.publicRead && (
                <Notice tone="warning">{t('publicReadWarning')}</Notice>
              )}
              {formError && <Notice tone="danger">{formError}</Notice>}
              <div class="form-actions">
                <button type="button" class="btn" onClick={() => setPreview(null)} disabled={busy}>
                  {t('back')}
                </button>
                <button
                  type="button"
                  class={`btn ${risk?.publicWrite ? 'danger' : 'primary'}`}
                  onClick={apply}
                  disabled={busy || unchanged}
                >
                  {busy && <Spinner size={15} />}
                  {t('applyPolicy')}
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </>
  )
}

function DiffView({ diff }: { diff: string }) {
  const lines = diff.replace(/\n$/, '').split('\n')
  return (
    <div class="diff" role="region" aria-label="diff">
      {lines.map((line, index) => {
        const kind =
          line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@')
            ? 'hunk'
            : line.startsWith('+')
              ? 'add'
              : line.startsWith('-')
                ? 'del'
                : ''
        return (
          <div key={index} class={kind}>
            {line || ' '}
          </div>
        )
      })}
    </div>
  )
}

/* ---------------- Cleanup ---------------- */

const AGES: { seconds: number; key: 'anyAge' | 'ago1h' | 'ago24h' | 'ago7d' }[] = [
  { seconds: 0, key: 'anyAge' },
  { seconds: 3600, key: 'ago1h' },
  { seconds: 86400, key: 'ago24h' },
  { seconds: 604800, key: 'ago7d' },
]

export function CleanupView({ prefix }: { prefix: string }) {
  const { t, i18n, client, location, showDialog, toast } = useApp()
  const [age, setAge] = useState(86400)
  const { data, error, loading, reload } = useLoader(
    () => client.request('pending', { ...location, prefix, olderThanSeconds: age || undefined }),
    [location.profileId, location.bucket, prefix, age],
  )
  const [selected, setSelected] = useState<Set<string>>(new Set())
  useEffect(() => setSelected(new Set()), [data])
  const list = data ?? []
  const all = list.length > 0 && selected.size === list.length

  const abort = (uploads: PendingUpload[]) =>
    showDialog((close) => (
      <ConfirmDialog
        title={t('abortTitle', { count: uploads.length })}
        body={t('abortBody')}
        icon={Trash}
        confirmLabel={t('abort')}
        onClose={close}
        onConfirm={async () => {
          let done = 0
          const failures: string[] = []
          for (const upload of uploads) {
            try {
              await client.request('abortMultipart', {
                profileId: upload.profileId,
                bucket: upload.bucket,
                key: upload.key,
                uploadId: upload.uploadId,
              })
              done++
            } catch (e) {
              failures.push(errorInfo(e).message)
            }
          }
          if (done) toast(t('aborted', { count: done }), 'success')
          reload()
          if (failures.length) throw new Error(failures[0])
        }}
      />
    ))

  return (
    <>
      <PageHead
        title={t('cleanupTitle')}
        description={t('cleanupDescription')}
        actions={
          <>
            {selected.size > 0 && (
              <button
                type="button"
                class="btn danger sm"
                onClick={() => abort(list.filter((u) => selected.has(u.uploadId)))}
              >
                <Trash size={15} />
                {t('abortSelected')}
              </button>
            )}
            <RefreshButton onClick={reload} loading={loading} />
          </>
        }
      />
      <div class="filters">
        <label class="field" style={{ flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
          <span class="field-label">{t('olderThan')}</span>
          <select class="select sm" value={age} onChange={(e) => setAge(Number(e.currentTarget.value))}>
            {AGES.map((option) => (
              <option key={option.seconds} value={option.seconds}>
                {t(option.key)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : !data ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty icon={BrushCleaning} title={t('noPending')} />
      ) : (
        <table class="table data-table">
          <thead>
            <tr>
              <th class="col-check">
                <Checkbox
                  checked={all}
                  mixed={!all && selected.size > 0}
                  label={t('selectAll')}
                  onChange={() => setSelected(all ? new Set() : new Set(list.map((u) => u.uploadId)))}
                />
              </th>
              <th>{t('key')}</th>
              <th class="hide-sm">{t('initiated')}</th>
              <th class="hide-sm">{t('uploadId')}</th>
              <th class="col-actions" />
            </tr>
          </thead>
          <tbody>
            {list.map((upload) => (
              <tr key={upload.uploadId} class={selected.has(upload.uploadId) ? 'selected' : ''}>
                <td class="col-check">
                  <Checkbox
                    checked={selected.has(upload.uploadId)}
                    label={t('selectItem', { name: upload.key })}
                    onChange={() => {
                      const next = new Set(selected)
                      if (next.has(upload.uploadId)) next.delete(upload.uploadId)
                      else next.add(upload.uploadId)
                      setSelected(next)
                    }}
                  />
                </td>
                <td class="wrap">
                  <Ltr class="mono">{upload.key}</Ltr>
                  <div class="cell-sub num">{i18n.relative(upload.initiated)}</div>
                </td>
                <td class="hide-sm num muted" title={i18n.dateTime(upload.initiated)}>
                  {i18n.relative(upload.initiated)}
                </td>
                <td class="hide-sm">
                  <Ltr class="mono faint" title={upload.uploadId}>
                    {upload.uploadId.length > 18 ? `${upload.uploadId.slice(0, 16)}…` : upload.uploadId}
                  </Ltr>
                </td>
                <td class="col-actions">
                  <IconButton
                    icon={Trash}
                    small
                    size={15}
                    danger
                    label={t('abort')}
                    onClick={() => abort([upload])}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}
