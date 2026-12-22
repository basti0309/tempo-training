/**
 * Tempo im Satz: Prozentansage und gelerntes Stoppsignal.
 *
 * Bezug ist überall die schnellste Wiederholung des Satzes. Für das Stopp muss sich ein Abfall bestätigen
 * oder sehr stark sein, damit eine einzelne bewusst langsame Wiederholung nichts auslöst.
 */
import type { ExerciseId } from './types'

/** Untergrenze der gelernten Schwelle, darunter liegt normales Schwanken */
const MIN_DROP = 0.12
/** Darunter ist das Ziel am Tempo nicht ablesbar */
export const READABLE = 0.15
/** Eine einzelne Wiederholung muss um so viel stärker abfallen als eine bestätigte */
const SINGLE = 0.2
export const MIN_REPS = 3
/** So viele passende Sätze braucht die Ansage nach RIR */
export const NEEDED = 3
/** Unter diesem Tempo wird der Wert jeder Wiederholung angesagt */
export const LOW = 70

export const mid = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }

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

export interface StopRule {
  /** Verlangsamung, bei der bisher das Ziel RIR erreicht war. null: noch zu wenige Sätze */
  at: number | null
  /** Passende Sätze bisher */
  sets: number
}

/** Lernt aus bestätigten Sätzen, wie langsam diese Person bei target Wiederholungen in Reserve ist. */
export function learn(past: PastSet[], exerciseId: ExerciseId, target: number): StopRule {
  const drops: number[] = []
  for (const s of past) {
    // Nur vollständig erkannte Sätze, die das Ziel erreicht oder überschritten haben. 5 steht für „5 oder mehr“.
    if (s.exerciseId !== exerciseId || s.feltRir === null || s.feltRir > 4 || s.feltRir > target || s.tempo.length !== s.reps) continue
    const k = s.reps - (target - s.feltRir)
    if (k >= MIN_REPS) drops.push(slowdown(s.tempo.slice(0, k)))
  }
  const recent = drops.slice(0, 8)
  return { sets: drops.length, at: recent.length >= NEEDED ? mid(recent) : null }
}

/** Sagt Stopp beim gelernten Abfall und erst nach einer Erholung erneut. */
export class Announcer {
  /** Wiederholung des letzten Stopps. Dient nur dem Protokoll, gelernt wird daraus nicht. */
  last: number | null = null
  /** Stopp gilt noch */
  active = false
  constructor(private rule: StopRule) {}

  /** true: jetzt Stopp sagen. Dieselbe Wiederholung wird live mehrfach ausgewertet. */
  update(v: number[]): boolean {
    if (this.rule.at === null) return false
    const at = Math.max(MIN_DROP, this.rule.at), n = v.length
    if (this.active) {
      // Erholt: zwei Wiederholungen nacheinander wieder deutlich über der Schwelle
      if (n > this.last! + 1 && 1 - Math.min(v[n - 1], v[n - 2]) / fastest(v) < 0.6 * at) this.active = false
      return false
    }
    if (n <= (this.last ?? 0) || slowdown(v) < at) return false
    this.last = n
    return (this.active = true)
  }
}

/** Text der Sprachausgabe nach einer Wiederholung. null: nur der kurze Ton. */
export function spoken(v: number[], stop: boolean): string | null {
  const pct = Math.round((100 * v[v.length - 1]) / fastest(v)), low = pct < LOW ? `${pct} Prozent` : null
  return stop ? (low ? `Stopp, ${low}` : 'Stopp') : low
}
