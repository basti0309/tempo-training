import type { ChannelDef, Exercise, ExerciseId, PoseFrame, Pt3 } from './types'

const L = { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 }
const R = { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28 }
/** Nur diese Punkte werden ausgewertet und gespeichert. Das Gesicht bleibt außen vor. */
export const BODY = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]
const MIN_VIS = 0.5

function height(i: number, size: number, f: PoseFrame): number | null {
  const p = f.lm?.[i]
  return p && p.v >= MIN_VIS ? -p.y / size : null
}

function angle(a: Pt3, b: Pt3, c: Pt3): number {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z]
  const w = [c.x - b.x, c.y - b.y, c.z - b.z]
  const dot = u[0] * w[0] + u[1] * w[1] + u[2] * w[2]
  const n = Math.hypot(...u) * Math.hypot(...w)
  return n === 0 ? 0 : (Math.acos(Math.max(-1, Math.min(1, dot / n))) * 180) / Math.PI
}

/** Höhe eines Körperpunkts im Bild, in Körperausdehnungen. */
function heightChannel(id: string, label: string, i: number): ChannelDef {
  return { id, label, minAmp: 0.09, value: (f, s) => height(i, s, f) }
}

/** Höhe eines Punkts relativ zu einem zweiten. Unempfindlich gegen Wackeln der Kamera. */
function relativeChannel(id: string, label: string, i: number, ref: number): ChannelDef {
  return {
    id, label, minAmp: 0.09,
    value: (f, s) => {
      const a = height(i, s, f), b = height(ref, s, f)
      return a === null || b === null ? null : a - b
    },
  }
}

/** 3D Gelenkwinkel. Hängt kaum vom Kamerawinkel ab, rauscht aber stärker als die Bildhöhe. */
function angleChannel(id: string, label: string, a: number, b: number, c: number, sign: 1 | -1): ChannelDef {
  return {
    id, label, minAmp: 35,
    value: (f) => {
      const { lm, world } = f
      if (!lm || !world) return null
      if (Math.min(lm[a].v, lm[b].v, lm[c].v) < MIN_VIS) return null
      return sign * angle(world[a], world[b], world[c])
    },
  }
}

const elbow = (sign: 1 | -1) => [
  angleChannel('elbowL', 'Ellenbogenwinkel links', L.shoulder, L.elbow, L.wrist, sign),
  angleChannel('elbowR', 'Ellenbogenwinkel rechts', R.shoulder, R.elbow, R.wrist, sign),
]

/** Heben und Senken des ganzen Körpers über die Beine */
const legs = () => [
  heightChannel('shoulderL', 'Schulterhöhe links', L.shoulder),
  heightChannel('shoulderR', 'Schulterhöhe rechts', R.shoulder),
  heightChannel('hipL', 'Hüfthöhe links', L.hip),
  heightChannel('hipR', 'Hüfthöhe rechts', R.hip),
  angleChannel('kneeL', 'Kniewinkel links', L.hip, L.knee, L.ankle, 1),
  angleChannel('kneeR', 'Kniewinkel rechts', R.hip, R.knee, R.ankle, 1),
]

