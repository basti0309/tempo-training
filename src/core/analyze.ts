/**
 * Wiederholungen und Phasendauern aus Posen, ohne Maßstab und ohne festen Kamerawinkel.
 *
 * Gemessen wird Zeit. Tempo ist Bewegungsumfang im Bild geteilt durch Dauer und wird nur
 * innerhalb eines Satzes verglichen. Solange die Kamera steht, kürzt sich die Perspektive heraus.
 * Jede Übung liefert mehrere Signale. Sie werden getrennt ausgewertet und stimmen dann ab.
 */
import { BODY, hipAngles } from './exercises'
import { fastest } from './fatigue'
import type { ChannelDef, Exercise, PoseFrame, Rep, SetAnalysis } from './types'

/** Anteil der Hüftbeugung, die bei needsReturn wieder erreicht werden muss, und längste Pause oben in Sekunden */
const RETURN = 0.4, RETURN_WAIT = 6
/** Unterschied der Hüftwinkel in Grad, ab dem ein Bein klar vorn steht */
const FRONT = 25
/** Erhöhen, wenn sich Messwerte ändern. Gespeicherte Sätze werden dann aus ihren Bewegungsdaten neu berechnet. */
export const MEASURE_VERSION = 2
const RATE = 60
const SIGMA = 0.07
/** Bis zu dieser Lücke gilt ein interpolierter Wert noch als gemessen */
const MAX_GAP = 0.2
/** Eine Phase endet, wenn die Geschwindigkeit unter diesen Anteil ihres Spitzenwerts fällt */
const V_EDGE = 0.1
/** So lange muss die Geschwindigkeit niedrig bleiben, damit es als Pause gilt */
const REST = 0.3
/** So lange muss die Endposition gehalten werden, bis die laufende Wiederholung zählt */
const HOLD = 0.12
/** Solange die Hand in dieser Zeit noch um mehr als diesen Anteil des Wegs weiterkriecht, läuft die Wiederholung */
const CREEP_T = 0.3, CREEP = 0.02
/** Ab diesem Anteil des üblichen Umfangs gilt die laufende Wiederholung als oben angekommen */
const TOP = 0.9
/** Geht es um diesen Anteil des Wegs wieder zurück, ist sie sicher beendet */
const BACK = 0.06

export interface Phase {
  dir: 1 | -1
  start: number
  end: number
  rom: number
  from: number
  to: number
  coverage: number
  done: boolean
  /** Am Ende der Aufnahme noch langsam unterwegs */
  creeping: boolean
  /** Weg, den es seit dem Ende schon wieder zurückgeht, und Sekunden seit dem Ende */
  fell: number
  idle: number
  /** Dauer der mittleren 80 % des Wegs. Rauscht deutlich weniger als die Gesamtdauer und trägt den Tempovergleich. */
  core: number
  /** Läuft ohne Halt durch den Bewegungsbereich, etwa beim Aufstehen */
  through?: boolean
}

export interface ChannelResult {
  id: string
  con: Phase[]
  ecc: (Phase | null)[]
  score: number
  coverage: number
}

export const median = (a: number[]) => {
  if (!a.length) return NaN
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

function bodySize(frames: PoseFrame[]): number {
  const sizes: number[] = []
  for (const f of frames) {
    if (!f.lm) continue
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (const i of BODY) {
      const p = f.lm[i]
      if (p.v < 0.5) continue
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y)
    }
    if (x1 > x0) sizes.push(Math.hypot(x1 - x0, y1 - y0))
  }
  return median(sizes) || 1
}

interface Signal { t0: number; y: Float64Array; v: Float64Array; ok: Uint8Array; noise: number; coverage: number }

/** Halbe Fensterbreite in Bildern und Mindestsprung als Anteil der Spannweite */
const JUMP_WIN = 5, JUMP = 0.12

/**
 * Ist ein Punkt kurz verdeckt, springt er für einzelne Bilder weg. Solche Werte liegen weit neben ihren Nachbarn
 * und werden ersetzt. Eine echte Bewegung bleibt unberührt, weil der mittlere Wert dort auf der Linie liegt.
 */
