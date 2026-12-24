import { useEffect, type ReactNode } from 'react'

export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])
  return <div className="sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}><div role="dialog" aria-modal="true" aria-label={label}>{children}</div></div>
}

export function Choice<T extends string | number | null>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <><h2>{label}</h2><div className="seg" role="radiogroup" aria-label={label}>{options.map(([v, text]) => <button key={String(v)} role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{text}</button>)}</div></>
}
