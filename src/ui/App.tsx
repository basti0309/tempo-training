import { useCallback, useEffect, useState } from 'react'
import { finalize } from '../core/analyze'
import { exerciseById } from '../core/exercises'
import type { ExerciseId, PoseFrame, SetAnalysis } from '../core/types'
import { learn, NEEDED, READABLE, type StopRule } from '../core/fatigue'
import { asPast, deleteSet, exportAll, listSets, refreshSets, setWeight, type SetRecord } from '../data/db'
import type { ModelSize } from '../pose/tracker'
import { ExercisePicker } from './ExercisePicker'
import { WeightField } from './WeightField'
import { Live, type Fired } from './Live'
import { ProgressList, ProgressView } from './Progress'
import { Result, SetView } from './Result'
import { VideoFile } from './VideoFile'
import { sound, unlockAudio } from './audio'
import { lastSetSpoken, lastSetText } from './lastSet'

export interface Settings { exerciseId: ExerciseId; weightKg: number; targetRir: number | null; facing: 'environment' | 'user'; model: ModelSize }
const DEFAULTS: Settings = { exerciseId: 'pushup', weightKg: 0, targetRir: 2, facing: 'environment', model: 'full' }
const load = (): Settings => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('settings') ?? '{}') } } catch { return DEFAULTS } }

type Screen = { name: 'home' } | { name: 'live' } | { name: 'video'; file: File } | { name: 'result'; frames: PoseFrame[]; source: 'live' | 'video'; analysis: SetAnalysis; liveReps: number | null; fired: Fired | null } | { name: 'progress'; id: ExerciseId } | { name: 'set'; set: SetRecord; /** Öffnet beim Zurückgehen wieder den Verlauf */ from?: ExerciseId }

