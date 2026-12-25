import { useState } from 'react'
import { CATALOG, exerciseById, hasCamera } from '../core/exercises'
import { aimOf, fromSets, isDone, lastTraining, perLeg, RANGES, versus, workToday, type Day, type Item, type Suggestion } from '../core/routine'
import type { ExerciseId } from '../core/types'
import type { SetRecord } from '../data/db'
import { CreateOwn } from './CreateOwn'
import { kg } from './format'
import { searchExercises } from './search'
import { Choice, Sheet } from './Sheet'

const name = (id: ExerciseId) => exerciseById(id).name
const goal = (i: Item) => `${i.sets} × ${i.lo} bis ${i.hi}`
const date = (iso: string) => new Date(iso).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })
export const dayName = (k: number) => `Tag ${'ABCDEFGHIJ'[k] ?? k + 1}`

/** Ein Satz zum Bereich, oder warum das Gewicht steigen darf */
export function rangeNote(i: Item, s: Suggestion, changed: boolean): string {
  const range = `Im Plan ${i.lo} bis ${i.hi} Wdh.${perLeg(i.id) ? ' je Bein' : ''}`
  if (!s.top || changed) return range
  return `${s.raise ? `${kg(s.raise)} kg mehr` : 'Zeit für die nächste Stufe'}: letztes Mal in allen Sätzen ${i.hi} geschafft`
}

/** Schmale Leiste unter der Übung, jedes Kästchen ein Satz. Ein Tipp zeigt den ganzen Tag. */
export function DayStrip({ day, sets, target, current, warm, next, skip, onOpen, onNext }: { day?: Day; sets: SetRecord[]; target: number | null; current: ExerciseId; warm: boolean; next?: Item; skip: string[]; onOpen: () => void; onNext: () => void }) {
  if (!day) return <div className="strip"><button onClick={onOpen}><span className="row"><span>Freies Training</span><span className="muted">zum Plan</span></span></button></div>
  const item = day.items.find((i) => i.id === current), n = (i: Item) => workToday(sets, i.id, aimOf(i, target)).length
  const text = !item ? 'Übung außerhalb des Plans' : warm ? 'Aufwärmen' : n(item) < item.sets ? `Satz ${n(item) + 1} von ${item.sets}` : 'zusätzlicher Satz'
  return (
    <div className="strip">
      <button onClick={onOpen} aria-label={`${day.name}, ${text}. Ganzen Tag ansehen`}>
        <span className="row"><span><b>{day.name}</b>, {text}</span>{item && next && next.id !== current && <span className="muted">danach {name(next.id)}</span>}</span>
        <span className="segs" aria-hidden="true">{day.items.map((i) => <span key={i.id} className={`${i.id === current ? 'cur' : ''} ${skip.includes(i.id) ? 'skip' : ''}`} style={{ flex: i.sets }}>{Array.from({ length: i.sets }, (_, k) => <i key={k} className={k < n(i) ? 'on' : ''} />)}</span>)}</span>
      </button>
      {!item && next && <button className="cont" onClick={onNext}>Weiter mit {name(next.id)}</button>}
    </div>
  )
}

/** Der heutige Tag. Die Reihenfolge ändert sich, indem man eine andere Übung antippt. */
export function DaySheet({ day, days, sets, target, current, skip, onPick, onSkip, onDay, onClose }: { day?: Day; days: Day[]; sets: SetRecord[]; target: number | null; current: ExerciseId; skip: string[]; onPick: (id: ExerciseId) => void; onSkip: (id: ExerciseId) => void; onDay: (id: string | null) => void; onClose: () => void }) {
  return (
    <Sheet label={day?.name ?? 'Freies Training'} onClose={onClose}>
      <h2>{day?.name ?? 'Freies Training'}</h2>
      {day && <><p className="muted small">Gerät belegt? Tippe eine andere Übung an. Was offen bleibt, kommt danach wieder.</p>
        <ul className="dayl">{day.items.map((i) => {
          const n = workToday(sets, i.id, aimOf(i, target)).length, off = skip.includes(i.id), fin = isDone(sets, i, target)
          return <li key={i.id} className={`${i.id === current ? 'cur' : ''} ${off && !fin ? 'off' : ''}`}>
            <button onClick={() => onPick(i.id)}><b>{name(i.id)}</b><small>{fin ? 'fertig' : off ? 'heute ausgelassen' : n ? `${n} von ${i.sets} Sätzen` : `${goal(i)} Wdh.`}</small></button>
            {!fin && <button className="skipb" aria-label={`${name(i.id)} ${off ? 'doch machen' : 'auslassen'}`} onClick={() => onSkip(i.id)}>{off ? 'Doch machen' : 'Auslassen'}</button>}
          </li>
        })}</ul></>}
      <h2>Heute trainieren</h2>
      <div className="pills" role="radiogroup" aria-label="Heute trainieren">{[...days.map((d): [string | null, string] => [d.id, d.name]), [null, 'Frei'] as [null, string]].map(([id, text]) => <button key={id ?? ''} role="radio" aria-checked={id === (day?.id ?? null)} onClick={() => onDay(id)}>{text}</button>)}</div>
      <button className="primary mt" onClick={onClose}>Fertig</button>
    </Sheet>
  )
}

