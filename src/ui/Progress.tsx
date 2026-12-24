import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { axis, estimatedMax, possible, progressOf, series, type Day, type Metric, type Point } from '../core/progress'
import { EXERCISES, exerciseById } from '../core/exercises'
import type { ExerciseId } from '../core/types'
import type { SetRecord } from '../data/db'
import { accuracy, type KnownSet } from '../core/reserve'
import { MiniBars } from './Bars'
import { rirText, setText } from './format'

type P = Point<SetRecord>
const LABEL: Record<Metric, string> = { max: 'Bestleistung', reps: 'Wiederholungen', weight: 'Gewicht', volume: 'Volumen' }
const num = (v: number, digits = 0) => v.toLocaleString('de-DE', { maximumFractionDigits: digits })
const day = (d: Date) => d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) })
const inKg = (m: Metric, metrics: Metric[]) => m === 'max' || m === 'weight' || (m === 'volume' && metrics[0] === 'max')
/** Das Maximum ist geschätzt, deshalb ohne Nachkommastelle */
const round = (v: number, m: Metric) => (m === 'weight' ? v : Math.round(v))
const show = (v: number, m: Metric, metrics: Metric[]) => `${num(round(v, m), 2)} ${inKg(m, metrics) ? 'kg' : 'Wdh.'}`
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
    <main className="view detail">
      <button className="back" onClick={onBack}>Zurück</button>
      <div className="field">
        <h1>{exerciseById(exerciseId).name}</h1>
        {!p.days.length ? <p className="lead">Noch kein Satz mit dieser Übung.</p> : <>
          {points.length > 0 && <p className="huge"><b>{num(round(points[points.length - 1].value, metric), 2)}</b> {inKg(metric, p.metrics) ? 'kg' : 'Wdh.'}</p>}
          <p>{lead(points, metric, p.metrics, p.atWeight)}{best && points.length > 1 && best !== points[points.length - 1] && ` Bestwert: ${show(best.value, metric, p.metrics)} am ${day(best.day.date)}`}</p>
          {points.length > 1 ? <TrendChart key={metric} points={points} metric={metric} metrics={p.metrics} />
            : <p>{p.days.length > 1 ? 'Für eine Kurve fehlen noch verwertbare Sätze aus einem zweiten Training.' : 'Ab dem zweiten Training siehst du hier deine Kurve.'}</p>}
          <div className="seg" role="radiogroup" aria-label="Wert">
            {p.metrics.map((m) => <button key={m} role="radio" aria-checked={m === metric} onClick={() => setMetric(m)}>{LABEL[m]}</button>)}
          </div>
        </>}
      </div>
      {p.days.length > 0 && <div className="pad">
        <Versus days={p.days} onSet={onSet} />
        <h2>Alle Trainings</h2>
        {[...p.days].reverse().map((d) => (
          <div key={d.key} className="day">
            <h3>{d.date.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
            <div className="cards">{d.sets.map((s) => <button key={s.id} className="card" onClick={() => onSet(s)}><MiniBars reps={s.analysis.reps} /><span><b>{setText(s)}</b>{rirText(s)}</span></button>)}</div>
          </div>))}
        {(p.metrics[0] === 'max' || p.metrics[0] === 'reps') && <details><summary>Wie wird das berechnet?</summary>
          <p className="muted small">{p.metrics[0] === 'max'
            ? 'Bestleistung ist das geschätzte Maximum für eine Wiederholung: Gewicht × (1 + mögliche Wiederholungen ÷ 30). Möglich heißt geschafft plus Reserve, es zählt der beste Satz je Training. Die Schätzung schwankt mit deiner Angabe zur Reserve. Sätze mit 5+ in Reserve oder mehr als 15 möglichen Wiederholungen sind dafür zu ungenau.'
            : 'Geschaffte Wiederholungen plus deine Reserve, bester Satz je Training. Verglichen werden nur Sätze mit demselben Zusatzgewicht wie zuletzt. Sätze mit 5+ in Reserve sind dafür zu ungenau.'}</p>
        </details>}
      </div>}
    </main>
  )
}

