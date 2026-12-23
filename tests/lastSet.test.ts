import { expect, test } from 'vitest'
import { lastSetSpoken, lastSetText } from '../src/ui/lastSet'

test('nennt Gewicht und Wiederholungen des letzten Satzes', () => {
  expect(lastSetSpoken({ weightKg: 60, actualReps: 5 })).toBe('Letzter Satz: 60 Kilo, 5 Wiederholungen')
  expect(lastSetSpoken({ weightKg: 42.5, actualReps: 1 })).toBe('Letzter Satz: 42,5 Kilo, 1 Wiederholung')
  expect(lastSetSpoken({ weightKg: 0, actualReps: 19 })).toBe('Letzter Satz: 19 Wiederholungen')
  expect(lastSetSpoken(undefined)).toBe('Noch kein Satz mit dieser Übung')
  expect(lastSetText({ weightKg: 60, actualReps: 5 })).toBe('Letzter Satz: 60 kg, 5 Wdh.')
})
