import { expect, test } from 'vitest'
import { EXERCISES } from '../src/core/exercises'
import { searchExercises } from '../src/ui/search'

const ids = (q: string) => searchExercises(EXERCISES, q).map((e) => e.id)
test('findet Übungen über Teile des Namens, englische Namen und ohne Umlaut', () => {
  expect(ids('')).toHaveLength(EXERCISES.length)
  expect(ids('kreuz')).toEqual(['deadlift'])
  expect(ids('DEADLIFT')).toEqual(['deadlift'])
  expect(ids('split')).toEqual(['lunge'])
  expect(ids('lunges')).toEqual(['lunge', 'altlunge'])
  for (const q of ['schulterdrücken', 'schulterdruecken', 'schulterdrucken', 'overhead press', 'ohp']) expect(ids(q), q).toEqual(['press'])
  expect(ids('push-up')).toEqual(['pushup'])
  expect(ids('pullup')).toEqual(['pullup'])
  expect(ids('xyz')).toEqual([])
  expect(ids('!!')).toEqual([])
})
