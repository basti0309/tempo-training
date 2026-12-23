import { test } from 'vitest'
import { analyzeSet } from '../src/core/analyze'
import { EXERCISES } from '../src/core/exercises'
import { simulate, type Truth } from './sim'

const con = [0.8, 0.8, 0.85, 0.9, 1.0, 1.15, 1.4, 1.9]
const reps: Truth[] = con.map((c, i) => ({ con: c, ecc: 1.2 + 0.05 * i, pauseTop: 0.3, pauseBottom: i % 2 ? 0.05 : 0.3 }))
const cases: [string, object][] = [['ideal', {}], ['doppeltes Rauschen', { noise: 0.006, worldNoise: 0.03 }], ['rechte Seite verdeckt', { hide: [12, 14, 16, 24, 26, 28] }], ['Aussetzer', { drop: 0.04 }], ['Wackeln', { shake: 0.01 }], ['15 fps', { fps: 15 }], ['5 m Abstand', { dist: 5 }], ['alles schlecht', { noise: 0.006, worldNoise: 0.03, hide: [12, 14, 16, 24, 26, 28], drop: 0.03, fps: 20 }]]
test('Bericht', () => {
  for (const [name, c] of cases) for (const ex of EXERCISES.filter((e) => !process.env.EX || e.id === process.env.EX)) {
    let ok = 0, n = 0; const e: number[] = [], loss: number[] = [], dur: number[] = [], q: Record<string, number> = {}
    for (const el of [-15, 10, 35, 60]) for (const az of [0, 30, 60, 90, 135, 180, 225, 300]) {
      const a = analyzeSet(ex, simulate(ex.id, reps, { az, el, roll: 12, drop: 0.01, seed: az * 7 + el + 99, ...c })); n++
      q[a.quality[0]] = (q[a.quality[0]] ?? 0) + 1
      if (a.reps.length !== 8) continue
      ok++; a.reps.forEach((r, i) => { e.push(Math.abs(r.conRel - (ex.id === 'lunge' && i > 3 ? 1 : 0.8) / con[i])); dur.push(r.conDur / con[i]) }); loss.push(Math.abs(a.velocityLoss! - (1 - (ex.id === 'lunge' ? 1 : 0.8) / 1.9)))
    }
    e.sort((a, b) => a - b); dur.sort((a, b) => a - b); const m = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length
    console.log(`REP ${name.padEnd(22)} ${ex.id.padEnd(11)} Zählung ${ok}/${n} Tempofehler Mittel ${(100 * m(e)).toFixed(1)} P95 ${(100 * e[Math.floor(.95 * e.length)]).toFixed(1)} Verlustfehler ${(100 * m(loss)).toFixed(1)} Dauer/wahr ${dur[Math.floor(dur.length / 2)]?.toFixed(2)} ${JSON.stringify(q)}`)
  }
}, 60000)
