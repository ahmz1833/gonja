import { createHash } from 'node:crypto'
import {
  DeleteBucketPolicyCommand,
  GetBucketPolicyCommand,
  PutBucketPolicyCommand,
} from '@aws-sdk/client-s3'
import {
  GonjaError,
  type Input,
  type Policy,
  type PolicyChange,
  type PolicyPreview,
} from './contracts.js'
import { verified, type Context } from './s3.js'
import { check, folderKey, record } from './validation.js'

function valid(value: unknown): asserts value {
  if (!value) throw new GonjaError('INVALID_POLICY', 'Invalid or unsupported S3 bucket policy.')
}

function strings(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value]
  valid(
    values.length &&
      values.every((v) => typeof v === 'string' && v && v === v.trim() && !/\p{Cc}/u.test(v)),
  )
  return values
}

function publicPrincipal(principal: unknown) {
  if (principal === '*') return true
  valid(record(principal) && Object.keys(principal).length)
  let anonymous = false
  for (const [type, identity] of Object.entries(principal)) {
    for (const name of strings(identity)) {
      if (name === '*' && type === 'AWS') {
        anonymous = true
        continue
      }
      valid(!/[*?$]/.test(name))
      if (type === 'AWS')
        valid(/^(?:\d{12}|arn:aws(?:-[\w-]+)?:iam::\d{12}:(?:root|(?:user|role)\/.+))$/.test(name))
      else if (type === 'Service') valid(/^[\w.-]+\.amazonaws\.com(?:\.cn)?$/i.test(name))
      else if (type === 'CanonicalUser') valid(/^[a-f0-9]{64}$/i.test(name))
      else valid(false)
    }
  }
  return anonymous
}

const readActions = new Set([
  's3:getobject',
  's3:getobjectversion',
  's3:listbucket',
  's3:getbucketlocation',
])
const statementFields = new Set(['Sid', 'Principal', 'Action', 'Resource', 'Effect', 'Condition'])

function custom(bucket: string, policy: Policy): Policy {
  if (policy === null) return null
  // Validate a detached JSON value and write exactly that value. The caller
  // cannot change the statement between validation and an asynchronous write.
  let copy: unknown
  try {
    const json = JSON.stringify(policy)
    valid(json && Buffer.byteLength(json) <= 20 * 1024)
    copy = JSON.parse(json)
  } catch {
    throw new GonjaError('INVALID_POLICY', 'Expected a JSON policy of at most 20 KiB.')
  }
  valid(record(copy) && Object.keys(copy).every((k) => ['Version', 'Id', 'Statement'].includes(k)))
  valid(copy.Version === '2012-10-17' || copy.Version === '2008-10-17')
  valid(copy.Id === undefined || typeof copy.Id === 'string')
  const statements = Array.isArray(copy.Statement) ? copy.Statement : [copy.Statement]
  valid(statements.length)
  for (const item of statements) {
    // Exact field names also reject NotPrincipal / NotAction and variants
    // that could otherwise bypass an anonymous-access check.
    valid(record(item) && Object.keys(item).every((k) => statementFields.has(k)))
    valid(item.Effect === 'Allow' || item.Effect === 'Deny')
    valid(item.Sid === undefined || typeof item.Sid === 'string')
    if (item.Condition !== undefined) {
      valid(record(item.Condition) && Object.keys(item.Condition).length)
      for (const group of Object.values(item.Condition)) {
        valid(record(group) && Object.keys(group).length)
        for (const value of Object.values(group)) {
          const values = Array.isArray(value) ? value : [value]
          valid(values.length && values.every((v) => ['string', 'boolean', 'number'].includes(typeof v)))
        }
      }
    }
    const actions = strings(item.Action)
    valid(actions.every((action) => /^(?:\*|s3:[a-z0-9*?]+)$/i.test(action)))
    const arn = 'arn:aws:s3:::' + bucket
    valid(strings(item.Resource).every((resource) => resource === arn || resource.startsWith(arn + '/')))
    if (
      publicPrincipal(item.Principal) &&
      item.Effect === 'Allow' &&
      actions.some((action) => !readActions.has(action.toLowerCase()))
    ) {
      throw new GonjaError('UNSAFE_POLICY', 'Public grants must use explicit read-only S3 actions.')
    }
  }
  return copy
}

