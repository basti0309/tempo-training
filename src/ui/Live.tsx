import { useEffect, useRef, useState } from 'react'
import { analyzeSet } from '../core/analyze'
import { exerciseById } from '../core/exercises'
import type { PoseFrame, SetAnalysis } from '../core/types'
import { drawSkeleton, PoseTracker } from '../pose/tracker'
import type { Settings } from './App'
import { sound } from './audio'

/** Ohne neue Wiederholung endet der Satz nach dieser Zeit von selbst */
const AUTO_END = 12
type Stage = 'loading' | 'ready' | 'countdown' | 'running'


function cameraError(e: unknown): string {
  const n = (e as DOMException)?.name
  if (!window.isSecureContext) return 'Die Kamera funktioniert nur über eine gesicherte Adresse (https).'
  if (n === 'NotAllowedError') return 'Kein Zugriff auf die Kamera. Erlaube ihn in den Einstellungen und öffne die Seite neu.'
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'Keine passende Kamera gefunden. Wähle auf der Startseite die andere Kamera.'
  return `Start fehlgeschlagen: ${(e as Error)?.message ?? e}`
}

export function Live({ settings, onDone, onCancel }: { settings: Settings; onDone: (f: PoseFrame[]) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<Stage>('loading'), frames = useRef<PoseFrame[]>([])
  const finish = useRef<() => void>(() => {})
  const [view, setView] = useState<Stage>('loading')
  const [count, setCount] = useState(0)
  const [live, setLive] = useState<SetAnalysis | null>(null)
  const [info, setInfo] = useState({ fps: 0, ms: 0, seen: false, delegate: '' })
  const [error, setError] = useState('')
  const go = (s: Stage) => { stage.current = s; setView(s) }

  useEffect(() => {
    let alive = true, stream: MediaStream | null = null, tracker: PoseTracker | null = null, lock: WakeLockSentinel | null = null
    let handle = 0, lastAnalysis = 0, lastInfo = 0, repCount = 0, lastRepAt = 0, prev = 0, dtAvg = 33
    const ex = exerciseById(settings.exerciseId), v = video.current!
    const keepAwake = async () => { try { lock = await navigator.wakeLock?.request('screen') } catch { /* Energiesparmodus */ } }

    finish.current = () => {
      if (!alive || stage.current !== 'running') return
      stage.current = 'ready'; sound.end(); onDone(frames.current)
    }
    const visibility = () => {
      if (document.hidden) finish.current()
      else void keepAwake()
    }

    const onFrame = (now: number, meta: VideoFrameCallbackMetadata) => {
      if (!alive || !tracker) return
      handle = v.requestVideoFrameCallback(onFrame)
      const t = (meta.captureTime ?? now) / 1000
      if (t <= prev) return
      if (prev) dtAvg += 0.1 * ((t - prev) * 1000 - dtAvg)
      prev = t
      let f: PoseFrame
      try { f = tracker.detect(v, t) } catch (e) { alive = false; setError(cameraError(e)); return }
      draw(f)
      if (now - lastInfo > 500) { lastInfo = now; setInfo({ fps: Math.round(1000 / dtAvg), ms: Math.round(tracker.inferenceMs), seen: !!f.lm, delegate: tracker.delegate }) }
      if (stage.current !== 'running') return
      frames.current.push(f)
      if (now - lastAnalysis < 150) return
      lastAnalysis = now
      const a = analyzeSet(ex, frames.current, { live: true })
      if (a.reps.length > repCount) { sound.rep(); lastRepAt = t }
      repCount = a.reps.length
      setLive(a)
      if (repCount > 0 && t - lastRepAt > AUTO_END) finish.current()
    }

    const draw = (f: PoseFrame) => {
      const c = canvas.current
      if (!c) return
      const h = 720, w = Math.round((h * v.videoWidth) / v.videoHeight)
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
      const g = c.getContext('2d')!
      g.drawImage(v, 0, 0, w, h)
      drawSkeleton(g, f, h, '#6fd3ff')
    }

    const stop = () => { stream?.getTracks().forEach((t) => t.stop()); tracker?.close(); tracker = null; void lock?.release() }
    ;(async () => {
      try {
        if (!navigator.mediaDevices) throw new Error('Kamera nicht verfügbar')
        const [tr, st] = await Promise.allSettled([
          PoseTracker.create(settings.model),
          navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: settings.facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } }),
        ])
        if (st.status === 'fulfilled') stream = st.value
        if (tr.status === 'fulfilled') tracker = tr.value
        if (!alive) { stop(); return }
        if (st.status === 'rejected') throw st.reason
        if (tr.status === 'rejected') throw tr.reason
        v.srcObject = stream
        await v.play()
        await keepAwake()
        handle = v.requestVideoFrameCallback(onFrame)
        go('ready')
      } catch (e) { if (alive) { setError(cameraError(e)); stop() } }
    })()
    document.addEventListener('visibilitychange', visibility)
    return () => { alive = false; v.cancelVideoFrameCallback(handle); document.removeEventListener('visibilitychange', visibility); stop() }
    // Einstellungen ändern sich in dieser Ansicht nicht
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (view !== 'countdown') return
    if (count === 0) { sound.go(); frames.current = []; setLive(null); go('running'); return }
    if (count <= 3) sound.tick()
    const id = setTimeout(() => setCount((c) => c - 1), 1000)
    return () => clearTimeout(id)
  }, [view, count])

  const reps = live?.reps ?? [], last = reps[reps.length - 1]
  return (
    <div className={`live ${view}`}>
      <video ref={video} playsInline muted />
      <div className="stage">
        <canvas ref={canvas} aria-label="Kamerabild mit erkannten Körperpunkten" />
        {view === 'countdown' && <div className="count" aria-live="assertive">{count}</div>}
      </div>
      <div className="panel">
        {error ? <><p role="alert">{error}</p><button onClick={onCancel}>Zurück</button></>
          : view === 'loading' ? <><p>Kamera und Modell werden geladen …</p><button className="quiet" onClick={onCancel}>Abbrechen</button></>
          : view === 'ready' ? <>
              <p>Stell das iPhone fest auf. {exerciseById(settings.exerciseId).hint}</p>
              <p className="muted small">{info.seen ? 'Person erkannt' : 'Noch keine Person im Bild'} · {info.fps} Bilder/s · {info.ms} ms · {info.delegate}</p>
              {info.fps > 0 && info.fps < 15 && <p className="warn">Zu wenige Bilder pro Sekunde. Wähle auf der Startseite das schnelle Modell.</p>}
              <button className="primary" onClick={() => { setCount(settings.countdown); go('countdown') }}>Satz starten</button>
              <button className="quiet" onClick={onCancel}>Abbrechen</button>
            </>
          : view === 'countdown' ? <><p>Geh in Position. Der lange Ton startet die Messung.</p><button onClick={() => go('ready')}>Anhalten</button></>
          : <>
              <div className="big" aria-live="polite"><strong>{reps.length}</strong><span>{last ? `${last.conDur.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s` : info.seen ? 'Bereit' : 'Suche dich …'}</span></div>
              <div className="livebars" aria-hidden="true">{reps.slice(-16).map((r) => <i key={r.n} style={{ height: `${Math.max(6, r.conRel * 100)}%` }} />)}</div>
              <button className="primary" onClick={() => finish.current()}>Satz beenden</button>
            </>}
      </div>
    </div>
  )
}
