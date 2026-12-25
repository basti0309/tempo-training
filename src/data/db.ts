import { openDB, type DBSchema } from 'idb'
import { BODY, exerciseById } from '../core/exercises'
import { analyzeSet, lastSide, MEASURE_VERSION, withoutReps } from '../core/analyze'
import { loadDays } from './plan'
import type { KnownSet } from '../core/reserve'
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
  /** manual: ohne Kamera eingetragen, analysis ist dann leer */
  source: 'live' | 'video' | 'manual'
  analysis: SetAnalysis
  /** Stand der Messung, mit dem analysis berechnet wurde. Fehlt in den ersten Sätzen. */
  measure?: number
  /** Ursprünglich von der App gezählt, vor jeder Korrektur. Zeigt, wie gut die Erkennung ist. */
  measuredReps: number
  /** Zuletzt live angezeigte Zahl, null bei Videos. Fehlt in Sätzen vor dieser Version. */
  liveReps?: number | null
  /** Vom Nutzer bestätigte Zahl. Kann höher sein als analysis.reps, wenn die App welche verpasst hat. */
  actualReps: number
  /** Angabe nach dem Satz, Grundlage der späteren RIR Kalibrierung */
  feltRir: number | null
  toFailure: boolean
  /** Von der App am Ende des Satzes geschätzte Reserve, 5 steht für „5 oder mehr“. Fehlt in älteren Sätzen. */
  estimatedRir?: number | null
  /** Ziel RIR und Wiederholung, nach der die App gewarnt oder gestoppt hat. Fehlt in älteren Sätzen. */
  targetRir?: number | null
  signal?: { kind: 'stop' | 'slower'; rep: number } | null
  note: string
  /** Tag aus dem Trainingsplan. Fehlt bei freiem Training. */
  dayId?: string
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

export function unpackFrames(a: Float32Array): PoseFrame[] {
  const out: PoseFrame[] = []
  for (let o = 0; o < a.length; o += STRIDE) {
    if (Number.isNaN(a[o + 1])) { out.push({ t: a[o], lm: null, world: null }); continue }
    const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0 })), world = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }))
    BODY.forEach((i, k) => {
      const q = o + 1 + k * 6
      lm[i] = { x: a[q], y: a[q + 1], v: a[q + 2] }; world[i] = { x: a[q + 3], y: a[q + 4], z: a[q + 5] }
    })
    out.push({ t: a[o], lm, world: Number.isNaN(a[o + 4]) ? null : world })
  }
  return out
}

/**
 * Berechnet ältere Sätze mit der aktuellen Messung neu, damit das Stopp aus richtigen Werten lernt.
 * Kommt eine andere Zahl heraus oder hat der Nutzer Messungen gestrichen, bleibt der Satz, wie er ist.
 */
export async function refreshSets(): Promise<number> {
  const d = await db
  let changed = 0
  for (const s of await d.getAll('sets')) {
    if (s.deletedAt || (s.measure ?? 1) >= MEASURE_VERSION) continue
    const track = await d.get('tracks', s.id)
    const a = track && s.analysis.reps.length === s.measuredReps ? analyzeSet(exerciseById(s.exerciseId), unpackFrames(track.data)) : null
    const better = a && a.reps.length === s.measuredReps
    const tx = d.transaction('sets', 'readwrite'), now = await tx.store.get(s.id)
    if (now && !now.deletedAt) await tx.store.put({ ...now, measure: MEASURE_VERSION, ...(better && { analysis: a, updatedAt: new Date().toISOString() }) })
    await tx.done
    if (better) changed++
    // Zwischen zwei Sätzen darf die Oberfläche reagieren
    await new Promise((r) => setTimeout(r))
  }
  return changed
}

export async function saveSet(r: Pick<SetRecord, 'exerciseId' | 'weightKg' | 'source' | 'analysis' | 'measuredReps' | 'liveReps' | 'actualReps' | 'feltRir' | 'toFailure' | 'estimatedRir' | 'targetRir' | 'signal' | 'note' | 'dayId'>, frames: PoseFrame[]) {
  const now = new Date().toISOString()
  const rec: SetRecord = { ...r, id: crypto.randomUUID(), schema: 1, measure: MEASURE_VERSION, ownerId: ownerId(), createdAt: now, updatedAt: now, deletedAt: null }
  const tx = (await db).transaction(['sets', 'tracks'], 'readwrite')
  await Promise.all([tx.objectStore('sets').put(rec), frames.length ? tx.objectStore('tracks').put({ id: rec.id, data: packFrames(frames) }) : null, tx.done])
  void navigator.storage?.persist?.()
  return rec
}

export async function listSets(): Promise<SetRecord[]> {
  return (await (await db).getAllFromIndex('sets', 'createdAt')).filter((s) => !s.deletedAt).reverse()
    // Ältere Sätze hatten einen anderen Bezug. Ohne gestrichene Wiederholungen richtet das nur auf die schnellste aus.
    .map((s) => ({ ...s, analysis: withoutReps(s.analysis, new Set()) }))
}

/** Nur Angaben, aus denen die Schätzung der Reserve lernt */
export const asPast = (s: SetRecord): KnownSet => {
  // Die Reserve gilt für das Ende, bei getrennten Seiten also für die zweite
  const all = s.analysis.reps, end = all.length ? lastSide(all) : all
  const reps = !all.length && exerciseById(s.exerciseId).sides ? Math.ceil(s.actualReps / 2) : s.actualReps - (all.length - end.length)
  return { exerciseId: s.exerciseId, weightKg: s.weightKg, createdAt: s.createdAt, tempo: end.map((r) => r.conRel), reps, feltRir: s.feltRir, toFailure: s.toFailure }
}

/** Korrigiert das Gewicht. Lesen und Schreiben in einem Zug, damit keine andere Änderung verloren geht. */
export async function setWeight(id: string, weightKg: number) {
  const tx = (await db).transaction('sets', 'readwrite'), s = await tx.store.get(id)
  if (s) await tx.store.put({ ...s, weightKg, updatedAt: new Date().toISOString() })
  await tx.done
}

/** Ordnet Sätze nachträglich einem Tag im Plan zu */
export async function setDay(ids: string[], dayId: string) {
  const tx = (await db).transaction('sets', 'readwrite')
  for (const id of ids) { const s = await tx.store.get(id); if (s) await tx.store.put({ ...s, dayId, updatedAt: new Date().toISOString() }) }
  await tx.done
}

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
  return JSON.stringify({ app: 'tempo', schema: 1, stride: STRIDE, landmarks: BODY, plan: loadDays(), sets, tracks })
}
