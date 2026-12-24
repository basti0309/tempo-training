import { BAR_KG, plates } from '../core/plan'
import { kg } from './format'

const H: Record<number, number> = { 25: 112, 20: 112, 15: 98, 10: 84, 5: 62, 2.5: 48, 1.25: 38 }, W: Record<number, number> = { 25: 26, 20: 23, 15: 21, 10: 19, 5: 16, 2.5: 13, 1.25: 11 }

/** Zeigt, was auf die Stange muss. Gerechnet wird mit einer Stange von 20 kg. */
export function Barbell({ weightKg }: { weightKg: number }) {
  const { list, rest } = plates(weightKg)
  let x = 258
  const text = weightKg === 0 ? 'Noch kein Gewicht eingetragen' : weightKg < BAR_KG ? `Leichter als die Stange mit ${BAR_KG} kg` : rest > 0 ? 'Mit üblichen Scheiben nicht genau möglich' : list.length ? `Je Seite ${list.map(kg).join(' + ')} kg` : `Nur die Stange mit ${BAR_KG} kg`
  return (
    <div className="barbell">
      <svg viewBox="0 0 390 124" aria-hidden="true">
        <rect x="6" y="59" width="378" height="6" rx="3" fill="#dfe6f5" />
        {[6, 254].map((a) => <rect key={a} x={a} y="56" width="130" height="12" rx="3" fill="#dfe6f5" />)}
        {[134, 248].map((a) => <rect key={a} x={a} y="50" width="8" height="24" rx="2" fill="#aebbd6" />)}
        {list.map((p, i) => {
          const at = x; x += W[p] + 2
          return [at, 390 - at - W[p]].map((l) => <g key={`${i}-${l}`}><rect x={l} y={62 - H[p] / 2} width={W[p]} height={H[p]} rx="4" fill="#101318" /><rect x={l + 2} y={65 - H[p] / 2} width="3" height={H[p] - 6} rx="1.5" fill="#fff" opacity=".22" /></g>)
        })}
      </svg>
      <p>{text}</p>
    </div>
  )
}
