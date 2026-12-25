import { useMemo, useRef, useState } from 'react'
import { withoutReps, strike } from '../core/analyze'
import type { Exercise, PoseFrame, Rep, SetAnalysis } from '../core/types'
import { saveSet, type SetRecord } from '../data/db'
import type { Fired } from './Live'
import { SetBars } from './Bars'
import { kg } from './format'
import { Weight } from './Weight'
import { pct, RepChart, sec, UNSURE, type Unit } from './Chart'

function summary(a: SetAnalysis): string {
  const n = a.reps.length
  if (n < 3 || a.velocityLoss === null) return 'Ab drei Wiederholungen zeigt die App, wie stark dein Tempo sinkt.'
  const p = Math.round(a.velocityLoss * 100)
  if (p < 15 && Math.min(...a.reps.map((r) => r.conRel)) < 0.75) return 'Dein Tempo hat geschwankt, am Ende warst du wieder fast so schnell wie am besten.'
  if (p < 8) return 'Dein Tempo blieb bis zum Ende nahezu gleich.'
  return `Deine letzte Wiederholung war ${p} % langsamer als deine schnellste${a.reps[n - 1].side ? ' auf dieser Seite' : ''}.`
}

/** Etwa „Links vorn 10, rechts vorn 9“, in der Reihenfolge im Satz */
function sides(reps: Rep[]): string {
  const order = [...new Set(reps.map((r) => r.side))].map((s) => `${s === 'l' ? 'links' : 'rechts'} vorn ${reps.filter((r) => r.side === s).length}`).join(', ')
  return order[0].toUpperCase() + order.slice(1)
}

const QUALITY = {
  gut: 'Körperpunkte durchgehend erkannt, Signale stimmen überein.',
  eingeschränkt: 'Teilweise verdeckt oder zu wenige Bilder. Einzelne Werte können abweichen.',
  unbrauchbar: 'Zu wenig erkannt. Prüfe Bildausschnitt, Licht und ob ein Arm oder die Schultern sichtbar sind.',
}

/** Messung eines gespeicherten Satzes im Detail */
export function SetView({ analysis: a }: { analysis: SetAnalysis }) {
  const [unit, setUnit] = useState<Unit>('tempo')
  return (
    <>
      {a.reps.length > 0 && <p className="lead">{summary(a)}</p>}
      {a.reps.some((r) => r.side) && <p>{sides(a.reps)}</p>}
      {a.reps.length > 0 && <>
        <div className="seg" role="radiogroup" aria-label="Einheit">
          <button role="radio" aria-checked={unit === 'tempo'} onClick={() => setUnit('tempo')}>Tempo</button>
          <button role="radio" aria-checked={unit === 'sekunden'} onClick={() => setUnit('sekunden')}>Sekunden</button>
        </div>
        <RepChart reps={a.reps} unit={unit} />
        <p className="muted small">{unit === 'tempo' ? `100 % ist deine schnellste Wiederholung in diesem Satz${a.reps.some((r) => r.side) ? ', je Seite' : ''}.` : 'Lange Balken bedeuten langsame Bewegung.'}</p>
        <details><summary>Alle Werte</summary>
          <table><thead><tr><th>Wdh.</th><th>Konz.</th><th>Exz.</th><th>Tempo</th><th>Umfang</th></tr></thead>
            <tbody>{a.reps.map((r) => <tr key={r.n}><td>{r.n}{r.confidence < UNSURE ? ' (unsicher)' : ''}</td><td>{sec(r.conDur)}</td><td>{sec(r.eccDur)}</td><td>{pct(r.conRel)}</td><td>{pct(r.rom)}</td></tr>)}</tbody>
          </table>
          <p className="muted small">Messqualität {a.quality}. {QUALITY[a.quality]} {Math.round(a.fps)} Bilder/s, Person in {pct(a.coverage)} der Bilder erkannt.</p>
        </details>
      </>}
    </>
  )
}

interface Props {
  exercise: Exercise; weightKg: number; analysis: SetAnalysis; liveReps: number | null; targetRir: number | null; fired: Fired | null; frames: PoseFrame[]
  source: SetRecord['source']
  /** Vorbelegung ohne Kamera */
  reps?: number
  /** Geschätzte Reserve am Ende, 5 steht für „5 oder mehr“ */
  estimated: number | null
  /** Tag im Plan, zu dem der Satz gehört */
  dayId?: string
  onSaved: (s: SetRecord) => void; onDiscard: () => void
}