export function App() {
  const [s, setS] = useState(load)
  const [screen, setScreen] = useState<Screen>({ name: 'home' })
  const [sets, setSets] = useState<SetRecord[]>([])
  const refresh = useCallback(() => { listSets().then(setSets, () => setSets([])) }, [])
  useEffect(refresh, [refresh])
  useEffect(() => { refreshSets().then((n) => { if (n) refresh() }, () => { /* alte Werte bleiben nutzbar */ }) }, [refresh])
  useEffect(() => { try { localStorage.setItem('settings', JSON.stringify(s)) } catch { /* privater Modus */ } }, [s])
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((o) => ({ ...o, [k]: v }))
  const home = () => { refresh(); setScreen({ name: 'home' }) }
  const progress = (id: ExerciseId) => { refresh(); setScreen({ name: 'progress', id }) }
  useEffect(() => { window.scrollTo(0, 0) }, [screen.name])
  const ex = exerciseById(s.exerciseId)
  // sets ist nach Zeit sortiert, der neueste zuerst
  const lastOf = (id: ExerciseId) => sets.find((r) => r.exerciseId === id)
  const choose = (id: ExerciseId) => {
    if (id === s.exerciseId) return
    set('exerciseId', id)
    sound.say(lastSetSpoken(lastOf(id)))
  }

  const rule = s.targetRir === null ? null : learn(sets.map(asPast), s.exerciseId, s.targetRir)

  if (screen.name === 'live') return <Live settings={s} rule={rule} onDone={(frames, live, fired) => setScreen({ name: 'result', frames, source: 'live', analysis: finalize(ex, frames, live).analysis, liveReps: live?.reps.length ?? 0, fired })} onCancel={home} />
  if (screen.name === 'video') return <VideoFile file={screen.file} settings={s} onDone={(frames) => setScreen({ name: 'result', frames, source: 'video', analysis: finalize(ex, frames, null).analysis, liveReps: null, fired: null })} onCancel={home} />
  if (screen.name === 'result') return <Result exercise={ex} weightKg={s.weightKg} onWeight={(kg) => set('weightKg', kg)} source={screen.source} frames={screen.frames} analysis={screen.analysis} liveReps={screen.liveReps} targetRir={screen.source === 'live' ? s.targetRir : null} fired={screen.fired} onDone={home} />
  if (screen.name === 'progress') return <ProgressView exerciseId={screen.id} sets={sets} onBack={home} onSet={(set) => setScreen({ name: 'set', set, from: screen.id })} />
  const leaveSet = () => (screen.name === 'set' && screen.from ? progress(screen.from) : home())
  if (screen.name === 'set') return (
    <main>
      <header className="bar"><button className="quiet" onClick={leaveSet}>Zurück</button></header>
      <SetView exercise={exerciseById(screen.set.exerciseId)} weightKg={screen.set.weightKg} analysis={screen.set.analysis} />
      <p className="muted">{[screen.set.measuredReps === screen.set.actualReps ? 'Zählung bestätigt' : `Zählung korrigiert von ${screen.set.measuredReps} auf ${screen.set.actualReps}`, screen.set.toFailure ? 'Bis zum Versagen' : screen.set.feltRir !== null && `Gefühltes RIR: ${screen.set.feltRir === 5 ? '5 oder mehr' : screen.set.feltRir}`, screen.set.signal && (screen.set.signal.kind === 'stop' ? `Stopp nach Wiederholung ${screen.set.signal.rep}` : `Langsamer ab Wiederholung ${screen.set.signal.rep}`), screen.set.note].filter(Boolean).join(' · ')}</p>
      <div className="fields"><WeightField exerciseId={screen.set.exerciseId} value={screen.set.weightKg} onChange={(weightKg) => { setScreen({ ...screen, set: { ...screen.set, weightKg } }); void setWeight(screen.set.id, weightKg) }} /></div>
      <button className="danger" onClick={() => deleteSet(screen.set.id).then(leaveSet)}>Satz löschen</button>
    </main>
  )

  return (
    <main>
      <h1>Neuer Satz</h1>
      <ExercisePicker value={s.exerciseId} sets={sets} onChange={choose} />
      <div className="row lastrow"><p className="last">{lastSetText(lastOf(s.exerciseId))}</p>{lastOf(s.exerciseId) && <button className="quiet" onClick={() => progress(s.exerciseId)}>Verlauf</button>}</div>
      <p className="muted">{ex.hint}</p>
      <div className="fields">
        <WeightField exerciseId={s.exerciseId} value={s.weightKg} onChange={(kg) => set('weightKg', kg)} />
        <label>Kamera
          <select id="facing" value={s.facing} onChange={(e) => set('facing', e.target.value as Settings['facing'])}><option value="environment">Rückseite</option><option value="user">Vorderseite</option></select>
        </label>
        <label>Modell
          <select id="model" value={s.model} onChange={(e) => set('model', e.target.value as ModelSize)}><option value="full">Genau</option><option value="lite">Schnell</option></select>
        </label>
      </div>
      <h2 className="q" id="target">Aufhören bei wie vielen in Reserve?</h2>
      <div className="rir" role="radiogroup" aria-labelledby="target">
        {[null, 0, 1, 2, 3, 4].map((n) => <button key={String(n)} role="radio" aria-checked={s.targetRir === n} onClick={() => set('targetRir', n)}>{n ?? 'Aus'}</button>)}
      </div>
      <p className="muted small">{ruleText(rule, s.targetRir)}{rule && ' Jede Wiederholung unter 70 % deiner schnellsten hörst du mit ihrem Wert.'}</p>
      <button className="primary" onClick={() => { unlockAudio(); setScreen({ name: 'live' }) }}>Satz starten</button>
      <label className="filebtn">Video auswerten
        <input id="file" type="file" accept="video/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) setScreen({ name: 'video', file: f }) }} />
      </label>

      {sets.length > 0 && <section>
        <h2>Fortschritt</h2>
        <ProgressList sets={sets} onOpen={progress} />
      </section>}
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

function ruleText(r: StopRule | null, target: number | null): string {
  if (!r) return 'Keine Ansage während des Satzes.'
  if (r.at === null) return `Die App lernt dich noch kennen: ${r.sets} von ${NEEDED} passenden Sätzen. Dafür brauchst du bei dieser Übung Sätze mit ${target === 0 ? '0' : `höchstens ${target}`} in Reserve. Bis dahin kommt kein Stopp.`
  if (r.at < READABLE) return `Bei ${target} in Reserve wirst du bisher kaum langsamer. Das Stopp kommt deshalb eher zu spät.`
  return `Sagt Stopp, wenn du ${Math.round(r.at * 100)} % langsamer bist als bei deiner schnellsten Wiederholung. Gelernt aus ${r.sets} Sätzen.`
}

async function shareExport() {
  const file = new File([await exportAll()], `tempo_${new Date().toLocaleDateString('sv')}.json`, { type: 'application/json' })
  if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }).catch(() => {}); return }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file); a.download = file.name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
