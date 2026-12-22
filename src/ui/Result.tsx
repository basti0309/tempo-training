import { useMemo, useState } from 'react'
import { withoutReps } from '../core/analyze'
import type { Exercise, PoseFrame, SetAnalysis } from '../core/types'
import { saveSet } from '../data/db'
import type { Fired } from './Live'
import { pct, RepChart, sec, UNSURE, type Unit } from './Chart'

function summary(a: SetAnalysis): string {
  const n = a.reps.length
  if (n < 3 || a.velocityLoss === null) return 'Ab drei Wiederholungen zeigt die App, wie stark dein Tempo sinkt.'
  const p = Math.round(a.velocityLoss * 100)
  if (p < 15 && Math.min(...a.reps.map((r) => r.conRel)) < 0.75) return 'Dein Tempo hat geschwankt, am Ende warst du wieder in deinem Rhythmus.'
  if (p < 8) return 'Dein Tempo blieb bis zum Ende nahezu gleich.'
  return `Deine letzte Wiederholung war ${p} % langsamer als dein Rhythmus in diesem Satz.`
}

const QUALITY = {
  gut: 'Körperpunkte durchgehend erkannt, Signale stimmen überein.',
  eingeschränkt: 'Teilweise verdeckt oder zu wenige Bilder. Einzelne Werte können abweichen.',
  unbrauchbar: 'Zu wenig erkannt. Prüfe Bildausschnitt, Licht und ob ein Arm oder die Schultern sichtbar sind.',
}

export function SetView({ exercise, weightKg, analysis: a }: { exercise: Exercise; weightKg: number; analysis: SetAnalysis }) {
  const [unit, setUnit] = useState<Unit>('tempo')
  return (
    <>
      <h1>{exercise.name}{weightKg ? `, ${weightKg.toLocaleString('de-DE')} kg` : ''}</h1>
      {a.reps.length > 0 && <p className="lead">{summary(a)}</p>}
      <dl className="tiles">
        <div><dt>Wiederholungen</dt><dd>{a.reps.length}</dd></div>
        <div><dt>Tempoverlust</dt><dd>{a.velocityLoss === null ? '·' : pct(a.velocityLoss)}</dd></div>
        <div><dt>Messqualität</dt><dd className="word">{a.quality}</dd></div>
      </dl>
      <p className="muted small">{QUALITY[a.quality]} {Math.round(a.fps)} Bilder/s, Person in {pct(a.coverage)} der Bilder erkannt.</p>
      {a.reps.length > 0 && <>
        <div className="seg" role="radiogroup" aria-label="Einheit">
          <button role="radio" aria-checked={unit === 'tempo'} onClick={() => setUnit('tempo')}>Tempo</button>
          <button role="radio" aria-checked={unit === 'sekunden'} onClick={() => setUnit('sekunden')}>Sekunden</button>
        </div>
        <RepChart reps={a.reps} unit={unit} />
        <p className="muted small">{unit === 'tempo' ? '100 % ist dein eigener Rhythmus: das höchste Tempo, das du über drei Wiederholungen gehalten hast.' : 'Lange Balken bedeuten langsame Bewegung.'}</p>
        <details><summary>Alle Werte</summary>
          <table><thead><tr><th>Wdh.</th><th>Konz.</th><th>Exz.</th><th>Tempo</th><th>Umfang</th></tr></thead>
            <tbody>{a.reps.map((r) => <tr key={r.n}><td>{r.n}{r.confidence < UNSURE ? ' (unsicher)' : ''}</td><td>{sec(r.conDur)}</td><td>{sec(r.eccDur)}</td><td>{pct(r.conRel)}</td><td>{pct(r.rom)}</td></tr>)}</tbody>
          </table>
        </details>
      </>}
    </>
  )
}