/** Reiter Plan */
export function PlanTab({ days, due, sets, target, onEdit, onAdopt, onNew }: { days: Day[]; due?: Day; sets: SetRecord[]; target: number | null; onEdit: (d: Day) => void; onAdopt: (d: Day) => void; onNew: () => void }) {
  const last = lastTraining(sets), when = (d: Day) => { const s = sets.find((x) => x.dayId === d.id); return s ? `zuletzt ${date(s.createdAt)}` : 'noch nie trainiert' }
  if (!days.length) {
    const day = last.length ? fromSets(last, dayName(0), target) : null
    return (
      <main className="view">{day && <div className="field take">
        <h1>Dein letztes Training als Plan?</h1><p>{date(last[0].createdAt)}</p>
        <ul>{day.items.map((i) => <li key={i.id}><b>{name(i.id)}</b><span>{goal(i)}</span></li>)}</ul>
        <button className="primary light" onClick={() => onAdopt(day)}>Als {day.name} übernehmen</button>
      </div>}
      <div className="pad">{!day && <h1>Plan</h1>}<p className="muted lead">Gewichte trägst du hier nie ein, sie kommen aus deinem Verlauf. Einen Plan brauchst du nur, wenn du willst.</p><button className={day ? 'quiet' : 'primary'} onClick={onNew}>Tag selbst zusammenstellen</button></div></main>
    )
  }
  return (
    <main className="view pad plantab">
      <h1>Plan</h1>{days.length > 1 && <p className="muted">Die Tage wechseln sich ab, egal an welchem Wochentag du trainierst.</p>}
      {days.map((d) => <button key={d.id} className={`dayc ${d.id === due?.id ? 'due' : ''}`} onClick={() => onEdit(d)} aria-label={`${d.name} bearbeiten`}>
        <span className="row"><b>{d.name}</b><span>{d.id === due?.id ? 'ist dran' : when(d)}</span></span>
        {d.items.map((i) => <span key={i.id} className="row it"><span>{name(i.id)}</span><span>{goal(i)}</span></span>)}
      </button>)}
      <button className="add" onClick={onNew}>Tag hinzufügen</button>
    </main>
  )
}

