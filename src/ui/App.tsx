import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { finalize, lastSide } from '../core/analyze'
import { exerciseById, hasCamera } from '../core/exercises'
import { planFor, record, warmup } from '../core/plan'
import { ReserveModel, shown } from '../core/reserve'
import { aimOf, dayKey, dueDay, lastTraining, open, suggest, workToday, type Day } from '../core/routine'
import type { ExerciseId, PoseFrame, SetAnalysis } from '../core/types'
import { asPast, deleteSet, exportAll, listSets, refreshSets, setDay, setWeight, type SetRecord } from '../data/db'
import { freshToday, loadDays, loadToday, saveDays, saveToday, type Today } from '../data/plan'
import type { ModelSize } from '../pose/tracker'
import { Live, type Fired } from './Live'
import { Overview, ProgressView } from './Progress'
import { Result, SetView } from './Result'
import { DayDone, DayEdit, dayName, DaySheet, DayStrip, PlanTab, rangeNote } from './Routine'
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
type Screen = { name: 'train' | 'plan' | 'overview' } | { name: 'edit'; day: Day } | { name: 'live'; /** Zählt neue Versuche nach einem Fehler */ attempt: number } | { name: 'video'; file: File } | Done | { name: 'progress'; id: ExerciseId } | { name: 'set'; set: SetRecord; /** Öffnet beim Zurückgehen wieder den Verlauf */ from?: ExerciseId }