function despike(x: number[]): number[] {
  const sorted = [...x].sort((a, b) => a - b), q = (p: number) => sorted[Math.round(p * (sorted.length - 1))]
  const lim = JUMP * (q(0.95) - q(0.05))
  return x.map((v, i) => {
    if (i === 0 || i === x.length - 1) return v
    const k = Math.min(JUMP_WIN, i, x.length - 1 - i), m = median(x.slice(i - k, i + k + 1))
    return Math.abs(v - m) > lim ? m : v
  })
}

/** Gleichmäßig abtasten, Ausreißer entfernen, glätten ohne Zeitversatz. */
export function buildSignal(t: number[], x: (number | null)[]): Signal | null {
  const kt: number[] = [], kx: number[] = []
  for (let i = 0; i < t.length; i++) {
    const v = x[i]
    if (v === null || !Number.isFinite(v) || (kt.length && t[i] <= kt[kt.length - 1])) continue
    kt.push(t[i]); kx.push(v)
  }
  if (kt.length < 8) return null
  const cx = despike(kx)
  const mx = cx.map((v, i) => (i === 0 || i === cx.length - 1 ? v : median([cx[i - 1], v, cx[i + 1]])))
  const t0 = t[0], n = Math.floor((t[t.length - 1] - t0) * RATE) + 1
  const raw = new Float64Array(n), ok = new Uint8Array(n)
  let j = 0, covered = 0
  for (let i = 0; i < n; i++) {
    const ti = t0 + i / RATE
    while (j < kt.length - 2 && kt[j + 1] < ti) j++
    const a = kt[j], b = kt[j + 1]
    const r = Math.max(0, Math.min(1, (ti - a) / (b - a)))
    raw[i] = mx[j] + r * (mx[j + 1] - mx[j])
    ok[i] = b - a <= MAX_GAP && ti >= a - 0.05 && ti <= b + 0.05 ? 1 : 0
    covered += ok[i]
  }
  const half = Math.ceil(3 * SIGMA * RATE)
  const k = Array.from({ length: 2 * half + 1 }, (_, i) => Math.exp(-0.5 * ((i - half) / (SIGMA * RATE)) ** 2))
  const y = new Float64Array(n), v = new Float64Array(n)
  const res: number[] = []
  for (let i = 0; i < n; i++) {
    let s = 0, w = 0
    for (let q = -half; q <= half; q++) {
      const p = i + q
      if (p < 0 || p >= n) continue
      s += raw[p] * k[q + half]; w += k[q + half]
    }
    y[i] = s / w
    if (ok[i]) res.push(Math.abs(raw[i] - y[i]))
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1)
    v[i] = b > a ? ((y[b] - y[a]) * RATE) / (b - a) : 0
  }
  return { t0, y, v, ok, noise: 1.48 * (median(res) || 0), coverage: covered / n }
}

/** Umkehrpunkte: ein Extremum gilt, sobald sich das Signal um delta davon entfernt hat. */
function turningPoints(y: Float64Array, delta: number): { i: number; hi: boolean }[] {
  const out: { i: number; hi: boolean }[] = []
  let lo = 0, hi = 0, dir = 0
  for (let i = 1; i < y.length; i++) {
    if (y[i] > y[hi]) hi = i
    if (y[i] < y[lo]) lo = i
    if (dir >= 0 && y[i] < y[hi] - delta) { out.push({ i: hi, hi: true }); dir = -1; lo = i }
    else if (dir <= 0 && y[i] > y[lo] + delta) { out.push({ i: lo, hi: false }); dir = 1; hi = i }
  }
  if (dir > 0) out.push({ i: hi, hi: true })
  if (dir < 0) out.push({ i: lo, hi: false })
  return out
}

