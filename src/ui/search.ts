import type { Exercise } from '../core/types'

/** Groß und klein, Umlaute, Leerzeichen und Bindestriche spielen beim Suchen keine Rolle */
const plain = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFD').replace(/[^a-z0-9 ]/g, '')
/** Umlaut als einfacher Buchstabe getippt, etwa „drucken“ */
const loose = (s: string) => s.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[^a-z0-9 ]/g, '')

/** Jedes eingegebene Wort muss vorkommen. Treffer im Namen stehen vor Treffern in weiteren Namen. */
export function searchExercises<T extends Pick<Exercise, 'name' | 'aliases'>>(list: T[], query: string): T[] {
  const has = (texts: string[], f: (s: string) => string) => {
    const words = f(query).split(' ').filter(Boolean), all = texts.map(f)
    return words.every((w) => all.some((t) => t.includes(w) || t.replace(/ /g, '').includes(w)))
  }
  const hit = (texts: string[]) => has(texts, plain) || has(texts, loose)
  if (!query.trim()) return list
  if (!plain(query).trim()) return []
  const name = list.filter((e) => hit([e.name]))
  return [...name, ...list.filter((e) => !name.includes(e) && hit([e.name, ...e.aliases]))]
}
