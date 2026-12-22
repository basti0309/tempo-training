import { useEffect, useRef, useState } from 'react'
import type { PoseFrame } from '../core/types'
import { drawSkeleton, PoseTracker } from '../pose/tracker'
import type { Settings } from './App'

const FPS = 30

/** Wertet eine Datei Bild für Bild aus. Langsamer als live, dafür ohne ausgelassene Bilder. */
export function VideoFile({ file, settings, onDone, onCancel }: { file: File; settings: Settings; onDone: (f: PoseFrame[]) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const [progress, setProgress] = useState(0), [error, setError] = useState('')
  useEffect(() => {
    let alive = true, tracker: PoseTracker | null = null
    const v = video.current!, url = URL.createObjectURL(file)
    const once = (ev: string) => new Promise<void>((ok, no) => {
      v.addEventListener(ev, () => ok(), { once: true })
      v.addEventListener('error', () => no(new Error('Dieses Videoformat kann der Browser nicht lesen.')), { once: true })
    })
    ;(async () => {
      try {
        const ready = once('loadeddata')
        v.src = url; v.load()
        await ready
        tracker = await PoseTracker.create(settings.model)
        const frames: PoseFrame[] = [], n = Math.floor(v.duration * FPS)
        if (!Number.isFinite(n) || n < 1) throw new Error('Die Länge des Videos ist unbekannt.')
        for (let i = 0; i < n && alive; i++) {
          const t = (i + 0.5) / FPS
          const s = once('seeked'); v.currentTime = t; await s
          if (!alive) break
          const f = tracker.detect(v, t); frames.push(f)
          if (i % 3 === 0) {
            const c = canvas.current!, h = 480, w = Math.round((h * v.videoWidth) / v.videoHeight)
            if (c.width !== w) { c.width = w; c.height = h }
            const g = c.getContext('2d')!; g.drawImage(v, 0, 0, w, h); drawSkeleton(g, f, h, '#6fd3ff')
            setProgress((i + 1) / n)
          }
        }
        if (alive) onDone(frames)
      } catch (e) { if (alive) setError((e as Error).message) }
      finally { tracker?.close(); tracker = null }
    })()
    return () => { alive = false; URL.revokeObjectURL(url) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="live">
      <video ref={video} playsInline muted preload="auto" />
      <div className="stage"><canvas ref={canvas} /></div>
      <div className="panel">
        {error ? <p role="alert">{error}</p> : <><p>Video wird ausgewertet: {Math.round(progress * 100)} %</p><progress value={progress} /></>}
        <button className="quiet" onClick={onCancel}>{error ? 'Zurück' : 'Abbrechen'}</button>
      </div>
    </div>
  )
}
