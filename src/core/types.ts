/** Ein Landmark im Bild. x und y sind in Bildhöhen (gleicher Maßstab auf beiden Achsen), y zeigt nach unten. */
export interface Pt { x: number; y: number; v: number }
/** 3D Landmark aus dem Posenmodell, Achsen folgen der Kamera. */
export interface Pt3 { x: number; y: number; z: number }

export interface PoseFrame {
  /** Zeit in Sekunden */
  t: number
  /** 33 Landmarks oder null, wenn die Person in diesem Bild nicht gefunden wurde */
  lm: Pt[] | null
  world: Pt3[] | null
}

export type ExerciseId = 'pushup' | 'pullup' | 'bench' | 'press' | 'row' | 'frontsquat'
export type PhaseOrder = 'concentric-first' | 'eccentric-first'

/** Messsignal: hoher Wert bedeutet Endposition der Konzentrik. */
export interface ChannelDef {
  id: string
  label: string
  /** Mindestausschlag, damit eine Bewegung als Wiederholung zählt */
  minAmp: number
  value: (f: PoseFrame, bodySize: number) => number | null
}

export interface Exercise {
  id: ExerciseId
  name: string
  order: PhaseOrder
  channels: ChannelDef[]
  /** Körperteile, die während des ganzen Satzes am selben Ort bleiben, je als Paar links und rechts */
  anchors: [number, number][]
  /** Am Ende der Konzentrik muss der erste Punkt über dem zweiten liegen, je links und rechts */
  above?: [number, number][]
  hint: string
}

export interface Rep {
  n: number
  /** Beginn, Ende in Sekunden */
  conStart: number
  conEnd: number
  conDur: number
  eccDur: number | null
  /** Bewegungsumfang relativ zum Median des Satzes, 1 = typisch */
  rom: number
  /** Konzentrisches Tempo relativ zur schnellsten Wiederholung des Satzes, 0 bis 1 */
  conRel: number
  eccRel: number | null
  /** 0 bis 1: Anteil sichtbarer Bilder und Übereinstimmung der Signale */
  confidence: number
}

export interface SetAnalysis {
  /** Signale, die zur Messung beigetragen haben, bestes zuerst */
  channels: string[]
  reps: Rep[]
  /** Tempoverlust der letzten gegenüber der schnellsten Wiederholung, 0 bis 1 */
  velocityLoss: number | null
  quality: 'gut' | 'eingeschränkt' | 'unbrauchbar'
  fps: number
  coverage: number
  /** Nur live: bestes Signal und seine üblichen Endpositionen, für die laufende Anzeige */
  meter?: { channel: string; lo: number; hi: number; size: number }
}