function makePhase(s: Signal, a: number, b: number, last: boolean): Phase {
  const dir = s.y[b] > s.y[a] ? 1 : -1
  const rom = Math.abs(s.y[b] - s.y[a])
  let peak = 0
  for (let i = a; i <= b; i++) peak = Math.max(peak, dir * s.v[i])
  const thr = V_EDGE * peak
  // Rand suchen von 15 % und 85 % des Wegs nach außen. Langsame Stellen in der Mitte bleiben Teil der Phase.
  // Zählt ab dem letzten Verlassen der Startposition, damit Warten und Zurechtrücken davor nicht zur Phase gehören.
  const way = (i: number) => (dir * (s.y[i] - s.y[a])) / rom
  let mid = a
  while (mid < b && way(mid) < 0.5) mid++
  for (let i = b; i > mid; i--) if (way(i) < 0.35) { mid = i; break }
  let i15 = mid, i85 = mid
  while (i15 > a && way(i15) > 0.15) i15--
  while (i85 < b && way(i85) < 0.85) i85++
  let p = i15, q = i85
  // Nach außen gehen, bis die Endposition erreicht ist oder die Bewegung wirklich ruht.
  // Ein einzelner langsamer Moment reicht nicht, sonst würden zähe Wiederholungen zu kurz gemessen.
  const rest = Math.round(REST * RATE)
  // Ruhe heißt: über 0,3 s kaum Weg. Das Zittern eines Punkts zählt nicht als Bewegung.
  const moves = (i: number, j: number) => dir * (s.y[Math.min(b, j)] - s.y[Math.max(a, i)]) > (thr * (j - i)) / RATE
  while (p > a && (dir * s.v[p] > thr || (way(p) > 0.03 && moves(p - rest, p)))) p--
  while (q < b && (dir * s.v[q] > thr || (way(q) < 0.97 && moves(q, q + rest)))) q++
  const cross = (level: number, i: number) => {
    const y1 = dir * (s.y[i] - s.y[a]), y0 = dir * (s.y[i - 1] - s.y[a])
    return y1 === y0 ? i : i - (y1 - level * rom) / (y1 - y0)
  }
  // Letztes Verlassen des unteren und erstes Erreichen des oberen Bereichs
  let lo = a + 1, hi = b
  for (let i = i85; i > a; i--) if (dir * (s.y[i - 1] - s.y[a]) < 0.1 * rom) { lo = i; break }
  for (let i = lo; i <= b; i++) if (dir * (s.y[i] - s.y[a]) >= 0.9 * rom) { hi = i; break }
  const core = Math.max(1 / RATE, (cross(0.9, hi) - cross(0.1, lo)) / RATE)
  let c = 0
  for (let i = p; i <= q; i++) c += s.ok[i]
  const end = s.y.length - 1, back = dir * (s.y[b] - s.y[end]) > BACK * rom
  return {
    dir, rom, core, from: s.y[a], to: s.y[b],
    start: s.t0 + p / RATE, end: s.t0 + q / RATE,
    coverage: c / (q - p + 1),
    done: !last || end - q >= HOLD * RATE,
    creeping: last && !back && dir * (s.y[end] - s.y[Math.max(a, end - Math.round(CREEP_T * RATE))]) >= CREEP * rom,
    fell: dir * (s.y[b] - s.y[end]),
    idle: (end - q) / RATE,
  }
}

/** Übliche untere und obere Endposition des Satzes */
interface Levels { lo: number; hi: number }

/**
 * Hinlegen, an die Stange springen oder Ablegen geht oft ohne Umkehr in eine Wiederholung über.
 * Dann wird die Phase auf den üblichen Bewegungsbereich gekürzt.
 */
function trim(s: Signal, a: number, b: number, { lo, hi }: Levels): { a: number; b: number; through: boolean } {
  const R = hi - lo, up = s.y[b] > s.y[a]
  const from = up ? lo : hi, d = up ? 1 : -1
  // Weg entlang der Bewegung, 0 = übliche Startposition, 1 = übliche Endposition
  const w = (i: number) => (d * (s.y[i] - from)) / R
  const slow = 0.15 * R
  // Ohne kurzes Abbremsen an der Endposition ist es eine durchgehende andere Bewegung
  let through = false
  if (w(a) < -0.15 && w(b) > 0.6) {
    const far = w(a) < -0.5
    let i = b
    while (i > a && w(i) > 0.06) i--
    while (i > a && w(i) > -0.15 && d * s.v[i] > slow) i--
    through ||= far && d * s.v[i] > slow
    a = i
  }
  if (w(b) > 1.15 && w(a) < 0.4) {
    const far = w(b) > 1.5
    let i = a
    while (i < b && w(i) < 0.94) i++
    while (i < b && w(i) < 1.15 && d * s.v[i] > slow) i++
    through ||= far && d * s.v[i] > slow
    b = i
  }
  return { a, b, through }
}