/** Nach dem Satz: Ein Tipp auf die Reserve speichert. Korrigieren geht vorher über „Ändern“. */
export function Result({ exercise, weightKg: start, analysis, liveReps, targetRir, fired, frames, source, reps = 0, estimated, dayId, onSaved, onDiscard }: Props) {
  const measured = analysis.reps.length, manual = source === 'manual'
  // fewer: Anzahl aus dem Minusknopf. picked: selbst gewählte Messungen, sie gehen vor.
  const [fewer, setFewer] = useState(0), [picked, setPicked] = useState<number[] | null>(null), [missed, setMissed] = useState(manual ? reps : 0)
  const [weightKg, setWeightKg] = useState(start), [note, setNote] = useState('')
  const [open, setOpen] = useState(manual || !measured), [error, setError] = useState(''), busy = useRef(false)
  // Genau eine mehr erkannt als geschafft: Das war der gescheiterte Versuch, also nichts mehr in Reserve.
  // Eine eigene Auswahl geht vor, falls sich die Messung verzählt hat.
  const extra = missed === 0 && (picked ? picked.length === 1 && picked[0] === analysis.reps[measured - 1]?.n : fewer === 1)
  const removed = useMemo(() => picked ?? strike(analysis.reps, fewer, extra), [analysis, picked, fewer, extra])
  const total = measured - removed.length + missed
  /** Ohne vorherige Korrektur ist die letzte erkannte Wiederholung der gescheiterte Versuch */
  const drops = !manual && measured > 0 && !missed && !removed.length
  const less = () => {
    if (missed > 0) { setMissed(missed - 1); return }
    if (picked) setPicked([...picked, ...strike(analysis.reps.filter((r) => !picked.includes(r.n)), 1, false)])
    else setFewer(Math.min(measured, fewer + 1))
  }
  const more = () => {
    if (picked?.length) setPicked(picked.slice(0, -1))
    else if (!picked && fewer) setFewer(fewer - 1)
    else setMissed(missed + 1)
  }
  const toggle = (n: number) => setPicked(removed.includes(n) ? removed.filter((x) => x !== n) : [...removed, n])
  const save = async (rir: number | 'fail') => {
    if (busy.current || (total === 0 && rir !== 'fail')) return
    busy.current = true; setError('')
    const failed = rir === 'fail'
    // War nur eine zu viel gezählt, entfällt die unsicherste. Beim Versagen entfällt der letzte Versuch.
    const out = picked ?? strike(analysis.reps, drops && failed ? 1 : fewer, failed), final = withoutReps(analysis, new Set(out))
    try {
      onSaved(await saveSet({ exerciseId: exercise.id, weightKg, source, analysis: final, measuredReps: measured, liveReps, actualReps: final.reps.length + missed, feltRir: failed ? 0 : rir, toFailure: failed, estimatedRir: estimated, targetRir, signal: fired, note: note.trim(), ...(dayId && { dayId }) }, frames))
    } catch (e) { busy.current = false; setError(`${(e as Error)?.name ?? ''} ${(e as Error)?.message ?? e}`.trim() || 'Unbekannter Fehler') }
  }
  return (
    <div className="view rate">
      <header><h1><small>{exercise.name}</small>{weightKg ? `${kg(weightKg)} kg × ` : ''}{total}{weightKg ? '' : ' Wdh.'}</h1>
        {manual ? <button onClick={onDiscard}>Abbrechen</button> : <button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Fertig' : 'Ändern'}</button>}</header>
      {open && <div className="fix">
        <div className="weight reps" role="group" aria-label="Geschaffte Wiederholungen">
          <button aria-label="Eine weniger" disabled={total === 0} onClick={less}>−</button>
          <label aria-live="polite"><output>{total}</output><span>Wdh.</span></label>
          <button aria-label="Eine mehr" onClick={more}>+</button>
        </div>
        <Weight id={exercise.id} value={weightKg} onChange={setWeightKg} />
        {!manual && <p className="muted small">Gemessen: {measured}{missed > 0 ? `, ${missed} nicht erkannt` : ''}. Zähle nur geschaffte Wiederholungen.</p>}
        {removed.length > 0 && <>
          <p className="small">{picked ? 'Tippe, um die Auswahl zu ändern.' : `Gestrichen ist ${extra ? 'der letzte Versuch' : 'die unsicherste Messung'}. Tippe, um eine andere zu wählen.`}</p>
          <div className="chips">{analysis.reps.map((r) => <button key={r.n} aria-pressed={!removed.includes(r.n)} aria-label={`Wiederholung ${r.n}, ${sec(r.conDur)}`} onClick={() => toggle(r.n)}><b>{r.n}</b><small>{sec(r.conDur)}</small></button>)}</div>
        </>}
        <label className="note">Notiz<input id="note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></label>
        {!manual && <button className="danger" onClick={onDiscard}>Satz verwerfen</button>}
      </div>}
      {!open && <SetBars reps={analysis.reps} left={Math.min(4, estimated ?? 0)} keep={0} max={16} />}
      <h2 id="rirq">Wie viele wären noch gegangen?</h2>
      {error && <p role="alert" className="warn">Speichern fehlgeschlagen. Prüfe den freien Speicher und ob du im privaten Modus surfst. ({error.slice(0, 200)})</p>}
      <div className="rir" role="group" aria-labelledby="rirq">
        {[0, 1, 2, 3, 4, 5].map((n) => <button key={n} disabled={total === 0} onClick={() => save(n)}><b>{n === 5 ? '5+' : n}</b><small>{n === estimated ? 'Schätzung' : n === 0 ? 'keine mehr' : n === 5 ? 'noch viele' : ''}</small></button>)}
      </div>
      <button className={`fail ${extra ? 'on' : ''}`} onClick={() => save('fail')}>{drops ? `Letzte nicht geschafft, also ${measured - 1}` : 'Bis zum Versagen'}</button>
      {extra && <p className="muted small">Eine weniger als erkannt: Der letzte Versuch gilt als nicht geschafft. Hat sich die App nur verzählt, wähle deine Reserve.</p>}
    </div>
  )
}
