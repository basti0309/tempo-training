import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import { PersonLock } from '../core/personLock'
import type { PoseFrame } from '../core/types'

export type ModelSize = 'lite' | 'full'

const asset = (p: string) => new URL(p, document.baseURI).href
/** Längste Kante des Bildes, das an das Modell geht */
const MAX_EDGE = 640

export class PoseTracker {
  readonly canvas = document.createElement('canvas')
  private ctx = this.canvas.getContext('2d', { willReadFrequently: false })!
  private ts = 0
  private lock = new PersonLock()
  inferenceMs = 0

  private constructor(private lm: PoseLandmarker, readonly delegate: 'GPU' | 'CPU') {}

  /** safe: ohne Grafikeinheit, falls sie im Satz ausgefallen ist */
  static async create(model: ModelSize, safe = false): Promise<PoseTracker> {
    const vision = await FilesetResolver.forVisionTasks(asset('wasm'))
    const forced = new URLSearchParams(location.search).get('delegate')
    const make = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: asset(`models/pose_${model}.task`), delegate },
      runningMode: 'VIDEO', numPoses: 1,
    })
    if (forced !== 'cpu' && !safe) {
      try { return new PoseTracker(await make('GPU'), 'GPU') } catch (e) { console.warn('GPU nicht verfügbar, nutze CPU', e) }
    }
    return new PoseTracker(await make('CPU'), 'CPU')
  }

  reset() { this.lock.reset() }
  close() { this.lm.close() }

  /** t in Sekunden, frei wählbarer Nullpunkt */
  detect(video: HTMLVideoElement, t: number): PoseFrame {
    const vw = video.videoWidth, vh = video.videoHeight
    const k = Math.min(1, MAX_EDGE / Math.max(vw, vh))
    const cw = Math.round(vw * k), ch = Math.round(vh * k)
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch }
    this.ctx.drawImage(video, 0, 0, cw, ch)
    // Das Modell verlangt streng steigende Zeitstempel, auch über mehrere Sätze hinweg
    const start = performance.now()
    this.ts = Math.max(this.ts + 1, start)
    const r = this.lm.detectForVideo(this.canvas, this.ts)
    this.inferenceMs = performance.now() - start
    const p = r.landmarks[0], w = r.worldLandmarks[0]
    if (!p) return { t, lm: null, world: null }
    const lm = p.map((q) => ({ x: (q.x * vw) / vh, y: q.y, v: q.visibility ?? 0 }))
    if (!this.lock.accept(lm, t)) return { t, lm: null, world: null }
    return { t, lm, world: w ? w.map((q) => ({ x: q.x, y: q.y, z: q.z })) : null }
  }
}

const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]]

export function drawSkeleton(ctx: CanvasRenderingContext2D, f: PoseFrame, scale: number, color: string) {
  if (!f.lm) return
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(3, scale * 0.008)
  for (const [a, b] of BONES) {
    const p = f.lm[a], q = f.lm[b]
    ctx.globalAlpha = Math.min(p.v, q.v) < 0.5 ? 0.25 : 1
    ctx.beginPath(); ctx.moveTo(p.x * scale, p.y * scale); ctx.lineTo(q.x * scale, q.y * scale); ctx.stroke()
  }
  ctx.globalAlpha = 1
}