/**
 * Greifen, Herausheben und Ausgangsposition gehen oft in dieselbe Richtung wie die erste Wiederholung.
 * Sie beginnt dann erst nach der letzten Ruhe auf dem Weg. Ruhe heißt: über secs Sekunden kaum Weg.
 */
function afterRest(s: Signal, a: number, b: number, secs: number, upTo: number): number {
  const rom = s.y[b] - s.y[a], win = Math.round(secs * RATE)
  if (rom <= 0) return a
  for (let i = b; i - win > a; i--) {
    const w = (s.y[i] - s.y[a]) / rom
    if (w < upTo && w > 0.03 && Math.abs(s.y[i] - s.y[i - win]) < 0.12 * secs * rom) return i
  }
  return a
}

function phasesOf(s: Signal, delta: number, levels?: Levels, settle = false): Phase[] {
  const tp = turningPoints(s.y, delta)
  const out: Phase[] = []
  for (let i = 1; i < tp.length; i++) {
    const p0 = tp[i - 1].i, p1 = tp[i].i
    let { a, b, through } = levels ? trim(s, p0, p1, levels) : { a: p0, b: p1, through: false }
    if (settle) {
      // Solange der übliche Bereich unbekannt ist, zählt nur eine lange Ruhe. Danach genügt eine kurze nahe der
      // Startposition, aber nur ohne vollständiges Ablassen davor: Mitten im Satz wäre es eine zähe Wiederholung.
      if (!levels) a = afterRest(s, a, b, 1, 0.85)
      else if (i === 1 || s.y[tp[i - 2].i] - s.y[p0] < 0.6 * (levels.hi - levels.lo)) a = afterRest(s, a, b, 0.4, 0.35)
    }
    if (b > a) out.push({ ...makePhase(s, a, b, i === tp.length - 1 && b === p1), through })
  }
  return out
}

/** Größte Gruppe ähnlicher Wiederholungen. Auf und Absetzen, Griff suchen und Aufstehen fallen heraus. */
function consistent(con: Phase[]): Phase[] {
  let best: Phase[] = []
  for (const r of con) {
    const g = con.filter((p) =>
      p.rom > 0.6 * r.rom && p.rom < 1.5 * r.rom &&
      Math.abs(p.to - r.to) < 0.4 * r.rom && Math.abs(p.from - r.from) < 0.5 * r.rom)
    // Bei Gleichstand gilt die spätere, aber keine, die gerade erst beginnt
    if (g.length > best.length || (g.length === best.length && r.done)) best = g
  }
  if (best.length < 3) return best
  // Die letzte Wiederholung vor dem Versagen hat oft weniger Umfang. Sie zählt, wenn sie unten normal beginnt und zäh ist.
  const last = best[best.length - 1], next = con[con.indexOf(last) + 1]
  const R = median(best.map((p) => p.rom)), lo = median(best.map((p) => p.from)), hi = median(best.map((p) => p.to))
  if (next && next.start - last.end < 8 && next.rom > 0.52 * R && next.rom < 1.5 * R && Math.abs(next.from - lo) < 0.3 * R &&
    hi - next.to < 0.5 * R && next.to - hi < 0.4 * R && next.core > 1.2 * median(best.map((p) => p.core))) return [...best, next]
  return best
}