/** Jede Änderung gilt sofort. from: Sätze des letzten Trainings, falls sie noch zu keinem Tag gehören */
export function DayEdit({ day: d, own, target, from, onChange, onAdopt, onDelete, onBack }: { day: Day; own: ExerciseId[]; target: number | null; from: SetRecord[]; onChange: (d: Day) => void; onAdopt: (d: Day) => void; onDelete: () => void; onBack: () => void }) {
  const [sel, setSel] = useState<string | null>(null), [q, setQ] = useState(''), [sure, setSure] = useState(false)
  const put = (id: string, p: Partial<Item>) => onChange({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...p } : i)) })
  const move = (k: number, by: number) => { const l = [...d.items]; [l[k], l[k + by]] = [l[k + by], l[k]]; onChange({ ...d, items: l }) }
  const add = (id: ExerciseId) => { setQ(''); setSel(null); if (!d.items.some((i) => i.id === id)) onChange({ ...d, items: [...d.items, { id, sets: 3, lo: 8, hi: 12 }] }) }
  const all = [...CATALOG, ...own.map(exerciseById)], found = searchExercises(all, q), rest = found.filter((e) => !d.items.some((i) => i.id === e.id))
  return (
    <main className="view pad edit">
      <div className="row"><button className="back" onClick={onBack}>Zurück</button>{d.items.length > 0 && <button className="back r" onClick={() => (sure ? onDelete() : setSure(true))}>{sure ? 'Wirklich löschen' : 'Tag löschen'}</button>}</div>
      <input className="dname" id="dayname" aria-label="Name des Tages" value={d.name} maxLength={24} enterKeyHint="done" onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} onChange={(e) => onChange({ ...d, name: e.target.value })} />
      {!d.items.length && from.length > 0 && <button className="add" onClick={() => onAdopt({ ...d, items: fromSets(from, '', target).items })}>Letztes Training übernehmen</button>}
      <ul className="items">{d.items.map((i, k) => <li key={i.id} className={sel === i.id ? 'open' : ''}>
        <button className="head" aria-expanded={sel === i.id} onClick={() => setSel(sel === i.id ? null : i.id)}><b>{name(i.id)}</b><span>{goal(i)}</span></button>
        {sel === i.id && <div>
          <Choice label="Sätze ohne Aufwärmen" value={i.sets} options={[1, 2, 3, 4, 5, 6].map((v): [number, string] => [v, String(v)])} onChange={(sets) => put(i.id, { sets })} />
          <Choice label={`Wiederholungen${perLeg(i.id) ? ' je Bein' : ''}`} value={i.lo} options={RANGES.map(([a, b]): [number, string] => [a, `${a} bis ${b}`])} onChange={(v) => { const [lo, hi] = RANGES.find((r) => r[0] === v)!; put(i.id, { lo, hi }) }} />
          <Choice label="Ziel in Reserve" value={i.rir ?? -1} options={[[-1, target === null ? 'wie immer, aus' : `wie immer, ${target}`], [0, '0'], [1, '1'], [2, '2']]} onChange={(v) => put(i.id, { rir: v < 0 ? undefined : v })} />
          <div className="acts"><button disabled={!k} onClick={() => move(k, -1)}>Nach oben</button><button disabled={k === d.items.length - 1} onClick={() => move(k, 1)}>Nach unten</button><button onClick={() => onChange({ ...d, items: d.items.filter((x) => x.id !== i.id) })}>Entfernen</button></div>
        </div>}
      </li>)}</ul>
      <h2>Übung hinzufügen</h2>
      <input className="find" id="add" placeholder="Suchen oder eigene eintippen" aria-label="Übung suchen" autoComplete="off" autoCorrect="off" spellCheck={false} value={q} onChange={(e) => setQ(e.target.value)} />
      <CreateOwn key={String(!found.length)} name={q} found={found} onAdd={add} />
      {[true, false].map((cam) => { const l = rest.filter((e) => hasCamera(e.id) === cam); return l.length > 0 && <div key={String(cam)}><p className="muted small group">{cam ? 'Mit Kamera' : 'Ohne Kamera, du trägst selbst ein'}</p><div className="pills">{l.map((e) => <button key={e.id} onClick={() => add(e.id)}>{e.name}</button>)}</div></div> })}
    </main>
  )
}

/** Steht statt der Startseite, sobald der Tag erledigt ist */
export function DayDone({ day, next, sets, target, skip, toast, onUndo, onMore }: { day: Day; next?: Day; sets: SetRecord[]; target: number | null; skip: string[]; toast: { text: string; best: boolean } | null; onUndo: () => void; onMore: () => void }) {
  const work = (i: Item) => workToday(sets, i.id, aimOf(i, target)), did = day.items.filter((i) => work(i).length), total = did.reduce((n, i) => n + work(i).length, 0), missed = day.items.filter((i) => skip.includes(i.id) && !isDone(sets, i, target))
  return (
    <main className="view donev">
      {toast && <div className="top"><div className={`toast ${toast.best ? 'best' : ''}`} role="status"><span>{toast.text}</span><button onClick={onUndo}>Rückgängig</button></div></div>}
      <div className="field"><h1>{day.name} {missed.length ? 'beendet' : 'geschafft'}</h1><p>{total} {total === 1 ? 'Satz' : 'Sätze'}, im Vergleich zum letzten Mal</p>
        <ul>{did.map((i) => { const l = work(i), v = versus(sets, i, target), top = Math.max(...l.map((s) => s.weightKg))
          return <li key={i.id}><span><b>{name(i.id)}</b><small>{l.every((s) => s.weightKg === top) ? `${top ? `${kg(top)} kg × ` : ''}${l.map((s) => s.actualReps).join(', ')}${top ? '' : ' Wdh.'}` : l.map((s) => `${kg(s.weightKg)} × ${s.actualReps}`).join(', ')}</small></span><strong>{!v ? 'neu' : v.value === 0 ? 'gleich' : `${v.value > 0 ? '+' : '−'}${kg(Math.abs(v.value))} ${v.unit}`}</strong></li> })}</ul>
      </div>
      <div className="pad">
        {missed.length > 0 && <p className="muted">Ausgelassen: {missed.map((i) => name(i.id)).join(', ')}</p>}
        {next && next.id !== day.id && <><h3>Beim nächsten Mal: {next.name}</h3><p>{next.items.map((i) => name(i.id)).join(', ')}</p></>}
        <button className="quiet" onClick={onMore}>Noch einen Satz machen</button>
      </div>
    </main>
  )
}
