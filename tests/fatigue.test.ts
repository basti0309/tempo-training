import { describe, expect, test } from 'vitest'
import { Announcer, learn, spoken, signal, slowdown, type PastSet } from '../src/core/fatigue'
import { rng } from './sim'

const none = { at: null, sets: 0 }
const firstSignal = (v: number[]) => { for (let i = 1; i <= v.length; i++) if (signal(v.slice(0, i), none)) return i; return null }

describe('Verlangsamung ohne maximales Tempo', () => {
  test('gleichmäßiges, lockeres Tempo löst nichts aus', () => expect(firstSignal([.5, .52, .49, .51, .5, .48, .5, .51])).toBeNull())
  test('eine einzelne bewusst langsame Wiederholung löst nichts aus', () => expect(firstSignal([.6, .62, .6, .42, .6, .61, .59])).toBeNull())
  test('eine einzelne schnelle Wiederholung verschiebt den Bezug nicht', () => expect(firstSignal([.6, .6, .95, .6, .6, .58, .6])).toBeNull())
  test('anhaltende Verlangsamung wird erkannt', () => expect(firstSignal([.6, .6, .62, .6, .58, .45, .4])).toBe(7))
  test('plötzliches starkes Abfallen wird sofort erkannt', () => expect(firstSignal([.6, .6, .62, .6, .6, .3])).toBe(6))
  test('wer langsam beginnt und schneller wird, löst nichts aus', () => expect(firstSignal([.4, .45, .5, .55, .6, .6])).toBeNull())
})

test('Quote bei schwankendem Tempo', () => {
  for (const jitter of [0.06, 0.1, 0.15]) {
    let early = 0, hit = 0, late = 0
    const N = 4000, { n } = rng(7)
    for (let k = 0; k < N; k++) {
      // 10 Wiederholungen im eigenen Rhythmus, danach vier zunehmend zähe
      const v = [...Array(10).fill(1), .82, .68, .52, .35].map((x) => x * Math.exp(jitter * n()))
      const f = firstSignal(v)
      if (f === null) late++; else if (f <= 10) early++; else hit++
    }
    console.log(`QUOTE Schwankung ${jitter * 100} %: Fehlalarm je Satz ${(100 * early / N).toFixed(1)} %, rechtzeitig ${(100 * hit / N).toFixed(1)} %, verpasst ${(100 * late / N).toFixed(1)} %`)
    if (jitter <= 0.1) { expect(early / N).toBeLessThan(0.06); expect(late / N).toBeLessThan(0.02) }
  }
})

test('lernt die Schwelle je Ziel und bleibt ohne genug Sätze vorsichtig', () => {
  const shape = [1, 1, 1, 1, 1, 1, .95, .85, .72, .58, .4]
  const set = (cut: number): PastSet => ({ exerciseId: 'pushup', tempo: shape.slice(0, shape.length - cut), reps: shape.length - cut, feltRir: cut, toFailure: false })
  const past = [set(0), set(1), set(0)]
  expect(learn(past.slice(0, 2), 'pushup', 2).at).toBeNull()
  expect(learn(past, 'bench', 2)).toEqual({ sets: 0, at: null })
  const two = learn(past, 'pushup', 2), one = learn(past, 'pushup', 1)
  expect(one.at!).toBeGreaterThan(two.at!)
  const stopAt = (t: number) => { const r = learn(past, 'pushup', t); for (let i = 1; i <= shape.length; i++) if (signal(shape.slice(0, i), r) === 'stop') return shape.length - i; return null }
  expect(stopAt(1)).toBe(1)
  expect(stopAt(2)).toBe(2)
  // Sätze mit mehr Reserve als das Ziel oder mit verpassten Wiederholungen zählen nicht
  expect(learn([set(3), set(4), { ...set(0), reps: 12 }], 'pushup', 2).sets).toBe(0)
  expect(slowdown(shape.slice(0, 3)).clear).toBe(false)
})