export function analyzeChannel(def: ChannelDef, ex: Exercise, frames: PoseFrame[], size: number, live = false): ChannelResult | null {
  const s = buildSignal(frames.map((f) => f.t), frames.map((f) => def.value(f, size)))
  if (!s) return null
  let ph = phasesOf(s, def.minAmp * 0.6, undefined, ex.order === 'concentric-first')
  const plausible = (p: Phase) => reaches(ex, frames, size, p.end) && !(ex.split && even(frames, p.start))
  // Vor dem Gruppieren prüfen, sonst verdrängt etwa der Griff zur Stange die erste echte Wiederholung
  const first = consistent(ph.filter((p) => p.dir > 0 && p.rom >= def.minAmp && plausible(p)))
  if (first.length >= 2) ph = phasesOf(s, Math.max(def.minAmp * 0.6, 0.35 * median(first.map((p) => p.rom))), { lo: median(first.map((p) => p.from)), hi: median(first.map((p) => p.to)) }, ex.order === 'concentric-first')
  const eccFirst = ex.order === 'eccentric-first'
  const candidates = ph.filter((p, i) => {
    if (p.dir < 0 || p.rom < def.minAmp || p.through || !plausible(p)) return false
    if (ex.needsReturn && !live && !returns(frames, p, ph[i + 1])) return false
    if (!eccFirst) return true
    const before = ph[i - 1]
    return !!before && before.rom >= 0.6 * p.rom
  })
  const con = consistent(candidates)
  const l = con[con.length - 1]
  if (live && l && l === ph[ph.length - 1]) {
    // Die laufende Wiederholung zählt erst oben oder wenn es wieder abwärts geht. Hängt sie auf dem Weg fest, ist sie nicht fertig.
    const usual = median(con.slice(0, -1).map((p) => p.rom)), short = con.length > 1 && l.rom < TOP * usual
    // Bei verkürztem Weg könnte ein Zittern wie der Rückweg aussehen, deshalb zählt dort erst ein deutlicher
    if (l.creeping || (short && l.fell < 2 * BACK * usual && l.idle < 4)) l.done = false
  }
  const ecc = con.map((p) => ph[ph.indexOf(p) + (eccFirst ? -1 : 1)] ?? null)
  const rom = median(con.map((p) => p.rom)) || 0
  const snr = s.noise > 0 ? rom / s.noise : 100
  const score = con.length ? s.coverage ** 2 * Math.min(1, snr / 25) : 0
  return { id: def.id, con, ecc, score, coverage: s.coverage }
}

const overlap = (a: Phase, b: Phase) =>
  (Math.min(a.end, b.end) - Math.max(a.start, b.start)) / Math.max(1e-6, Math.min(a.end - a.start, b.end - b.start))

/** Kleine Abweichungen im Bewegungsumfang sind Rauschen, erst größere zählen. */
const shrink = (r: number) => (Math.abs(r - 1) <= 0.08 ? 1 : r - 0.08 * Math.sign(r - 1))

/** Ort eines Fixpunkts zur Zeit t, gemittelt über gut 0,2 s */
function anchorAt(frames: PoseFrame[], i: number, t: number): [number, number] | null {
  const xs: number[] = [], ys: number[] = []
  for (const f of frames) {
    if (f.t < t - 0.12 || f.t > t + 0.12 || !f.lm || f.lm[i].v < 0.5) continue
    xs.push(f.lm[i].x); ys.push(f.lm[i].y)
  }
  return xs.length ? [median(xs), median(ys)] : null
}

/** Verwirft Bewegungen, bei denen der Fixpunkt der Übung wandert, etwa Loslassen oder Aufstehen. */
function anchored(ex: Exercise, frames: PoseFrame[], size: number, spans: [number, number][]): boolean[] {
  const ok = spans.map(() => true)
  for (const pair of ex.anchors) {
    const bad = spans.map(() => 0), known = spans.map(() => 0)
    for (const i of pair) {
      const pos = spans.map((s) => s.map((t) => anchorAt(frames, i, t)).filter((p): p is [number, number] => !!p))
      const all = pos.flat()
      if (all.length < 6 || ex.anchorsMove) {
        // Noch kein verlässlicher Ort bekannt: Der Punkt darf sich zumindest innerhalb der Bewegung nicht verschieben
        pos.forEach((ps, k) => {
          if (ps.length < 2) return
          known[k]++
          if (Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]) > 0.13 * size) bad[k]++
        })
        continue
      }
      const mx = median(all.map((p) => p[0])), my = median(all.map((p) => p[1]))
      pos.forEach((ps, k) => {
        if (!ps.length) return
        known[k]++
        if (ps.some((p) => Math.hypot(p[0] - mx, p[1] - my) > 0.2 * size)) bad[k]++
      })
    }
    spans.forEach((_, k) => { if (known[k] >= (ex.anchorsMove ? pair.length : 1) && bad[k] === known[k]) ok[k] = false })
  }
  return ok
}

