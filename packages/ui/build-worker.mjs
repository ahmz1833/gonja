import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const worker = fileURLToPath(import.meta.resolve('pdfjs-dist/build/pdf.worker.min.mjs'))
const code = await readFile(worker, 'utf8')
await writeFile('dist/pdf-worker.js', 'export default ' + JSON.stringify(code) + '\n')
await copyFile(fileURLToPath(import.meta.resolve('pdfjs-dist/LICENSE')), 'dist/pdfjs-LICENSE')
await copyFile('src/payload.css', 'dist/payload.css')
