import { expect, test } from 'vitest'
import { fastest, slowdown, spoken } from '../src/core/fatigue'

test('jede Wiederholung unter 70 % der schnellsten wird mit ihrem Wert angesagt', () => {
  const say = (last: number, stop = false) => spoken([1, .9, .95, last], stop)
  expect(say(.71)).toBeNull()
  expect(say(.7)).toBeNull()
  expect(say(.69)).toBe('69 Prozent')
  expect(say(.44)).toBe('44 Prozent')
  expect(say(.44, true)).toBe('Stopp, 44 Prozent')
  expect(say(.75, true)).toBe('Stopp')
  expect(spoken([1], false)).toBeNull()
  expect(spoken([.8, .5], false)).toBe('63 Prozent')
})

test('Bezug hängt nicht vom Maßstab ab', () => {
  const v = [1, .9, .95, .6, .5]
  expect(slowdown(v.map((x) => x * 1.1))).toBeCloseTo(slowdown(v), 9)
  expect(slowdown([1, .3])).toBe(0)
  expect(fastest([])).toBe(1)
})