export function App() {
  const [s, setS] = useState(load)
  const [screen, setScreen] = useState<Screen>({ name: 'train' })
  const [sets, setSets] = useState<SetRecord[]>([])
  /** Selbst gewähltes Gewicht. null: Vorschlag aus dem letzten Training */
  const [own, setOwn] = useState<number | null>(null)
  const [sheet, setSheet] = useState<'options' | 'rest' | 'day' | null>(null)
  const [toast, setToast] = useState<{ text: string; best: boolean; id: string; back: Done } | null>(null), hide = useRef(0)
  const [days, setDays] = useState(loadDays), [today, setToday] = useState<Today>(() => loadToday() ?? freshToday()), opened = useRef(loadToday()?.date ?? '')
  const changeDays = (d: Day[]) => { setDays(d); saveDays(d) }
  const changeToday = (t: Partial<Today>) => setToday((o) => { const n = { ...o, ...t }; saveToday(n); return n })
  const refresh = useCallback(async () => { const l = await listSets().catch(() => []); setSets(l); return l }, [])
  /** Beim ersten Öffnen an einem Tag steht die erste Übung des fälligen Tages bereit */
  const newDay = useCallback((l: SetRecord[]) => {
    const t = freshToday()
    if (opened.current === t.date) return
    opened.current = t.date; saveToday(t); setToday(t)
    const d = dueDay(loadDays(), l), begun = l[0] && dayKey(l[0].createdAt) === t.date
    if (d && !begun) { setS((o) => ({ ...o, exerciseId: d.items[0].id })); setOwn(null) }
  }, [])
  const nowTrain = useRef(true); nowTrain.current = screen.name === 'train'
  useEffect(() => {
    const show = () => { if (!document.hidden && nowTrain.current) void refresh().then(newDay) }
    document.addEventListener('visibilitychange', show)
    return () => document.removeEventListener('visibilitychange', show)
  }, [refresh, newDay])
  useEffect(() => { void refresh().then(newDay) }, [refresh, newDay])
  useEffect(() => { refreshSets().then((n) => { if (n) void refresh() }, () => { /* alte Werte bleiben nutzbar */ }) }, [refresh])
  useEffect(() => { try { localStorage.setItem('settings', JSON.stringify(s)) } catch { /* privater Modus */ } }, [s])
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((o) => ({ ...o, [k]: v }))
  const past = useMemo(() => sets.map(asPast), [sets])
  // sets ist nach Zeit sortiert, der neueste zuerst
  const ex = exerciseById(s.exerciseId), day = today.day === null ? undefined : days.find((d) => d.id === today.day) ?? dueDay(days, sets)
  const item = day?.items.find((i) => i.id === s.exerciseId), target = item ? aimOf(item, s.targetRir) : s.targetRir, plan = item && suggest(sets, item, s.targetRir)
  const weightKg = own ?? plan?.weightKg ?? planFor(sets, s.exerciseId).weightKg
  const todo = day ? open(day, sets, today.skip, s.targetRir) : [], next = todo.find((i) => i.id !== s.exerciseId) ?? todo[0]
  const finished = !!day && !today.more && !todo.length && day.items.some((i) => workToday(sets, i.id, aimOf(i, s.targetRir)).length)
  /** Eigene Übungen, die es schon gibt */
  const mine = useMemo(() => [...new Set([...days.flatMap((d) => d.items.map((i) => i.id)), ...sets.map((x) => x.exerciseId)])].filter((id) => id.startsWith('own:')), [days, sets])
  const reserve = (id: ExerciseId, kilo: number) => new ReserveModel(past, id, kilo)
  const train = () => { void refresh(); setScreen({ name: 'train' }) }
  const progress = (id: ExerciseId) => { void refresh(); setScreen({ name: 'progress', id }) }
  const closeSheet = useCallback(() => setSheet(null), [])
  const clearToast = () => { clearTimeout(hide.current); setToast(null) }
  const choose = (id: ExerciseId, before = '') => {
    if (id === s.exerciseId) return
    set('exerciseId', id); setOwn(null)
    sound.say(before + lastSetSpoken(sets.find((r) => r.exerciseId === id)))
  }
  const done = (frames: PoseFrame[], source: 'live' | 'video', live: SetAnalysis | null, fired: Fired | null) => {
    let analysis = live ?? EMPTY
    // Scheitert die genaue Auswertung, bleibt der Stand aus dem Satz
    try { analysis = finalize(ex, frames, live).analysis } catch (e) { console.error(e) }
    const tempo = analysis.reps.length ? lastSide(analysis.reps).map((r) => r.conRel) : []
    setScreen({ name: 'result', exerciseId: ex.id, weightKg, frames, source, analysis, liveReps: live ? live.reps.length : source === 'live' ? 0 : null, fired, estimated: tempo.length ? shown(reserve(ex.id, weightKg).estimate(tempo)) : null })
  }
  const saved = async (r: SetRecord, back: Done) => {
    const it = day?.items.find((i) => i.id === r.exerciseId), aim = it ? aimOf(it, s.targetRir) : s.targetRir
    const best = record(sets, r), l = await refresh()
    setOwn(null); setScreen({ name: 'train' })
    setToast({ id: r.id, back, best: !!best, text: best ? `Neuer Bestwert: ${best.value} ${best.unit}${best.unit === 'kg' ? ' geschätzt' : ' möglich'}` : `Gespeichert, ${rirText(r)}${day && r.dayId && warmup(r, aim) ? ', Aufwärmen' : ''}` })
    clearTimeout(hide.current); hide.current = window.setTimeout(() => setToast(null), UNDO_MS)
    // Mit dem letzten Satz einer Übung steht die nächste schon da, bevor die Pause vorbei ist
    if (day && it && workToday(l, it.id, aim).length === it.sets && !warmup(r, aim)) {
      const n = open(day, l, today.skip, s.targetRir)[0]
      if (n) choose(n.id, `Als Nächstes ${exerciseById(n.id).name}. `)
      else if (!today.more) sound.say(`${day.name} geschafft`)
    }
  }
  const undo = async () => { if (!toast) return; const t = toast; clearToast(); await deleteSet(t.id); await refresh(); set('exerciseId', t.back.exerciseId); setOwn(t.back.weightKg); setScreen(t.back) }

  if (screen.name === 'live') return <Live key={screen.attempt} settings={{ ...s, targetRir: target }} onRetry={() => { unlockAudio(); setScreen({ name: 'live', attempt: screen.attempt + 1 }) }} model={reserve(s.exerciseId, weightKg)} onDone={(frames, live, fired) => done(frames, 'live', live, fired)} onCancel={train} />
  if (screen.name === 'video') return <VideoFile file={screen.file} settings={s} onDone={(frames) => done(frames, 'video', null, null)} onCancel={train} />
  if (screen.name === 'result') return <div className="app"><Result exercise={exerciseById(screen.exerciseId)} weightKg={screen.weightKg} source={screen.source} frames={screen.frames} analysis={screen.analysis} liveReps={screen.liveReps} reps={screen.reps} estimated={screen.estimated} dayId={day?.items.some((i) => i.id === screen.exerciseId) ? day.id : undefined} targetRir={screen.source === 'live' ? target : null} fired={screen.fired} onSaved={(r) => void saved(r, screen)} onDiscard={train} /></div>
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
        <Weight id={r.exerciseId} value={r.weightKg} onChange={(weightKg) => { setScreen({ ...screen, set: { ...r, weightKg } }); void setWeight(r.id, weightKg) }} />
        <button className="danger" onClick={() => void deleteSet(r.id).then(leave)}>Satz löschen</button>
      </main></div>
    )
  }

  // Ein Tag ohne Übungen wird nie gespeichert
  const change = (d: Day) => { changeDays((days.some((x) => x.id === d.id) ? days.map((x) => (x.id === d.id ? d : x)) : [...days, d]).filter((x) => x.items.length)); setScreen({ name: 'edit', day: d }) }
  /** Nach Änderungen am Plan: Vor dem ersten Satz des Tages passt sich die Übung an */
  const leavePlan = (l: Day[], list = sets) => { const d = today.day === null ? undefined : l.find((x) => x.id === today.day) ?? dueDay(l, list); if (d && !(list[0] && dayKey(list[0].createdAt) === dayKey(new Date()))) { set('exerciseId', d.items[0].id); setOwn(null) } }
  const adopt = async (d: Day) => { await setDay(lastTraining(sets).map((r) => r.id), d.id).catch(() => { /* der Tag gilt trotzdem */ }); const l = [...days.filter((x) => x.id !== d.id), d]; changeDays(l); leavePlan(l, await refresh()); setScreen({ name: 'plan' }) }
  const endEdit = () => { const l = days.map((d, k) => (d.name.trim() ? d : { ...d, name: dayName(k) })); changeDays(l); leavePlan(l) }
  const go = (name: 'train' | 'plan' | 'overview') => { if (screen.name === 'edit') endEdit(); if (name !== 'train') clearToast(); void refresh(); setScreen({ name }) }
  const pickDay = (id: string | null) => { changeToday({ day: id, skip: [], more: false }); const d = days.find((x) => x.id === id), f = d && open(d, sets, [], s.targetRir)[0]; if (f) choose(f.id); if (!d) closeSheet() }
  const skipIt = (id: ExerciseId) => {
    const skip = today.skip.includes(id) ? today.skip.filter((x) => x !== id) : [...today.skip, id], n = day && open(day, sets, skip, s.targetRir)[0]
    changeToday({ skip }); if (n && id === s.exerciseId && skip.includes(id)) choose(n.id)
  }
  const tab = screen.name === 'train' ? 'train' : screen.name === 'plan' || screen.name === 'edit' ? 'plan' : 'overview', rest = s.rest[s.exerciseId] ?? REST
  return (
    <div className="app">
      {screen.name === 'plan' ? <PlanTab days={days} due={dueDay(days, sets)} sets={sets} target={s.targetRir} onEdit={(d) => setScreen({ name: 'edit', day: d })} onAdopt={(d) => void adopt(d)} onNew={() => setScreen({ name: 'edit', day: { id: crypto.randomUUID(), name: dayName(days.length), items: [] } })} />
        : screen.name === 'edit' ? <DayEdit key={screen.day.id} day={screen.day} own={mine} target={s.targetRir} from={lastTraining(sets).some((r) => r.dayId) ? [] : lastTraining(sets)} onChange={change} onAdopt={(d) => void adopt(d)} onDelete={() => { const l = days.filter((d) => d.id !== screen.day.id); changeDays(l); leavePlan(l); setScreen({ name: 'plan' }) }} onBack={() => go('plan')} />
        : tab === 'train' && finished ? <DayDone day={day} next={days[(days.findIndex((d) => d.id === day.id) + 1) % days.length]} sets={sets} target={s.targetRir} skip={today.skip} toast={toast} onUndo={() => void undo()} onMore={() => changeToday({ more: true })} />
        : tab === 'train' ? <Train own={mine} planned={item ? { n: workToday(sets, item.id, target).length + 1, note: rangeNote(item, plan!, own !== null) } : null}
        strip={days.length > 0 && <DayStrip day={day} sets={sets} target={s.targetRir} current={s.exerciseId} warm={!!plan?.warm && weightKg <= plan.weightKg} next={next} skip={today.skip} onOpen={() => setSheet('day')} onNext={() => next && choose(next.id)} />}
        exerciseId={s.exerciseId} sets={sets} past={past} weightKg={weightKg} targetRir={target} rest={rest} toast={toast}
        onExercise={(id) => { clearToast(); choose(id) }} onWeight={setOwn} onOptions={() => setSheet('options')} onRest={() => setSheet('rest')} onUndo={() => void undo()} onSet={(r) => setScreen({ name: 'set', set: r })}
        onStart={() => { unlockAudio(); clearToast(); setScreen({ name: 'live', attempt: 0 }) }}
        onManual={(reps) => { clearToast(); setScreen({ name: 'result', exerciseId: s.exerciseId, weightKg, frames: [], source: 'manual', analysis: EMPTY, liveReps: null, fired: null, estimated: null, reps }) }} />
        : screen.name === 'progress' ? <ProgressView key={screen.id} exerciseId={screen.id} sets={sets} onBack={() => setScreen({ name: 'overview' })} onSet={(r) => setScreen({ name: 'set', set: r, from: screen.id })} />
        : <Overview sets={sets} past={past} onOpen={progress} />}
      <nav>{([['train', 'Training'], ['plan', 'Plan'], ['overview', 'Fortschritt']] as const).map(([k, text]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => go(k)}>{text}</button>)}</nav>
      {sheet === 'day' && <DaySheet day={day} days={days} sets={sets} target={s.targetRir} current={s.exerciseId} skip={today.skip} onClose={closeSheet} onDay={pickDay} onSkip={skipIt} onPick={(id) => { if (today.skip.includes(id)) changeToday({ skip: today.skip.filter((x) => x !== id) }); choose(id); closeSheet() }} />}
      {sheet === 'rest' && <Sheet label="Pausenzeit" onClose={closeSheet}>
        <Choice label={`Pause bei ${ex.name}`} value={rest} options={[90, 120, 180, 240, 300].map((v): [number, string] => [v, clock(v)])} onChange={(v) => { unlockAudio(); set('rest', { ...s.rest, [s.exerciseId]: v }); closeSheet() }} />
        <p className="muted small">Gilt für diese Übung. Am Ende kommt ein Ton, solange die App offen ist.</p>
      </Sheet>}
      {sheet === 'options' && <Sheet label="Einstellungen" onClose={closeSheet}>
        <Choice label="Stopp bei wie vielen in Reserve?" value={s.targetRir} options={[[null, 'Aus'], [0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4']] as [number | null, string][]} onChange={(v) => set('targetRir', v)} />
        {item?.rir !== undefined && <p className="small">Für {ex.name} gilt im Plan {item.rir}.</p>}
        <p className="muted small">{s.targetRir === null ? 'Die Reserve wird angezeigt, aber nicht angesagt.' : 'Die App sagt Stopp, sobald du laut Schätzung nur noch so viele schaffst. Jede Wiederholung unter 70 % deiner schnellsten hörst du mit ihrem Wert.'}</p>
        <Choice label="Kamera" value={s.facing} options={[['environment', 'Rückseite'], ['user', 'Vorderseite']]} onChange={(v) => set('facing', v)} />
        <Choice label="Erkennung" value={s.model} options={[['full', 'Genau'], ['lite', 'Schnell']]} onChange={(v) => set('model', v)} />
        <div className="more">
          {hasCamera(s.exerciseId) && <label className="filebtn">Video auswerten<input id="file" type="file" accept="video/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) { closeSheet(); setScreen({ name: 'video', file: f }) } }} /></label>}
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
