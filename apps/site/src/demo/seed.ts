import { filenames } from '../../../../tests/fixtures/filenames.ts'
import { prints } from '../../../../tests/fixtures/illustrations.ts'
import toneUrl from '../../../../tests/fixtures/tone.wav?url'
import footageUrl from '../../../../tests/fixtures/calibration.webm?url'
import type { SeedBucket, SeedFile } from './mock-client.ts'

function pdf(title: string) {
  const content = `BT /F1 26 Tf 48 420 Td (${title}) Tj ET`
  const objects = [
    '<</Type /Catalog /Pages 2 0 R>>',
    '<</Type /Pages /Count 1 /Kids [3 0 R]>>',
    '<</Type /Page /Parent 2 0 R /MediaBox [0 0 612 500] /Resources <</Font <</F1 4 0 R>>>> /Contents 5 0 R>>',
    '<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>',
    `<</Length ${content.length}>>\nstream\n${content}\nendstream`,
  ]
  let data = '%PDF-1.4\n'
  let table = '0000000000 65535 f \n'
  objects.forEach((value, i) => {
    table += String(data.length).padStart(10, '0') + ' 00000 n \n'
    data += `${i + 1} 0 obj\n${value}\nendobj\n`
  })
  return data + `xref\n0 6\n${table}trailer <</Size 6 /Root 1 0 R>>\nstartxref\n${data.length}\n%%EOF`
}

async function fetchBlob(url: string, type: string) {
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(String(response.status))
    return new Blob([await response.arrayBuffer()], { type })
  } catch {
    return new Blob([], { type })
  }
}

const svg = (name: string) => {
  const entry = prints.find(([file]) => file === name)
  if (!entry) throw new Error(`Missing fixture ${name}`)
  return entry[2]
}

/** Sample data drawn from the repository's test fixtures, including Persian filenames. */
export async function seedBuckets(): Promise<SeedBucket[]> {
  const [tone, footage] = await Promise.all([
    fetchBlob(toneUrl, 'audio/wav'),
    fetchBlob(footageUrl, 'video/webm'),
  ])
  const media: SeedFile[] = [
    {
      key: 'Atrium.svg',
      type: 'image/svg+xml',
      body: svg('Atrium.svg'),
      daysAgo: 2,
      tags: { campaign: 'spring' },
    },
    { key: 'Seaside.svg', type: 'image/svg+xml', body: svg('Seaside.svg'), daysAgo: 5 },
    {
      key: 'Brand guidelines.pdf',
      type: 'application/pdf',
      body: pdf('Gonja  /  Brand guide'),
      daysAgo: 12,
      metadata: { owner: 'design' },
    },
    { key: filenames.report, type: 'application/pdf', body: pdf('Annual report 1404'), daysAgo: 30 },
    {
      key: 'Campaign notes.md',
      type: 'text/markdown',
      body: '# Launch assets\n\nUse the approved artwork in the public collection.\n',
      daysAgo: 1,
    },
    { key: 'Studio tone.wav', type: 'audio/wav', body: tone, daysAgo: 8 },
    { key: 'Test footage.webm', type: 'video/webm', body: footage, daysAgo: 3 },
    {
      key: filenames.attachment,
      type: 'text/plain',
      body: 'A plain text attachment with a Persian name.\n',
      daysAgo: 6,
    },
    { key: 'Design/Citrus study.svg', type: 'image/svg+xml', body: svg('Citrus study.svg'), daysAgo: 9 },
    { key: 'Design/Orbital mark.svg', type: 'image/svg+xml', body: svg('Orbital mark.svg'), daysAgo: 4 },
    {
      key: 'Design/Palette.json',
      type: 'application/json',
      body: '{"ink":"#17213a","iris":"#5646ef"}\n',
      daysAgo: 20,
    },
    {
      key: 'Design/Archive/Sample.bin',
      type: 'application/octet-stream',
      body: new Blob([new Uint8Array([0, 1, 2, 3])]),
      daysAgo: 90,
    },
    {
      key: 'Photography/Readme.txt',
      type: 'text/plain',
      body: 'Full-resolution originals\n',
      daysAgo: 40,
    },
    {
      key: filenames.validPath,
      type: 'text/plain',
      body: 'Percent signs and Persian in one path.\n',
      daysAgo: 15,
    },
    { key: filenames.nested, type: 'text/plain', body: 'Nested Persian folder\n', daysAgo: 11 },
    { key: 'public/Welcome.txt', type: 'text/plain', body: 'Public downloads\n', daysAgo: 60 },
    { key: 'public/نمونه فارسی.txt', type: 'text/plain', body: 'نمونهٔ آزمایشی گنجه\n', daysAgo: 60 },
  ]
  const vault: SeedFile[] = [
    { key: 'Confidential.txt', type: 'text/plain', body: 'Requires a signed request.\n', daysAgo: 14 },
    { key: filenames.restricted, type: 'text/plain', body: 'Restricted report\n', daysAgo: 7 },
    {
      key: 'Contracts/Vendor agreement.pdf',
      type: 'application/pdf',
      body: pdf('Vendor agreement'),
      daysAgo: 21,
    },
  ]
  return [
    {
      name: 'media',
      publicBaseUrl: 'https://cdn.example.org/media',
      policy: {
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Principal: '*',
            Action: ['s3:GetObject'],
            Resource: ['arn:aws:s3:::media/public/*'],
          },
        ],
      },
      files: media,
    },
    { name: 'vault', files: vault },
  ]
}
