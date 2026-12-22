import { describe, expect, test } from 'vitest'
import { analyzeSet, finalize, withoutReps, strike } from '../src/core/analyze'
import { signal } from '../src/core/fatigue'
import { EXERCISES, exerciseById } from '../src/core/exercises'
import { PersonLock } from '../src/core/personLock'
import type { PoseFrame } from '../src/core/types'
import { ENTER_TIME, simulate, type Cam, type Truth } from './sim'

const con = [0.8, 0.8, 0.85, 0.9, 1.0, 1.15, 1.4, 1.9]
const reps: Truth[] = con.map((c, i) => ({ con: c, ecc: 1.2 + 0.05 * i, pauseTop: 0.3, pauseBottom: i % 2 ? 0.05 : 0.3 }))
const RIGHT = [12, 14, 16, 24, 26, 28]
const join = (...parts: PoseFrame[][]) => {
  const out: PoseFrame[] = []
  for (const p of parts) { const o = out.length ? out[out.length - 1].t + 0.4 : 0; out.push(...p.map((f) => ({ ...f, t: f.t + o }))) }
  return out
}

describe.each(EXERCISES)('$name', (ex) => {
  test('zählt aus vielen Winkeln richtig und erkennt den Tempoverlust', () => {
    for (const el of [-15, 20, 55]) for (const az of [0, 60, 135, 200, 300]) {
      const a = analyzeSet(ex, simulate(ex.id, reps, { az, el, roll: 12, drop: 0.01, seed: az + el + 50 }))
      expect(a.reps.length, `az ${az} el ${el}`).toBe(8)
      expect(Math.abs(a.velocityLoss! - (1 - 0.8 / 1.9)), `az ${az} el ${el}`).toBeLessThan(0.15)
    }
  })
  test('hält verdeckte Seite, Aussetzer und starkes Rauschen aus', () => {
    const bad: Cam = { az: 40, el: 30, hide: RIGHT, drop: 0.03, noise: 0.006, worldNoise: 0.03, fps: 20 }
    for (let seed = 1; seed <= 6; seed++) expect(analyzeSet(ex, simulate(ex.id, reps, { ...bad, seed })).reps.length).toBe(8)
  })
  test('ignoriert andere Bewegungen vor und nach dem Satz', () => {
    const other = ex.id === 'frontsquat' ? 'bench' : 'frontsquat', one = [{ con: 1.5, ecc: 1.5, pauseTop: 0.5, pauseBottom: 0.5 }]
    for (const az of [0, 60, 120]) {
      const cam = { az, el: 15, seed: az + 3, aim: 1.1, dist: 3.5 }
      const a = analyzeSet(ex, join(simulate(other, one, cam), simulate(ex.id, reps, cam), simulate(other, one, cam)))
      expect(a.reps.length, `az ${az}`).toBe(8)
    }
  })
  test('erkennt den Satzbeginn selbst, auch wenn man erst in Position geht', () => {
    for (const az of [0, 45, 90, 150]) for (const el of [0, 25]) {
      const f = simulate(ex.id, reps, { az, el, enter: true, aim: 1.1, dist: 3.8, seed: az + el })
      const a = analyzeSet(ex, f), where = `az ${az} el ${el}`
      expect(a.reps.length, where).toBe(8)
      // Das Hinlegen darf die erste Absenkphase nicht verlängern, das Aufstehen die letzte nicht
      for (const i of [0, 7]) { const e = a.reps[i].eccDur; if (e !== null) { expect(e, where).toBeGreaterThan(0.7); expect(e, where).toBeLessThan(2.1) } }
      const early = f.filter((x) => x.t < ENTER_TIME + 1.2)
      expect(analyzeSet(ex, early, { live: true }).reps.length, `${where} vor der ersten Wiederholung`).toBe(0)
    }
  })
  test('zählt live zügig und ohne Doppelzählung', () => {
    const f = simulate(ex.id, reps, { az: 50, el: 15, seed: 5 })
    const at: number[] = []
    for (let i = 10; i < f.length; i += 5) {
      const n = analyzeSet(ex, f.slice(0, i), { live: true }).reps.length
      while (at.length < n) at.push(f[i - 1].t)
    }
    const final = analyzeSet(ex, f)
    expect(at.length).toBe(8)
    const delay = at.map((t, i) => t - final.reps[i].conEnd)
    console.log('VERZUG', ex.id, delay.map((d) => d.toFixed(2)).join(' '))
    expect(Math.max(...delay.slice(1))).toBeLessThan(0.7)
  })
})

test('ohne Person oder Bewegung gibt es keine Wiederholungen', () => {
  const ex = exerciseById('pushup')
  expect(analyzeSet(ex, []).reps).toEqual([])
  expect(analyzeSet(ex, Array.from({ length: 90 }, (_, i) => ({ t: i / 30, lm: null, world: null }))).reps).toEqual([])
  expect(analyzeSet(ex, simulate('pushup', [], { az: 45, el: 10 })).reps).toEqual([])
})

