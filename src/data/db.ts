import { openDB, type DBSchema } from 'idb'
import { BODY } from '../core/exercises'
import { withoutReps } from '../core/analyze'
import type { PastSet } from '../core/fatigue'
import type { ExerciseId, PoseFrame, SetAnalysis } from '../core/types'

export interface SetRecord {
  id: string
  schema: 1
  /** Lokale Kennung. Wird bei einer späteren Anmeldung mit dem Konto verknüpft. */
  ownerId: string
  createdAt: string
  updatedAt: string
  /** Gelöschte Sätze bleiben als Markierung erhalten, damit eine Synchronisierung sie erkennt */
  deletedAt: string | null
  exerciseId: ExerciseId
  weightKg: number
  source: 'live' | 'video'
  analysis: SetAnalysis
  /** Ursprünglich von der App gezählt, vor jeder Korrektur. Zeigt, wie gut die Erkennung ist. */
  measuredReps: number
  /** Zuletzt live angezeigte Zahl, null bei Videos. Fehlt in Sätzen vor dieser Version. */
  liveReps?: number | null
  /** Vom Nutzer bestätigte Zahl. Kann höher sein als analysis.reps, wenn die App welche verpasst hat. */
  actualReps: number
  /** Angabe nach dem Satz, Grundlage der späteren RIR Kalibrierung */
  feltRir: number | null
  toFailure: boolean
  /** Ziel RIR und Wiederholung, nach der die App gewarnt oder gestoppt hat. Fehlt in älteren Sätzen. */
  targetRir?: number | null
  signal?: { kind: 'stop' | 'slower'; rep: number } | null
  note: string
}

interface Schema extends DBSchema {
  sets: { key: string; value: SetRecord; indexes: { createdAt: string } }
  tracks: { key: string; value: { id: string; data: Float32Array } }
}

const db = openDB<Schema>('tempo', 1, {
  upgrade(d) {
    d.createObjectStore('sets', { keyPath: 'id' }).createIndex('createdAt', 'createdAt')
    d.createObjectStore('tracks', { keyPath: 'id' })
  },
})

function ownerId(): string {
  let id = localStorage.getItem('ownerId')
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('ownerId', id) }
  return id
}

/** Je Bild: Zeit, dann x, y, Sichtbarkeit und 3D Position der zwölf Körperpunkte. Kein Videobild. */
export const STRIDE = 1 + BODY.length * 6
export function packFrames(frames: PoseFrame[]): Float32Array {
  const a = new Float32Array(frames.length * STRIDE).fill(NaN)
  const t0 = frames[0]?.t ?? 0
  frames.forEach((f, n) => {
    a[n * STRIDE] = f.t - t0
    if (!f.lm) return
    BODY.forEach((i, k) => {
      const p = f.lm![i], w = f.world?.[i]
      a.set([p.x, p.y, p.v, w?.x ?? NaN, w?.y ?? NaN, w?.z ?? NaN], n * STRIDE + 1 + k * 6)
    })
  })
  return a
}

export async function saveSet(r: Pick<SetRecord, 'exerciseId' | 'weightKg' | 'source' | 'analysis' | 'measuredReps' | 'liveReps' | 'actualReps' | 'feltRir' | 'toFailure' | 'targetRir' | 'signal' | 'note'>, frames: PoseFrame[]) {
  const now = new Date().toISOString()
  const rec: SetRecord = { ...r, id: crypto.randomUUID(), schema: 1, ownerId: ownerId(), createdAt: now, updatedAt: now, deletedAt: null }
  const tx = (await db).transaction(['sets', 'tracks'], 'readwrite')
  await Promise.all([tx.objectStore('sets').put(rec), tx.objectStore('tracks').put({ id: rec.id, data: packFrames(frames) }), tx.done])
  void navigator.storage?.persist?.()
  return rec
}

export async function listSets(): Promise<SetRecord[]> {
  return (await (await db).getAllFromIndex('sets', 'createdAt')).filter((s) => !s.deletedAt).reverse()
    // Ältere Sätze hatten einen anderen Bezug. Ohne gestrichene Wiederholungen richtet das nur auf die schnellste aus.
    .map((s) => ({ ...s, analysis: withoutReps(s.analysis, new Set()) }))
}

/** Nur Angaben, aus denen die Stoppregel lernt */
export const asPast = (s: SetRecord): PastSet => ({ exerciseId: s.exerciseId, tempo: s.analysis.reps.map((r) => r.conRel), reps: s.actualReps, feltRir: s.feltRir, toFailure: s.toFailure })

export async function deleteSet(id: string) {
  const d = await db
  const s = await d.get('sets', id)
  if (!s) return
  const now = new Date().toISOString()
  await d.put('sets', { ...s, deletedAt: now, updatedAt: now })
  await d.delete('tracks', id)
}

export async function exportAll(): Promise<string> {
  const d = await db
  const sets = await listSets()
  const tracks: Record<string, (number | null)[]> = {}
  for (const s of sets) {
    const t = await d.get('tracks', s.id)
    if (t) tracks[s.id] = Array.from(t.data, (v) => (Number.isNaN(v) ? null : Math.round(v * 1e4) / 1e4))
  }
  return JSON.stringify({ app: 'tempo', schema: 1, stride: STRIDE, landmarks: BODY, sets, tracks })
}
