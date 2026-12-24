import { useEffect, useRef, useState } from 'react'
import { analyzeSet, lastSide } from '../core/analyze'
import { exerciseById } from '../core/exercises'
import { spoken } from '../core/fatigue'
import { MotionMeter, type Move } from '../core/motion'
import { ReserveStop, shown, type ReserveModel } from '../core/reserve'
import type { PoseFrame, SetAnalysis } from '../core/types'
import { drawSkeleton, PoseTracker } from '../pose/tracker'
import type { Settings } from './App'
import { sound } from './audio'
import { SetBars } from './Bars'

/** Ohne neue Wiederholung endet der Satz nach dieser Zeit von selbst, sofern die Übung nichts anderes vorgibt */
const AUTO_END = 12
/** Erst ab so vielen Wiederholungen. Davor könnte es noch eine Bewegung beim Aufbauen gewesen sein. */
const AUTO_MIN = 3
/** So viele Sekunden vor der ersten Wiederholung bleiben im Speicher */
const LEAD = 15
/** Nach so langer Pause gilt ein Beginn mit weniger als AUTO_MIN Wiederholungen als Fehlstart */
const FALSE_START = 25
/** Prüfungen ohne neues Bild (zwei je Sekunde), nach denen die App nachhilft und nach denen sie aufgibt */
const STALL = 4, DEAD = 16
const MOVE: Record<Move, string> = { up: 'Hoch', down: 'Runter', hold: 'Halten' }
const s1 = (v: number) => v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
/** 'slower' kommt nur noch in älteren Sätzen vor */
export interface Fired { kind: 'stop' | 'slower'; rep: number }
type Stage = 'loading' | 'waiting' | 'running'


function cameraError(e: unknown): string {
  const n = (e as DOMException)?.name
  if (!window.isSecureContext) return 'Die Kamera funktioniert nur über eine gesicherte Adresse (https).'
  if (n === 'NotAllowedError') return 'Kein Zugriff auf die Kamera. Erlaube ihn in den Einstellungen und öffne die Seite neu.'
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'Keine passende Kamera gefunden. Wähle in den Einstellungen die andere Kamera.'
  if (n === 'NotReadableError' || n === 'AbortError') return 'Die Kamera ist gerade belegt. Schließe andere Apps, die sie nutzen, und versuche es erneut.'
  return 'Die Aufnahme ist fehlgeschlagen.'
}

/** Genaue Ursache für die Fehlersuche */
const detail = (e: unknown) => [(e as Error)?.name, (e as Error)?.message ?? String(e)].filter(Boolean).join(': ').slice(0, 300)

