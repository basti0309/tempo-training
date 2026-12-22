import { useState } from 'react'
import type { ExerciseId } from '../core/types'

/** Freie Eingabe mit Komma oder Punkt. Unvollständige Eingaben bleiben stehen, bis sie eine Zahl ergeben. */
export function WeightField({ exerciseId, value, onChange }: { exerciseId: ExerciseId; value: number; onChange: (kg: number) => void }) {
  const [text, setText] = useState(value ? value.toLocaleString('de-DE', { useGrouping: false }) : '')
  const input = (raw: string) => {
    const t = raw.replace(/[^\d.,]/g, ''), kg = Number(t.replace(',', '.'))
    setText(t)
    if (Number.isFinite(kg)) onChange(kg)
  }
  return (
    <label className="wide">{exerciseId === 'pushup' || exerciseId === 'pullup' ? 'Zusatzgewicht in kg' : 'Gewicht in kg'}
      <input id="weight" inputMode="decimal" autoComplete="off" value={text} placeholder="0" onChange={(e) => input(e.target.value)} />
    </label>
  )
}
