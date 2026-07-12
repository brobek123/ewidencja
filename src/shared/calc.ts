import type { WorkEntry } from './types'

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function computeGross(entry: Pick<WorkEntry, 'hours' | 'hourlyRate'>): number {
  return round2((entry.hours || 0) * (entry.hourlyRate || 0))
}
