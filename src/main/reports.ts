import { parseISO, format, startOfISOWeek, endOfISOWeek } from 'date-fns'
import { computeGross, round2 } from '../shared/calc'
import type {
  ReportResult,
  RangeQuery,
  EmployeeSummary,
  LocationSummary,
  PeriodBucket,
  WorkEntryComputed
} from '../shared/types'
import { listEmployees, listEntriesByRange } from './db'

export function computeEntries(range: RangeQuery): WorkEntryComputed[] {
  const employees = new Map(
    listEmployees().map((e) => [e.id, `${e.firstName} ${e.lastName}`.trim()])
  )
  let entries = listEntriesByRange(range.from, range.to, range.employeeId ?? undefined)
  if (range.employeeIds && range.employeeIds.length > 0) {
    const allowed = new Set(range.employeeIds)
    entries = entries.filter((e) => allowed.has(e.employeeId))
  }
  if (range.location) {
    entries = entries.filter((e) => e.location === range.location)
  }
  return entries.map((e) => ({
    ...e,
    gross: computeGross(e),
    employeeName: employees.get(e.employeeId) ?? '(usuni\u0119ty)'
  }))
}

export function buildReport(range: RangeQuery): ReportResult {
  const rows = computeEntries(range)

  let totalHours = 0
  let totalGross = 0
  let totalAdvance = 0
  let driverDays = 0
  const days = new Set<string>()

  const empMap = new Map<number, EmployeeSummary>()
  const locMap = new Map<string, LocationSummary>()
  const dayMap = new Map<string, PeriodBucket>()
  const weekMap = new Map<string, PeriodBucket>()
  const monthMap = new Map<string, PeriodBucket>()

  for (const r of rows) {
    totalHours += r.hours
    totalGross += r.gross
    totalAdvance += r.advance
    if (r.isDriver) {
      driverDays += 1
    }
    days.add(`${r.employeeId}|${r.workDate}`)

    // per employee
    const emp = empMap.get(r.employeeId) ?? {
      employeeId: r.employeeId,
      employeeName: r.employeeName,
      hours: 0,
      gross: 0,
      advance: 0,
      driverDays: 0,
      toPay: 0
    }
    emp.hours += r.hours
    emp.gross += r.gross
    emp.advance += r.advance
    if (r.isDriver) emp.driverDays += 1
    emp.toPay = emp.gross - emp.advance
    empMap.set(r.employeeId, emp)

    // per location
    const locKey = r.location || '(brak)'
    const loc = locMap.get(locKey) ?? { location: locKey, hours: 0, gross: 0, entries: 0 }
    loc.hours += r.hours
    loc.gross += r.gross
    loc.entries += 1
    locMap.set(locKey, loc)

    // per day
    const d = parseISO(r.workDate)
    addBucket(dayMap, r.workDate, format(d, 'dd.MM.yyyy'), r)
    // per week (ISO)
    const wkStart = startOfISOWeek(d)
    const wkEnd = endOfISOWeek(d)
    const wkKey = format(wkStart, 'yyyy-ww')
    addBucket(weekMap, wkKey, `${format(wkStart, 'dd.MM')}\u2013${format(wkEnd, 'dd.MM.yyyy')}`, r)
    // per month
    const moKey = format(d, 'yyyy-MM')
    addBucket(monthMap, moKey, format(d, 'MM.yyyy'), r)
  }

  const totals = {
    totalHours: round2(totalHours),
    totalGross: round2(totalGross),
    totalAdvance: round2(totalAdvance),
    totalDriverBonus: 0,
    toPay: round2(totalGross - totalAdvance),
    daysWorked: days.size,
    driverDays,
    avgHoursPerDay: days.size ? round2(totalHours / days.size) : 0
  }

  return {
    totals,
    byEmployee: [...empMap.values()]
      .map((e) => ({ ...e, hours: round2(e.hours), gross: round2(e.gross), advance: round2(e.advance), toPay: round2(e.toPay) }))
      .sort((a, b) => b.gross - a.gross),
    byLocation: [...locMap.values()]
      .map((l) => ({ ...l, hours: round2(l.hours), gross: round2(l.gross) }))
      .sort((a, b) => b.gross - a.gross),
    byDay: sortBuckets(dayMap),
    byWeek: sortBuckets(weekMap),
    byMonth: sortBuckets(monthMap)
  }
}

function addBucket(
  map: Map<string, PeriodBucket>,
  key: string,
  label: string,
  r: WorkEntryComputed
): void {
  const b = map.get(key) ?? { key, label, hours: 0, gross: 0 }
  b.hours += r.hours
  b.gross += r.gross
  map.set(key, b)
}

function sortBuckets(map: Map<string, PeriodBucket>): PeriodBucket[] {
  return [...map.values()]
    .map((b) => ({ ...b, hours: round2(b.hours), gross: round2(b.gross) }))
    .sort((a, b) => a.key.localeCompare(b.key))
}
