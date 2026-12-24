import type { SetRecord } from '../data/db'
export const kg = (v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: 2, useGrouping: false })
export const setText = (s: Pick<SetRecord, 'weightKg' | 'actualReps'>) => `${s.weightKg ? `${kg(s.weightKg)} × ` : ''}${s.actualReps}`
export const rirText = (s: Pick<SetRecord, 'feltRir' | 'toFailure'>) => (s.toFailure ? 'Versagen' : s.feltRir === null ? '' : `RIR ${s.feltRir === 5 ? '5+' : s.feltRir}`)
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