test.each(EXERCISES)('$name: durchlaufende Personen stören die Zählung nicht', (ex) => {
  for (const at of [4, 7.3, 10.1, 13.6]) for (const scale of [1, 1.6]) {
    const lock = new PersonLock()
    const frames = simulate(ex.id, reps, { az: 45, el: 15, seed: 8 }).map((f) => {
      const u = (f.t - at) / 0.8
      // Eine andere Person verdeckt 0,8 s lang die Sicht und wird statt dir erkannt
      const seen = u < 0 || u > 1 || !f.lm ? f : { ...f, lm: f.lm.map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) * scale + (u < 0.5 ? -0.5 + u * 0.2 : 0.4 + u * 0.2) })) }
      return seen.lm && !lock.accept(seen.lm, seen.t) ? { ...seen, lm: null, world: null } : seen
    })
    expect(analyzeSet(ex, frames).reps.length, `Zeitpunkt ${at}`).toBe(8)
  }
})

test('entfernte Wiederholungen verändern Zählung und Tempoverlust', () => {
  const a = analyzeSet(exerciseById('pushup'), simulate('pushup', reps, { az: 45, el: 10 }))
  const b = withoutReps(a, new Set([8]))
  expect(b.reps.map((r) => r.n)).toEqual([1, 2, 3, 4, 5, 6, 7])
  expect(b.velocityLoss!).toBeLessThan(a.velocityLoss!)
  expect(withoutReps(a, new Set(a.reps.map((r) => r.n))).reps).toEqual([])
})

test.each(EXERCISES)('$name: zähe letzte Wiederholung bleibt erhalten, auch wenn man danach zum iPhone geht', (ex) => {
  for (const last of [{ con: 3.5 }, { con: 4, stick: 0.5 }, { con: 3.5, rom: 0.75 }]) for (const [az, el] of [[0, 10], [45, 10], [135, 25]]) {
    const lock = new PersonLock(), set: Truth[] = [...reps, { ecc: 1.4, pauseTop: 0.2, pauseBottom: 0.1, ...last }]
    const f = simulate(ex.id, set, { az, el, enter: true, walkUp: true, aim: 0.9, dist: 3.2, seed: az + el })
      .map((x) => (x.lm && !lock.accept(x.lm, x.t) ? { ...x, lm: null, world: null } : x))
    const r = finalize(ex, f, analyzeSet(ex, f, { live: true })).analysis.reps, where = `${JSON.stringify(last)} az ${az}`
    expect(r.length, where).toBe(9)
    expect(r[8].conRel, where).toBeLessThan(r[7].conRel)
    expect(r[8].conDur, where).toBeGreaterThan(r[7].conDur)
  }
})

test.each(EXERCISES)('$name: Ansage bei lockerem Tempo erst, wenn es wirklich zäh wird', (ex) => {
  // Bewusst nicht maximal und leicht unregelmäßig, dann drei zähe Wiederholungen
  const set: Truth[] = [1.3, 1.4, 1.25, 1.35, 1.45, 1.3, 1.4, 1.8, 2.3, 3].map((con) => ({ con, ecc: 1.5, pauseTop: 0.3, pauseBottom: 0.1 }))
  let late = 0
  for (const [az, el] of [[0, 10], [45, 15], [90, 5], [135, 25]]) {
    const f = simulate(ex.id, set, { az, el, seed: az + el + 2 })
    let at: number | null = null
    for (let i = 60; i <= f.length && at === null; i += 6) {
      const v = analyzeSet(ex, f.slice(0, i), { live: true }).reps.map((r) => r.conRel)
      if (signal(v, { at: null, sets: 0 })) at = v.length
    }
    expect(at, `az ${az}`).toBeGreaterThanOrEqual(8)
    expect(at, `az ${az}`).toBeLessThanOrEqual(10)
    if (at === 10) late++
  }
  // Bei unruhigen Messwerten darf die Ansage eine Wiederholung später kommen, aber nur ausnahmsweise
  expect(late).toBeLessThanOrEqual(1)
})

test('beim Versagen entfällt der letzte Versuch, sonst die unsicherste Messung', () => {
  const reps = [0.9, 0.4, 0.95, 0.8].map((confidence, i) => ({ n: i + 1, confidence })) as Parameters<typeof strike>[0]
  expect(strike(reps, 0, true)).toEqual([])
  expect(strike(reps, 1, true)).toEqual([4])
  expect(strike(reps, 2, true)).toEqual([4, 2])
  expect(strike(reps, 1, false)).toEqual([2])
})

test.each(EXERCISES.filter((e) => e.order === 'concentric-first'))('$name: Weg in die Position zählt nicht, die erste Wiederholung meist sofort', (ex) => {
  const extra: string[] = [], missing: string[] = [], wrong: string[] = []
  for (const az of [0, 60, 90, 135, 225, 300]) for (const el of [-15, 0, 20, 40]) {
    const f = simulate(ex.id, reps, { az, el, enter: true, walkUp: true, aim: 1.1, dist: 3.8, seed: az + el + 40 })
    const n = (t: number) => analyzeSet(ex, f.filter((x) => x.t < t), { live: true }).reps.length
    if (n(4.9) !== 0) extra.push(`${az}/${el}`)
    if (n(6.6) !== 1) missing.push(`${az}/${el}: ${n(6.6)}`)
    const end = finalize(ex, f, null).analysis.reps.length
    if (end !== 8) wrong.push(`${az}/${el}: ${end}`)
  }
  expect(extra).toEqual([])
  expect(wrong).toEqual([])
  // Bekannte Grenze: Aus einigen Winkeln erscheint die erste erst mit der zweiten. Beim Sprung an die Stange öfter.
  expect(missing.length, missing.join(' ')).toBeLessThanOrEqual(ex.id === 'pullup' ? 12 : 3)
}, 15000)
