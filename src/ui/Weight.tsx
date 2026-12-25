import { useState } from 'react'
import { gearOf, stepFrom } from '../core/gear'
import type { ExerciseId } from '../core/types'
import { kg } from './format'

/** Großes Gewicht, die Knöpfe gehen zur nächsten Stufe. Ein Tipp auf die Zahl öffnet die Tastatur. */
export function Weight({ id, value, onChange, label = 'Gewicht in kg' }: { id: ExerciseId; value: number; onChange: (kg: number) => void; label?: string }) {
  // Unvollständige Eingaben bleiben stehen, bis das Feld verlassen wird
  const [text, setText] = useState<string | null>(null)
  const input = (raw: string) => {
    const t = raw.replace(/[^\d.,]/g, ''), n = Number(t.replace(',', '.'))
    setText(t)
    if (Number.isFinite(n)) onChange(n)
  }
  const down = stepFrom(value, gearOf(id), -1), up = stepFrom(value, gearOf(id), 1), go = (v: number) => { setText(null); onChange(v) }
  const shown = text ?? kg(value)
  return (
    <div className="weight" role="group" aria-label={label}>
      <button aria-label={`${kg(value - down)} kg weniger`} disabled={value <= 0} onClick={() => go(down)}>−</button>
      <label><input id="weight" aria-label={label} inputMode="decimal" enterKeyHint="done" autoComplete="off" value={shown} style={{ width: `${Math.max(1, shown.length) * 0.5 + 0.12}em` }}
        onFocus={(e) => e.target.select()} onBlur={() => setText(null)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} onChange={(e) => input(e.target.value)} /><span>kg</span></label>
      <button aria-label={`${kg(up - value)} kg mehr`} onClick={() => go(up)}>+</button>
    </div>
  )
}
