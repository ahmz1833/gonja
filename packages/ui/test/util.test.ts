import { filenames } from '../../../tests/fixtures/filenames.js'
import { describe, expect, it } from 'vitest'
import {
  basename,
  kindOf,
  matchesAccept,
  parentPrefix,
  policyRisk,
  rootFor,
  scopeRoots,
  validName,
} from '../src/util.js'
import { createI18n } from '../src/i18n.js'

describe('path helpers', () => {
  it('splits file and folder keys', () => {
    expect(basename('a/b/c.png')).toBe('c.png')
    expect(basename('a/b/')).toBe('b')
    expect(parentPrefix('a/b/c.png')).toBe('a/b/')
    expect(parentPrefix('a/b/')).toBe('a/')
    expect(parentPrefix('top.txt')).toBe('')
  })

  it('validates single path segments', () => {
    expect(validName(filenames.report)).toBe(true)
    expect(validName('a/b')).toBe(false)
    expect(validName('..')).toBe(false)
    expect(validName('  ')).toBe(false)
    expect(validName('bad\u0007name')).toBe(false)
  })

  it('resolves the innermost scope root', () => {
    const session = {
      actor: { id: 'x', permissions: [], allowedPrefixes: ['public/', 'public/team/'] },
      profiles: [],
      maxPresignTtlSeconds: 60,
    }
    const roots = scopeRoots(session)
    expect(rootFor('public/team/a/', roots)).toBe('public/team/')
    expect(rootFor('private/', roots)).toBeNull()
    expect(scopeRoots(null)).toEqual([''])
  })
})

describe('accept filters', () => {
  const image = { key: 'photos/cat.JPG', contentType: 'image/jpeg' }
  const unknownPdf = { key: 'docs/report.pdf', contentType: 'application/octet-stream' }
  it('matches wildcards, MIME types and extensions', () => {
    expect(matchesAccept(image, 'image/*')).toBe(true)
    expect(matchesAccept(image, '.jpg')).toBe(true)
    expect(matchesAccept(image, 'video/*,.pdf')).toBe(false)
    expect(matchesAccept(unknownPdf, 'application/pdf')).toBe(true)
    expect(matchesAccept(unknownPdf, undefined)).toBe(true)
  })
  it('infers kinds from extensions when the content type is generic', () => {
    expect(kindOf(unknownPdf)).toBe('pdf')
    expect(kindOf({ key: 'a/' })).toBe('folder')
    expect(kindOf({ key: 'x.tsx' })).toBe('code')
  })
})

describe('policy risk', () => {
  it('flags anonymous write access', () => {
    expect(
      policyRisk({ Statement: [{ Effect: 'Allow', Principal: '*', Action: 's3:GetObject' }] }),
    ).toEqual({ publicRead: true, publicWrite: false })
    expect(
      policyRisk({
        Statement: [{ Effect: 'Allow', Principal: { AWS: ['*'] }, Action: ['s3:PutObject'] }],
      }).publicWrite,
    ).toBe(true)
    expect(
      policyRisk({
        Statement: [{ Effect: 'Allow', Principal: { AWS: 'arn:aws:iam::1:root' }, Action: 's3:*' }],
      }),
    ).toEqual({ publicRead: false, publicWrite: false })
    expect(policyRisk(null)).toEqual({ publicRead: false, publicWrite: false })
  })
})

describe('i18n', () => {
  it('pluralizes and localizes numbers', () => {
    const en = createI18n('en')
    expect(en.bytes(1)).toBe('1 byte')
    expect(en.bytes(922)).toBe('922 bytes')
    expect(en.t('items', { count: 1 })).toBe('1 item')
    expect(en.t('items', { count: 3 })).toBe('3 items')
    const fa = createI18n('fa')
    expect(fa.dir).toBe('rtl')
    expect(fa.t('items', { count: 12 })).toContain(new Intl.NumberFormat('fa-IR').format(12))
  })
  it('has a Persian translation for every English message', async () => {
    const source = await import('node:fs/promises').then((fs) =>
      fs.readFile(new URL('../src/i18n.ts', import.meta.url), 'utf8'),
    )
    const block = (name: string) =>
      source.slice(
        source.indexOf(`const ${name}`),
        source.indexOf('}\n', source.indexOf(`const ${name}`)),
      )
    const keys = (text: string) => [...text.matchAll(/^\s{2}(\w+):/gm)].map((match) => match[1]).sort()
    expect(keys(block('fa'))).toEqual(keys(block('en')))
  })
})

it.each(['constructor', '__proto__'])('treats .%s as an unknown extension', (ext) => {
  const file = { key: 'example.' + ext }
  expect(kindOf(file)).toBe('other')
  expect(matchesAccept(file, 'image/*')).toBe(false)
})
