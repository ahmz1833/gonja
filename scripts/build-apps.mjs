import { build } from 'esbuild'
import { copyFile, mkdir, rm } from 'node:fs/promises'

for (const app of ['standalone', 'workbench']) {
  const dir = 'apps/' + app
  const out = dir + '/dist'
  await rm(out, { force: true, recursive: true })
  await mkdir(out + '/public', { recursive: true })
  for (const file of ['LICENSE', 'NOTICE']) await copyFile(file, out + '/' + file)
  await copyFile('packages/ui/dist/pdfjs-LICENSE', out + '/pdfjs-LICENSE')
  for (const f of ['index.html', 'mark.svg']) await copyFile('apps/shared/' + f, out + '/public/' + f)
  for (const font of ['inter', 'vazirmatn'])
    await copyFile(
      'node_modules/@fontsource-variable/' + font + '/LICENSE',
      out + '/' + font + '-LICENSE',
    )
  await build({
    entryPoints: [dir + '/src/main.tsx'],
    outdir: out + '/public',
    entryNames: 'app',
    splitting: true,
    bundle: true,
    format: 'esm',
    minify: true,
    jsx: 'automatic',
    target: 'es2022',
    loader: { '.woff2': 'file' },
    assetNames: '[name]-[hash]',
    legalComments: 'eof',
  })
  await build({
    entryPoints: [dir + '/src/server.ts'],
    outfile: out + '/server.js',
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    target: 'node24',
  })
}
