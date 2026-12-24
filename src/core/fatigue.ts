/**
 * Tempo im Satz: Verlangsamung und Prozentansage. Die Reserve wird daraus in reserve.ts geschätzt.
 *
 * Bezug ist überall die schnellste Wiederholung des Satzes. Ein Abfall muss sich bestätigen
 * oder sehr stark sein, damit eine einzelne bewusst langsame Wiederholung nichts auslöst.
 */
import type { ExerciseId } from './types'

/** Eine einzelne Wiederholung muss um so viel stärker abfallen als eine bestätigte */
const SINGLE = 0.2
export const MIN_REPS = 3
/** Unter diesem Tempo wird der Wert jeder Wiederholung angesagt */
export const LOW = 70

/** Tempo der schnellsten Wiederholung, entspricht 100 % */
export const fastest = (v: number[]) => (v.length ? Math.max(...v) : 1)

/** Bestätigter Abfall gegenüber der schnellsten Wiederholung nach der letzten in v, 0 bis 1 */
export function slowdown(v: number[]): number {
  const n = v.length
  if (n < MIN_REPS) return 0
  const ref = fastest(v), s = (i: number) => 1 - v[i] / ref
  return Math.max(0, Math.min(s(n - 1), s(n - 2)), s(n - 1) - SINGLE)
}

export interface PastSet { exerciseId: ExerciseId; tempo: number[]; reps: number; feltRir: number | null; toFailure: boolean }

/** Text der Sprachausgabe nach einer Wiederholung. null: nur der kurze Ton. */
export function spoken(v: number[], stop: boolean): string | null {
  const pct = Math.round((100 * v[v.length - 1]) / fastest(v)), low = pct < LOW ? `${pct} Prozent` : null
  return stop ? (low ? `Stopp, ${low}` : 'Stopp') : low
}