/** Letztes Training Satz für Satz gegen ein früheres derselben Übung */
function Versus({ days, onSet }: { days: Day<SetRecord>[]; onSet: (s: SetRecord) => void }) {
  const [picked, setPicked] = useState('')
  if (days.length < 2) return null
  const now = days[days.length - 1], old = days.slice(0, -1), top = (d: Day<SetRecord>) => Math.max(0, ...d.sets.map((s) => estimatedMax(s) ?? possible(s) ?? 0))
  const best = old.reduce((a, b) => (top(b) >= top(a) ? b : a))
  const options = ([['Letztes Mal', old[old.length - 1]], ['Bester Tag', best], ['Anfang', old[0]]] as [string, Day<SetRecord>][]).filter(([, d], i, l) => l.findIndex((x) => x[1] === d) === i)
  const than = old.find((d) => d.key === picked) ?? old[old.length - 1]
  const cell = (s: SetRecord | undefined, k: string) => (s ? <button className={k} onClick={() => onSet(s)}><MiniBars reps={s.analysis.reps} /><b>{setText(s)}</b><br />{rirText(s)}</button> : <span />)
  const diff = (a?: SetRecord, b?: SetRecord) => {
    if (!a || !b) return <span />
    const w = a.weightKg - b.weightKg, n = a.actualReps - b.actualReps, d = w || n
    return <span className={`diff ${d > 0 ? 'up' : ''}`}>{d === 0 ? 'gleich' : `${d > 0 ? '+' : '−'}${num(Math.abs(d), 2)} ${w ? 'kg' : 'Wdh.'}`}</span>
  }
  return <>
    <h2>{now.key === new Date().toLocaleDateString('sv') ? 'Heute' : 'Zuletzt'} im Vergleich</h2>
    {options.length > 1 && <div className="seg" role="radiogroup" aria-label="Vergleich mit">{options.map(([n, d]) => <button key={d.key} role="radio" aria-checked={d === than} onClick={() => setPicked(d.key)}>{n}</button>)}</div>}
    <div className="versus"><span className="muted small">{day(now.date)}</span><span /><span className="muted small">{day(than.date)}</span>
      {Array.from({ length: Math.max(now.sets.length, than.sets.length) }, (_, i) => <Fragment key={i}>{cell(now.sets[i], '')}{diff(now.sets[i], than.sets[i])}{cell(than.sets[i], 'old')}</Fragment>)}
    </div>
  </>
}

const WEEKS = 9
/** Eine Spalte je Woche, Montag oben */
function Calendar({ sets }: { sets: SetRecord[] }) {
  const on = new Set(sets.map((s) => new Date(s.createdAt).toLocaleDateString('sv'))), now = new Date(), wd = (now.getDay() + 6) % 7
  const cells = Array.from({ length: WEEKS * 7 }, (_, i) => { const ago = (WEEKS - 1) * 7 + wd - i, d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ago); return { ago, d, on: on.has(d.toLocaleDateString('sv')) } })
  const n = cells.filter((c) => c.on).length
  return <>
    <h1>{n} {n === 1 ? 'Training' : 'Trainings'} in {WEEKS}&nbsp;Wochen</h1>
    <div className="cal" role="img" aria-label={`Kalender, ${n} Trainingstage`}>{cells.map((c, i) => <i key={i} className={`${c.on ? 'on' : ''} ${c.ago < 0 ? 'future' : ''} ${c.ago === 0 ? 'now' : ''}`} />)}</div>
    <p className="row muted small"><span>{day(cells[0].d)}</span><span>diese Woche</span></p>
  </>
}

/** Reiter Fortschritt */
export function Overview({ sets, past, onOpen }: { sets: SetRecord[]; past: KnownSet[]; onOpen: (id: ExerciseId) => void }) {
  const a = useMemo(() => accuracy(past), [past])
  return (
    <main className="view pad">
      <Calendar sets={sets} />
      {a.sets >= 3 && <div className="trust"><b>{a.near} von {a.sets}</b><span>Sätzen: Reserve am Ende auf höchstens 1 Wiederholung genau geschätzt</span></div>}
      {sets.length ? <><h2>Übungen</h2><ProgressList sets={sets} onOpen={onOpen} /></> : <p className="lead">Nach deinem ersten Satz siehst du hier, wie du stärker wirst.</p>}
    </main>
  )
}

function Spark({ points }: { points: P[] }) {
  const W = 92, H = 34, v = points.map((p) => p.value), lo = Math.min(...v), hi = Math.max(...v), t0 = points[0].day.date.getTime(), t1 = points[points.length - 1].day.date.getTime()
  const at = (p: P) => [5 + ((p.day.date.getTime() - t0) / (t1 - t0)) * (W - 10), hi === lo ? H / 2 : H - 5 - ((p.value - lo) / (hi - lo)) * (H - 10)]
  const [ex, ey] = at(points[points.length - 1])
  return <svg width={W} height={H} aria-hidden="true"><polyline className="trend" points={points.map((p) => at(p).join(',')).join(' ')} /><circle className="dot" cx={ex} cy={ey} r={4} /></svg>
}

/** Zuletzt trainierte zuerst. Die Veränderung in Prozent macht verschiedene Übungen vergleichbar. */
function ProgressList({ sets, onOpen }: { sets: SetRecord[]; onOpen: (id: ExerciseId) => void }) {
  const used = [...new Set(sets.map((s) => s.exerciseId))].filter((id) => EXERCISES.some((e) => e.id === id))
  return (
    <ul className="list">{used.map((id) => {
      const p = progressOf(sets, id), m = p.metrics[0], points = series(p, m), z = points[points.length - 1], change = points.length > 1 ? Math.round((z.value / points[0].value - 1) * 100) : null
      if (!p.days.length) return null
      return <li key={id}><button onClick={() => onOpen(id)}>
        <span><b>{exerciseById(id).name}</b><small>{change === null ? `zuletzt ${day(p.days[p.days.length - 1].date)}` : `${change > 0 ? `+${change} %` : change < 0 ? `−${-change} %` : 'gleich'} seit ${day(points[0].day.date)}`}</small></span>
        <span className="trendcell">{points.length > 1 && <Spark points={points} />}<span className="num">{z ? show(z.value, m, p.metrics) : ''}</span></span>
      </button></li>
    })}</ul>
  )
}
