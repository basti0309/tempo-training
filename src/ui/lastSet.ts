import type { SetRecord } from '../data/db'

type Last = Pick<SetRecord, 'weightKg' | 'actualReps'>
const kg = (x: number) => x.toLocaleString('de-DE', { useGrouping: false })

/** Ansage beim Wechsel der Übung */
export function lastSetSpoken(s: Last | undefined): string {
  if (!s) return 'Noch kein Satz mit dieser Übung'
  return `Letzter Satz: ${s.weightKg ? `${kg(s.weightKg)} Kilo, ` : ''}${s.actualReps} ${s.actualReps === 1 ? 'Wiederholung' : 'Wiederholungen'}`
}
/** Dasselbe zum Nachlesen, falls das iPhone stumm ist */
export function lastSetText(s: Last | undefined): string {
  return s ? `Letzter Satz: ${s.weightKg ? `${kg(s.weightKg)} kg, ` : ''}${s.actualReps} Wdh.` : 'Noch kein Satz mit dieser Übung.'
}