test('nach einer Erholung wird erneut angesagt, dazwischen nicht wiederholt', () => {
  const v = [1, 1, 1, .98, 1, .72, .68, .97, 1, .98, 1, .7, .6, .5], a = new Announcer(none)
  const at: number[] = [], shown: number[] = []
  for (let i = 1; i <= v.length; i++) for (let k = 0; k < 3; k++) { if (a.update(v.slice(0, i))) at.push(i); if (k === 2 && a.active) shown.push(i) }
  expect(at).toEqual([7, 13])
  expect(shown).toEqual([7, 8, 13, 14])
  expect(a.last).toEqual({ kind: 'slower', rep: 13 })
})

test('ein früher Hinweis mit anschließender Erholung verändert die gelernte Schwelle nicht', () => {
  const end = [.95, .85, .7, .55], calm = [...Array(12).fill(1), ...end], dip = [...Array(6).fill(1), .7, .7, 1, 1, 1, 1, ...end]
  const set = (tempo: number[]): PastSet => ({ exerciseId: 'pushup', tempo, reps: tempo.length, feltRir: 0, toFailure: false })
  expect(learn([1, 2, 3].map(() => set(dip)), 'pushup', 1).at).toBeCloseTo(learn([1, 2, 3].map(() => set(calm)), 'pushup', 1).at!, 5)
})

test('kurzer Einbruch, dann fast wieder im Rhythmus: Hinweis verschwindet und kommt am Ende erneut', () => {
  const v = [...Array(11).fill(1), .8, .73, .88, .94, .92, .8, .7], a = new Announcer(none)
  const at: number[] = [], active: boolean[] = []
  for (let i = 1; i <= v.length; i++) { if (a.update(v.slice(0, i))) at.push(i); active[i] = a.active }
  expect(at).toEqual([13, 18])
  expect(active.slice(13, 17)).toEqual([true, true, false, false])
})

test('kurzer Einbruch, Erholung, dann Versagen: der starke Einbruch wird immer angesagt', () => {
  // Erfundener Verlauf, die ersten neun Wiederholungen schwanken unterschiedlich stark
  const tail = [1, .9, .8, .73, .88, .94, .5, .47, .35, .22], { n } = rng(5)
  for (const jitter of [0, 0.05, 0.1]) for (let k = 0; k < 500; k++) {
    const v = [...Array.from({ length: 9 }, () => .97 * Math.exp(jitter * n())), ...tail], a = new Announcer(none)
    const at: number[] = []
    for (let i = 1; i <= v.length; i++) if (a.update(v.slice(0, i))) at.push(i)
    expect(at.some((i) => i >= 16 && i <= 18), `${jitter} ${at}`).toBe(true)
  }
  const past = [1, 2, 3].map((): PastSet => ({ exerciseId: 'pushup', tempo: [...Array(9).fill(1), ...tail], reps: 19, feltRir: 0, toFailure: false }))
  const a = new Announcer(learn(past, 'pushup', 2)), v = past[0].tempo
  expect(v.map((_, i) => a.update(v.slice(0, i + 1))).indexOf('stop') + 1).toBe(17)
})

test('stetige Ermüdung führt zu höchstens zwei Ansagen', () => {
  const { n } = rng(11), N = 3000
  let more = 0
  for (let k = 0; k < N; k++) {
    const v = [...Array(10).fill(1), .9, .82, .75, .68, .6, .5].map((x) => x * Math.exp(0.08 * n())), a = new Announcer(none)
    let c = 0
    for (let i = 1; i <= v.length; i++) if (a.update(v.slice(0, i))) c++
    if (c > 2) more++
  }
  expect(more / N).toBeLessThan(0.01)
})

test('jede Wiederholung unter 70 % wird mit ihrem Wert angesagt', () => {
  const say = (last: number, kind: 'stop' | 'slower' | null = null) => spoken([1, 1, 1, last], kind)
  expect(say(.71)).toBeNull()
  expect(say(.7)).toBeNull()
  expect(say(.69)).toBe('69 Prozent')
  expect(say(.44, 'slower')).toBe('Langsamer, 44 Prozent')
  expect(say(.44, 'stop')).toBe('Stopp, 44 Prozent')
  expect(say(.75, 'slower')).toBe('Du wirst langsamer')
  expect(spoken([1, .5], null)).toBeNull()
})