export function proposed(bucket: string, change: PolicyChange): Policy {
  valid(record(change))
  const extra = change.preset === 'custom' ? 'policy' : change.preset === 'prefix' ? 'prefix' : undefined
  valid(Object.keys(change).every((key) => key === 'preset' || key === extra))
  let prefix = ''
  switch (change.preset) {
    case 'private':
      return null
    case 'custom':
      return custom(bucket, change.policy)
    case 'prefix':
      folderKey(change.prefix)
      check(!/[*?]|\$\{/.test(change.prefix), 'Policy prefixes cannot contain wildcards or variables.')
      prefix = change.prefix
      break
    case 'public':
      break
    default:
      throw new GonjaError('INVALID_POLICY', 'Unknown policy preset.')
  }
  return {
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Principal: '*',
        Action: ['s3:GetObject'],
        Resource: ['arn:aws:s3:::' + bucket + '/' + prefix + '*'],
      },
    ],
  }
}

export async function policy(ctx: Context): Promise<{ policy: Policy }> {
  try {
    const output = await ctx.client.send(new GetBucketPolicyCommand({ Bucket: ctx.bucket }))
    verified(output.Policy)
    const value: unknown = JSON.parse(output.Policy)
    verified(record(value))
    return { policy: value }
  } catch (error) {
    if (error instanceof Error && error.name === 'NoSuchBucketPolicy') return { policy: null }
    throw error
  }
}

function display(value: Policy) {
  // Object member order is immaterial. Retain array order and every value.
  return JSON.stringify(
    value,
    (_key, item) =>
      record(item)
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map((k) => [k, item[k]]),
          )
        : item,
    2,
  )
}

export function preview(before: Policy, after: Policy): PolicyPreview {
  const previous = display(before),
    proposed = display(after)
  const revision = createHash('sha256').update(previous).digest('hex')
  let diff = 'No policy changes.'
  if (previous !== proposed) {
    const oldLines = previous.split('\n'),
      newLines = proposed.split('\n')
    let start = 0,
      end = 0
    while (oldLines[start] === newLines[start]) start++
    while (
      end < Math.min(oldLines.length, newLines.length) - start &&
      oldLines.at(-1 - end) === newLines.at(-1 - end)
    )
      end++
    diff = [
      '--- Current policy',
      '+++ Proposed policy',
      ...oldLines.slice(0, start).map((line) => '  ' + line),
      ...oldLines.slice(start, oldLines.length - end).map((line) => '- ' + line),
      ...newLines.slice(start, newLines.length - end).map((line) => '+ ' + line),
      ...oldLines.slice(oldLines.length - end).map((line) => '  ' + line),
    ].join('\n')
  }
  return { before, after, revision, diff }
}

export async function previewPolicy(ctx: Context, { change }: Input<'previewPolicy'>) {
  const after = proposed(ctx.bucket, change)
  return preview((await policy(ctx)).policy, after)
}

// Bucket policy writes have no native If-Match. Serialize this instance's
// read/check/write sequence and re-read the provider for every application.
const updates = new WeakMap<Context, Promise<void>>()
export async function applyPolicy(ctx: Context, { change, revision }: Input<'applyPolicy'>) {
  check(typeof revision === 'string' && revision.length > 0, 'A policy revision is required.')
  const after = proposed(ctx.bucket, change)
  const pending = (updates.get(ctx) ?? Promise.resolve()).then(async () => {
    const result = preview((await policy(ctx)).policy, after)
    if (result.revision !== revision)
      throw new GonjaError('STALE_POLICY', 'The policy changed. Preview it again.', 409)
    if (after)
      await ctx.client.send(
        new PutBucketPolicyCommand({ Bucket: ctx.bucket, Policy: JSON.stringify(after) }),
      )
    else if (result.before) await ctx.client.send(new DeleteBucketPolicyCommand({ Bucket: ctx.bucket }))
    return result
  })
  updates.set(
    ctx,
    pending.then(
      () => {},
      () => {},
    ),
  )
  return pending
}
