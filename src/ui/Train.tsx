import { useMemo } from 'react'
import { exerciseById } from '../core/exercises'
import { aimFor, BARBELL, planFor, type Aim } from '../core/plan'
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
  exerciseId: ExerciseId; sets: SetRecord[]; past: KnownSet[]; weightKg: number; targetRir: number | null; rest: number
  toast: { text: string; best: boolean } | null
  onExercise: (id: ExerciseId) => void; onWeight: (kg: number) => void; onStart: () => void; onManual: (reps: number) => void; onOptions: () => void; onRest: () => void; onSet: (s: SetRecord) => void; onUndo: () => void
}

/** Startseite: Übung, Gewicht, starten. Die Pause läuft hier mit. */
export function Train({ exerciseId: id, sets, past, weightKg, targetRir, rest, toast, ...on }: Props) {
  const p = useMemo(() => planFor(sets, id), [sets, id])
  const aim = aimFor(p, past, id, weightKg, targetRir ?? 1), bar = BARBELL.includes(id), extra = id === 'pushup' || id === 'pullup'
  const n = p.today.length, since = sets[0] ? Date.parse(sets[0].createdAt) : 0, resting = since > 0 && Date.now() - since < REST_END * 1000
  const same = p.before[n]
  const manual = same?.weightKg === weightKg ? same.actualReps : aim.kind === 'reps' ? aim.reps : p.today[n - 1]?.actualReps ?? same?.actualReps ?? 8
  return (
    <div className="view train">
      {(resting || toast) && <div className="top">
        {resting && <Rest since={since} goal={rest} onEdit={on.onRest} />}
        {toast && <div className={`toast ${toast.best ? 'best' : ''}`} role="status"><span>{toast.text}</span><button onClick={on.onUndo}>Rückgängig</button></div>}
      </div>}
      <ExercisePicker value={id} sets={sets} onChange={on.onExercise} />
      <div className="field">
        <Weight key={id} value={weightKg} onChange={on.onWeight} label={extra ? 'Zusatzgewicht in kg' : 'Gewicht in kg'} />
        <p className="aim">{aim.kind === 'reps' ? `Ziel ${aim.reps} Wdh.${targetRir === null ? '' : `, dann noch ${targetRir} drin`}` : AIM[aim.kind]}</p>
        {bar ? <Barbell weightKg={weightKg} /> : <p>{extra ? (weightKg ? 'Zusatzgewicht' : 'Ohne Zusatzgewicht') : exerciseById(id).hint}</p>}
      </div>
      <div className="cards" ref={(el) => { const c = el?.querySelector<HTMLElement>('.next'); if (el && c) el.scrollLeft = c.offsetLeft - el.offsetLeft - 110 }}>
        {p.today.map((s) => <button key={s.id} className="card" onClick={() => on.onSet(s)}><MiniBars reps={s.analysis.reps} /><span><b>{setText(s)}</b>{rirText(s)}</span></button>)}
        {same ? p.before.slice(n).map((s, i) => <button key={s.id} className={`card old ${i ? '' : 'next'}`} aria-label={`Gewicht vom letzten Mal übernehmen, ${setText(s)}`} onClick={() => on.onWeight(s.weightKg)}><MiniBars reps={s.analysis.reps} /><span><b>{setText(s)}</b>letztes Mal</span></button>)
          : <div className="card old next"><span><b>Satz {n + 1}</b>{p.before.length || n ? '' : 'der erste'}</span></div>}
      </div>
      <div className="foot">
        <button className="primary" onClick={on.onStart}>Satz {n + 1} starten</button>
        <div className="acts"><button onClick={() => on.onManual(manual)}>Ohne Kamera eintragen</button><button onClick={on.onOptions}>{targetRir === null ? 'Ohne Stopp' : `Stopp bei ${targetRir} in Reserve`}</button></div>
      </div>
    </div>
  )
}
