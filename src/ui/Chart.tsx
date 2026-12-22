import { useEffect, useRef, useState } from 'react'
import type { Rep } from '../core/types'

export type Unit = 'tempo' | 'sekunden'
export const sec = (v: number | null) => (v === null ? 'ohne Wert' : `${v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s`)
export const pct = (v: number | null) => (v === null ? 'ohne Wert' : `${Math.round(v * 100)} %`)
export const UNSURE = 0.55

/** Konzentrik nach oben, Exzentrik nach unten, gleiche Skala. */
export function RepChart({ reps, unit }: { reps: Rep[]; unit: Unit }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(340), [sel, setSel] = useState<number | null>(null)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])
  const con = (r: Rep) => (unit === 'tempo' ? r.conRel : r.conDur), ecc = (r: Rep) => (unit === 'tempo' ? r.eccRel : r.eccDur)
  const raw = Math.max(...reps.map((r) => Math.max(con(r), ecc(r) ?? 0)))
  const step = unit === 'tempo' ? 0.5 : raw > 4 ? 2 : raw > 1.6 ? 1 : 0.5
  const max = unit === 'tempo' ? Math.max(1, raw) : Math.ceil(raw / step) * step
  const L = 54, H = 280, mid = 136, half = 116
  const band = (width - L) / reps.length, bw = Math.min(24, Math.max(3, band - 2))
  const y = (v: number) => (v / max) * half
  const bar = (x: number, h: number, up: boolean) => {
    const r = Math.min(4, bw / 2, h), y0 = up ? mid - 1 : mid + 1, y1 = up ? y0 - h : y0 + h, s = up ? 1 : -1
    return `M${x} ${y0}V${y1 + s * r}Q${x} ${y1} ${x + r} ${y1}H${x + bw - r}Q${x + bw} ${y1} ${x + bw} ${y1 + s * r}V${y0}Z`
  }
  const ticks: number[] = []
  for (let v = step; v <= max + 1e-6; v += step) ticks.push(v)
  const label = (v: number) => (unit === 'tempo' ? `${v * 100} %` : `${v.toLocaleString('de-DE')} s`)
  const every = Math.ceil(24 / band)
  const r = sel === null ? null : reps[sel]
  const f = unit === 'tempo' ? pct : sec
  return (
    <figure>
      <div className="legend"><span><i className="con" />Konzentrisch (oben)</span><span><i className="ecc" />Exzentrisch (unten)</span></div>
      <div ref={box} className="plot" onPointerLeave={() => setSel(null)}>
        <svg width={width} height={H} role="img" aria-label={`${unit === 'tempo' ? 'Relatives Tempo' : 'Dauer'} je Wiederholung, Werte in der Tabelle darunter`}>
          {ticks.map((v) => <g key={v}>{[mid - 1 - y(v), mid + 1 + y(v)].map((p) => <g key={p}><line className="grid" x1={L} x2={width} y1={p} y2={p} /><text x={L - 8} y={p + 4} textAnchor="end">{label(v)}</text></g>)}</g>)}
          <line className="axis" x1={L} x2={width} y1={mid} y2={mid} />
          {reps.map((r, i) => {
            const x = L + i * band + (band - bw) / 2, e = ecc(r)
            return <g key={r.n} className={`${sel !== null && sel !== i ? 'dim' : ''} ${r.confidence < UNSURE ? 'unsure' : ''}`}>
              <path className="con" d={bar(x, y(con(r)), true)} />
              {e !== null && <path className="ecc" d={bar(x, y(e), false)} />}
              {(i % every === 0) && <text x={x + bw / 2} y={H - 6} textAnchor="middle">{r.n}</text>}
              <rect className="hit" x={L + i * band} y={0} width={band} height={H} onPointerEnter={() => setSel(i)} onPointerDown={() => setSel(i)} />
            </g>
          })}
        </svg>
      </div>
      <figcaption>{r ? <><b>Wiederholung {r.n}</b>: konzentrisch {f(con(r))}, exzentrisch {f(ecc(r))}{r.confidence < UNSURE ? ', unsicher gemessen' : ''}</> : 'Tippe auf einen Balken für die genauen Werte.'}</figcaption>
    </figure>
  )
}
