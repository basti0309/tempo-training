/**
 * Erkennt, wann jemand deutlich langsamer wird, ohne maximales Tempo vorauszusetzen.
 *
 * Bezug ist das eigene gehaltene Tempo in diesem Satz. Als deutlich gilt nur, was über die
 * natürliche Schwankung hinausgeht und sich bestätigt. Eine einzelne bewusst langsame
 * Wiederholung löst deshalb nichts aus.
 */
import type { ExerciseId } from './types'

/** Kleinste Verlangsamung, die sich vom Messrauschen trennen lässt */
const MIN_DROP = 0.18
/** Untergrenze, wenn eigene Sätze eine frühere Schwelle belegen */
const LEARNED_MIN = 0.12
/** Darunter ist das Ziel am Tempo nicht ablesbar */
export const READABLE = 0.1
const SPREAD = 2.5
/** Eine einzelne Wiederholung muss um so viel stärker abfallen als eine bestätigte */
const SINGLE = 0.2
export const MIN_REPS = 4
/** So viele passende Sätze braucht die Ansage nach RIR */
export const NEEDED = 3

export const mid = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }

/** Höchstes Tempo, das über drei Wiederholungen gehalten wurde */
export function heldTempo(v: number[]): number {
  if (!v.length) return 1
  if (v.length < 3) return mid(v)
  let best = 0
  for (let i = 2; i < v.length; i++) best = Math.max(best, mid(v.slice(i - 2, i + 1)))
  return best
}

export interface Slowdown {
  /** Bestätigte Verlangsamung gegenüber dem eigenen Rhythmus, 0 bis 1 */
  drop: number
  /** Ab hier ist sie größer als die persönliche Schwankung */
  limit: number
  clear: boolean
}

/** Zustand nach der letzten Wiederholung in v. Nutzt nur, was bis dahin bekannt ist. */
export function slowdown(v: number[], min = MIN_DROP): Slowdown {
  const n = v.length
  if (n < MIN_REPS) return { drop: 0, limit: min, clear: false }
  const before = v.slice(0, n - 1), ref = heldTempo(before)
  // Schwankung aus dem ruhigen Teil des Satzes, ohne die letzten beiden
  const calm = v.slice(0, Math.max(3, n - 2)), m = mid(calm)
  const spread = (1.48 * mid(calm.map((x) => Math.abs(x - m)))) / ref
  const limit = Math.min(0.35, Math.max(min, SPREAD * spread))
  const s = (i: number) => 1 - v[i] / ref
  const drop = Math.max(0, Math.min(s(n - 1), s(n - 2)), s(n - 1) - SINGLE)
  return { drop, limit, clear: drop >= limit }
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
    if (k >= MIN_REPS) drops.push(slowdown(s.tempo.slice(0, k)).drop)
  }
  const recent = drops.slice(0, 8)
  return { sets: drops.length, at: recent.length >= NEEDED ? mid(recent) : null }
}

export type Signal = 'stop' | 'slower' | null

/** Ohne gelernte Regel meldet die App nur die Verlangsamung selbst. */
export function signal(v: number[], rule: StopRule): Signal {
  if (rule.at === null) return slowdown(v).clear ? 'slower' : null
  const s = slowdown(v, Math.max(LEARNED_MIN, Math.min(MIN_DROP, rule.at)))
  return s.clear && s.drop >= rule.at ? 'stop' : null
}

/** Wieder gefangen: zwei Wiederholungen nacheinander sind nicht mehr deutlich langsamer, eine davon ist nahe am Rhythmus. */
export function recovered(v: number[]): boolean {
  const n = v.length
  if (n < MIN_REPS) return false
  const ref = heldTempo(v.slice(0, n - 1)), a = 1 - v[n - 1] / ref, b = 1 - v[n - 2] / ref
  return Math.max(a, b) < MIN_DROP && Math.min(a, b) < MIN_DROP / 2
}

/** Um so viel muss es nach einem Hinweis schlimmer werden, damit er ohne Erholung wiederholt wird */
const WORSE = 0.25

/** Sagt einmal an und wird wieder scharf, wenn man sich gefangen hat. Bricht das Tempo stattdessen weiter ein, folgt ein zweiter Hinweis. */
export class Announcer {
  /** Letzte Ansage des Satzes. Dient nur dem Protokoll, gelernt wird daraus nicht. */
  last: { kind: 'stop' | 'slower'; rep: number } | null = null
  /** Ansage gilt noch */
  active = false
  private dropAt = 0
  private repeated = false
  constructor(private rule: StopRule) {}

  update(v: number[]): Signal {
    if (this.active) {
      if (v.length > this.last!.rep + 1 && recovered(v)) { this.active = this.repeated = false; return null }
      if (this.last!.kind === 'stop' || this.repeated || v.length <= this.last!.rep || slowdown(v).drop < this.dropAt + WORSE) return null
      this.repeated = true
      this.last = { kind: 'slower', rep: v.length }
      return 'slower'
    }
    // Dieselbe Wiederholung wird live mehrfach ausgewertet
    if (this.last && v.length <= this.last.rep) return null
    const kind = signal(v, this.rule)
    if (kind) { this.last = { kind, rep: v.length }; this.active = true; this.dropAt = slowdown(v).drop }
    return kind
  }
}

/** Unter diesem Tempo wird der Wert jeder Wiederholung angesagt */
export const LOW = 70

/** Text der Sprachausgabe nach einer Wiederholung. null: nur der kurze Ton. */
export function spoken(v: number[], kind: Signal): string | null {
  const pct = Math.round(100 * v[v.length - 1])
  // Vor der dritten Wiederholung ist der eigene Rhythmus noch unbekannt
  const low = v.length >= 3 && pct < LOW ? `${pct} Prozent` : null
  if (kind === 'stop') return low ? `Stopp, ${low}` : 'Stopp'
  if (kind === 'slower') return low ? `Langsamer, ${low}` : 'Du wirst langsamer'
  return low
}
