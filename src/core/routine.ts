/**
 * Trainingsplan: Tage, die sich abwechseln, ohne Wochentage.
 * Gewichte stehen nie im Plan, sie kommen aus dem Verlauf.
 */
import { gearOf, stepFrom } from './gear'
import { planFor, warmup } from './plan'
import type { DoneSet } from './progress'
import type { ExerciseId } from './types'

export interface Item { id: ExerciseId; sets: number; lo: number; hi: number; /** Eigenes Ziel für den Stopp, sonst gilt die Einstellung */ rir?: number }
export interface Day { id: string; name: string; items: Item[] }
export interface DaySet extends DoneSet { /** Tag, zu dem der Satz gehört */ dayId?: string }
/** Ziel für den Stopp aus den Einstellungen */
type Target = number | null

export const RANGES: [number, number][] = [[3, 5], [6, 8], [8, 12], [12, 20]]
export const dayKey = (d: string | Date) => new Date(d).toLocaleDateString('sv')
/** Bei Lunges gilt der Bereich je Bein, gezählt wird weiter jeder Schritt */
export const perLeg = (id: ExerciseId) => id === 'lunge' || id === 'altlunge'
const reps = (s: DoneSet) => (perLeg(s.exerciseId) ? Math.floor(s.actualReps / 2) : s.actualReps)
export const aimOf = (i: Item, target: Target): Target => (i.rir !== undefined ? i.rir : target)

/** Heutige Sätze ohne Aufwärmen, der erste zuerst. sets überall: neuester zuerst. */
export const workToday = <T extends DoneSet>(sets: T[], id: ExerciseId, target: Target, now = new Date()): T[] => planFor(sets, id, now).today.filter((s) => !warmup(s, target))
export const isDone = (sets: DoneSet[], i: Item, target: Target, now = new Date()) => workToday(sets, i.id, aimOf(i, target), now).length >= i.sets
/** Was an diesem Tag noch ansteht */
export const open = (d: Day, sets: DoneSet[], skip: string[], target: Target, now = new Date()) => d.items.filter((i) => !skip.includes(i.id) && !isDone(sets, i, target, now))

/** Der heute begonnene Tag, sonst der auf den zuletzt trainierten folgende */
export function dueDay(days: Day[], sets: DaySet[], now = new Date()): Day | undefined {
  const last = sets.find((s) => s.dayId && days.some((d) => d.id === s.dayId))
  if (!last) return days[0]
  const i = days.findIndex((d) => d.id === last.dayId)
  return dayKey(last.createdAt) === dayKey(now) ? days[i] : days[(i + 1) % days.length]
}

export interface Suggestion {
  weightKg: number
  /** Letztes Mal war dieser Satz zum Aufwärmen */
  warm: boolean
  /** Letztes Mal wurde in allen geplanten Sätzen das obere Ende des Bereichs erreicht */
  top: boolean
  /** Um so viel ist das Gewicht deshalb erhöht. 0, wenn es keine feste Stufe gibt. */
  raise: number
}

/** Gewicht für den nächsten Satz im Plan. Mehr wird es nur, wenn letztes Mal alle Sätze oben im Bereich lagen. */
export function suggest(sets: DoneSet[], i: Item, target: Target, now = new Date()): Suggestion {
  const p = planFor(sets, i.id, now), warm = (s: DoneSet) => warmup(s, aimOf(i, target))
  const work = p.before.filter((s) => !warm(s)), mine = p.today.filter((s) => !warm(s)), k = mine.length, same = p.before[p.today.length]
  // Ab dem zweiten Satz zählt das heute gewählte Gewicht, mit denselben Abständen wie beim letzten Mal
  if (k) return { weightKg: Math.max(0, mine[k - 1].weightKg + (work[k] ? work[k].weightKg - work[k - 1].weightKg : 0)), warm: false, top: false, raise: 0 }
  if (work.length && same && warm(same)) return { weightKg: same.weightKg, warm: true, top: false, raise: 0 }
  const base = work[0]?.weightKg ?? p.weightKg, top = work.length >= i.sets && work.every((s) => reps(s) >= i.hi), gear = gearOf(i.id)
  const raise = top && base > 0 && (gear === 'bar' || gear === 'dumbbell') ? stepFrom(base, gear, 1) - base : 0
  return { weightKg: base + raise, warm: false, top, raise }
}

/** Macht aus einem Training einen Tag. list: der erste Satz zuerst */
export function fromSets(list: DoneSet[], name: string, target: Target): Day {
  return { id: crypto.randomUUID(), name, items: [...new Set(list.map((s) => s.exerciseId))].map((id) => {
    const all = list.filter((s) => s.exerciseId === id), work = all.filter((s) => !warmup(s, target)), n = (work.length ? work : all).map(reps).sort((a, b) => a - b), m = n[n.length >> 1]
    const [lo, hi] = RANGES.reduce((a, b) => (Math.abs((b[0] + b[1]) / 2 - m) < Math.abs((a[0] + a[1]) / 2 - m) ? b : a))
    return { id, sets: Math.max(1, work.length), lo, hi }
  }) }
}

/** Alle Sätze des jüngsten Trainings, der erste zuerst */
export const lastTraining = <T extends DoneSet>(sets: T[]): T[] => (sets[0] ? sets.filter((s) => dayKey(s.createdAt) === dayKey(sets[0].createdAt)).reverse() : [])

/** Heute gegen das letzte Mal: erst das höchste Gewicht, bei gleichem Gewicht alle Wiederholungen. null: nichts zum Vergleichen */
export function versus(sets: DoneSet[], i: Item, target: Target, now = new Date()): { value: number; unit: 'kg' | 'Wdh.' } | null {
  const a = workToday(sets, i.id, aimOf(i, target), now), b = planFor(sets, i.id, now).before.filter((s) => !warmup(s, aimOf(i, target)))
  if (!a.length || !b.length) return null
  const top = (l: DoneSet[]) => Math.max(...l.map((s) => s.weightKg)), sum = (l: DoneSet[]) => l.reduce((n, s) => n + s.actualReps, 0), kg = top(a) - top(b)
  return kg ? { value: kg, unit: 'kg' } : { value: sum(a) - sum(b), unit: 'Wdh.' }
}
