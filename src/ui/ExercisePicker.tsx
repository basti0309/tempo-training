import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CreateOwn } from './CreateOwn'
import { CATALOG, exerciseById, hasCamera } from '../core/exercises'
import type { ExerciseId } from '../core/types'
import type { SetRecord } from '../data/db'
import { searchExercises } from './search'
import { setText } from './format'

/** Das Feld zeigt die Übung und ist zugleich die Suche: ein Tipp öffnet Tastatur und Liste. sets: der neueste zuerst. */
export function ExercisePicker({ value, own, sets, onChange }: { value: ExerciseId; /** Eigene Übungen aus dem Plan */ own: ExerciseId[]; sets: SetRecord[]; onChange: (id: ExerciseId) => void }) {
  const [open, setOpen] = useState(false), [query, setQuery] = useState(''), [active, setActive] = useState(-1)
  const root = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null)
  const name = exerciseById(value).name
  const lastOf = (id: ExerciseId) => sets.find((s) => s.exerciseId === id)
  // Zuletzt trainierte zuerst, der Rest in fester Reihenfolge
  const used = [...new Set(sets.map((s) => s.exerciseId))]
  const order = [...used.map(exerciseById).filter(Boolean), ...CATALOG.filter((e) => !used.includes(e.id)), ...own.filter((id) => !used.includes(id)).map(exerciseById)]
  const found = searchExercises(order, query)

  const show = () => { if (!open) { setQuery(''); setActive(-1); setOpen(true) } }
  // Geschlossen ist das Feld nie im Fokus, damit der nächste Tipp wieder öffnet
  const close = () => { setOpen(false); input.current?.blur() }
  const pick = (id: ExerciseId) => { onChange(id); close() }

  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) close() }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  // Die Liste endet über der Bildschirmtastatur
  useLayoutEffect(() => {
    const vv = window.visualViewport
    if (!open || !vv) return
    const fit = () => { const l = list.current; if (l) l.style.maxHeight = `${Math.max(150, Math.min(460, vv.offsetTop + vv.height - l.getBoundingClientRect().top - 72))}px` }
    fit()
    vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit)
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit) }
  }, [open])
  useEffect(() => { list.current?.children[active]?.scrollIntoView({ block: 'nearest' }) }, [active])

  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') close()
    else if (e.key === 'Enter') { e.preventDefault(); if (found[active]) pick(found[active].id); else if (!query.trim()) close() }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && found.length) { e.preventDefault(); setActive((active + (e.key === 'ArrowDown' ? 1 : active < 0 ? 0 : -1) + found.length) % found.length) }
  }
  return (
    <div className="picker" ref={root} onBlur={(e) => { if (e.relatedTarget && !root.current?.contains(e.relatedTarget)) setOpen(false) }}>
      <input ref={input} id="exercise" type="text" role="combobox" aria-label="Übung" aria-expanded={open} aria-controls="exercises" aria-autocomplete="list" aria-activedescendant={open && found[active] ? `ex-${found[active].id}` : undefined}
        value={open ? query : name} placeholder="Übung suchen" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="done"
        onFocus={show} onKeyDown={key} onChange={(e) => { setQuery(e.target.value); setActive(e.target.value.trim() ? 0 : -1) }} />
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M13 13l4.5 4.5M14.5 8.5a6 6 0 1 1-12 0 6 6 0 0 1 12 0z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      {open && <div className="menu">
        <ul id="exercises" role="listbox" aria-label="Übungen" ref={list}>{found.map((e, i) => (
          <li key={e.id} id={`ex-${e.id}`} role="option" aria-selected={e.id === value} className={i === active ? 'active' : ''} onClick={() => pick(e.id)}>
            <b>{e.name}</b><small>{lastOf(e.id) ? `${setText(lastOf(e.id)!)}${lastOf(e.id)!.weightKg ? '' : ' Wdh.'}` : hasCamera(e.id) ? '' : 'ohne Kamera'}</small>
          </li>))}
        </ul>
        <CreateOwn key={String(!found.length)} name={query} found={found} onAdd={pick} />
      </div>}
    </div>
  )
}
