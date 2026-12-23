import { useEffect, useRef, useState } from 'react'
import { EXERCISES, exerciseById } from '../core/exercises'
import type { ExerciseId } from '../core/types'
import type { SetRecord } from '../data/db'
import { searchExercises } from './search'
import { lastSetText } from './lastSet'

/** Auswahlfeld mit Suche. sets ist nach Zeit sortiert, der neueste zuerst. */
export function ExercisePicker({ value, sets, onChange }: { value: ExerciseId; sets: SetRecord[]; onChange: (id: ExerciseId) => void }) {
  const [open, setOpen] = useState(false), [query, setQuery] = useState('')
  const root = useRef<HTMLDivElement>(null), toggle = useRef<HTMLButtonElement>(null)
  const lastOf = (id: ExerciseId) => sets.find((s) => s.exerciseId === id)
  // Zuletzt trainierte zuerst, der Rest in fester Reihenfolge
  const used = [...new Set(sets.map((s) => s.exerciseId))]
  const order = [...used.map(exerciseById).filter(Boolean), ...EXERCISES.filter((e) => !used.includes(e.id))]
  const found = searchExercises(order, query)

  const close = (focus = true) => { setOpen(false); setQuery(''); if (focus) toggle.current?.focus() }
  const pick = (id: ExerciseId) => { onChange(id); close() }
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) close(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  return (
    <div className="picker" ref={root} onKeyDown={(e) => { if (e.key === 'Escape' && open) close() }}>
      <button ref={toggle} className="current" aria-expanded={open} aria-controls="exercises" aria-label={`Übung: ${exerciseById(value).name}`} onClick={() => (open ? close() : setOpen(true))}>
        <span>{exerciseById(value).name}</span>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && <div className="menu" id="exercises">
        {/* Kein automatischer Fokus: Die Tastatur würde auf dem iPhone die Liste verdecken */}
        <input type="search" aria-label="Übung suchen" placeholder="Übung suchen" value={query} autoComplete="off" autoCorrect="off" enterKeyHint="done"
          onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (found[0]) pick(found[0].id) } }} />
        <ul>{found.map((e) => (
          <li key={e.id}><button aria-current={e.id === value} onClick={() => pick(e.id)}>
            <b>{e.name}</b><small>{lastOf(e.id) ? lastSetText(lastOf(e.id)) : 'Noch kein Satz'}</small>
          </button></li>))}
        </ul>
        {!found.length && <p className="muted" role="status">Keine Übung gefunden.</p>}
      </div>}
    </div>
  )
}
