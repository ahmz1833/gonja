import { prints } from './illustrations.ts'
import { readFileSync } from 'node:fs'
function poster(sky: string, haze: string, sun: string, hills: string[], id: number) {
  const mountain = [
    'M0 290 90 230 170 250 360 110 540 300 640 220 800 320',
    'M0 310 150 280 300 330 420 290 575 175 800 375',
    'M0 400 150 335 290 360 380 330 580 395 800 280',
    'M0 430 120 410 280 450 520 400 660 350 800 395',
  ]
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 540" width="800" height="540">
    <defs>
      <linearGradient id="dawn" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset=".7" stop-color="${haze}"/></linearGradient>
      <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".6" numOctaves="3" stitchTiles="stitch"/></filter>
    </defs>
    <rect width="800" height="540" fill="url(#dawn)"/>
    <circle cx="${id === 1 ? 590 : 215}" cy="${id === 1 ? 120 : 205}" r="${id === 1 ? 65 : 108}" fill="${sun}"/>
    <g transform="${id === 1 ? 'translate(800) scale(-1,1)' : ''}">
    ${mountain.map((path, i) => `<path fill="${hills[i]}" d="${path}V540H0Z"/>`).join('')}
    </g>
    <rect width="100%" height="100%" filter="url(#grain)" opacity=".13"/>
  </svg>`
}

function pdf() {
  const content = 'BT /F1 26 Tf 48 420 Td (Gonja  /  Brand guide) Tj ET'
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

export const assets: [string, string, string | Uint8Array][] = [
  ...prints,
  [
    'Alpine sunrise.svg',
    'image/svg+xml',
    poster('#f2a783', '#fff3d4', '#fff9c4', ['#de8161', '#b3554b', '#74364a', '#392e47'], 0),
  ],
  [
    'Blue hour.svg',
    'image/svg+xml',
    poster('#6066ae', '#f2c0db', '#fff1dc', ['#837ec2', '#595997', '#333b75', '#192953'], 1),
  ],
  ['Brand guidelines.pdf', 'application/pdf', pdf()],
  [
    'Campaign notes.md',
    'text/markdown',
    '# Launch assets\n\nUse the approved artwork in the public collection.',
  ],
  ['Studio tone.wav', 'audio/wav', readFileSync(new URL('./tone.wav', import.meta.url))],
  ['Test footage.webm', 'video/webm', readFileSync(new URL('./calibration.webm', import.meta.url))],
  ['Design/Palette.json', 'application/json', '{"ink":"#17213a","iris":"#5646ef"}'],
  ['Design/Archive/Sample.bin', 'application/octet-stream', new Uint8Array([0, 1, 2, 3])],
  ['Photography/Readme.txt', 'text/plain', 'Full-resolution originals'],
  ['public/نمونه فارسی.txt', 'text/plain', 'نمونهٔ آزمایشی گنجه'],
  ['public/Welcome.txt', 'text/plain', 'Public downloads'],
]
