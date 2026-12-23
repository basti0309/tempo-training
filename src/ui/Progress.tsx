import { useEffect, useRef, useState } from 'react'
import { axis, progressOf, series, type Metric, type Point } from '../core/progress'
import { EXERCISES, exerciseById } from '../core/exercises'
import type { ExerciseId } from '../core/types'
import type { SetRecord } from '../data/db'
import { pct } from './Chart'

type P = Point<SetRecord>
const LABEL: Record<Metric, string> = { max: 'Maximum', reps: 'Wiederholungen', weight: 'Gewicht', volume: 'Volumen' }
const num = (v: number, digits = 0) => v.toLocaleString('de-DE', { maximumFractionDigits: digits })
const day = (d: Date) => d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) })
const inKg = (m: Metric, metrics: Metric[]) => m === 'max' || m === 'weight' || (m === 'volume' && metrics[0] === 'max')
/** Das Maximum ist geschätzt, deshalb ohne Nachkommastelle */
const round = (v: number, m: Metric) => (m === 'weight' ? v : Math.round(v))
const show = (v: number, m: Metric, metrics: Metric[]) => `${num(round(v, m), 2)} ${inKg(m, metrics) ? 'kg' : 'Wdh.'}`
const setText = (s: SetRecord) => `${s.weightKg ? `${num(s.weightKg, 2)} kg × ` : ''}${s.actualReps}${s.weightKg ? '' : ' Wdh.'}`
const rirText = (s: SetRecord) => (s.toFailure ? 'bis zum Versagen' : s.feltRir === null ? '' : `RIR ${s.feltRir === 5 ? '5+' : s.feltRir}`)

function lead(points: P[], m: Metric, metrics: Metric[], atWeight: number): string {
  if (!points.length) return m === 'max' || m === 'reps' ? 'Für eine Schätzung braucht die App einen Satz mit höchstens 4 in Reserve.' : 'Noch keine Werte.'
  const a = points[0], z = points[points.length - 1], now = show(z.value, m, metrics)
  const what = m === 'max' ? `Dein geschätztes Maximum liegt bei ${now}`
    : m === 'reps' ? `Du schaffst ${atWeight ? `mit ${num(atWeight, 2)} kg Zusatzgewicht ` : ''}etwa ${round(z.value, m)} Wiederholungen`
    : m === 'weight' ? `Dein schwerster Satz im letzten Training: ${now}` : `Volumen im letzten Training: ${now}`
  if (points.length < 2) return `${what}.`
  const d = round(z.value, m) - round(a.value, m), since = `im Training am ${day(a.day.date)}`
  return `${what}, ${d === 0 ? `genauso viel wie ${since}` : `${show(Math.abs(d), m, metrics)} ${d > 0 ? 'mehr' : 'weniger'} als ${since}`}.`.replace('..', '.')
}

function useWidth(start: number) {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(start)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])
  return [box, width] as const
}

/** Ein Punkt je Training, waagerecht nach echtem Datum */
function TrendChart({ points, metric, metrics }: { points: P[]; metric: Metric; metrics: Metric[] }) {
  const [box, width] = useWidth(340), [sel, setSel] = useState<number | null>(null)
  const ticks = axis(points.map((p) => p.value), metric === 'reps' || metric === 'volume')
  const L = 54, R = 14, T = 26, B = 30, H = 230, lo = ticks[0], hi = ticks[ticks.length - 1]
  const t0 = points[0].day.date.getTime(), t1 = points[points.length - 1].day.date.getTime()
  const x = (p: P) => L + 8 + ((p.day.date.getTime() - t0) / (t1 - t0)) * (width - L - R - 8)
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  const last = points.length - 1, at = sel === null ? null : points[sel], mark = sel ?? last
  const nearest = (e: React.PointerEvent) => {
    const px = e.clientX - box.current!.getBoundingClientRect().left
    setSel(points.reduce((b, p, i) => (Math.abs(x(p) - px) < Math.abs(x(points[b]) - px) ? i : b), 0))
  }
  // Beschriftung am Rand nicht abschneiden
  const lx = Math.max(L + 30, Math.min(width - 34, x(points[mark])))
  return (
    <figure>
      <div ref={box} className="plot" onPointerDown={nearest} onPointerMove={nearest} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setSel(null) }}>
        <svg width={width} height={H} role="img" aria-label={`${LABEL[metric]} je Training, von ${show(points[0].value, metric, metrics)} auf ${show(points[last].value, metric, metrics)}. Alle Werte in der Liste darunter.`}>
          {ticks.map((v) => <g key={v}><line className="grid" x1={L} x2={width} y1={y(v)} y2={y(v)} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{num(v, 2)}</text></g>)}
          {at && <line className="axis" x1={x(at)} x2={x(at)} y1={y(at.value)} y2={H - B} />}
          <polyline className="trend" points={points.map((p) => `${x(p)},${y(p.value)}`).join(' ')} />
          {points.map((p, i) => <circle key={p.day.key} className="dot" cx={x(p)} cy={y(p.value)} r={i === mark ? 6 : 4.5} />)}
          <text className="value" x={lx} y={y(points[mark].value) - 13} textAnchor="middle">{show(points[mark].value, metric, metrics)}</text>
          <text x={L} y={H - 8}>{day(points[0].day.date)}</text>
          <text x={width} y={H - 8} textAnchor="end">{day(points[last].day.date)}</text>
        </svg>
      </div>
      <figcaption>{at ? <><b>{day(at.day.date)}</b>: {show(at.value, metric, metrics)}{at.set && metric !== 'weight' ? `, aus ${setText(at.set)}, ${rirText(at.set)}` : ''}</> : 'Tippe auf einen Punkt für das Training.'}</figcaption>
    </figure>
  )
}

