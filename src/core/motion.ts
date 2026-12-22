/** Verfolgt die laufende Bewegung zwischen den Endpositionen, für die Anzeige während der Wiederholung. */
export type Move = 'up' | 'down' | 'hold'

const TURN = 0.08
/** Unterhalb dieses Tempos (Anteil des Wegs pro Sekunde) gilt es als Halten */
const STILL = 0.12

export class MotionMeter {
  /** 0 = unten, 1 = oben */
  pos = 0
  move: Move = 'hold'
  private since = 0
  private pts: { t: number; p: number }[] = []
  private ext = { t: 0, p: 0 }

  /** raw ist die Position im üblichen Bewegungsbereich */
  update(t: number, raw: number) {
    const last = this.pts[this.pts.length - 1]
    if (last && t - last.t > 0.6) this.pts = []
    const p = this.pts.length ? this.pos + 0.5 * (raw - this.pos) : raw
    this.pos = p
    this.pts.push({ t, p })
    while (this.pts.length > 2 && t - this.pts[0].t > 0.35) this.pts.shift()
    if (this.pts.length < 3) { this.ext = { t, p }; return }
    const a = this.pts[0], v = (p - a.p) / (t - a.t)
    if (this.move !== 'hold') {
      const s = this.move === 'up' ? 1 : -1
      if (s * (p - this.ext.p) > 0) this.ext = { t, p }
      // Nur an den Enden ist Stillstand ein Halten. In der Mitte ist es eine zähe Wiederholung.
      const atEnd = s > 0 ? p > 0.8 : p < 0.2
      if (s * (this.ext.p - p) > TURN) this.go(s > 0 ? 'down' : 'up', this.ext.t)
      else if (atEnd && Math.abs(v) < STILL) this.go('hold', t)
    } else {
      if (Math.abs(p - this.ext.p) > TURN) this.go(p > this.ext.p ? 'up' : 'down', this.ext.t)
      else if (Math.abs(v) < STILL) this.ext = { t, p }
    }
  }
  private go(m: Move, since: number) { this.move = m; this.since = since; this.ext = { t: this.pts[this.pts.length - 1].t, p: this.pos } }
  /** Sekunden seit Beginn der laufenden Phase */
  elapsed(t: number) { return Math.max(0, t - this.since) }
}
