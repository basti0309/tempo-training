import { expect, test } from 'vitest'
import { MotionMeter } from '../src/core/motion'
import { rng, timeline } from './sim'

test('zeigt Richtung und laufende Zeit der Phase', () => {
  const { n } = rng(3), m = new MotionMeter()
  const tl = timeline('pushup', Array.from({ length: 4 }, () => ({ con: 1, ecc: 1.5, pauseTop: 0.6, pauseBottom: 0 })))
  const log: { t: number; move: string; e: number }[] = []
  for (let t = 0; t < tl.total; t += 1 / 30) { m.update(t, tl.at(t) + 0.015 * n()); log.push({ t, move: m.move, e: m.elapsed(t) }) }
  const changes = log.filter((x, i) => i > 0 && x.move !== log[i - 1].move && x.move !== 'hold').map((x) => x.move)
  expect(changes).toEqual(['down', 'up', 'down', 'up', 'down', 'up', 'down', 'up'])
  const down = log.filter((x) => x.move === 'down' && x.t < 3.2)
  expect(Math.max(...down.map((x) => x.e))).toBeGreaterThan(1.1)
  expect(Math.max(...down.map((x) => x.e))).toBeLessThan(1.9)
})

test('Hängenbleiben in der Mitte bleibt eine laufende Aufwärtsphase', () => {
  const m = new MotionMeter(), tl = timeline('pushup', [{ con: 4, ecc: 1.5, pauseTop: 1, pauseBottom: 0.1, stick: 0.5 }])
  const seen: string[] = []
  for (let t = 0; t < tl.total; t += 1 / 30) { m.update(t, tl.at(t)); if (t > 3.9 && t < 6.4) seen.push(m.move) }
  expect(new Set(seen)).toEqual(new Set(['up']))
})
