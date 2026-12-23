/** Vereinfachtes 3D Modell der Übungen mit frei wählbarer Kamera. Prüft Geometrie und Ablauf, nicht das Posenmodell. */
import type { ExerciseId, PoseFrame, Pt, Pt3 } from '../src/core/types'

type V = [number, number, number] // x seitlich, y nach oben, z nach vorn, Meter
const add = (a: V, b: V, k = 1): V => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]]

export const ENTER_TIME = 3.7
export function rng(seed: number) {
  let s = seed >>> 0
  const u = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  return { u, n: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) }
}

const minJerk = (x: number) => x <= 0 ? 0 : x >= 1 ? 1 : 10 * x ** 3 - 15 * x ** 4 + 6 * x ** 5

export interface Truth {
  con: number; ecc: number; pauseTop: number; pauseBottom: number; rom?: number
  /** Hängenbleiben auf halbem Weg, Anteil der Hubdauer */
  stick?: number
}
/** front: Seite, die vorn steht (0 links, 1 rechts). swap: Beinwechsel im Stand */
export interface Seg { d: number; a: number; b: number; front?: number; swap?: boolean }

/** Fortschritt p(t): 1 = Ende der Konzentrik */
export function timeline(ex: ExerciseId, reps: Truth[], tail: Seg[] = []) {
  const eccFirst = ex !== 'pullup' && ex !== 'row' && ex !== 'press' && ex !== 'deadlift'
  const lift = (r: Truth, a: number, b: number): Seg[] => {
    if (!r.stick) return [{ d: r.con, a, b }]
    const m = a + 0.45 * (b - a), m2 = a + 0.52 * (b - a), h = (r.con * (1 - r.stick)) / 2
    return [{ d: h, a, b: m }, { d: r.con * r.stick, a: m, b: m2 }, { d: h, a: m2, b }]
  }
  const seg: Seg[] = [{ d: 1.5, a: eccFirst ? 1 : 0, b: eccFirst ? 1 : 0 }]
  let i = 0
  for (const r of reps) {
    // Split Squat: erst eine Hälfte links vorn, dann rechts. Im Wechsel: jede Wiederholung die andere Seite.
    const half = Math.floor(reps.length / 2), front = ex === 'lunge' ? +(i >= half) : i % 2, from = seg.length
    if (ex === 'lunge' && i === half && i) seg.push({ d: 3, a: 1, b: 1, front: 0, swap: true })
    i++
    const bottom = 1 - (r.rom ?? 1)
    if (eccFirst) seg.push({ d: r.ecc, a: 1, b: bottom }, { d: r.pauseBottom, a: bottom, b: bottom }, ...lift(r, bottom, 1), { d: r.pauseTop, a: 1, b: 1 })
    else seg.push(...lift(r, 0, r.rom ?? 1), { d: r.pauseTop, a: r.rom ?? 1, b: r.rom ?? 1 }, { d: r.ecc, a: r.rom ?? 1, b: 0 }, { d: r.pauseBottom, a: 0, b: 0 })
    for (const x of seg.slice(from)) x.front ??= front
  }
  seg.push(...tail)
  seg.push({ d: 1, a: seg[seg.length - 1].b, b: seg[seg.length - 1].b })
  const total = seg.reduce((s, x) => s + x.d, 0)
  const where = (t: number) => { let u = t; for (const s of seg) { if (u <= s.d) return { front: s.front ?? 0, swap: s.swap ? minJerk(u / s.d) : 0 }; u -= s.d } return { front: seg[seg.length - 1].front ?? seg[seg.length - 2]?.front ?? 0, swap: 0 } }
  return { total, where, at: (t: number) => { let u = t; for (const s of seg) { if (u <= s.d) return s.a + (s.b - s.a) * (s.d ? minJerk(u / s.d) : 1); u -= s.d } return seg[seg.length - 1].b } }
}

/** Mittelgelenk zwischen a und c mit Längen l1, l2, ausgelenkt in Richtung dir */
function joint(a: V, c: V, l1: number, l2: number, dir: V): V {
  const d: V = add(c, a, -1), L = Math.min(Math.hypot(...d), l1 + l2 - 1e-3)
  const e: V = [d[0] / L, d[1] / L, d[2] / L]
  const x = (l1 ** 2 - l2 ** 2 + L ** 2) / (2 * L), h = Math.sqrt(Math.max(0, l1 ** 2 - x ** 2))
  const k = dir[0] * e[0] + dir[1] * e[1] + dir[2] * e[2]
  const o = add(dir, e, -k), n = Math.hypot(...o) || 1
  return add(add(a, e, x), o, h / n)
}

