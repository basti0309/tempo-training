/** Vorschläge für den nächsten Satz aus dem letzten Training mit dieser Übung */
import { gearOf } from './gear'
import { capacity, WARMUP, type KnownSet } from './reserve'
import { estimatedMax, possible, type DoneSet } from './progress'
import type { ExerciseId } from './types'

const dayKey = (d: string | Date) => new Date(d).toLocaleDateString('sv')
/** Wer selbst ein höheres Ziel wählt, trainiert bis dorthin, dann ist es kein Aufwärmen. */
export const warmup = (s: { feltRir: number | null }, target: number | null) => (s.feltRir ?? 0) >= Math.max(WARMUP, (target ?? 0) + 1)
export const BAR_KG = 20

export interface Plan<T extends DoneSet> {
  /** Heutige Sätze in ihrer Reihenfolge */
  today: T[]
  /** Sätze des letzten Trainings vor heute */
  before: T[]
  /** Gewicht, das für den nächsten Satz vorgeschlagen wird */
  weightKg: number
}

/** sets: neuester zuerst. Vorschlag ist das Gewicht aus demselben Satz beim letzten Mal. */
export function planFor<T extends DoneSet>(sets: T[], id: ExerciseId, now = new Date()): Plan<T> {
  const own = sets.filter((s) => s.exerciseId === id), key = dayKey(now)
  const today = own.filter((s) => dayKey(s.createdAt) === key).reverse()
  const old = own.filter((s) => dayKey(s.createdAt) < key), last = old[0] && dayKey(old[0].createdAt)
  const before = old.filter((s) => dayKey(s.createdAt) === last).reverse()
  const from = before[today.length] ?? today[today.length - 1] ?? before[before.length - 1]
  return { today, before, weightKg: from?.weightKg ?? (gearOf(id) === 'bar' ? BAR_KG : 0) }
}

export type Aim = { kind: 'reps'; reps: number } | { kind: 'warmup' | 'new' | 'heavy' | 'light' }

/** Wie viele Wiederholungen mit diesem Gewicht bis zum Ziel zu erwarten sind */
export function aimFor<T extends DoneSet>(p: Plan<T>, past: KnownSet[], id: ExerciseId, weightKg: number, target: number, now = new Date()): Aim {
  const same = p.before[p.today.length]
  if (same && warmup(same, target) && weightKg <= same.weightKg && p.before.some((s) => !warmup(s, target))) return { kind: 'warmup' }
  const c = capacity(past, id, weightKg, now)
  if (c === null) return { kind: 'new' }
  const reps = Math.floor(c + 0.3) - target
  return reps < 1 ? { kind: 'heavy' } : reps > 25 ? { kind: 'light' } : { kind: 'reps', reps }
}

/** Neuer Bestwert gegenüber allen früheren Sätzen. null: kein Bestwert oder nichts zum Vergleichen */
export function record(sets: DoneSet[], s: DoneSet): { value: number; unit: 'kg' | 'Wdh.' } | null {
  const own = sets.filter((x) => x.exerciseId === s.exerciseId && x.id !== s.id), max = gearOf(s.exerciseId) === 'bar'
  const of = (x: DoneSet) => (max ? estimatedMax(x) : x.weightKg === s.weightKg ? possible(x) : null)
  const v = of(s), old = own.map(of).filter((x) => x !== null)
  if (v === null || !old.length || Math.round(v) <= Math.round(Math.max(...old))) return null
  return { value: Math.round(v), unit: max ? 'kg' : 'Wdh.' }
}

/** Scheiben je Seite, größte zuerst. rest: was mit üblichen Scheiben fehlt */
export function plates(weightKg: number): { list: number[]; rest: number } {
  let rest = Math.max(0, (weightKg - BAR_KG) / 2)
  const list: number[] = []
  for (const p of [25, 20, 15, 10, 5, 2.5, 1.25]) while (rest >= p - 1e-9) { list.push(p); rest -= p }
  return { list, rest: Math.max(0, +rest.toFixed(3)) }
}
