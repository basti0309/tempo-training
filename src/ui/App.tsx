import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { finalize, lastSide } from '../core/analyze'
import { exerciseById } from '../core/exercises'
import { planFor, record } from '../core/plan'
import { ReserveModel, shown } from '../core/reserve'
import type { ExerciseId, PoseFrame, SetAnalysis } from '../core/types'
import { asPast, deleteSet, exportAll, listSets, refreshSets, setWeight, type SetRecord } from '../data/db'
import type { ModelSize } from '../pose/tracker'
import { Live, type Fired } from './Live'
import { Overview, ProgressView } from './Progress'
import { Result, SetView } from './Result'
import { Choice, Sheet } from './Sheet'
import { Train } from './Train'
import { VideoFile } from './VideoFile'
import { Weight } from './Weight'
import { sound, unlockAudio } from './audio'
import { clock, kg, rirText } from './format'
import { lastSetSpoken } from './lastSet'

export interface Settings { exerciseId: ExerciseId; targetRir: number | null; facing: 'environment' | 'user'; model: ModelSize; /** Pause je Übung in Sekunden */ rest: Partial<Record<ExerciseId, number>> }
const DEFAULTS: Settings = { exerciseId: 'pushup', targetRir: 2, facing: 'environment', model: 'full', rest: {} }
const load = (): Settings => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('settings') ?? '{}') } } catch { return DEFAULTS } }
const REST = 180
const UNDO_MS = 7000
const EMPTY: SetAnalysis = { channels: [], reps: [], velocityLoss: null, quality: 'gut', fps: 0, coverage: 0 }

interface Done { name: 'result'; exerciseId: ExerciseId; weightKg: number; frames: PoseFrame[]; source: SetRecord['source']; analysis: SetAnalysis; liveReps: number | null; fired: Fired | null; estimated: number | null; reps?: number }
type Screen = { name: 'train' } | { name: 'overview' } | { name: 'live'; /** Zählt neue Versuche nach einem Fehler */ attempt: number } | { name: 'video'; file: File } | Done | { name: 'progress'; id: ExerciseId } | { name: 'set'; set: SetRecord; /** Öffnet beim Zurückgehen wieder den Verlauf */ from?: ExerciseId }

