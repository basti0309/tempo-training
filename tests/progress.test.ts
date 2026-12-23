import { describe, expect, test } from 'vitest'
import { axis, estimatedMax, possible, progressOf, series, type DoneSet } from '../src/core/progress'

let id = 0
const set = (day: string, weightKg: number, actualReps: number, feltRir: number | null, exerciseId: DoneSet['exerciseId'] = 'bench'): DoneSet =>
  ({ id: String(++id), createdAt: new Date(`${day}T10:${String(id % 60).padStart(2, '0')}:00`).toISOString(), exerciseId, weightKg, actualReps, feltRir })
const newestFirst = (s: DoneSet[]) => [...s].sort((a, b) => b.createdAt.localeCompare(a.createdAt))

describe('Schätzung', () => {
  test('rechnet geschaffte Wiederholungen plus Reserve', () => {
    expect(estimatedMax(set('2026-01-05', 60, 8, 2))).toBeCloseTo(80)
    expect(estimatedMax(set('2026-01-05', 100, 1, 0))).toBe(100)
  })
  test('lässt Ungenaues weg', () => {
    expect(possible(set('2026-01-05', 60, 8, 5))).toBeNull()
    expect(possible(set('2026-01-05', 60, 8, null))).toBeNull()
    expect(estimatedMax(set('2026-01-05', 60, 14, 2))).toBeNull()
    expect(estimatedMax(set('2026-01-05', 0, 8, 2))).toBeNull()
  })
  test('zählt bei Lunges ein Bein', () => {
    expect(estimatedMax(set('2026-01-05', 30, 16, 2, 'lunge'))).toBeCloseTo(40)
    expect(estimatedMax(set('2026-01-05', 30, 18, 2, 'altlunge'))).toBeCloseTo(40)
  })
})

test('fasst Trainings je Tag zusammen und nimmt den besten Satz', () => {
  const p = progressOf(newestFirst([set('2026-01-05', 60, 8, 2), set('2026-01-05', 60, 10, 5), set('2026-01-12', 65, 8, 1), set('2026-01-12', 40, 10, 5), set('2026-01-12', 99, 5, 1, 'row')]), 'bench')
  expect(p.metrics).toEqual(['max', 'weight', 'volume'])
  expect(p.days.map((d) => [d.key, d.sets.length, d.volume])).toEqual([['2026-01-05', 2, 1080], ['2026-01-12', 2, 920]])
  const max = series(p, 'max')
  expect(max.map((x) => Math.round(x.value))).toEqual([80, 85])
  expect(max[1].set!.weightKg).toBe(65)
  expect(series(p, 'weight').map((x) => x.value)).toEqual([60, 65])
})

test('vergleicht Körpergewichtsübungen nur bei gleichem Zusatzgewicht', () => {
  const p = progressOf(newestFirst([set('2026-01-05', 0, 8, 1, 'pullup'), set('2026-01-08', 10, 5, 0, 'pullup'), set('2026-01-12', 0, 10, 1, 'pullup')]), 'pullup')
  expect(p.metrics).toEqual(['reps', 'volume'])
  expect(series(p, 'reps').map((x) => x.value)).toEqual([9, 11])
  expect(p.days.map((d) => d.volume)).toEqual([8, 5, 10])
})

test('ein Training nur mit 5+ in Reserve bleibt sichtbar, aber ohne Schätzung', () => {
  const p = progressOf([set('2026-01-05', 60, 8, 5)], 'bench')
  expect(p.days).toHaveLength(1)
  expect(series(p, 'max')).toEqual([])
  expect(progressOf([], 'bench').days).toEqual([])
})

test('Achse umschließt alle Werte mit wenigen runden Schritten', () => {
  for (const v of [[72.4, 80.1], [60, 60], [0.5, 1], [5, 6, 7], [940, 3120], [19, 19], [12000, 14500], [1, 1], [99.9, 100.1]]) for (const whole of [true, false]) {
    const a = axis(v, whole)
    expect(a[0], String(v)).toBeLessThanOrEqual(Math.min(...v))
    expect(a[a.length - 1], String(v)).toBeGreaterThanOrEqual(Math.max(...v))
    expect(a.length, String(v)).toBeGreaterThan(1)
    expect(a.length, String(v)).toBeLessThan(7)
    if (whole) expect(a.every(Number.isInteger), String(a)).toBe(true)
  }
})
