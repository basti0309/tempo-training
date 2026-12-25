import { dayKey, type Day } from '../core/routine'

/** Gilt nur für das heutige Datum. day fehlt: der fällige Tag, null: freies Training */
export interface Today { date: string; day?: string | null; skip: string[]; /** Nach dem Ende des Tages weiter trainieren */ more: boolean }
export const freshToday = (): Today => ({ date: dayKey(new Date()), skip: [], more: false })

const read = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null } }
const write = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* privater Modus */ } }

export const loadDays = (): Day[] => { const v = read('plan'); return Array.isArray(v) ? (v as Day[]).filter((d) => d?.id && Array.isArray(d.items) && d.items.length) : [] }
export const saveDays = (d: Day[]) => write('plan', d)
/** null: heute noch nicht geöffnet */
export const loadToday = (): Today | null => { const v = read('today') as Today | null; return v?.date === dayKey(new Date()) && Array.isArray(v.skip) ? v : null }
export const saveToday = (t: Today) => write('today', t)
