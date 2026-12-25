/** Welche Gewichtsstufe auf die aktuelle folgt */
import { exerciseById } from './exercises'
import type { ExerciseId, Gear } from './types'

export const gearOf = (id: ExerciseId): Gear => exerciseById(id).gear

/** Kurzhanteln gibt es bis 10 kg meist in Schritten von 1 kg, darüber von 2 kg. */
export function stepFrom(weightKg: number, gear: Gear, dir: 1 | -1): number {
  const d = gear !== 'dumbbell' ? 2.5 : dir > 0 ? (weightKg < 10 ? 1 : 2) : weightKg <= 10 ? 1 : 2
  return Math.max(0, +(weightKg + dir * d).toFixed(2))
}