/** Hüftwinkel links und rechts zur Zeit t, gemittelt über gut 0,2 s */
function hipsAt(frames: PoseFrame[], t: number): [number | null, number | null] {
  const v: number[][] = [[], []]
  for (const f of frames) if (f.t >= t - 0.12 && f.t <= t + 0.12) hipAngles(f).forEach((a, i) => { if (a !== null) v[i].push(a) })
  return [v[0].length ? median(v[0]) : null, v[1].length ? median(v[1]) : null]
}

/** Beide Hüften gleich gebeugt, also kein Ausfallschritt. Ohne Sicht auf beide bleibt es offen. */
function even(frames: PoseFrame[], t: number): boolean {
  const [l, r] = hipsAt(frames, t)
  return l !== null && r !== null && Math.abs(l - r) < FRONT
}

/** Geht es nach der Wiederholung wieder in die Beugung? Beim Weggehen bleibt die Hüfte gestreckt. */
function returns(frames: PoseFrame[], p: Phase, next: Phase | undefined): boolean {
  if (!next || next.dir > 0 || next.start - p.end > RETURN_WAIT) return false
  const low = hipsAt(frames, p.start), top = hipsAt(frames, p.end), back = hipsAt(frames, next.end)
  const share = [0, 1].flatMap((i) => (low[i] !== null && top[i] !== null && back[i] !== null && top[i]! - low[i]! > 20 ? [(top[i]! - back[i]!) / (top[i]! - low[i]!)] : []))
  return share.length ? Math.max(...share) >= RETURN : next.rom >= RETURN * p.rom
}

/** Vorderes Bein je Wiederholung. Im Satz wird höchstens einmal gewechselt, einzelne Fehlmessungen fallen so heraus. */
function frontLeg(frames: PoseFrame[], starts: number[]): ('l' | 'r' | undefined)[] {
  const score = starts.map((t) => {
    const [l, r] = hipsAt(frames, t), d = l !== null && r !== null ? r - l : l !== null ? 135 - l : r !== null ? r - 135 : 0
    return Math.abs(d) < FRONT ? 0 : Math.sign(d)
  })
  const n = score.length
  if (!score.some(Boolean)) return score.map(() => undefined)
  let best = { cost: Infinity, k: n, first: 1 }
  // Erst ohne Wechsel, dann mit mindestens zwei Wiederholungen je Seite
  for (const k of [n, ...Array.from({ length: Math.max(0, n - 3) }, (_, i) => i + 2)]) for (const first of [1, -1]) {
    const cost = score.filter((x, i) => x && x !== (i < k ? first : -first)).length
    if (cost < best.cost) best = { cost, k, first }
  }
  return score.map((_, i) => ((i < best.k ? best.first : -best.first) > 0 ? 'l' : 'r'))
}

/** Wiederholungen der Seite, die zuletzt dran war. Ohne Seiten der ganze Satz. */
export const lastSide = (reps: Rep[]) => reps.filter((r) => r.side === reps[reps.length - 1].side)

/** Bezug ist die schnellste Wiederholung, bei getrennten Seiten die schnellste derselben Seite */
function relative(reps: Rep[]): Rep[] {
  const top = (side: Rep['side'], f: (r: Rep) => number | null) => fastest(reps.filter((r) => r.side === side).flatMap((r) => { const x = f(r); return x ? [x] : [] }))
  return reps.map((r, i) => ({ ...r, n: i + 1, conRel: r.conRel / top(r.side, (x) => x.conRel), eccRel: r.eccRel === null ? null : r.eccRel / top(r.side, (x) => x.eccRel) }))
}
const loss = (reps: Rep[]) => (reps.length > 2 ? Math.max(0, 1 - reps[reps.length - 1].conRel) : null)

/** Verwirft Bewegungen, die nicht bis über den verlangten Punkt reichen. Ohne Sicht darauf zählen sie. */
function reaches(ex: Exercise, frames: PoseFrame[], size: number, t: number): boolean {
  const gaps = (ex.above ?? []).flatMap(([i, ref]) => {
    const a = anchorAt(frames, i, t), b = anchorAt(frames, ref, t)
    return a && b ? [(b[1] - a[1]) / size] : []
  })
  return !gaps.length || Math.max(...gaps) > 0.12
}

interface Vote { c: ChannelResult; i: number }

