import { useEffect, useRef, useState } from 'preact/hooks'
import { useApp } from './context.js'
import { Spinner } from './ui.js'

export function PdfPreview({ url, title }: { url: string; title: string }) {
  const { t } = useApp()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [state, setState] = useState<'loading' | 'failed' | 'ready'>('loading')
  useEffect(() => {
    let alive = true
    let release: (() => void) | undefined
    setState('loading')
    async function paint() {
      const [pdf, { default: source }] = await Promise.all([
        import('pdfjs-dist'),
        import('./pdf-worker.js'),
      ])
      if (!alive) return
      const objectUrl = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
      let port: Worker
      try {
        port = new Worker(objectUrl, { type: 'module' })
      } finally {
        URL.revokeObjectURL(objectUrl)
      }
      const worker = pdf.PDFWorker.create({ port })
      const task = pdf.getDocument({
        url,
        worker,
        maxImageSize: 16_000_000,
        disableAutoFetch: true,
        disableStream: true,
      })
      release = () => {
        void task
          .destroy()
          .catch(() => {})
          .finally(() => {
            worker.destroy()
            port.terminate()
          })
      }
      const doc = await task.promise
      const page = await doc.getPage(1)
      if (!alive || !canvas.current) return
      const { width, height } = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: Math.min(900 / width, 800 / height) })
      canvas.current.width = Math.ceil(viewport.width)
      canvas.current.height = Math.ceil(viewport.height)
      await page.render({ canvas: canvas.current, viewport }).promise
      if (alive) setState('ready')
    }
    void paint()
      .catch(() => {
        if (alive) setState('failed')
      })
      .finally(() => {
        release?.()
        release = undefined
      })
    return () => {
      alive = false
      release?.()
      release = undefined
    }
  }, [url])
  return (
    <>
      <canvas
        role="img"
        aria-label={title}
        hidden={state !== 'ready'}
        ref={canvas}
        style={{ maxWidth: '100%', maxHeight: 318 }}
      />
      {state === 'loading' && <Spinner />}
      {state === 'failed' && <span>{t('previewFailed')}</span>}
    </>
  )
}
