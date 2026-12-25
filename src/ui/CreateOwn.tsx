import { useState } from 'react'
import { ownId } from '../core/exercises'
import type { Exercise, ExerciseId } from '../core/types'

const GEAR = [['b', 'Langhantel'], ['d', 'Kurzhantel'], ['x', 'Gerät oder anderes']] as const

/** Unter den Suchtreffern: Die Wahl des Geräts legt die eigene Übung gleich an. */
export function CreateOwn({ name, found, onAdd }: { name: string; found: Exercise[]; onAdd: (id: ExerciseId) => void }) {
  const [open, setOpen] = useState(!found.length), n = name.trim()
  if (n.length < 3) return found.length ? null : <p className="muted" role="status">Keine Übung gefunden.</p>
  if (found.some((e) => e.name.toLowerCase() === n.toLowerCase())) return null
  if (!open) return <button className="quiet own" onClick={() => setOpen(true)}>„{n}“ als eigene Übung anlegen</button>
  return <div className="own" role="group" aria-label={`${n} anlegen`}><p>„{n}“ anlegen, ohne Kamera. Womit trainierst du?</p><div className="pills">{GEAR.map(([g, text]) => <button key={g} onClick={() => onAdd(ownId(n, g))}>{text}</button>)}</div></div>
}