function body(ex: ExerciseId, p: number, legs: { front: number; swap: number } = { front: 0, swap: 0 }): Record<number, V> {
  const o: Record<number, V> = {}
  for (const [s, side] of [[-1, 0], [1, 1]] as const) {
    let sh: V, hip: V, wr: V, ank: V, elDir: V, knDir: V
    if (ex === 'pushup') { sh = [0.2 * s, 0.14 + 0.4 * p, 0.6]; wr = [0.3 * s, 0.03, 0.55]; ank = [0.1 * s, 0.08, -0.8]; hip = [0.12 * s, 0.12 + 0.25 * p, 0.05]; elDir = [s, 0, -0.6]; knDir = [0, -1, 0] }
    else if (ex === 'bench') { sh = [0.2 * s, 0.5, 0.5]; wr = [0.32 * s, 0.65 + 0.38 * p, 0.45]; hip = [0.12 * s, 0.5, 0]; ank = [0.25 * s, 0.08, -0.5]; elDir = [s, -0.5, -0.4]; knDir = [0, 1, 0] }
    else if (ex === 'pullup') { sh = [0.2 * s, 1.68 + 0.5 * p, 0]; wr = [0.35 * s, 2.25, 0]; hip = [0.12 * s, sh[1] - 0.5, 0]; ank = [0.1 * s, sh[1] - 1.35, -0.1]; elDir = [s, -0.4, 0.3]; knDir = [0, 0, 1] }
    else if (ex === 'press') { sh = [0.2 * s, 1.43 + 0.05 * p, 0]; wr = [0.27 * s, 1.45 + 0.53 * p, 0.2 - 0.18 * p]; hip = [0.12 * s, 0.92, 0]; ank = [0.14 * s, 0.08, 0]; elDir = [0.4 * s, -1, 0.5]; knDir = [0, 0, 1] }
    else if (ex === 'deadlift') { sh = [0.2 * s, 0.8 + 0.63 * p, 0.3 * (1 - p)]; hip = [0.12 * s, 0.58 + 0.34 * p, -0.38 * (1 - p)]; wr = [0.25 * s, 0.25 + 0.63 * p, 0.12 - 0.04 * p]; ank = [0.12 * s, 0.08, 0]; elDir = [0.3 * s, 0, -1]; knDir = [0.2 * s, 0, 1] }
    else if (ex === 'lunge' || ex === 'altlunge') {
      const isFront = side === legs.front
      // Fußstellung: beim Split Squat fest, beim Schritt nach hinten geht der hintere Fuß früh zurück
      const zf = ex === 'lunge' ? 0.35 : 0, zb = ex === 'lunge' ? -0.42 : -0.75 * minJerk(1.6 * (1 - p)), k = legs.swap
      const z = isFront ? zf + (zb - zf) * k : zb + (zf - zb) * k, lift = Math.sin(Math.PI * k)
      const hy = (ex === 'lunge' ? 0.84 + 0.08 * lift : 0.92) * p + 0.47 * (1 - p), hz = ex === 'lunge' ? 0 : -0.25 * (1 - p)
      hip = [0.12 * s, hy, hz]; sh = [0.2 * s, hy + 0.51, hz + 0.05]; wr = [0.27 * s, sh[1] - 0.55, hz + 0.05]
      ank = [0.12 * s, 0.08 + (isFront ? 0 : 0.12 * Math.min(1, 1.6 * (ex === 'lunge' ? 1 : 1 - p))) * (1 - k) + 0.1 * lift, z]
      elDir = [0.3 * s, 0, -1]; knDir = isFront ? [0, 0, 1] : [0, -1, 0.5]
    }
    else if (ex === 'row') { sh = [0.2 * s, 1.12, 0.35]; wr = [0.28 * s, 0.6 + 0.4 * p, 0.3]; hip = [0.12 * s, 0.9, -0.1]; ank = [0.12 * s, 0.08, 0]; elDir = [s * 0.5, 0.3, -1]; knDir = [0, 0, 1] }
    else { sh = [0.2 * s, 0.95 + 0.48 * p, 0.05]; hip = [0.12 * s, 0.42 + 0.5 * p, -0.3 * (1 - p)]; wr = [0.25 * s, sh[1] + 0.02, 0.2]; ank = [0.18 * s, 0.08, 0]; elDir = [0, 0.2, 1]; knDir = [0.4 * s, 0, 1] }
    o[11 + side] = sh; o[15 + side] = wr; o[23 + side] = hip; o[27 + side] = ank
    o[13 + side] = joint(sh, wr, 0.3, 0.27, elDir); o[25 + side] = joint(hip, ank, 0.43, 0.43, knDir)
  }
  return o
}

