import { LOW } from '../core/fatigue'
import type { Rep } from '../core/types'

/** Tempo je Wiederholung als kleines Bild, unter 70 % in Orange */
export function MiniBars({ reps }: { reps: Rep[] }) {
  return <span className="mini" aria-hidden="true">{reps.map((r) => <i key={r.n} className={r.conRel * 100 < LOW ? 'low' : ''} style={{ height: `${Math.max(8, r.conRel * 100)}%` }} />)}</span>
}

/** Satz als Bild: gefüllt ist geschafft, gestrichelt ist noch möglich, hell davon ist die gewünschte Reserve. */
export function SetBars({ reps, left, keep, max = 9 }: { reps: Rep[]; left: number; keep: number; max?: number }) {
  const list = reps.slice(-max), wide = list.length + left <= 8, all = list.length <= 7
  return (
    <div className="setbars" aria-hidden="true">
      {list.map((r, i) => {
        const p = Math.round(r.conRel * 100), last = i === list.length - 1
        return <div key={r.n} className={`${p < LOW ? 'low' : ''} ${last ? 'last' : ''}`}>{(last || all) && reps.length > 1 && <span>{p}{last && wide ? '%' : ''}</span>}<i style={{ height: `${Math.max(5, p * 0.74)}%` }} /></div>
      })}
      {Array.from({ length: left }, (_, i) => <div key={`l${i}`} className={`open ${i >= left - keep ? 'keep' : ''}`}><i /></div>)}
    </div>
  )
}
