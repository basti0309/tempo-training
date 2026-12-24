import { useState } from 'react'
import { kg } from './format'

const STEP = 2.5

/** Großes Gewicht mit Schritten von 2,5 kg. Ein Tipp auf die Zahl öffnet die Tastatur. */
export function Weight({ value, onChange, label = 'Gewicht in kg' }: { value: number; onChange: (kg: number) => void; label?: string }) {
  // Unvollständige Eingaben bleiben stehen, bis das Feld verlassen wird
  const [text, setText] = useState<string | null>(null)
  const input = (raw: string) => {
    const t = raw.replace(/[^\d.,]/g, ''), n = Number(t.replace(',', '.'))
    setText(t)
    if (Number.isFinite(n)) onChange(n)
  }
  const step = (d: number) => { setText(null); onChange(Math.max(0, +(value + d).toFixed(2))) }
  const shown = text ?? kg(value)
  return (
    <div className="weight" role="group" aria-label={label}>
      <button aria-label="2,5 kg weniger" disabled={value <= 0} onClick={() => step(-STEP)}>−</button>
      <label><input id="weight" aria-label={label} inputMode="decimal" enterKeyHint="done" autoComplete="off" value={shown} style={{ width: `${Math.max(1, shown.length) * 0.5 + 0.12}em` }}
        onFocus={(e) => e.target.select()} onBlur={() => setText(null)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} onChange={(e) => input(e.target.value)} /><span>kg</span></label>
      <button aria-label="2,5 kg mehr" onClick={() => step(STEP)}>+</button>
    </div>
  )
}
