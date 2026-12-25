import { expect, test } from 'vitest'
import { CATALOG, EXERCISES, exerciseById, hasCamera, ownId } from '../src/core/exercises'
import { gearOf, stepFrom } from '../src/core/gear'
import { dueDay, fromSets, isDone, open, suggest, versus, workToday, type Day, type DaySet, type Item } from '../src/core/routine'
import type { ExerciseId } from '../src/core/types'
import { searchExercises } from '../src/ui/search'

const NOW = new Date('2026-03-10T18:00:00')
let n = 0
/** Sätze eines Tages in Reihenfolge: Gewicht, Wiederholungen, Reserve */
const day = (d: number, id: ExerciseId, l: [number, number, number][], dayId?: string): DaySet[] => l.map(([weightKg, actualReps, feltRir], k) => ({ id: String(++n), createdAt: new Date(`2026-03-${String(d).padStart(2, '0')}T17:${String(k * 4).padStart(2, '0')}:00`).toISOString(), exerciseId: id, weightKg, actualReps, feltRir, dayId }))
const newest = (...l: DaySet[][]) => l.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
const bench: Item = { id: 'bench', sets: 3, lo: 6, hi: 8 }
const up = (l: [number, number, number][], i = bench, target: number | null = 2) => suggest(newest(day(3, i.id, l)), i, target, NOW)