export function analyzeSet(ex: Exercise, frames: PoseFrame[], opts: { live?: boolean } = {}): SetAnalysis {
  const seen = frames.filter((f) => f.lm).length
  const span = frames.length > 1 ? frames[frames.length - 1].t - frames[0].t : 0
  const base = { fps: span > 0 ? (frames.length - 1) / span : 0, coverage: frames.length ? seen / frames.length : 0 }
  const size = bodySize(frames)
  const res = ex.channels
    .map((d) => analyzeChannel(d, ex, frames, size, opts.live))
    .filter((r): r is ChannelResult => !!r && r.score > 0.02)
    .sort((a, b) => b.score - a.score)
  if (!res.length) return { ...base, channels: [], reps: [], velocityLoss: null, quality: 'unbrauchbar' }

  // Gleiche Wiederholung über alle Signale zusammenführen
  const groups: Vote[][] = []
  for (const c of res) c.con.forEach((p, i) => {
    const g = groups.find((g) => !g.some((o) => o.c === c) && overlap(g[0].c.con[g[0].i], p) > 0.5)
    if (g) g.push({ c, i })
    else groups.push([{ c, i }])
  })
  const total = res.reduce((a, c) => a + c.score, 0)
  const weight = (g: Vote[]) => g.reduce((a, o) => a + o.c.score, 0)
  let events = groups.filter((g) => weight(g) >= 0.4 * total)
  events.sort((a, b) => a[0].c.con[a[0].i].start - b[0].c.con[b[0].i].start)
  events = events.filter((g) => {
    const d = g.filter((o) => o.c.con[o.i].done)
    return opts.live ? weight(d) >= 0.5 * weight(g) : d.length > 0
  })
  const fixed = anchored(ex, frames, size, events.map((g) => { const p = g[0].c.con[g[0].i]; return [p.start, p.end] }))
  events = events.filter((_, i) => fixed[i])
  if (!events.length) return { ...base, channels: res.map((c) => c.id), reps: [], velocityLoss: null, quality: 'unbrauchbar' }

  // Jedes Signal misst Dauer und Tempo mit eigenem festen Faktor. Faktor am besten Signal ausrichten.
  const ref = res.reduce((a, c) => (events.filter((g) => g.some((o) => o.c === c)).length >
    events.filter((g) => g.some((o) => o.c === a)).length + 1 ? c : a), res[0])
  const get = (g: Vote[], c: ChannelResult) => g.find((o) => o.c === c)
  const factor = (c: ChannelResult, f: (o: Vote) => number | null) => {
    const r: number[] = []
    for (const g of events) {
      const a = get(g, c), b = get(g, ref)
      const x = a && f(a), y = b && f(b)
      if (x && y) r.push(x / y)
    }
    return r.length ? median(r) : null
  }
  const fuse = (f: (o: Vote) => number | null, cov: (o: Vote) => number) => {
    const k = new Map(res.map((c) => [c, factor(c, f)]))
    return events.map((g) => {
      const vals: { x: number; w: number }[] = []
      for (const o of g) {
        const x = f(o), kk = k.get(o.c)
        if (x && kk) vals.push({ x: x / kk, w: o.c.score * cov(o) ** 2 })
      }
      const m = median(vals.map((v) => v.x))
      const near = vals.filter((v) => Math.abs(v.x - m) <= 0.25 * m)
      const w = near.reduce((a, v) => a + v.w, 0)
      return { value: w > 0 ? near.reduce((a, v) => a + v.x * v.w, 0) / w : null, agree: vals.length ? near.length / vals.length : 0 }
    })
  }
  const con = (o: Vote) => o.c.con[o.i]
  const ecc = (o: Vote) => { const e = o.c.ecc[o.i]; return e && e.done && !e.through ? e : null }
  const conCov = (o: Vote) => con(o).coverage, eccCov = (o: Vote) => ecc(o)?.coverage ?? 0
  const conDur = fuse((o) => con(o).end - con(o).start, conCov)
  const eccDur = fuse((o) => { const e = ecc(o); return e ? e.end - e.start : null }, eccCov)
  const conCore = fuse((o) => con(o).core, conCov)
  const eccCore = fuse((o) => ecc(o)?.core ?? null, eccCov)
  const rom = fuse((o) => con(o).rom, conCov)
  const eccRom = fuse((o) => ecc(o)?.rom ?? null, eccCov)
  const romMed = median(rom.map((r) => r.value ?? NaN).filter(Number.isFinite))

  const raw = events.map((g, i) => {
    const lead = con(get(g, ref) ?? g[0])
    const d = conDur[i].value ?? lead.end - lead.start
    const r = shrink((rom[i].value ?? romMed) / romMed)
    const e = eccDur[i].value, ec = eccCore[i].value, er = eccRom[i].value
    const cov = Math.max(...g.map(conCov))
    return {
      lead, d, r, e,
      v: r / (conCore[i].value ?? lead.core),
      ev: ec && er ? shrink(er / romMed) / ec : null,
      confidence: Math.max(0, Math.min(1, cov * (0.4 + 0.6 * conCore[i].agree) * Math.min(1, 0.5 + weight(g) / total / 2))),
    }
  })
  const sides = ex.sides ? frontLeg(frames, raw.map((r) => r.lead.start)) : []
  const reps = relative(raw.map((r, i) => ({
    n: i + 1, ...(sides[i] && { side: sides[i] }), conStart: r.lead.start, conEnd: r.lead.end, conDur: r.d, eccDur: r.e, rom: r.r,
    conRel: r.v, eccRel: r.ev, confidence: r.confidence,
  })))
  const conf = median(reps.map((r) => r.confidence))
  const quality = conf >= 0.75 && base.fps >= 15 ? 'gut' : conf >= 0.4 && base.fps >= 10 ? 'eingeschränkt' : 'unbrauchbar'
  const lead = res.find((c) => c.con.length > 0)
  const meter = opts.live && lead ? { channel: lead.id, size, lo: median(lead.con.map((p) => p.from)), hi: median(lead.con.map((p) => p.to)) } : undefined
  return { ...base, ...(meter && { meter }), channels: res.map((c) => c.id), reps, velocityLoss: loss(reps), quality }
}

