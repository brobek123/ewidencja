import {
  startOfMonth,
  endOfMonth,
  startOfISOWeek,
  endOfISOWeek,
  format,
  addMonths,
  addDays,
  parseISO
} from 'date-fns'

export function iso(d: Date): string {
  return format(d, 'yyyy-MM-dd')
}

export function todayIso(): string {
  return iso(new Date())
}

export function monthRange(year: number, month0: number): { from: string; to: string } {
  const base = new Date(year, month0, 1)
  return { from: iso(startOfMonth(base)), to: iso(endOfMonth(base)) }
}

export function weekRange(d: Date): { from: string; to: string } {
  return { from: iso(startOfISOWeek(d)), to: iso(endOfISOWeek(d)) }
}

export function dayRange(d: Date): { from: string; to: string } {
  return { from: iso(d), to: iso(d) }
}

export function shiftMonth(year: number, month0: number, delta: number): { year: number; month0: number } {
  const d = addMonths(new Date(year, month0, 1), delta)
  return { year: d.getFullYear(), month0: d.getMonth() }
}

export const MONTHS_PL = [
  'Stycze\u0144',
  'Luty',
  'Marzec',
  'Kwiecie\u0144',
  'Maj',
  'Czerwiec',
  'Lipiec',
  'Sierpie\u0144',
  'Wrzesie\u0144',
  'Pa\u017adziernik',
  'Listopad',
  'Grudzie\u0144'
]

export function daysInMonth(year: number, month0: number): string[] {
  const days: string[] = []
  let d = new Date(year, month0, 1)
  while (d.getMonth() === month0) {
    days.push(iso(d))
    d = addDays(d, 1)
  }
  return days
}

export function weekdayShortPL(iso: string): string {
  const names = ['Nd', 'Pn', 'Wt', '\u015ar', 'Cz', 'Pt', 'So']
  const [y, m, d] = iso.split('-').map(Number)
  return names[new Date(y, m - 1, d).getDay()]
}

export function isWeekend(iso: string): boolean {
  const [y, m, d] = iso.split('-').map(Number)
  const day = new Date(y, m - 1, d).getDay()
  return day === 0 || day === 6
}

export function countDaysInRange(from: string, to: string, skipWeekends: boolean): number {
  if (!from || !to) return 0
  let d = parseISO(from)
  const end = parseISO(to)
  if (d > end) return 0
  let count = 0
  while (d <= end) {
    const dow = d.getDay()
    if (!(skipWeekends && (dow === 0 || dow === 6))) count++
    d = addDays(d, 1)
  }
  return count
}
