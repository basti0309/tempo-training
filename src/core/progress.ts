/**
 * Fortschritt je Übung über mehrere Trainings.
 *
 * Verglichen wird, was möglich gewesen wäre: geschaffte Wiederholungen plus angegebene Reserve.
 * Das Tempo bleibt außen vor, es ist nur innerhalb eines Satzes vergleichbar.
 */
import type { ExerciseId } from './types'

export interface DoneSet { id: string; createdAt: string; exerciseId: ExerciseId; weightKg: number; actualReps: number; feltRir: number | null }

/** Darüber wird die Schätzung des Maximums zu ungenau */
const MAX_REPS = 15
const BODYWEIGHT: ExerciseId[] = ['pushup', 'pullup']

/** Mögliche Wiederholungen. null ohne Angabe und bei 5, denn das steht für „5 oder mehr“. */
export function possible(s: DoneSet): number | null {
  return s.feltRir === null || s.feltRir > 4 || s.actualReps < 1 ? null : s.actualReps + s.feltRir
}

/** Geschätztes Gewicht für eine einzelne Wiederholung nach Epley */
export function estimatedMax(s: DoneSet): number | null {
  const all = possible(s)
  if (all === null || !(s.weightKg > 0)) return null
  // Bei Lunges arbeitet jedes Bein nur die Hälfte der Wiederholungen. Die Reserve gilt bei „lunge“ für das zweite Bein.
  const n = s.exerciseId === 'altlunge' ? all / 2 : s.exerciseId === 'lunge' ? s.actualReps / 2 + s.feltRir! : all
  return n > MAX_REPS ? null : n <= 1 ? s.weightKg : s.weightKg * (1 + n / 30)
}

export type Metric = 'max' | 'reps' | 'weight' | 'volume'

export interface Day<T extends DoneSet = DoneSet> {
  /** Lokaler Tag, JJJJ-MM-TT */
  key: string
  date: Date
  /** In der Reihenfolge des Trainings */
  sets: T[]
  volume: number
}

export interface Progress<T extends DoneSet = DoneSet> {
  /** Aussagekräftigster Wert zuerst */
  metrics: Metric[]
  /** Zusatzgewicht, auf das sich 'reps' bezieht */
  atWeight: number
  /** Ältestes Training zuerst */
  days: Day<T>[]
}

export interface Point<T extends DoneSet = DoneSet> { day: Day<T>; value: number; /** Satz, aus dem der Wert stammt */ set: T | null }

/** sets: neuester zuerst, wie aus der Datenbank */
export function progressOf<T extends DoneSet>(sets: T[], id: ExerciseId): Progress<T> {
  const own = sets.filter((s) => s.exerciseId === id && s.actualReps > 0)
  const byDay = new Map<string, T[]>()
  for (const s of [...own].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const key = new Date(s.createdAt).toLocaleDateString('sv')
    byDay.set(key, [...(byDay.get(key) ?? []), s])
  }
  const loaded = own.some((s) => s.weightKg > 0)
  const days = [...byDay].map(([key, list]) => ({
    key, date: new Date(list[0].createdAt), sets: list,
    volume: list.reduce((a, s) => a + s.actualReps * (loaded && !BODYWEIGHT.includes(id) ? s.weightKg : 1), 0),
  }))
  const metrics: Metric[] = loaded && !BODYWEIGHT.includes(id) ? ['max', 'weight', 'volume'] : ['reps', 'volume']
  return { metrics, atWeight: own[0]?.weightKg ?? 0, days }
}

/** Ein Wert je Training. Trainings ohne verwertbaren Satz fehlen. */
export function series<T extends DoneSet>(p: Progress<T>, m: Metric): Point<T>[] {
  const of = (s: T) => (m === 'max' ? estimatedMax(s) : m === 'reps' ? (s.weightKg === p.atWeight ? possible(s) : null) : s.weightKg || null)
  return p.days.flatMap((day): Point<T>[] => {
    if (m === 'volume') return day.volume > 0 ? [{ day, value: day.volume, set: null }] : []
    let best: Point<T> | null = null
    for (const s of day.sets) { const v = of(s); if (v !== null && (!best || v > best.value)) best = { day, value: v, set: s } }
    return best ? [best] : []
  })
}

/** Runde Achsenwerte, die alle Werte umschließen */
export function axis(values: number[], whole: boolean): number[] {
  const lo = Math.min(...values), hi = Math.max(...values), span = Math.max(hi - lo, hi * 0.06, whole ? 2 : 1)
  const raw = span / 3, mag = 10 ** Math.floor(Math.log10(raw))
  const step = Math.max(whole ? 1 : 0, mag * ([1, 2, 5, 10].find((k) => k * mag >= raw) ?? 10))
  const out: number[] = [], from = Math.max(0, Math.floor((lo - (span - hi + lo) / 2) / step + 1e-9))
  for (let k = from; ; k++) { out.push(+(k * step).toFixed(6)); if (k * step >= hi && out.length > 1) return out }
}
