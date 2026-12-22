import { useCallback, useEffect, useState } from 'react'
import { analyzeSet } from '../core/analyze'
import { EXERCISES, exerciseById } from '../core/exercises'
import type { ExerciseId, PoseFrame } from '../core/types'
import { deleteSet, exportAll, listSets, type SetRecord } from '../data/db'
import type { ModelSize } from '../pose/tracker'
import { Live } from './Live'
import { Result, SetView } from './Result'
import { VideoFile } from './VideoFile'
import { unlockAudio } from './audio'

export interface Settings { exerciseId: ExerciseId; weightKg: number; countdown: number; facing: 'environment' | 'user'; model: ModelSize }
const DEFAULTS: Settings = { exerciseId: 'pushup', weightKg: 0, countdown: 10, facing: 'environment', model: 'full' }
const load = (): Settings => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('settings') ?? '{}') } } catch { return DEFAULTS } }

type Screen = { name: 'home' } | { name: 'live' } | { name: 'video'; file: File } | { name: 'result'; frames: PoseFrame[]; source: 'live' | 'video' } | { name: 'set'; set: SetRecord }

export function App() {
  const [s, setS] = useState(load)
  const [screen, setScreen] = useState<Screen>({ name: 'home' })
  const [sets, setSets] = useState<SetRecord[]>([])
  const refresh = useCallback(() => { listSets().then(setSets, () => setSets([])) }, [])
  useEffect(refresh, [refresh])
  useEffect(() => { try { localStorage.setItem('settings', JSON.stringify(s)) } catch { /* privater Modus */ } }, [s])
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((o) => ({ ...o, [k]: v }))
  const home = () => { refresh(); setScreen({ name: 'home' }) }
  const ex = exerciseById(s.exerciseId)

  if (screen.name === 'live') return <Live settings={s} onDone={(frames) => setScreen({ name: 'result', frames, source: 'live' })} onCancel={home} />
  if (screen.name === 'video') return <VideoFile file={screen.file} settings={s} onDone={(frames) => setScreen({ name: 'result', frames, source: 'video' })} onCancel={home} />
  if (screen.name === 'result') return <Result exercise={ex} weightKg={s.weightKg} source={screen.source} frames={screen.frames} analysis={analyzeSet(ex, screen.frames)} onDone={home} />
  if (screen.name === 'set') return (
    <main>
      <header className="bar"><button className="quiet" onClick={home}>Zurück</button></header>
      <SetView exercise={exerciseById(screen.set.exerciseId)} weightKg={screen.set.weightKg} analysis={screen.set.analysis} />
      <p className="muted">{[screen.set.measuredReps === screen.set.actualReps ? 'Zählung bestätigt' : `Zählung korrigiert von ${screen.set.measuredReps} auf ${screen.set.actualReps}`, screen.set.toFailure ? 'Bis zum Versagen' : screen.set.feltRir !== null && `Gefühltes RIR: ${screen.set.feltRir === 5 ? '5 oder mehr' : screen.set.feltRir}`, screen.set.note].filter(Boolean).join(' · ')}</p>
      <button className="danger" onClick={() => deleteSet(screen.set.id).then(home)}>Satz löschen</button>
    </main>
  )

  return (
    <main>
      <h1>Neuer Satz</h1>
      <div className="choices" role="radiogroup" aria-label="Übung">
        {EXERCISES.map((e) => <button key={e.id} role="radio" aria-checked={e.id === s.exerciseId} onClick={() => set('exerciseId', e.id)}>{e.name}</button>)}
      </div>
      <p className="muted">{ex.hint}</p>
      <div className="fields">
        <label>{s.exerciseId === 'pushup' || s.exerciseId === 'pullup' ? 'Zusatzgewicht in kg' : 'Gewicht in kg'}
          <input id="weight" type="number" inputMode="decimal" min={0} step={0.5} value={s.weightKg || ''} placeholder="0" onChange={(e) => set('weightKg', Math.max(0, +e.target.value || 0))} />
        </label>
        <label>Vorlauf
          <select id="countdown" value={s.countdown} onChange={(e) => set('countdown', +e.target.value)}>{[3, 5, 10, 15, 20, 30].map((n) => <option key={n} value={n}>{n} Sekunden</option>)}</select>
        </label>
        <label>Kamera
          <select id="facing" value={s.facing} onChange={(e) => set('facing', e.target.value as Settings['facing'])}><option value="environment">Rückseite</option><option value="user">Vorderseite</option></select>
        </label>
        <label>Modell
          <select id="model" value={s.model} onChange={(e) => set('model', e.target.value as ModelSize)}><option value="full">Genau</option><option value="lite">Schnell</option></select>
        </label>
      </div>
      <button className="primary" onClick={() => { unlockAudio(); setScreen({ name: 'live' }) }}>Kamera öffnen</button>
      <label className="filebtn">Video auswerten
        <input id="file" type="file" accept="video/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) setScreen({ name: 'video', file: f }) }} />
      </label>

      {sets.length > 0 && <section>
        <div className="row"><h2>Letzte Sätze</h2><button className="quiet" onClick={shareExport}>Exportieren</button></div>
        <ul className="list">{sets.slice(0, 50).map((r) => (
          <li key={r.id}><button onClick={() => setScreen({ name: 'set', set: r })}>
            <span><b>{exerciseById(r.exerciseId).name}</b><small>{new Date(r.createdAt).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></span>
            <span className="num">{r.actualReps} Wdh.{r.weightKg ? ` · ${r.weightKg.toLocaleString('de-DE')} kg` : ''}</span>
          </button></li>))}
        </ul>
      </section>}
    </main>
  )
}

async function shareExport() {
  const file = new File([await exportAll()], `tempo_${new Date().toLocaleDateString('sv')}.json`, { type: 'application/json' })
  if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }).catch(() => {}); return }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file); a.download = file.name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