function standing(): Record<number, V> {
  const o: Record<number, V> = {}
  for (const [s, side] of [[-1, 0], [1, 1]] as const) {
    o[11 + side] = [0.2 * s, 1.43, 0.3]; o[13 + side] = [0.25 * s, 1.14, 0.28]; o[15 + side] = [0.26 * s, 0.88, 0.35]
    o[23 + side] = [0.12 * s, 0.92, 0.3]; o[25 + side] = [0.12 * s, 0.5, 0.32]; o[27 + side] = [0.12 * s, 0.08, 0.3]
  }
  return o
}
/** 1,5 s stehen, 1,5 s in Position gehen, 0,7 s warten; am Ende umgekehrt */
const ENTER = ENTER_TIME

export interface Cam { az: number; el: number; roll?: number; dist?: number; fps?: number; noise?: number; worldNoise?: number; drop?: number; hide?: number[]; shake?: number; seed?: number; /** Höhe der Bildmitte in Metern */ aim?: number; /** Vorher in Position gehen, danach aufstehen */ enter?: boolean; /** Bewegung nach der letzten Wiederholung */ tail?: Seg[]; /** Danach zum iPhone gehen und es in die Hand nehmen */ walkUp?: boolean }

export function simulate(ex: ExerciseId, reps: Truth[], cam: Cam): PoseFrame[] {
  const { u, n } = rng(cam.seed ?? 1)
  const base = timeline(ex, reps, cam.tail), E = cam.enter ? ENTER : 0, stand = standing()
  const tl = { total: base.total + 2 * E + (cam.walkUp ? 3 : 0) }, fps = cam.fps ?? 30, dist = cam.dist ?? 3
  const az = (cam.az * Math.PI) / 180, el = (cam.el * Math.PI) / 180, ro = ((cam.roll ?? 0) * Math.PI) / 180
  const c0: V = [0, cam.aim ?? (ex === 'pullup' ? 1.5 : ex === 'press' ? 1.2 : ex === 'frontsquat' || ex === 'row' || ex === 'deadlift' || ex.endsWith('lunge') ? 0.9 : 0.5), 0]
  const out: PoseFrame[] = []
  let gap = 0
  // Rauschen ist zeitlich korreliert, wie bei echten Posenmodellen
  const ns = Array.from({ length: 33 }, () => [0, 0, 0, 0, 0])
  for (let t = 0; t < tl.total; t += (1 / fps) * (0.8 + 0.4 * u())) {
    const at = Math.max(0, Math.min(base.total, t - E)), b = body(ex, base.at(at), base.where(at))
    if (E) {
      const k = Math.min(minJerk((t - 1.5) / 1.5), minJerk((base.total + 2 * E - 1.5 - t) / 1.5))
      for (const i of Object.keys(b)) b[+i] = add(stand[+i], add(b[+i], stand[+i], -1), k)
      const w = minJerk((t - base.total - 2 * E + 0.7) / 3) * (dist - 0.9)
      if (cam.walkUp && w > 0) for (const i of Object.keys(b)) b[+i] = add(b[+i], [Math.sin(az), 0, Math.cos(az)], w)
    }
    const lm: Pt[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0 }))
    const world: Pt3[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }))
    const sx = (cam.shake ?? 0) * Math.sin(5 * t), sy = (cam.shake ?? 0) * Math.sin(7 * t + 1)
    for (const [k, P] of Object.entries(b)) {
      const i = +k, q = add(P, c0, -1)
      const X = q[0] * Math.cos(az) - q[2] * Math.sin(az), Z = q[0] * Math.sin(az) + q[2] * Math.cos(az)
      const Y = q[1] * Math.cos(el) - Z * Math.sin(el), D = dist - (Z * Math.cos(el) + q[1] * Math.sin(el))
      const xr = X * Math.cos(ro) - Y * Math.sin(ro), yr = X * Math.sin(ro) + Y * Math.cos(ro)
      const N = ns[i]
      for (let j = 0; j < 5; j++) N[j] = 0.6 * N[j] + 0.8 * n()
      const e = cam.noise ?? 0.003, w = cam.worldNoise ?? 0.015
      lm[i] = { x: 0.5 + (0.9 * xr) / D + e * N[0] + sx, y: 0.5 - (0.9 * yr) / D + e * N[1] + sy, v: cam.hide?.includes(i) ? 0.1 : 0.95 }
      world[i] = { x: xr + w * N[2], y: -yr + w * N[3], z: D + 2 * w * N[4] }
    }
    if (gap <= 0 && u() < (cam.drop ?? 0)) gap = 1 + Math.floor(u() * 8)
    const lost = gap-- > 0
    out.push({ t, lm: lost ? null : lm, world: lost ? null : world })
  }
  return out
}