export function Result({ exercise, weightKg, analysis, liveReps, targetRir, fired, frames, source, onDone }: { exercise: Exercise; weightKg: number; analysis: SetAnalysis; liveReps: number | null; targetRir: number | null; fired: Fired | null; frames: PoseFrame[]; source: 'live' | 'video'; onDone: () => void }) {
  const measured = analysis.reps.length
  const [removed, setRemoved] = useState<number[]>([]), [missed, setMissed] = useState(0)
  const [rir, setRir] = useState<number | 'fail' | null>(null), [note, setNote] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  const final = useMemo(() => withoutReps(analysis, new Set(removed)), [analysis, removed])
  const total = final.reps.length + missed
  const less = () => {
    if (missed > 0) { setMissed(missed - 1); return }
    // Vorschlag: zuerst die am unsichersten gemessene Wiederholung streichen
    const left = analysis.reps.filter((r) => !removed.includes(r.n)).sort((x, y) => x.confidence - y.confidence)
    if (left[0]) setRemoved([...removed, left[0].n])
  }
  const more = () => { if (removed.length) setRemoved(removed.slice(0, -1)); else setMissed(missed + 1) }
  const toggle = (n: number) => setRemoved(removed.includes(n) ? removed.filter((x) => x !== n) : [...removed, n])
  const save = async () => {
    if (rir === null) return
    setState('busy')
    try {
      await saveSet({ exerciseId: exercise.id, weightKg, source, analysis: final, measuredReps: measured, liveReps, actualReps: total, feltRir: rir === 'fail' ? 0 : rir, toFailure: rir === 'fail', targetRir, signal: fired, note: note.trim() }, frames)
      onDone()
    } catch { setState('error') }
  }
  return (
    <main>
      <section className="confirm">
        <h1>Satz bestätigen</h1>
        <div className="stepper" role="group" aria-label="Wiederholungen">
          <button aria-label="Eine weniger" disabled={total === 0} onClick={less}>−</button>
          <div aria-live="polite"><output>{total}</output><small>{total === 1 ? 'Wiederholung' : 'Wiederholungen'}</small></div>
          <button aria-label="Eine mehr" onClick={more}>+</button>
        </div>
        <p className="muted small center">{total === measured && !removed.length ? 'Vorschlag aus der Messung' : `Gemessen: ${measured}`}{missed > 0 ? `, ${missed} nicht erkannt` : ''}</p>
        {removed.length > 0 && <>
          <p>Gestrichen ist die unsicherste Messung. Tippe, um eine andere zu wählen.</p>
          <div className="chips">{analysis.reps.map((r) => <button key={r.n} aria-pressed={!removed.includes(r.n)} aria-label={`Wiederholung ${r.n}, ${sec(r.conDur)}`} onClick={() => toggle(r.n)}><b>{r.n}</b><small>{sec(r.conDur)}</small></button>)}</div>
        </>}
        <h2 id="rirq">Wie viele wären noch gegangen?</h2>
        <div className="rir" role="radiogroup" aria-labelledby="rirq">
          {[0, 1, 2, 3, 4, 5].map((n) => <button key={n} role="radio" aria-checked={rir === n} onClick={() => setRir(n)}>{n === 5 ? '5+' : n}</button>)}
          <button className="wide" role="radio" aria-checked={rir === 'fail'} onClick={() => setRir('fail')}>Letzte nicht mehr geschafft</button>
        </div>
        {state === 'error' && <p role="alert" className="warn">Speichern fehlgeschlagen. Prüfe den freien Speicher und ob du im privaten Modus surfst.</p>}
        <button className="primary" disabled={rir === null || state === 'busy'} onClick={save}>{rir === null ? 'Reserve auswählen' : 'Bestätigen und speichern'}</button>
        <label className="note">Notiz, z. B. Kameraposition<input id="note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></label>
      </section>
      <SetView exercise={exercise} weightKg={weightKg} analysis={final} />
      <button className="quiet full" onClick={onDone}>Satz verwerfen</button>
    </main>
  )
}
