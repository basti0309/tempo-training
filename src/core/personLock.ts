import { BODY } from './exercises'
import type { Pt } from './types'

/** So lange wird ein plötzlicher Ortswechsel verworfen, bevor er als neuer Standort gilt */
const HOLD = 1.5

/** Bleibt bei der trainierenden Person, wenn jemand durchs Bild läuft. */
export class PersonLock {
  private last: { x: number; y: number; size: number; t: number } | null = null
  private since: number | null = null

  reset() { this.last = null; this.since = null }

  accept(lm: Pt[], t: number): boolean {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (const i of BODY) { const p = lm[i]; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y) }
    const torso = [11, 12, 23, 24].map((i) => lm[i])
    const x = torso.reduce((a, p) => a + p.x, 0) / 4, y = torso.reduce((a, p) => a + p.y, 0) / 4, size = Math.hypot(x1 - x0, y1 - y0)
    const o = this.last
    if (o) {
      // Je länger die letzte sichere Erkennung zurückliegt, desto weiter darf sich die Person bewegt haben
      const reach = 0.3 + 0.5 * Math.min(1, t - o.t)
      const jumped = Math.hypot(x - o.x, y - o.y) > reach * o.size || size > 1.9 * o.size || size < 0.5 * o.size
      if (jumped) {
        this.since ??= t
        if (t - this.since < HOLD) return false
      }
    }
    this.since = null
    this.last = { x, y, size, t }
    return true
  }
}
