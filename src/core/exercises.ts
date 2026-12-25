import type { ChannelDef, Exercise, ExerciseId, Gear, PoseFrame, Pt3 } from './types'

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

/** Übungen mit eigener Bewegungserkennung */
export const EXERCISES: Exercise[] = [
  {
    id: 'pushup', gear: 'body', name: 'Liegestütze', order: 'eccentric-first', aliases: ['push ups', 'pushups'],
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
    id: 'pullup', gear: 'body', name: 'Klimmzüge', order: 'concentric-first', aliases: ['pull ups', 'pullups', 'chin ups'],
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
    id: 'bench', gear: 'bar', name: 'Bankdrücken', order: 'eccentric-first', aliases: ['bench press', 'brustdrücken'],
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
    id: 'press', gear: 'bar', name: 'Schulterdrücken', order: 'concentric-first', aliases: ['shoulder press', 'overhead press', 'ohp', 'military press', 'barbell shoulder press'],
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
    id: 'row', gear: 'bar', name: 'Langhantelrudern', order: 'concentric-first', aliases: ['barbell row', 'bent over row', 'rudern'],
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
    id: 'deadlift', gear: 'bar', name: 'Kreuzheben', order: 'concentric-first', aliases: ['deadlift'],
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
    id: 'frontsquat', gear: 'bar', name: 'Front Squats', order: 'eccentric-first', aliases: ['frontkniebeuge'],
    anchors: [[L.ankle, R.ankle]],
    hint: 'Schultern oder Hüfte sollten durchgehend sichtbar sein. Die Beine dürfen teilweise verdeckt sein.',
    channels: legs(),
  },
  {
    id: 'lunge', gear: 'dumbbell', name: 'Lunges', order: 'eccentric-first', aliases: ['split squat', 'ausfallschritt', 'einbeinig'],
    anchors: [[L.ankle, R.ankle]], anchorsMove: true, split: true, sides: true,
    // Der Seitenwechsel darf dauern
    autoEnd: 30,
    hint: 'Füße bleiben stehen, erst alle Wiederholungen mit einem Bein vorn, dann mit dem anderen. Am besten von der Seite oder schräg, beide Beine sichtbar.',
    channels: legs(),
  },
  {
    id: 'altlunge', gear: 'dumbbell', name: 'Alternating Lunges', order: 'eccentric-first', aliases: ['reverse lunges', 'ausfallschritte im wechsel', 'ausfallschritt rückwärts'],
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

/** Gleiche Bewegung wie eine Übung oben, deshalb misst die Kamera sie mit denselben Signalen */
const LIKE: [ExerciseId, ExerciseId, string, Gear, string[], string?][] = [
  ['backsquat', 'frontsquat', 'Kniebeugen', 'bar', ['back squat', 'squats', 'langhantel kniebeuge']],
  ['goblet', 'frontsquat', 'Goblet Squats', 'dumbbell', ['kurzhantel kniebeuge']],
  ['incline', 'bench', 'Schrägbankdrücken', 'bar', ['incline bench press']],
  ['closegrip', 'bench', 'Enges Bankdrücken', 'bar', ['close grip bench press']],
  ['dbbench', 'bench', 'Kurzhantel Bankdrücken', 'dumbbell', ['dumbbell bench press']],
  ['dbincline', 'bench', 'Kurzhantel Schrägbankdrücken', 'dumbbell', ['incline dumbbell press']],
  ['dbpress', 'press', 'Kurzhantel Schulterdrücken', 'dumbbell', ['dumbbell shoulder press']],
  ['chinup', 'pullup', 'Klimmzüge im Untergriff', 'body', ['chin ups', 'chinups']],
  ['dip', 'pushup', 'Dips', 'body', ['barrenstütz', 'beugestütz'], 'Schultern und mindestens ein Arm sollten durchgehend sichtbar sein. Schräg von vorn oder von der Seite.'],
  ['sumo', 'deadlift', 'Sumo Kreuzheben', 'bar', ['sumo deadlift']],
]
/** Ohne Kamera: Wiederholungen und Reserve trägt man selbst ein */
const MANUAL: [ExerciseId, string, Gear, string[], string?][] = [
  ['rdl', 'Rumänisches Kreuzheben', 'bar', ['romanian deadlift', 'rdl']],
  ['hipthrust', 'Hip Thrusts', 'bar', ['hüftheben', 'beckenheben']],
  ['bulgarian', 'Bulgarian Split Squats', 'dumbbell', ['bulgarische kniebeuge'], 'Trage die Wiederholungen je Bein ein.'],
  ['legpress', 'Beinpresse', 'other', ['leg press']],
  ['legext', 'Beinstrecker', 'other', ['leg extension']],
  ['legcurl', 'Beinbeuger', 'other', ['leg curl']],
  ['calf', 'Wadenheben', 'other', ['calf raises']],
  ['pulldown', 'Latzug', 'other', ['lat pulldown', 'latziehen']],
  ['cablerow', 'Kabelrudern', 'other', ['cable row', 'seated row']],
  ['dbrow', 'Kurzhantelrudern', 'dumbbell', ['dumbbell row'], 'Trage die Wiederholungen je Seite ein.'],
  ['shrug', 'Shrugs', 'dumbbell', ['schulterheben', 'nackenheben']],
  ['fly', 'Butterfly', 'other', ['flys', 'chest fly', 'fliegende']],
  ['lateral', 'Seitheben', 'dumbbell', ['lateral raises']],
  ['reversefly', 'Reverse Flys', 'dumbbell', ['hintere schulter', 'rear delt']],
  ['facepull', 'Face Pulls', 'other', []],
  ['curl', 'Bizepscurls', 'dumbbell', ['biceps curls', 'kurzhantel curls']],
  ['barcurl', 'Langhantelcurls', 'bar', ['barbell curls']],
  ['hammer', 'Hammercurls', 'dumbbell', ['hammer curls']],
  ['pushdown', 'Trizepsdrücken am Kabel', 'other', ['triceps pushdown']],
  ['overhead', 'Trizepsdrücken über Kopf', 'dumbbell', ['overhead triceps extension']],
  ['hyper', 'Rückenstrecker', 'body', ['hyperextensions', 'back extension']],
  ['legraise', 'Beinheben', 'body', ['leg raises', 'bauch']],
  ['crunch', 'Crunches am Kabel', 'other', ['cable crunch', 'bauch']],
]
const manual = (id: ExerciseId, name: string, gear: Gear, aliases: string[] = [], hint = ''): Exercise => ({ id, gear, name, order: 'concentric-first', aliases, anchors: [], channels: [], hint })
/** Alles, was zur Auswahl steht, Übungen mit Kamera zuerst */
export const CATALOG: Exercise[] = [
  ...EXERCISES,
  ...LIKE.map(([id, base, name, gear, aliases, hint]): Exercise => { const b = EXERCISES.find((e) => e.id === base)!; return { ...b, id, name, gear, aliases, hint: hint ?? b.hint } }),
  ...MANUAL.map((m) => manual(...m)),
]
export const hasCamera = (id: ExerciseId) => exerciseById(id).channels.length > 0

/** Eigene Übungen laufen ohne Kamera. Name und Gerät stecken in der Kennung, damit sie überall lesbar bleiben. */
const OWN = { b: 'bar', d: 'dumbbell', x: 'other' } as const
export type OwnGear = keyof typeof OWN
export const ownId = (name: string, gear: OwnGear): ExerciseId => { const n = name.trim().replace(/\s+/g, ' ').slice(0, 40); return `own:${gear}:${n[0].toUpperCase()}${n.slice(1)}` }
const known = new Map<string, Exercise>(CATALOG.map((e) => [e.id, e]))
export const exerciseById = (id: ExerciseId): Exercise => {
  if (id.startsWith('own:') && !known.has(id)) known.set(id, manual(id, id.slice(6), OWN[id[4] as OwnGear] ?? 'other'))
  return known.get(id)!
}