test('Stufen: Langhantel 2,5 kg, Kurzhantel 1 kg unter 10 kg und sonst 2 kg', () => {
  expect(stepFrom(60, 'bar', 1)).toBe(62.5)
  expect([4, 9, 10, 12, 30].map((w) => stepFrom(w, 'dumbbell', 1))).toEqual([5, 10, 12, 14, 32])
  expect([32, 12, 10, 5, 0].map((w) => stepFrom(w, 'dumbbell', -1))).toEqual([30, 10, 9, 4, 0])
})
test('mehr Gewicht nur, wenn letztes Mal alle geplanten Sätze oben im Bereich lagen', () => {
  expect(up([[60, 8, 2], [60, 8, 1], [60, 8, 0]])).toEqual({ weightKg: 62.5, warm: false, top: true, raise: 2.5 })
  expect(up([[60, 9, 2], [60, 8, 1], [60, 7, 1]])).toMatchObject({ weightKg: 60, raise: 0 })
  expect(up([[60, 8, 2], [60, 8, 2]])).toMatchObject({ weightKg: 60, raise: 0 })
  // Unter dem Bereich wird nichts abgezogen
  expect(up([[60, 4, 1], [60, 3, 1], [60, 3, 0]])).toMatchObject({ weightKg: 60, raise: 0 })
})
test('Kurzhanteln steigen um ihre Stufe, Gerät und Körpergewicht ohne feste Stufe', () => {
  const three = (w: number, r = 12): [number, number, number][] => [[w, r, 2], [w, r, 1], [w, r, 1]], at = (id: ExerciseId, w: number, r?: number) => up(three(w, r), { id, sets: 3, lo: 8, hi: 12 })
  expect(at('curl', 9)).toMatchObject({ weightKg: 10, raise: 1 })
  expect(at('curl', 10)).toMatchObject({ weightKg: 12, raise: 2 })
  expect(at('legpress', 100)).toMatchObject({ weightKg: 100, raise: 0, top: true })
  expect(at('pullup', 0)).toMatchObject({ weightKg: 0, raise: 0, top: true })
  // Lunges: Bereich je Bein, gezählt wird jeder Schritt
  expect(at('altlunge', 12, 12)).toMatchObject({ weightKg: 12, top: false })
  expect(at('altlunge', 12, 24)).toMatchObject({ weightKg: 14, top: true })
})
test('ab 3 in Reserve ist es Aufwärmen, außer das eigene Ziel liegt höher', () => {
  const sets = newest(day(10, 'bench', [[40, 8, 5], [50, 6, 3], [60, 8, 2], [60, 8, 0]]))
  expect(workToday(sets, 'bench', 2, NOW)).toHaveLength(2)
  expect(workToday(sets, 'bench', null, NOW)).toHaveLength(2)
  expect(workToday(sets, 'bench', 3, NOW)).toHaveLength(3)
  expect(isDone(sets, bench, 2, NOW)).toBe(false)
  expect(isDone(sets, { ...bench, sets: 2 }, 2, NOW)).toBe(true)
})
test('Aufwärmen vom letzten Mal kommt zuerst und verschiebt die Arbeitssätze nicht', () => {
  const last = day(3, 'bench', [[40, 8, 5], [60, 8, 2], [60, 8, 1], [60, 8, 1]])
  expect(suggest(newest(last), bench, 2, NOW)).toMatchObject({ weightKg: 40, warm: true, raise: 0 })
  expect(suggest(newest(last, day(10, 'bench', [[40, 8, 5]])), bench, 2, NOW)).toMatchObject({ weightKg: 62.5, warm: false, raise: 2.5 })
  expect(suggest(newest(last, day(10, 'bench', [[40, 8, 5], [50, 5, 4]])), bench, 2, NOW)).toMatchObject({ weightKg: 62.5 })
  // Danach gilt, was heute wirklich gewählt wurde
  expect(suggest(newest(last, day(10, 'bench', [[60, 8, 2]])), bench, 2, NOW)).toMatchObject({ weightKg: 60, raise: 0 })
  expect(suggest(newest(day(3, 'bench', [[60, 7, 2], [55, 8, 1]]), day(10, 'bench', [[62.5, 7, 2]])), bench, 2, NOW)).toMatchObject({ weightKg: 57.5 })
  expect(suggest([], bench, 2, NOW)).toEqual({ weightKg: 20, warm: false, top: false, raise: 0 })
})
test('Tage wechseln sich ab, offene Übungen bleiben offen', () => {
  const A: Day = { id: 'a', name: 'Tag A', items: [bench, { id: 'pullup', sets: 1, lo: 8, hi: 12 }] }, B: Day = { id: 'b', name: 'Tag B', items: [{ id: 'deadlift', sets: 3, lo: 3, hi: 5 }] }
  expect(dueDay([], [], NOW)).toBeUndefined()
  expect(dueDay([A, B], [], NOW)).toBe(A)
  expect(dueDay([A, B], newest(day(3, 'bench', [[60, 8, 2]], 'a')), NOW)).toBe(B)
  expect(dueDay([A, B], newest(day(3, 'deadlift', [[60, 8, 2]], 'b'), day(5, 'row', [[60, 8, 2]])), NOW)).toBe(A)
  const today = newest(day(3, 'deadlift', [[60, 5, 2]], 'b'), day(10, 'pullup', [[0, 9, 2]], 'a'))
  expect(dueDay([A, B], today, NOW)).toBe(A)
  expect(open(A, today, [], 2, NOW).map((i) => i.id)).toEqual(['bench'])
  expect(open(A, today, ['bench'], 2, NOW)).toEqual([])
})
test('macht aus einem Training einen Tag und vergleicht mit dem letzten Mal', () => {
  const l = [...day(3, 'bench', [[40, 8, 5], [60, 7, 2], [60, 6, 1]]), ...day(3, 'altlunge', [[12, 20, 2]]), ...day(3, 'press', [[0, 9, 5]])]
  expect(fromSets(l, 'Tag A', 2).items).toEqual([{ id: 'bench', sets: 2, lo: 6, hi: 8 }, { id: 'altlunge', sets: 1, lo: 8, hi: 12 }, { id: 'press', sets: 1, lo: 8, hi: 12 }])
  const old = day(3, 'bench', [[60, 8, 2], [60, 7, 1]])
  expect(versus(newest(old, day(10, 'bench', [[62.5, 6, 2]])), bench, 2, NOW)).toEqual({ value: 2.5, unit: 'kg' })
  expect(versus(newest(old, day(10, 'bench', [[60, 8, 2], [60, 8, 1]])), bench, 2, NOW)).toEqual({ value: 1, unit: 'Wdh.' })
  expect(versus(newest(old), bench, 2, NOW)).toBeNull()
})
test('Katalog: eindeutig, auffindbar, Kamera nur bei bekannter Bewegung', () => {
  expect(new Set(CATALOG.map((e) => e.id)).size).toBe(CATALOG.length)
  expect(new Set(CATALOG.map((e) => e.name)).size).toBe(CATALOG.length)
  for (const e of CATALOG) { expect(exerciseById(e.id)).toBe(e); expect(searchExercises(CATALOG, e.name)[0].name, e.name).toBe(e.name) }
  for (const e of CATALOG.filter((x) => hasCamera(x.id))) expect(EXERCISES.some((b) => b.channels === e.channels && b.order === e.order), e.name).toBe(true)
  expect(searchExercises(CATALOG, 'squats').map((e) => e.id)).toContain('backsquat')
  const own = ownId('  brustpresse  Maschine ', 'x')
  expect([exerciseById(own).name, gearOf(own), hasCamera(own), gearOf(ownId('Test', 'd'))]).toEqual(['Brustpresse Maschine', 'other', false, 'dumbbell'])
})