export function ProgressView({ exerciseId, sets, onSet, onBack }: { exerciseId: ExerciseId; sets: SetRecord[]; onSet: (s: SetRecord) => void; onBack: () => void }) {
  const p = progressOf(sets, exerciseId), [picked, setMetric] = useState<Metric>(p.metrics[0])
  const metric = p.metrics.includes(picked) ? picked : p.metrics[0]
  const points = series(p, metric), best = points.reduce<P | null>((b, x) => (!b || x.value > b.value ? x : b), null)
  return (
    <main>
      <header className="bar"><button className="quiet" onClick={onBack}>Zurück</button></header>
      <h1>{exerciseById(exerciseId).name}</h1>
      {!p.days.length ? <p className="lead">Noch kein Satz mit dieser Übung.</p> : <>
        <p className="lead">{lead(points, metric, p.metrics, p.atWeight)}</p>
        <dl className="tiles even">
          <div><dt>Bestwert</dt><dd>{best ? num(round(best.value, metric), 2) : '·'}{best && <small> {inKg(metric, p.metrics) ? 'kg' : 'Wdh.'}</small>}</dd></div>
          <div><dt>erreicht am</dt><dd className="word">{best ? day(best.day.date) : '·'}</dd></div>
          <div><dt>Trainings</dt><dd>{p.days.length}</dd></div>
        </dl>
        <div className="seg" role="radiogroup" aria-label="Wert">
          {p.metrics.map((m) => <button key={m} role="radio" aria-checked={m === metric} onClick={() => setMetric(m)}>{LABEL[m]}</button>)}
        </div>
        {points.length > 1 ? <TrendChart key={metric} points={points} metric={metric} metrics={p.metrics} />
          : <p className="muted">{p.days.length > 1 ? 'Für eine Kurve fehlen noch verwertbare Sätze aus einem zweiten Training.' : 'Ab dem zweiten Training siehst du hier deine Kurve.'}</p>}
        {(metric === 'max' || metric === 'reps') && <details><summary>Wie wird das berechnet?</summary>
          <p className="muted small">{metric === 'max'
            ? 'Aus Gewicht, geschafften Wiederholungen und deiner Reserve schätzt die App, was du einmal schaffen würdest: Gewicht × (1 + mögliche Wiederholungen ÷ 30). Es zählt der beste Satz je Training. Es ist eine Schätzung und schwankt mit deiner Angabe zur Reserve. Sätze mit 5+ in Reserve oder mehr als 15 möglichen Wiederholungen sind dafür zu ungenau.'
            : 'Geschaffte Wiederholungen plus deine Reserve, bester Satz je Training. Verglichen werden nur Sätze mit demselben Zusatzgewicht wie zuletzt. Sätze mit 5+ in Reserve sind dafür zu ungenau.'}</p>
        </details>}
        <section>
          <h2>Trainings</h2>
          {[...p.days].reverse().map((d) => (
            <div key={d.key} className="day">
              <h3>{d.date.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}<small>{d.sets.length} {d.sets.length === 1 ? 'Satz' : 'Sätze'} · {show(d.volume, 'volume', p.metrics)} gesamt</small></h3>
              <ul className="list">{d.sets.map((s) => (
                <li key={s.id}><button onClick={() => onSet(s)}>
                  <span className="num"><b>{setText(s)}</b></span>
                  <span className="num muted">{[rirText(s), s.analysis.velocityLoss !== null && `${pct(s.analysis.velocityLoss)} langsamer`].filter(Boolean).join(' · ')}</span>
                </button></li>))}
              </ul>
            </div>))}
        </section>
      </>}
    </main>
  )
}

function Spark({ points }: { points: P[] }) {
  const W = 72, H = 28, v = points.map((p) => p.value), lo = Math.min(...v), hi = Math.max(...v), t0 = points[0].day.date.getTime(), t1 = points[points.length - 1].day.date.getTime()
  const at = (p: P) => [5 + ((p.day.date.getTime() - t0) / (t1 - t0)) * (W - 10), hi === lo ? H / 2 : H - 5 - ((p.value - lo) / (hi - lo)) * (H - 10)]
  const [ex, ey] = at(points[points.length - 1])
  return <svg width={W} height={H} aria-hidden="true"><polyline className="trend" points={points.map((p) => at(p).join(',')).join(' ')} /><circle className="dot" cx={ex} cy={ey} r={4} /></svg>
}

/** Übersicht auf der Startseite, zuletzt trainierte zuerst */
export function ProgressList({ sets, onOpen }: { sets: SetRecord[]; onOpen: (id: ExerciseId) => void }) {
  const used = [...new Set(sets.map((s) => s.exerciseId))].filter((id) => EXERCISES.some((e) => e.id === id))
  return (
    <ul className="list">{used.map((id) => {
      const p = progressOf(sets, id), m = p.metrics[0], points = series(p, m), z = points[points.length - 1]
      if (!p.days.length) return null
      return <li key={id}><button onClick={() => onOpen(id)}>
        <span><b>{exerciseById(id).name}</b><small>{p.days.length === 1 ? '1 Training' : `${p.days.length} Trainings`}, zuletzt {day(p.days[p.days.length - 1].date)}</small></span>
        <span className="trendcell">{points.length > 1 && <Spark points={points} />}<span className="num">{z ? show(z.value, m, p.metrics) : ''}</span></span>
      </button></li>
    })}</ul>
  )
}