export const EXERCISES: Exercise[] = [
  {
    id: 'pushup', name: 'Liegestütze', order: 'eccentric-first', aliases: ['push ups', 'pushups'],
    anchors: [[L.wrist, R.wrist]],
    hint: 'iPhone auf den Boden oder einen Stuhl stellen. Schultern und mindestens ein Arm sollten sichtbar sein.',
    channels: [
      heightChannel('shoulderL', 'Schulterhöhe links', L.shoulder),
      heightChannel('shoulderR', 'Schulterhöhe rechts', R.shoulder),
      relativeChannel('shoulderWristL', 'Schulter zu Hand links', L.shoulder, L.wrist),
      relativeChannel('shoulderWristR', 'Schulter zu Hand rechts', R.shoulder, R.wrist),
      ...elbow(1),
    ],
  },
  {
    id: 'pullup', name: 'Klimmzüge', order: 'concentric-first', aliases: ['pull ups', 'pullups', 'chin ups'],
    anchors: [[L.wrist, R.wrist]],
    hint: 'Schultern und mindestens ein Arm sollten durchgehend sichtbar sein. Von hinten oder schräg klappt gut.',
    channels: [
      heightChannel('shoulderL', 'Schulterhöhe links', L.shoulder),
      heightChannel('shoulderR', 'Schulterhöhe rechts', R.shoulder),
      relativeChannel('shoulderWristL', 'Schulter zu Handgelenk links', L.shoulder, L.wrist),
      relativeChannel('shoulderWristR', 'Schulter zu Handgelenk rechts', R.shoulder, R.wrist),
      ...elbow(-1),
    ],
  },
  {
    id: 'bench', name: 'Bankdrücken', order: 'eccentric-first', aliases: ['bench press', 'brustdrücken'],
    anchors: [[L.shoulder, R.shoulder]],
    hint: 'Mindestens ein Handgelenk und ein Ellenbogen sollten sichtbar sein. Schräg vom Fußende oder von der Seite.',
    channels: [
      heightChannel('wristL', 'Handhöhe links', L.wrist),
      heightChannel('wristR', 'Handhöhe rechts', R.wrist),
      relativeChannel('wristShoulderL', 'Hand zu Schulter links', L.wrist, L.shoulder),
      relativeChannel('wristShoulderR', 'Hand zu Schulter rechts', R.wrist, R.shoulder),
      ...elbow(1),
    ],
  },
  {
    // Stehend oder sitzend. Hüfte und Schultern bleiben stehen, nur die Arme bewegen sich.
    id: 'press', name: 'Schulterdrücken', order: 'concentric-first', aliases: ['shoulder press', 'overhead press', 'ohp', 'military press', 'barbell shoulder press'],
    anchors: [[L.hip, R.hip], [L.shoulder, R.shoulder]],
    // Der Griff zur Stange auf Schulterhöhe ist noch keine Wiederholung
    above: [[L.wrist, L.shoulder], [R.wrist, R.shoulder]],
    hint: 'Lass über dem Kopf Platz: Die Hände müssen auch ganz oben im Bild sein. Hüfte, Schultern und mindestens ein Arm sollten sichtbar sein.',
    channels: [
      heightChannel('wristL', 'Handhöhe links', L.wrist),
      heightChannel('wristR', 'Handhöhe rechts', R.wrist),
      // Die Hände verdeckt oft die Scheibe oder der Kopf, die Ellenbogen bleiben meist frei
      heightChannel('elbowHeightL', 'Ellenbogenhöhe links', L.elbow),
      heightChannel('elbowHeightR', 'Ellenbogenhöhe rechts', R.elbow),
      relativeChannel('wristShoulderL', 'Hand zu Schulter links', L.wrist, L.shoulder),
      relativeChannel('wristShoulderR', 'Hand zu Schulter rechts', R.wrist, R.shoulder),
      ...elbow(1),
    ],
  },
  {
    id: 'row', name: 'Langhantelrudern', order: 'concentric-first', aliases: ['barbell row', 'bent over row', 'rudern'],
    anchors: [[L.hip, R.hip], [L.shoulder, R.shoulder]],
    hint: 'Mindestens ein Arm sollte sichtbar sein. Seitlich oder schräg von vorn.',
    channels: [
      heightChannel('wristL', 'Handhöhe links', L.wrist),
      heightChannel('wristR', 'Handhöhe rechts', R.wrist),
      relativeChannel('wristShoulderL', 'Hand zu Schulter links', L.wrist, L.shoulder),
      relativeChannel('wristShoulderR', 'Hand zu Schulter rechts', R.wrist, R.shoulder),
      ...elbow(-1),
    ],
  },
  {
    id: 'deadlift', name: 'Kreuzheben', order: 'concentric-first', aliases: ['deadlift'],
    anchors: [[L.ankle, R.ankle]],
    // Oben hängen die Arme. Das trennt es von Kniebeugen mit der Stange auf den Schultern.
    above: [[L.shoulder, L.wrist], [R.shoulder, R.wrist]],
    // Aufstehen ohne Stange nach dem Ablegen sieht genauso aus, nur folgt darauf kein Ablassen
    needsReturn: true,
    hint: 'Schultern, Hüfte und mindestens ein Arm sollten durchgehend sichtbar sein. Von der Seite oder schräg von vorn. Scheiben dürfen die Füße verdecken.',
    channels: [
      heightChannel('shoulderL', 'Schulterhöhe links', L.shoulder),
      heightChannel('shoulderR', 'Schulterhöhe rechts', R.shoulder),
      heightChannel('wristL', 'Handhöhe links', L.wrist),
      heightChannel('wristR', 'Handhöhe rechts', R.wrist),
      angleChannel('hipAngleL', 'Hüftwinkel links', L.shoulder, L.hip, L.knee, 1),
      angleChannel('hipAngleR', 'Hüftwinkel rechts', R.shoulder, R.hip, R.knee, 1),
    ],
  },
  {
    id: 'frontsquat', name: 'Front Squats', order: 'eccentric-first', aliases: ['frontkniebeuge', 'kniebeugen'],
    anchors: [[L.ankle, R.ankle]],
    hint: 'Schultern oder Hüfte sollten durchgehend sichtbar sein. Die Beine dürfen teilweise verdeckt sein.',
    channels: legs(),
  },
  {
    id: 'lunge', name: 'Lunges', order: 'eccentric-first', aliases: ['split squat', 'ausfallschritt', 'einbeinig'],
    anchors: [[L.ankle, R.ankle]], anchorsMove: true, split: true, sides: true,
    // Der Seitenwechsel darf dauern
    autoEnd: 30,
    hint: 'Füße bleiben stehen, erst alle Wiederholungen mit einem Bein vorn, dann mit dem anderen. Am besten von der Seite oder schräg, beide Beine sichtbar.',
    channels: legs(),
  },
  {
    id: 'altlunge', name: 'Alternating Lunges', order: 'eccentric-first', aliases: ['reverse lunges', 'ausfallschritte im wechsel', 'ausfallschritt rückwärts'],
    anchors: [[L.ankle, R.ankle]], anchorsMove: true, split: true,
    hint: 'Schritt nach hinten, Beine im Wechsel. Jeder Schritt zählt als eine Wiederholung. Schultern oder Hüfte sollten durchgehend sichtbar sein.',
    channels: legs(),
  },
]

/** 3D Winkel zwischen Rumpf und Oberschenkel, links und rechts. Aufrecht knapp 180 Grad. */
export function hipAngles(f: PoseFrame): (number | null)[] {
  const { lm, world } = f
  return [L, R].map((s) => (lm && world && Math.min(lm[s.shoulder].v, lm[s.hip].v, lm[s.knee].v) >= MIN_VIS ? angle(world[s.shoulder], world[s.hip], world[s.knee]) : null))
}

export const exerciseById = (id: ExerciseId) => EXERCISES.find((e) => e.id === id)!