/** Entfernt Wiederholungen, die der Nutzer als falsch erkannt markiert hat, und rechnet Tempo und Umfang neu. */
export function withoutReps(a: SetAnalysis, removed: ReadonlySet<number>): SetAnalysis {
  const keep = a.reps.filter((r) => !removed.has(r.n))
  const rom = median(keep.map((r) => r.rom))
  const reps = relative(keep.map((r) => ({ ...r, rom: r.rom / rom })))
  return { ...a, reps, velocityLoss: loss(reps) }
}

/**
 * Welche Messungen entfallen, wenn weniger Wiederholungen geschafft als gemessen wurden.
 * Beim Satz bis zum Versagen ist die letzte der gescheiterte Versuch, sonst die unsicherste zuerst.
 */
export function strike(reps: Rep[], count: number, failed: boolean): number[] {
  const byDoubt = [...reps].sort((x, y) => x.confidence - y.confidence), last = reps[reps.length - 1]
  return (failed && last ? [last, ...byDoubt.filter((r) => r !== last)] : byDoubt).slice(0, count).map((r) => r.n)
}

/**
 * Endauswertung. Aufstehen und der Weg zum iPhone gehören nicht zum Satz und bleiben außen vor.
 * Was live gezählt wurde, geht dabei nie verloren. Nur bei needsReturn darf live eine zu viel gezählt haben.
 */
export function finalize(ex: Exercise, frames: PoseFrame[], live: SetAnalysis | null): { analysis: SetAnalysis; frames: PoseFrame[] } {
  const full = analyzeSet(ex, frames)
  const base = live && live.reps.length > full.reps.length + (ex.needsReturn && full.reps.length ? 1 : 0) ? live : full
  if (!base.reps.length) return { analysis: full, frames }
  const first = base.reps[0], last = base.reps[base.reps.length - 1]
  const from = first.conStart - (ex.order === 'eccentric-first' ? (first.eccDur ?? 2) : 0) - 2
  const to = last.conEnd + (ex.order === 'concentric-first' ? (last.eccDur ?? 2) + 0.5 : 0.8)
  const cut = frames.filter((f) => f.t >= from && f.t <= to)
  const a = analyzeSet(ex, cut)
  if (a.reps.length >= base.reps.length) return { analysis: a, frames: cut }
  const { meter: _, ...kept } = base
  return { analysis: kept, frames }
}
