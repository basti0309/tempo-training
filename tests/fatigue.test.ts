import { expect, test } from 'vitest'
import { Announcer, fastest, learn, mid, slowdown, spoken, type PastSet } from '../src/core/fatigue'
import { rng } from './sim'

const past = (tempo: number[], feltRir = 0): PastSet => ({ exerciseId: 'pushup', tempo, reps: tempo.length, feltRir, toFailure: false })
const stops = (v: number[], at: number | null) => {
  const a = new Announcer({ at, sets: 3 }), r: number[] = []
  // Live wird jede Wiederholung mehrfach ausgewertet
  for (let i = 1; i <= v.length; i++) for (let k = 0; k < 3; k++) if (a.update(v.slice(0, i))) r.push(i)
  return r
}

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

test('ohne genug Sätze kommt kein Stopp', () => expect(stops([1, 1, 1, 1, .5, .4, .3], null)).toEqual([]))
test('eine einzelne langsame Wiederholung löst kein Stopp aus', () => expect(stops([1, .98, 1, .7, 1, 1, .97], .2)).toEqual([]))
test('normales Schwanken löst auch bei sehr niedriger Schwelle kein Stopp aus', () => expect(stops([1, .95, .92, .94, .91, .93], .02)).toEqual([]))
test('ein plötzlicher starker Abfall löst sofort aus', () => expect(stops([1, 1, 1, 1, .4], .3)).toEqual([5]))
test('nach einer Erholung wird erneut gestoppt, dazwischen nicht wiederholt', () => expect(stops([1, 1, 1, 1, .7, .65, .6, .95, .96, .6, .55], .3)).toEqual([6, 11]))

test('lernt die Schwelle je Ziel und bleibt ohne genug Sätze vorsichtig', () => {
  const shape = [1, 1, 1, 1, 1, 1, .95, .85, .72, .58, .4]
  const set = (cut: number) => past(shape.slice(0, shape.length - cut), cut), all = [set(0), set(1), set(0)]
  expect(learn(all.slice(0, 2), 'pushup', 2).at).toBeNull()
  expect(learn(all, 'bench', 2)).toEqual({ sets: 0, at: null })
  for (const target of [1, 2]) expect(stops(shape, learn(all, 'pushup', target).at)).toEqual([shape.length - target])
  // Sätze mit mehr Reserve als das Ziel oder mit verpassten Wiederholungen zählen nicht
  expect(learn([set(3), set(4), { ...set(0), reps: 12 }], 'pushup', 2).sets).toBe(0)
  expect(slowdown(shape.slice(0, 3))).toBe(0)
})

test('kurzer Einbruch mitten im Satz löst das gelernte Stopp nicht aus', () => {
  // Erfundener Verlauf: Konzentrationsloch, Erholung, dann Versagen
  const v = [...Array(9).fill(1), 1, .9, .8, .73, .88, .94, .5, .47, .35, .22]
  expect(stops(v, learn([past(v), past(v), past(v)], 'pushup', 2).at)).toEqual([17])
})

test('Bezug hängt nicht vom Maßstab ab', () => {
  const v = [1, .9, .95, .6, .5]
  expect(slowdown(v.map((x) => x * 1.1))).toBeCloseTo(slowdown(v), 9)
  expect(fastest([])).toBe(1)
})

test('Trefferquote des gelernten Stopps bei schwankendem Tempo', () => {
  const end = [.95, .88, .78, .64, .5, .33]
  for (const target of [1, 2]) {
    const { n, u } = rng(9), mk = () => [...Array(5 + Math.floor(8 * u())).fill(1), ...end].map((x) => x * Math.exp(0.08 * n()))
    let near = 0
    for (let k = 0; k < 1500; k++) {
      const at = mid([0, 1, 2].map(() => { const v = mk(); return slowdown(v.slice(0, v.length - target)) })), v = mk(), s = stops(v, at)[0]
      if (s && Math.abs(v.length - s - target) <= 1) near++
    }
    console.log(`TREFFER Ziel ${target}: höchstens eine daneben ${(near / 15).toFixed(0)} %`)
    expect(near / 1500).toBeGreaterThan(0.9)
  }
})
