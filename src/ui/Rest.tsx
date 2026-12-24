import { useEffect, useRef, useState } from 'react'
import { sound } from './audio'
import { clock } from './format'

/** Danach ist es keine Pause mehr, sondern ein neuer Abschnitt */
export const REST_END = 15 * 60

/** Läuft vom Speichern des letzten Satzes an. Der Ton kommt nur, solange die App offen ist. */
export function Rest({ since, goal, onEdit }: { since: number; goal: number; onEdit: () => void }) {
  const read = () => Math.max(0, Math.floor((Date.now() - since) / 1000))
  const [s, setS] = useState(read), before = useRef(read())
  useEffect(() => {
    before.current = read(); setS(read())
    const h = setInterval(() => {
      const now = read()
      // War die App im Hintergrund, kommt der Ton nicht nachträglich
      if (before.current < goal && now >= goal && now < goal + 3) sound.ready()
      before.current = now; setS(now)
    }, 500)
    return () => clearInterval(h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [since, goal])
  if (s >= REST_END) return null
  const left = goal - s
  return (
    <button className="rest" onClick={onEdit} aria-label="Pausenzeit einstellen">
      <span className="restrow"><span>{left > 0 ? 'Pause' : 'Bereit für den nächsten Satz'}</span><b>{left >= 0 ? clock(left) : `+${clock(-left)}`}</b></span>
      <span className="restbar"><i style={{ width: `${Math.max(0, (left / goal) * 100)}%` }} /></span>
    </button>
  )
}
