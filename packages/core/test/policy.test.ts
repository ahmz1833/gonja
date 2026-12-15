import { expect, it } from 'vitest'
import { GonjaError } from '../src/index.js'
import { preview, proposed } from '../src/policy.js'

const bucket = 'assets'
const statement = {
  Effect: 'Allow',
  Action: 's3:GetObject',
  Resource: 'arn:aws:s3:::assets/*',
  Principal: '*',
}
const custom = (item: unknown) =>
  proposed(bucket, { preset: 'custom', policy: { Version: '2012-10-17', Statement: [item] } })

it('restricts public presets to GetObject and guards prefix interpolation', () => {
  expect(proposed(bucket, { preset: 'private' })).toBeNull()
  expect(proposed(bucket, { preset: 'public' })).toMatchObject({
    Statement: [{ Principal: '*', Action: ['s3:GetObject'], Resource: ['arn:aws:s3:::assets/*'] }],
  })
  expect(proposed(bucket, { preset: 'prefix', prefix: 'sub/path/' })).toMatchObject({
    Statement: [{ Resource: ['arn:aws:s3:::assets/sub/path/*'] }],
  })
  for (const prefix of ['', 'sub', '*/', 'a?b/', '${aws:username}/', 'a/../']) {
    expect(() => proposed(bucket, { preset: 'prefix', prefix })).toThrow(GonjaError)
  }
})

it('blocks broad anonymous grants including mixed, wildcard and conditional statements', () => {
  for (const Action of [
    's3:PutObject',
    's3:DELETEOBJECT',
    's3:PutBucketPolicy',
    '*',
    's3:*',
    's3:?ut*',
    ['s3:GetObject', 's3:PutObjectAcl'],
  ]) {
    for (const Principal of ['*', { AWS: '*' }, { AWS: ['123456789012', '*'] }]) {
      expect(() =>
        custom({
          ...statement,
          Action,
          Principal,
          Condition: { Bool: { 'aws:SecureTransport': true } },
        }),
      ).toThrow(GonjaError)
    }
  }
  expect(() => custom({ ...statement, Action: 's3:*', Effect: 'Deny' })).not.toThrow()
  expect(() =>
    custom({
      ...statement,
      Action: 's3:PutObject',
      Principal: { AWS: 'arn:aws:iam::123456789012:role/writer' },
    }),
  ).not.toThrow()
})

it('rejects malformed, cross-bucket and ambiguous policy documents', () => {
  for (const item of [
    null,
    {},
    [],
    { ...statement, Action: [] },
    { ...statement, Effect: 'allow' },
    { ...statement, Principal: {} },
    { ...statement, Principal: { AWS: 'arn:aws:iam::*:root' } },
    { ...statement, NotPrincipal: { AWS: '123456789012' } },
    { ...statement, NotAction: 's3:GetObject' },
    { ...statement, Resource: 'arn:aws:s3:::assets-other/*' },
    { ...statement, action: 's3:PutObject' },
    { ...statement, Condition: { Bool: { value: {} } } },
  ])
    expect(() => custom(item)).toThrow(GonjaError)
  expect(() =>
    proposed(bucket, { preset: 'custom', policy: { Version: '2012-10-17', Statement: [] } }),
  ).toThrow(GonjaError)
  expect(() => custom({ ...statement, Sid: 'a'.repeat(21000) })).toThrow(GonjaError)
})

it('bases revisions on the previous policy, ignores key ordering and shows actual changes', () => {
  const a = { Version: '2012-10-17', Statement: [statement] }
  const b = { Statement: [statement], Version: a.Version }
  const change = preview(a, null)
  expect(change.revision).toBe(preview(b, a).revision)
  expect(change.revision).not.toBe(preview(null, b).revision)
  expect(change.diff).toMatch(/^- .*GetObject/m)
  expect(change.diff).toContain('+ null')
  expect(preview(a, b).diff).toBe('No policy changes.')
})
