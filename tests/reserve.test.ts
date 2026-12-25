import { expect, test } from 'vitest'
import { accuracy, capacity, MANY, ReserveModel, ReserveStop, shown, type KnownSet } from '../src/core/reserve'
import type { ExerciseId } from '../src/core/types'
import { rng } from './sim'

const NOW = new Date('2026-03-10T18:00:00')
let min = 0
/** Erfundener Satz. Später angelegte sind älter, die Liste ist also wie aus der Datenbank sortiert. */
const set = (tempo: number[], feltRir: number, weightKg = 50, exerciseId: ExerciseId = 'bench', daysAgo = 7): KnownSet =>
  ({ exerciseId, weightKg, tempo, reps: tempo.length, feltRir, toFailure: false, createdAt: new Date(NOW.getTime() - daysAgo * 864e5 - ++min * 6e4).toISOString() })
const END = [.95, .88, .78, .64, .5, .33]
const full = (n: number) => [...Array(Math.max(0, n - 6)).fill(1), ...END].slice(-n)
const cut = (n: number, left: number) => full(n).slice(0, n - left)
const stops = (v: number[], m: ReserveModel, target: number) => {
  const a = new ReserveStop(m, target), r: number[] = []
  // Live wird jede Wiederholung mehrfach ausgewertet
  for (let i = 1; i <= v.length; i++) for (let k = 0; k < 3; k++) if (a.update(v.slice(0, i))) r.push(i)
  return r
}

test('Historie: gleiches Gewicht direkt, anderes über Epley, leichter heißt mehr', () => {
  const past = [set(cut(10, 2), 2, 60)]
  expect(capacity(past, 'bench', 60, NOW)).toBe(10)
  expect(capacity(past, 'bench', 50, NOW)!).toBeCloseTo(18, 5)
  expect(capacity(past, 'bench', 70, NOW)!).toBeLessThan(10)
  expect(capacity(past, 'bench', 200, NOW)).toBe(0)
  expect(capacity(past, 'row', 60, NOW)).toBeNull()
})
test('Historie: heute zählt der letzte Satz, sonst der beste des letzten Trainings', () => {
  const old = [set(full(8), 0, 60), set(full(11), 0, 60), set(full(14), 0, 60, 'bench', 20)]
  expect(capacity(old, 'bench', 60, NOW)).toBe(11)
  expect(capacity([set(full(9), 0, 60, 'bench', 0), ...old], 'bench', 60, NOW)).toBe(9)
})
test('Historie: Aufwärmen und anderes Zusatzgewicht sagen nichts über die Grenze', () => {
  expect(capacity([set(full(8), MANY, 30)], 'bench', 60, NOW)).toBeNull()
  expect(capacity([set(full(12), 1, 0, 'pushup')], 'pushup', 10, NOW)).toBeNull()
  expect(capacity([set(full(12), 1, 0, 'pushup')], 'pushup', 0, NOW)).toBe(13)
  // Bei Schritten im Wechsel verteilt sich die Zahl auf beide Beine
  expect(capacity([set(full(20), 0, 40, 'altlunge')], 'altlunge', 40, NOW)).toBe(20)
})

test('ohne Historie bleibt die Reserve bis zur dritten Wiederholung offen', () => {
  const m = new ReserveModel([], 'bench', 60, NOW)
  expect(m.estimate([1, 1])).toBeNull()
  expect(shown(m.estimate([1, 1, 1]))).toBe(MANY)
  expect(shown(null)).toBeNull()
  expect(m.estimate([1, 1, 1, .35, .3])!).toBeLessThan(1)
})
test('zählt mit Historie von der ersten Wiederholung an herunter', () => {
  const m = new ReserveModel([set(cut(6, 1), 1)], 'bench', 50, NOW)
  expect([1, 2].map((n) => shown(m.estimate(full(6).slice(0, n))))).toEqual([5, 4])
  const all = Array.from({ length: 6 }, (_, i) => shown(m.estimate(full(6).slice(0, i + 1)))!)
  expect(all[5]).toBeLessThanOrEqual(1)
  for (let i = 1; i < 6; i++) expect(all[i]).toBeLessThanOrEqual(all[i - 1])
})
test('Schätzung bleibt immer zwischen 0 und 5+, auch bei ausgefallenen Werten', () => {
  const { u } = rng(3), m = new ReserveModel([set(full(8), 0), set(cut(9, 2), 2)], 'bench', 45, NOW)
  for (let k = 0; k < 400; k++) { const e = shown(m.estimate(Array.from({ length: 1 + Math.floor(25 * u()) }, () => 0.01 + u())))!; expect(e >= 0 && e <= MANY && Number.isInteger(e)).toBe(true) }
})

