import { expect, test } from 'vitest'
import { aimFor, plates, planFor, record } from '../src/core/plan'
import type { DoneSet } from '../src/core/progress'
import type { KnownSet } from '../src/core/reserve'
import type { ExerciseId } from '../src/core/types'

const NOW = new Date('2026-03-10T18:00:00')
let id = 0
const s = (day: number, clock: string, weightKg: number, actualReps: number, feltRir: number | null, exerciseId: ExerciseId = 'bench'): DoneSet => ({ id: String(++id), createdAt: new Date(`2026-03-${String(day).padStart(2, '0')}T${clock}:00`).toISOString(), exerciseId, weightKg, actualReps, feltRir })
const known = (l: DoneSet[]): KnownSet[] => l.map((x) => ({ ...x, tempo: [], reps: x.actualReps, toFailure: false }))
const last = [s(3, '18:20', 60, 7, 1), s(3, '18:10', 55, 8, 2), s(3, '18:00', 40, 8, 5), s(1, '18:00', 100, 1, 0)]

test('schlägt je Satz das Gewicht vom letzten Training vor', () => {
  const p = planFor(last, 'bench', NOW)
  expect(p.before.map((x) => x.weightKg)).toEqual([40, 55, 60])
  expect(p.weightKg).toBe(40)
  expect(planFor([s(10, '17:00', 42.5, 8, 5), ...last], 'bench', NOW).weightKg).toBe(55)
  const four = [s(10, '17:30', 62.5, 6, 1), s(10, '17:20', 60, 7, 1), s(10, '17:10', 55, 8, 2), s(10, '17:00', 40, 8, 5), ...last]
  expect(planFor(four, 'bench', NOW)).toMatchObject({ weightKg: 62.5 })
  expect(planFor(four, 'bench', NOW).today.map((x) => x.weightKg)).toEqual([40, 55, 60, 62.5])
})
test('ohne Historie: leere Stange oder kein Zusatzgewicht', () => {
  expect(planFor([], 'bench', NOW)).toEqual({ today: [], before: [], weightKg: 20 })
  expect(planFor(last, 'pullup', NOW).weightKg).toBe(0)
})
test('nennt das Ziel für den nächsten Satz', () => {
  const p = planFor(last, 'bench', NOW), now = [s(10, '17:00', 40, 8, 5), ...last], q = planFor(now, 'bench', NOW)
  expect(aimFor(p, known(last), 'bench', 40, 2, NOW)).toEqual({ kind: 'warmup' })
  expect(aimFor(q, known(now), 'bench', 60, 2, NOW)).toEqual({ kind: 'reps', reps: 6 })
  expect(aimFor(q, known(now), 'bench', 200, 2, NOW)).toEqual({ kind: 'heavy' })
  expect(aimFor(q, known(now), 'bench', 20, 2, NOW)).toEqual({ kind: 'light' })
  expect(aimFor(planFor([], 'row', NOW), [], 'row', 20, 2, NOW)).toEqual({ kind: 'new' })
})
test('meldet Bestwerte erst mit Vergleich und nur, wenn sie höher sind', () => {
  expect(record(last, s(10, '18:00', 60, 9, 2))).toBeNull()
  expect(record(last.slice(0, 3), s(10, '18:00', 60, 9, 2))).toEqual({ value: 82, unit: 'kg' })
  expect(record(last.slice(0, 3), s(10, '18:00', 60, 7, 1))).toBeNull()
  expect(record(last.slice(0, 3), s(10, '18:00', 90, 9, 5))).toBeNull()
  expect(record([], s(10, '18:00', 60, 9, 2))).toBeNull()
  expect(record([s(3, '18:00', 0, 10, 1, 'pushup')], s(10, '18:00', 0, 12, 0, 'pushup'))).toEqual({ value: 12, unit: 'Wdh.' })
  expect(record([s(3, '18:00', 0, 10, 1, 'pushup')], s(10, '18:00', 10, 12, 0, 'pushup'))).toBeNull()
})
test('Scheiben je Seite', () => {
  expect(plates(20)).toEqual({ list: [], rest: 0 })
  expect(plates(102.5)).toEqual({ list: [25, 15, 1.25], rest: 0 })
  expect(plates(61).rest).toBe(0.5)
  expect(plates(10)).toEqual({ list: [], rest: 0 })
})