export function App() {
  const [s, setS] = useState(load)
  const [screen, setScreen] = useState<Screen>({ name: 'train' })
  const [sets, setSets] = useState<SetRecord[]>([])
  /** Selbst gewähltes Gewicht. null: Vorschlag aus dem letzten Training */
  const [own, setOwn] = useState<number | null>(null)
  const [sheet, setSheet] = useState<'options' | 'rest' | null>(null)
  const [toast, setToast] = useState<{ text: string; best: boolean; id: string; back: Done } | null>(null), hide = useRef(0)
  const refresh = useCallback(() => listSets().then(setSets, () => setSets([])), [])
  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => { refreshSets().then((n) => { if (n) void refresh() }, () => { /* alte Werte bleiben nutzbar */ }) }, [refresh])
  useEffect(() => { try { localStorage.setItem('settings', JSON.stringify(s)) } catch { /* privater Modus */ } }, [s])
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((o) => ({ ...o, [k]: v }))
  const past = useMemo(() => sets.map(asPast), [sets])
  // sets ist nach Zeit sortiert, der neueste zuerst
  const ex = exerciseById(s.exerciseId), weightKg = own ?? planFor(sets, s.exerciseId).weightKg
  const reserve = (id: ExerciseId, kilo: number) => new ReserveModel(past, id, kilo)
  const train = () => { void refresh(); setScreen({ name: 'train' }) }
  const progress = (id: ExerciseId) => { void refresh(); setScreen({ name: 'progress', id }) }
  const closeSheet = useCallback(() => setSheet(null), [])
  const clearToast = () => { clearTimeout(hide.current); setToast(null) }
  const choose = (id: ExerciseId) => {
    if (id === s.exerciseId) return
    set('exerciseId', id); setOwn(null); clearToast()
    sound.say(lastSetSpoken(sets.find((r) => r.exerciseId === id)))
  }
  const done = (frames: PoseFrame[], source: 'live' | 'video', live: SetAnalysis | null, fired: Fired | null) => {
    let analysis = live ?? EMPTY
    // Scheitert die genaue Auswertung, bleibt der Stand aus dem Satz
    try { analysis = finalize(ex, frames, live).analysis } catch (e) { console.error(e) }
    const tempo = analysis.reps.length ? lastSide(analysis.reps).map((r) => r.conRel) : []
    setScreen({ name: 'result', exerciseId: ex.id, weightKg, frames, source, analysis, liveReps: live ? live.reps.length : source === 'live' ? 0 : null, fired, estimated: tempo.length ? shown(reserve(ex.id, weightKg).estimate(tempo)) : null })
  }
  const saved = async (r: SetRecord, back: Done) => {
    const best = record(sets, r)
    await refresh()
    setOwn(null); setScreen({ name: 'train' })
    setToast({ id: r.id, back, best: !!best, text: best ? `Neuer Bestwert: ${best.value} ${best.unit}${best.unit === 'kg' ? ' geschätzt' : ' möglich'}` : `Gespeichert, ${rirText(r)}` })
    clearTimeout(hide.current); hide.current = window.setTimeout(() => setToast(null), UNDO_MS)
  }
  const undo = async () => { if (!toast) return; const t = toast; clearToast(); await deleteSet(t.id); await refresh(); setScreen(t.back) }

  if (screen.name === 'live') return <Live key={screen.attempt} settings={s} onRetry={() => { unlockAudio(); setScreen({ name: 'live', attempt: screen.attempt + 1 }) }} model={reserve(s.exerciseId, weightKg)} onDone={(frames, live, fired) => done(frames, 'live', live, fired)} onCancel={train} />
  if (screen.name === 'video') return <VideoFile file={screen.file} settings={s} onDone={(frames) => done(frames, 'video', null, null)} onCancel={train} />
  if (screen.name === 'result') return <div className="app"><Result exercise={exerciseById(screen.exerciseId)} weightKg={screen.weightKg} source={screen.source} frames={screen.frames} analysis={screen.analysis} liveReps={screen.liveReps} reps={screen.reps} estimated={screen.estimated} targetRir={screen.source === 'live' ? s.targetRir : null} fired={screen.fired} onSaved={(r) => void saved(r, screen)} onDiscard={train} /></div>
  if (screen.name === 'set') {
    const r = screen.set, leave = () => (screen.from ? progress(screen.from) : train())
    return (
      <div className="app"><main className="view pad">
        <button className="back" onClick={leave}>Zurück</button>
        <p className="muted">{exerciseById(r.exerciseId).name}, {new Date(r.createdAt).toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p>
        <h1 className="big">{r.weightKg ? `${kg(r.weightKg)} kg × ` : ''}{r.actualReps}{r.weightKg ? '' : ' Wdh.'}</h1>
        <p>{[r.toFailure ? 'Bis zum Versagen' : r.feltRir !== null && `Deine Reserve: ${r.feltRir === 5 ? '5 oder mehr' : r.feltRir}`, r.estimatedRir != null && `Schätzung: ${r.estimatedRir === 5 ? '5 oder mehr' : r.estimatedRir}`, r.source === 'manual' ? 'Ohne Kamera eingetragen' : r.measuredReps !== r.actualReps && `Zählung korrigiert von ${r.measuredReps} auf ${r.actualReps}`, r.signal?.kind === 'stop' && `Stopp nach Wiederholung ${r.signal.rep}`, r.note].filter(Boolean).join(' · ')}</p>
        <SetView analysis={r.analysis} />
        <h2>Gewicht korrigieren</h2>
        <Weight value={r.weightKg} onChange={(weightKg) => { setScreen({ ...screen, set: { ...r, weightKg } }); void setWeight(r.id, weightKg) }} />
        <button className="danger" onClick={() => void deleteSet(r.id).then(leave)}>Satz löschen</button>
      </main></div>
    )
  }

  const tab = screen.name === 'train', rest = s.rest[s.exerciseId] ?? REST
  return (
    <div className="app">
      {tab ? <Train exerciseId={s.exerciseId} sets={sets} past={past} weightKg={weightKg} targetRir={s.targetRir} rest={rest} toast={toast}
        onExercise={choose} onWeight={setOwn} onOptions={() => setSheet('options')} onRest={() => setSheet('rest')} onUndo={() => void undo()} onSet={(r) => setScreen({ name: 'set', set: r })}
        onStart={() => { unlockAudio(); clearToast(); setScreen({ name: 'live', attempt: 0 }) }}
        onManual={(reps) => { clearToast(); setScreen({ name: 'result', exerciseId: s.exerciseId, weightKg, frames: [], source: 'manual', analysis: EMPTY, liveReps: null, fired: null, estimated: null, reps }) }} />
        : screen.name === 'progress' ? <ProgressView key={screen.id} exerciseId={screen.id} sets={sets} onBack={() => setScreen({ name: 'overview' })} onSet={(r) => setScreen({ name: 'set', set: r, from: screen.id })} />
        : <Overview sets={sets} past={past} onOpen={progress} />}
      <nav><button aria-current={tab ? 'page' : undefined} onClick={train}>Training</button><button aria-current={tab ? undefined : 'page'} onClick={() => { void refresh(); clearToast(); setScreen({ name: 'overview' }) }}>Fortschritt</button></nav>
      {sheet === 'rest' && <Sheet label="Pausenzeit" onClose={closeSheet}>
        <Choice label={`Pause bei ${ex.name}`} value={rest} options={[90, 120, 180, 240, 300].map((v): [number, string] => [v, clock(v)])} onChange={(v) => { unlockAudio(); set('rest', { ...s.rest, [s.exerciseId]: v }); closeSheet() }} />
        <p className="muted small">Gilt für diese Übung. Am Ende kommt ein Ton, solange die App offen ist.</p>
      </Sheet>}
      {sheet === 'options' && <Sheet label="Einstellungen" onClose={closeSheet}>
        <Choice label="Stopp bei wie vielen in Reserve?" value={s.targetRir} options={[[null, 'Aus'], [0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4']] as [number | null, string][]} onChange={(v) => set('targetRir', v)} />
        <p className="muted small">{s.targetRir === null ? 'Die Reserve wird angezeigt, aber nicht angesagt.' : 'Die App sagt Stopp, sobald du laut Schätzung nur noch so viele schaffst. Jede Wiederholung unter 70 % deiner schnellsten hörst du mit ihrem Wert.'}</p>
        <Choice label="Kamera" value={s.facing} options={[['environment', 'Rückseite'], ['user', 'Vorderseite']]} onChange={(v) => set('facing', v)} />
        <Choice label="Erkennung" value={s.model} options={[['full', 'Genau'], ['lite', 'Schnell']]} onChange={(v) => set('model', v)} />
        <div className="more">
          <label className="filebtn">Video auswerten<input id="file" type="file" accept="video/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) { closeSheet(); setScreen({ name: 'video', file: f }) } }} /></label>
          {sets.length > 0 && <button onClick={shareExport}>Exportieren</button>}
        </div>
        <button className="primary" onClick={closeSheet}>Fertig</button>
      </Sheet>}
    </div>
  )
}

async function shareExport() {
  const file = new File([await exportAll()], `tempo_${new Date().toLocaleDateString('sv')}.json`, { type: 'application/json' })
  if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }).catch(() => {}); return }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file); a.download = file.name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