test('Stopp: nicht ohne Verlangsamung, auch wenn die Historie es nahelegt', () => {
  expect(stops(Array(12).fill(1), new ReserveModel([set(full(6), 0)], 'bench', 50, NOW), 2)).toEqual([])
})
test('Stopp: eine einzelne langsame Wiederholung und normales Schwanken lösen nichts aus', () => {
  const m = new ReserveModel([], 'bench', 60, NOW)
  expect(stops([1, .98, 1, .7, 1, 1, .97], m, 2)).toEqual([])
  expect(stops([1, .95, .92, .94, .91, .93], m, 2)).toEqual([])
})
test('Stopp: kommt einmal und nach einer Erholung erneut', () => {
  expect(stops([1, 1, 1, 1, .5, .45, .42, .95, .96, 1, .45, .4], new ReserveModel([], 'bench', 60, NOW), 2)).toEqual([6, 11])
})
test('Stopp: ein niedrigeres Ziel kommt nie früher', () => {
  const m = new ReserveModel([set(full(9), 0), set(full(10), 0), set(cut(9, 1), 1)], 'bench', 50, NOW), at = [3, 2, 1, 0].map((t) => stops(full(9), m, t)[0] ?? 99)
  expect([...at].sort((a, b) => a - b)).toEqual(at)
})

test('Trefferquote bei schwankendem Tempo und wechselnder Tagesform', () => {
  for (const target of [1, 2]) {
    const { n, u } = rng(9), noisy = (v: number[]) => v.map((x) => x * Math.exp(0.08 * n()))
    let near = 0, est = 0
    const N = 600
    for (let k = 0; k < N; k++) {
      const base = 7 + Math.floor(6 * u()), day = () => Math.max(6, base + Math.round(1.2 * n()))
      const past = [0, 1, 2].map(() => { const left = Math.floor(3 * u()); return set(noisy(cut(day(), left)), left) }), v = noisy(full(day())), m = new ReserveModel(past, 'bench', 50, NOW)
      const s = stops(v, m, target)[0]
      if (s && Math.abs(v.length - s - target) <= 1) near++
      if (Math.abs(shown(m.estimate(v.slice(0, -2)))! - 2) <= 1) est++
    }
    console.log(`TREFFER Ziel ${target}: Stopp höchstens eine daneben ${(near / N * 100).toFixed(0)} %, Anzeige bei 2 in Reserve ${(est / N * 100).toFixed(0)} %`)
    expect(near / N).toBeGreaterThan(0.85); expect(est / N).toBeGreaterThan(0.85)
  }
})

test('Trefferquote für die Anzeige nutzt nur das Wissen von damals', () => {
  const list = [set(cut(8, 2), 2), set(cut(8, 1), 1), set(full(8), 0)]
  expect(accuracy(list).sets).toBe(3)
  // Lückenhaft erkannte Sätze zählen nicht, und spätere Sätze ändern frühere Ergebnisse nicht
  expect(accuracy([{ ...set(full(8), 0), reps: 9 }, ...list])).toEqual(accuracy(list))
  expect(accuracy([])).toEqual({ sets: 0, near: 0 })
})

test('leichte Aufwärmsätze verfälschen das Ziel für schwere Sätze nicht', () => {
  const at = (d: string, weightKg: number, reps: number, feltRir: number): KnownSet => ({ exerciseId: 'bench', weightKg, reps, feltRir, tempo: [], toFailure: false, createdAt: d })
  const old = at('2026-03-01T10:00:00', 60, 8, 2), warm = at('2026-03-05T10:00:00', 40, 8, 4), now = new Date('2026-03-05T10:05:00')
  expect(capacity([warm, old], 'bench', 60, now)).toBe(10)
  // Ohne andere Sätze bleibt er die einzige Quelle, für gleiches Gewicht gilt er weiter
  expect(capacity([warm], 'bench', 42.5, now)).toBeCloseTo(9.53, 1)
  expect(capacity([warm, old], 'bench', 40, now)).toBe(12)
})
