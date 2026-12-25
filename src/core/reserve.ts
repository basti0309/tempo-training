/**
 * Schätzt während des Satzes, wie viele Wiederholungen noch gehen.
 *
 * Zwei Quellen: Was die Person zuletzt mit dieser Übung geschafft hat, und wie stark sie gerade langsamer wird.
 * Zu Beginn zählen beide gleich, mit deutlichem Abfall zählt fast nur noch das Tempo.
 */
import { fastest, MIN_REPS, slowdown, type PastSet } from './fatigue'
import { gearOf } from './gear'
import type { ExerciseId } from './types'

/** Ein bestätigter Satz mit Gewicht und Zeitpunkt */
export interface KnownSet extends PastSet { weightKg: number; createdAt: string }

/** Ab hier heißt es nur noch „5 oder mehr“ */
export const MANY = 5
/** Ab so vielen in Reserve war es Aufwärmen */
export const WARMUP = 3
/** So weit wird gerechnet, damit die Mittelung am oberen Rand nicht verzerrt */
const CAP = 6
/** Bei dieser Verlangsamung hat das Tempo sein volles Gewicht */
const CLEAR = 0.35
/** Volles Gewicht des Tempos, der Rest bleibt bei der Historie */
const TRUST = 0.8
/** Ohne diesen Abfall kommt kein Stopp, auch wenn die Historie es nahelegt */
const MIN_DROP = 0.12
/** Sätze anderer Übungen zählen weniger, die Verlangsamung unterscheidet sich */
const OTHER = 0.3
/** Annahme für den Anfang, solange kaum eigene Sätze da sind: Verlangsamung und Reserve */
const START: [number, number][] = [[0, 6], [0.1, 5], [0.2, 3.5], [0.35, 2], [0.5, 1], [0.65, 0]]
const START_WEIGHT = 0.5
const NEWEST = 40

/** Bei Schritten im Wechsel arbeitet jedes Bein nur die Hälfte */
const share = (id: ExerciseId) => (id === 'altlunge' ? 2 : 1)
const clamp = (v: number) => Math.max(0, Math.min(CAP, v))

/** Was laut Historie mit diesem Gewicht insgesamt möglich ist. past: neuester zuerst. null: unbekannt */
export function capacity(past: KnownSet[], id: ExerciseId, weightKg: number, now = new Date()): number | null {
  const day = (iso: string | Date) => new Date(iso).toLocaleDateString('sv')
  const at = (p: KnownSet): number | null => {
    if (p.exerciseId !== id || p.feltRir === null || p.feltRir >= MANY || p.reps < 1) return null
    const all = p.reps + p.feltRir
    if (p.weightKg === weightKg) return all
    if (gearOf(id) === 'body' || !(p.weightKg > 0) || !(weightKg > 0)) return null
    // Epley nach Wiederholungen aufgelöst
    return share(id) * 30 * ((p.weightKg / weightKg) * (1 + all / share(id) / 30) - 1)
  }
  const all = past.flatMap((p) => { const v = at(p); return v === null ? [] : [{ v, day: day(p.createdAt), warm: p.feltRir! >= WARMUP && p.weightKg < weightKg }] })
  // Aus leichten Aufwärmsätzen lässt sich nicht auf schwere Sätze schließen, außer es gibt nichts anderes
  const work = all.filter((k) => !k.warm), known = work.length ? work : all
  if (!known.length) return null
  // Heute zählt der letzte Satz, denn er enthält die Ermüdung. Sonst der beste des letzten Trainings.
  const v = known[0].day === day(now) ? known[0].v : Math.max(...known.filter((k) => k.day === known[0].day).map((k) => k.v))
  return Math.max(0, v)
}

/** Abfall bis zu dieser Wiederholung: bestätigter Wert und Mittel der letzten zwei */
const drop = (v: number[]) => { const n = v.length, r = fastest(v); return 0.5 * slowdown(v) + 0.5 * (1 - (v[n - 1] + v[n - 2]) / 2 / r) }

export class ReserveModel {
  /** Verlangsamung, Reserve, Gewicht */
  private seen: [number, number, number][] = []
  readonly capacity: number | null

  constructor(past: KnownSet[], id: ExerciseId, weightKg: number, now = new Date()) {
    this.capacity = capacity(past, id, weightKg, now)
    for (const [x, r] of START) this.seen.push([x, r, START_WEIGHT])
    for (const p of past.slice(0, NEWEST)) {
      if (p.feltRir === null || p.feltRir >= MANY || p.tempo.length !== p.reps) continue
      const w = p.exerciseId === id ? 1 : OTHER
      for (let k = MIN_REPS; k <= p.reps; k++) {
        const left = p.reps - k + p.feltRir
        // Der gleichmäßige Anfang langer Sätze sagt nichts Neues
        if (left <= CAP) this.seen.push([drop(p.tempo.slice(0, k)), left, w])
      }
    }
  }

  /** Reserve allein aus dem Tempo: gewichtetes Mittel ähnlicher Verlangsamungen */
  private byTempo(v: number[]): number {
    const x = drop(v)
    let a = 0, b = 0
    for (const [y, r, w] of this.seen) { const k = w * Math.exp(-0.5 * ((x - y) / 0.07) ** 2); a += k * r; b += k }
    return b > 1e-9 ? a / b : x > 0.5 ? 0 : CAP
  }

  /** v: Tempo je Wiederholung. null, solange weder Historie noch Tempo etwas hergeben. */
  estimate(v: number[]): number | null {
    const n = v.length, h = this.capacity === null ? null : clamp(this.capacity - n)
    if (n < MIN_REPS) return h
    const q = this.byTempo(v)
    if (h === null) return q
    const w = 0.5 + (TRUST - 0.5) * Math.min(1, slowdown(v) / CLEAR)
    return clamp(w * q + (1 - w) * h)
  }
}

/** Ganze Zahl für die Anzeige, 5 steht für „5 oder mehr“ */
export const shown = (r: number | null) => (r === null ? null : Math.min(MANY, Math.round(r)))

/** Sagt Stopp, sobald die Schätzung das Ziel erreicht, und nach einer Erholung erneut. */
export class ReserveStop {
  active = false
  private last = 0
  constructor(private model: ReserveModel, private target: number) {}
  /** true: jetzt Stopp sagen. Dieselbe Wiederholung wird live mehrfach ausgewertet. */
  update(v: number[]): boolean {
    const r = this.model.estimate(v), n = v.length
    if (r === null || n < MIN_REPS) return false
    if (this.active) {
      if (n > this.last + 1 && r > this.target + 1.5) this.active = false
      return false
    }
    if (n <= this.last || slowdown(v) < MIN_DROP || shown(r)! > this.target) return false
    this.last = n
    return (this.active = true)
  }
}

/** Bei wie vielen Sätzen lag die Schätzung am Ende höchstens eine Wiederholung neben der Angabe? */
export function accuracy(past: KnownSet[]): { sets: number; near: number } {
  let sets = 0, near = 0
  past.forEach((p, i) => {
    if (p.feltRir === null || p.reps < MIN_REPS || p.tempo.length !== p.reps) return
    // Nur mit dem Wissen von damals, sonst wäre das Ergebnis geschönt. past: neuester zuerst.
    const e = shown(new ReserveModel(past.slice(i + 1), p.exerciseId, p.weightKg, new Date(p.createdAt)).estimate(p.tempo))
    if (e === null) return
    sets++
    if (Math.abs(e - p.feltRir) <= 1) near++
  })
  return { sets, near }
}