export function Live({ settings, model, onDone, onCancel, onRetry }: { onRetry: () => void; settings: Settings; model: ReserveModel; onDone: (f: PoseFrame[], live: SetAnalysis | null, fired: Fired | null) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<Stage>('loading'), frames = useRef<PoseFrame[]>([])
  const gauge = useRef<HTMLDivElement>(null), phase = useRef<HTMLDivElement>(null), timer = useRef<HTMLDivElement>(null)
  const finish = useRef<() => void>(() => {})
  const [view, setView] = useState<Stage>('loading')
  const [live, setLive] = useState<SetAnalysis | null>(null)
  const [info, setInfo] = useState({ fps: 0, ms: 0, seen: false, delegate: '' })
  const [stopped, setStopped] = useState(false), [left, setLeft] = useState<number | null>(null)
  const [error, setError] = useState<{ text: string; detail: string } | null>(null)
  const go = (s: Stage) => { stage.current = s; setView(s) }

  useEffect(() => {
    let alive = true, stream: MediaStream | null = null, tracker: PoseTracker | null = null, lock: WakeLockSentinel | null = null
    let handle = 0, lastAnalysis = 0, lastInfo = 0, repCount = 0, lastRepAt = 0, seenSince = 0, lostSince = 0, greeted = false, latest: SetAnalysis | null = null,  prev = 0, dtAvg = 33
    let saidRep = 0, beeped = 0, lastFrame = 0, started = false, stalls = 0, polling = false, safe = false, recovering = false, shownTime = -1
    const motion = new MotionMeter(), fresh = () => (settings.targetRir === null ? null : new ReserveStop(model, settings.targetRir)), fatigue = { from: 0, announcer: fresh() }
    let firedAt: number | null = null
    const ex = exerciseById(settings.exerciseId), v = video.current!
    const keepAwake = async () => { try { lock = await navigator.wakeLock?.request('screen') } catch { /* Energiesparmodus */ } }

    finish.current = () => {
      if (!alive || stage.current !== 'running') return
      stage.current = 'loading'; sound.end(); onDone(frames.current, latest, firedAt ? { kind: 'stop', rep: firedAt } : null)
    }
    const visibility = () => {
      if (document.hidden) finish.current()
      else void keepAwake()
    }

    // Bei einem Fehler im Satz bleibt erhalten, was schon gezählt ist
    const fail = (e: unknown) => {
      if (!alive) return
      console.error(e)
      if (repCount > 0 && stage.current === 'running') { finish.current(); return }
      alive = false; setError({ text: cameraError(e), detail: detail(e) }); stop()
    }
    /** Die Grafikeinheit kann mitten im Satz ausfallen. Dann rechnet der Prozessor weiter. */
    const recover = async (e: unknown) => {
      if (safe) { fail(e); return }
      safe = recovering = true
      const old = tracker
      tracker = null
      try { old?.close() } catch { /* war schon defekt */ }
      try {
        const next = await PoseTracker.create(settings.model, true)
        if (!alive) { next.close(); return }
        tracker = next; recovering = false; lastFrame = performance.now(); stalls = 0
      } catch (x) { fail(x) }
    }
    const onFrame = (now: number, meta: VideoFrameCallbackMetadata) => {
      if (!alive) return
      handle = v.requestVideoFrameCallback(onFrame)
      if (!polling) step(now, (meta.captureTime ?? now) / 1000)
    }
    const cameraOn = () => { const c = stream?.getVideoTracks()[0]; return !!c && c.readyState === 'live' && !c.muted }
    /** Ersatz, falls der Browser neue Bilder nicht meldet */
    const poll = () => {
      if (!alive || !polling) return
      requestAnimationFrame(poll)
      if (v.readyState < 2 || v.currentTime === shownTime) return
      shownTime = v.currentTime
      const now = performance.now()
      step(now, prev ? prev + (now - lastFrame) / 1000 : now / 1000)
    }
    // Gezählt wird in Prüfungen statt Sekunden, damit eine lange Berechnung nicht als Stillstand gilt
    const watch = setInterval(() => {
      if (!alive || !started || recovering || document.hidden) { stalls = 0; return }
      // Die Uhr des Videos kann weiterlaufen, obwohl die Kamera nichts mehr liefert
      const off = !cameraOn()
      if (off && polling) polling = false
      if (++stalls < STALL) return
      if (v.paused) void v.play().catch(() => { /* nächster Versuch folgt */ })
      if (!polling && !off) { polling = true; poll() }
      if (stalls > DEAD) fail(new Error('Die Kamera liefert kein Bild'))
    }, 500)
    const step = (now: number, t: number) => {
      if (!tracker || t <= prev) return
      lastFrame = now; stalls = 0
      try { frame(now, t) } catch (e) { fail(e) }
    }
    const frame = (now: number, t: number) => {
      if (prev) dtAvg += 0.1 * ((t - prev) * 1000 - dtAvg)
      prev = t
      let f: PoseFrame
      try { f = tracker!.detect(v, t) } catch (e) { void recover(e); return }
      draw(f)
      if (now - lastInfo > 500) { lastInfo = now; setInfo({ fps: Math.round(1000 / dtAvg), ms: Math.round(tracker!.inferenceMs), seen: !!f.lm, delegate: tracker!.delegate }) }
      // Ein Ton meldet einmal, dass die Person erkannt ist. So muss niemand auf das Display schauen.
      if (f.lm) { lostSince = 0; seenSince ||= t } else { seenSince = 0; lostSince ||= t; if (t - lostSince > 3 && repCount === 0) greeted = false }
      if (!greeted && seenSince && t - seenSince > 1) { greeted = true; sound.ready() }

      const buf = frames.current
      buf.push(f)
      showMotion(f)
      if (now - lastAnalysis < 150) return
      lastAnalysis = now
      const from = repCount === 0 ? t - LEAD : repCount < AUTO_MIN && t - lastRepAt > FALSE_START ? t - LEAD : 0
      if (from && buf[0].t < from) frames.current = buf.filter((x) => x.t >= from)
      const a = analyzeSet(ex, frames.current, { live: true })
      const isNew = a.reps.length > repCount
      if (isNew) lastRepAt = t
      // Direkt nach der Wiederholung. Die Ansage ersetzt deren Ton.
      // Bei getrennten Seiten beginnt die Bewertung mit dem Wechsel neu
      const side = a.reps.length ? lastSide(a.reps) : [], before = a.reps.length - side.length
      if (before !== fatigue.from) { fatigue.from = before; fatigue.announcer = fresh() }
      const announcer = fatigue.announcer, tempo = side.map((r) => r.conRel), stop = announcer?.update(tempo) ?? false
      if (stop) firedAt = a.reps.length
      setStopped(announcer?.active ?? false)
      // Beim angezeigten Stopp darf die Zahl nicht über dem Ziel stehen
      const est = tempo.length ? shown(model.estimate(tempo)) : null
      setLeft(announcer?.active && est !== null ? Math.min(est, settings.targetRir!) : est)
      // Ton und Wert kommen je Wiederholung höchstens einmal, auch wenn die Zählung kurz schwankt.
      // Der Wert darf nachkommen, falls sie sich erst danach als zäh herausstellt.
      const n = a.reps.length, text = announcer && n ? spoken(tempo, stop) : null
      if (n === 0) beeped = saidRep = 0
      if (stop) sound.stop(text!)
      else {
        if (n > beeped) sound.rep()
        if (text && n > saidRep) sound.say(text)
      }
      beeped = Math.max(beeped, n)
      if (text) saidRep = Math.max(saidRep, n)
      repCount = a.reps.length; latest = a
      setLive(a)
      const next = repCount > 0 ? 'running' : 'waiting'
      if (stage.current !== next) go(next)
      if (repCount >= AUTO_MIN && t - lastRepAt > (ex.autoEnd ?? AUTO_END)) finish.current()
    }

    // Läuft mit jedem Bild und schreibt deshalb direkt in die Seite, ohne React
    const showMotion = (f: PoseFrame) => {
      const m = latest?.meter, g = gauge.current
      if (!m || !g || !phase.current || !timer.current) return
      const val = ex.channels.find((c) => c.id === m.channel)!.value(f, m.size)
      if (val !== null && m.hi > m.lo) motion.update(f.t, (val - m.lo) / (m.hi - m.lo))
      g.style.setProperty('--p', String(Math.max(0, Math.min(1, motion.pos))))
      g.parentElement!.dataset.move = val === null ? 'lost' : motion.move
      phase.current.textContent = val === null ? 'Verdeckt' : MOVE[motion.move]
      timer.current.textContent = val === null || motion.move === 'hold' ? '' : `${s1(motion.elapsed(f.t))} s`
    }

    const draw = (f: PoseFrame) => {
      const c = canvas.current
      if (!c) return
      const h = 480, w = Math.round((h * v.videoWidth) / v.videoHeight)
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
      const g = c.getContext('2d')!
      g.drawImage(v, 0, 0, w, h)
      drawSkeleton(g, f, h, '#6fd3ff')
    }

    const stop = () => { stream?.getTracks().forEach((t) => t.stop()); try { tracker?.close() } catch { /* war schon defekt */ } tracker = null; void lock?.release() }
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
        started = true; lastFrame = performance.now()
        handle = v.requestVideoFrameCallback(onFrame)
        go('waiting')
      } catch (e) { fail(e) }
    })()
    document.addEventListener('visibilitychange', visibility)
    return () => { alive = false; clearInterval(watch); v.cancelVideoFrameCallback(handle); document.removeEventListener('visibilitychange', visibility); stop() }
    // Einstellungen ändern sich in dieser Ansicht nicht
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const reps = live?.reps ?? [], last = reps[reps.length - 1], side = reps.length ? lastSide(reps) : reps
  return (
    <div className={`live ${view} ${stopped ? 'stop' : ''}`}>
      <video ref={video} playsInline muted />
      <div className="stage">
        <canvas ref={canvas} aria-label="Kamerabild mit erkannten Körperpunkten" />
        {view === 'running' && !error && <>
          <div className="count" aria-live="polite" aria-label={`${reps.length} Wiederholungen`}><b>{reps.length}</b>geschafft</div>
          <div className="phase"><div ref={phase} /><div ref={timer} className="timer" /></div>
        </>}
      </div>
      <div className="panel">
        {error ? <><h1 role="alert">{error.text}</h1><p className="muted small">{error.detail}</p><div className="retry"><button className="primary" onClick={onRetry}>Erneut versuchen</button><button className="quiet full" onClick={onCancel}>Zurück</button></div></>
          : view === 'loading' ? <><p>Kamera und Modell werden geladen …</p><button className="quiet" onClick={onCancel}>Abbrechen</button></>
          : view === 'waiting' ? <>
              <h1>{info.seen ? 'Leg einfach los' : 'Stell dich ins Bild'}</h1>
              <p>Gezählt wird ab deiner ersten Wiederholung. Ein Ton sagt dir vorher, dass du erkannt wirst.</p>
              <p className="muted small">{exerciseById(settings.exerciseId).hint}</p>
              {info.fps > 0 && info.fps < 15 && <p className="warn">Nur {info.fps} Bilder pro Sekunde ({info.ms} ms, {info.delegate}). Wähle in den Einstellungen das schnelle Modell.</p>}
              <button className="quiet full" onClick={onCancel}>Abbrechen</button>
            </>
          : <>
              <div className="meter" data-move="hold">
                <div className="gauge" ref={gauge} aria-hidden="true"><i /></div>
                <div className="left" aria-live="polite"><strong>{left === null ? '…' : left === 5 ? '5+' : left}</strong><span>{left === null ? 'Reserve ab der dritten' : 'noch drin'}</span></div>
              </div>
              {stopped && <p className="word" role="alert">Stopp</p>}
              <SetBars reps={side} left={left ?? 0} keep={settings.targetRir ?? 0} />
              <p className="lastrep">{last && <>Letzte {s1(last.conDur)} s hoch{last.eccDur !== null && `, ${s1(last.eccDur)} s runter`}</>}</p>
              <button className="primary" onClick={() => finish.current()}>Satz beenden</button>
            </>}
      </div>
    </div>
  )
}
