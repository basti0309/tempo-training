import { useMemo, type ReactNode } from 'react'
import { exerciseById, hasCamera } from '../core/exercises'
import { gearOf } from '../core/gear'
import { aimFor, planFor, type Aim } from '../core/plan'
import type { KnownSet } from '../core/reserve'
import type { ExerciseId } from '../core/types'
import type { SetRecord } from '../data/db'
import { Barbell } from './Barbell'
import { MiniBars } from './Bars'
import { ExercisePicker } from './ExercisePicker'
import { rirText, setText } from './format'
import { Rest, REST_END } from './Rest'
import { Weight } from './Weight'

const AIM: Record<Exclude<Aim['kind'], 'reps'>, string> = { warmup: 'Aufwärmen, locker', new: 'Erster Satz, taste dich heran', heavy: 'Schwerer als dein bisheriges Können', light: 'Sehr leicht für dich' }

interface Props {
  /** Eigene Übungen aus dem Plan */
  own: ExerciseId[]
  /** Leiste mit dem heutigen Tag aus dem Plan */
  strip: ReactNode
  /** Im Plan: Nummer des Satzes ohne Aufwärmen und ein Satz zum Bereich */
  planned: { n: number; note: string } | null
  exerciseId: ExerciseId; sets: SetRecord[]; past: KnownSet[]; weightKg: number; targetRir: number | null; rest: number
  toast: { text: string; best: boolean } | null
  onExercise: (id: ExerciseId) => void; onWeight: (kg: number) => void; onStart: () => void; onManual: (reps: number) => void; onOptions: () => void; onRest: () => void; onSet: (s: SetRecord) => void; onUndo: () => void
}

/** Startseite: Übung, Gewicht, starten. Die Pause läuft hier mit. */
export function Train({ exerciseId: id, sets, past, weightKg, targetRir, rest, toast, own, strip, planned, ...on }: Props) {
  const p = useMemo(() => planFor(sets, id), [sets, id])
  const aim = aimFor(p, past, id, weightKg, targetRir ?? 1), gear = gearOf(id), camera = hasCamera(id), hint = exerciseById(id).hint
  const n = p.today.length, since = sets[0] ? Date.parse(sets[0].createdAt) : 0, resting = since > 0 && Date.now() - since < REST_END * 1000
  const same = p.before[n], no = planned?.n ?? n + 1, warm = planned && aim.kind === 'warmup'
  const manual = same?.weightKg === weightKg ? same.actualReps : aim.kind === 'reps' ? aim.reps : p.today[n - 1]?.actualReps ?? same?.actualReps ?? 8
  return (
    <div className="view train">
      {(resting || toast) && <div className="top">
        {resting && <Rest since={since} goal={rest} onEdit={on.onRest} />}
        {toast && <div className={`toast ${toast.best ? 'best' : ''}`} role="status"><span>{toast.text}</span><button onClick={on.onUndo}>Rückgängig</button></div>}
      </div>}
      <ExercisePicker value={id} own={own} sets={sets} onChange={on.onExercise} />
      {strip}
      <div className="field">
        <Weight key={id} id={id} value={weightKg} onChange={on.onWeight} label={gear === 'body' ? 'Zusatzgewicht in kg' : 'Gewicht in kg'} />
        <p className="aim">{aim.kind === 'reps' ? `Ziel ${aim.reps} Wdh.${targetRir === null ? '' : `, dann noch ${targetRir} drin`}` : AIM[aim.kind]}</p>
        {planned?.note && !warm && <p className="range">{planned.note}</p>}
        {gear === 'bar' ? <Barbell weightKg={weightKg} /> : <p>{gear === 'body' ? (weightKg ? 'Zusatzgewicht' : 'Ohne Zusatzgewicht') : [gear === 'dumbbell' && 'Gewicht einer Kurzhantel.', hint].filter(Boolean).join(' ')}</p>}
      </div>
      <div className="cards" ref={(el) => { const c = el?.querySelector<HTMLElement>('.next'); if (el && c) el.scrollLeft = c.offsetLeft - el.offsetLeft - 110 }}>
        {p.today.map((s) => <button key={s.id} className="card" onClick={() => on.onSet(s)}><MiniBars reps={s.analysis.reps} /><span><b>{setText(s)}</b>{rirText(s)}</span></button>)}
        {same ? p.before.slice(n).map((s, i) => <button key={s.id} className={`card old ${i ? '' : 'next'}`} aria-label={`Gewicht vom letzten Mal übernehmen, ${setText(s)}`} onClick={() => on.onWeight(s.weightKg)}><MiniBars reps={s.analysis.reps} /><span><b>{setText(s)}</b>letztes Mal</span></button>)
          : <div className="card old next"><span><b>Satz {no}</b>{p.before.length || n ? '' : 'der erste'}</span></div>}
      </div>
      <div className="foot">
        <button className="primary" onClick={() => (camera ? on.onStart() : on.onManual(manual))}>{warm ? 'Aufwärmsatz' : `Satz ${no}`} {camera ? 'starten' : 'eintragen'}</button>
        <div className="acts">{camera ? <button onClick={() => on.onManual(manual)}>Ohne Kamera eintragen</button> : <span />}<button onClick={on.onOptions}>{!camera ? 'Einstellungen' : targetRir === null ? 'Ohne Stopp' : `Stopp bei ${targetRir} in Reserve`}</button></div>
      </div>
    </div>
  )
}
