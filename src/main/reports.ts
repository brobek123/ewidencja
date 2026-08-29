import { parseISO, format, startOfISOWeek, endOfISOWeek } from 'date-fns'
import { computeGross, round2 } from '../shared/calc'
import type {
  ReportResult,
  RangeQuery,
  EmployeeSummary,
  EmployeeLodging,
  LocationSummary,
  ProjectSummary,
  PeriodBucket,
  WorkEntryComputed
} from '../shared/types'
import { listEmployees, listEntriesByRange, listProjects } from './db'

export function computeEntries(range: RangeQuery): WorkEntryComputed[] {
  const employees = new Map(
    listEmployees().map((e) => [e.id, `${e.firstName} ${e.lastName}`.trim()])
  )
  const projects = new Map(listProjects().map((p) => [p.id, p]))
  let entries = listEntriesByRange(range.from, range.to, range.employeeId ?? undefined)
  if (range.employeeIds && range.employeeIds.length > 0) {
    const allowed = new Set(range.employeeIds)
    entries = entries.filter((e) => allowed.has(e.employeeId))
  }
  if (range.projectId) {
    entries = entries.filter((e) => e.projectId === range.projectId)
  }
  if (range.location) {
    entries = entries.filter((e) => e.location === range.location)
  }
  return entries.map((e) => {
    const project = projects.get(e.projectId)
    const clientRate = project?.clientRate ?? 0
    return {
      ...e,
      gross: computeGross(e),
      employeeName: employees.get(e.employeeId) ?? '(usuni\u0119ty)',
      projectName: project?.name ?? e.location,
      clientRate,
      clientAmount: round2((e.hours || 0) * clientRate)
    }
  })
}

export function buildReport(range: RangeQuery): ReportResult {
  const rows = computeEntries(range)

  let totalHours = 0
  let totalGross = 0
  let totalAdvance = 0
  let totalLodging = 0
  let totalClientAmount = 0
  let driverDays = 0
  let lodgingNights = 0
  const days = new Set<string>()

  const empMap = new Map<number, EmployeeSummary>()
  const lodgingMap = new Map<number, EmployeeLodging>()
  const locMap = new Map<string, LocationSummary>()
  const projMap = new Map<number, ProjectSummary>()
  const dayMap = new Map<string, PeriodBucket>()
  const weekMap = new Map<string, PeriodBucket>()
  const monthMap = new Map<string, PeriodBucket>()

  for (const r of rows) {
    totalHours += r.hours
    totalGross += r.gross
    totalAdvance += r.advance
    totalLodging += r.lodging
    totalClientAmount += r.clientAmount
    if (r.isDriver) {
      driverDays += 1
    }
    if (r.lodging > 0) {
      lodgingNights += 1
    }
    days.add(`${r.employeeId}|${r.workDate}`)

    // per employee
    const emp = empMap.get(r.employeeId) ?? {
      employeeId: r.employeeId,
      employeeName: r.employeeName,
      hours: 0,
      gross: 0,
      advance: 0,
      lodging: 0,
      lodgingNights: 0,
      driverDays: 0,
      toPay: 0
    }
    emp.hours += r.hours
    emp.gross += r.gross
    emp.advance += r.advance
    emp.lodging += r.lodging
    if (r.lodging > 0) emp.lodgingNights += 1
    if (r.isDriver) emp.driverDays += 1
    // Hotel oplaca zleceniodawca, wiec nocleg jest potraceniem z wyplaty - jak zaliczka.
    emp.toPay = emp.gross - emp.advance - emp.lodging
    empMap.set(r.employeeId, emp)

    // noclegi dzien po dniu
    if (r.lodging > 0) {
      const nights = lodgingMap.get(r.employeeId) ?? {
        employeeId: r.employeeId,
        employeeName: r.employeeName,
        nights: [],
        total: 0
      }
      nights.nights.push({
        workDate: r.workDate,
        amount: round2(r.lodging),
        projectName: r.projectName
      })
      nights.total += r.lodging
      lodgingMap.set(r.employeeId, nights)
    }

    // per location
    const locKey = r.projectName || r.location || '(brak)'
    const loc = locMap.get(locKey) ?? { location: locKey, hours: 0, gross: 0, entries: 0 }
    loc.hours += r.hours
    loc.gross += r.gross
    loc.entries += 1
    locMap.set(locKey, loc)

    // per project (rozliczenie z klientem)
    const proj = projMap.get(r.projectId) ?? {
      projectId: r.projectId,
      projectName: r.projectId ? r.projectName : '(bez projektu)',
      clientRate: r.clientRate,
      hours: 0,
      clientAmount: 0,
      cost: 0,
      lodging: 0,
      margin: 0,
      entries: 0,
      employees: []
    }
    proj.hours += r.hours
    proj.clientAmount += r.clientAmount
    proj.cost += r.gross
    proj.lodging += r.lodging
    proj.entries += 1
    let projEmp = proj.employees.find((e) => e.employeeId === r.employeeId)
    if (!projEmp) {
      projEmp = {
        employeeId: r.employeeId,
        employeeName: r.employeeName,
        hours: 0,
        cost: 0,
        lodging: 0,
        clientAmount: 0
      }
      proj.employees.push(projEmp)
    }
    projEmp.hours += r.hours
    projEmp.cost += r.gross
    projEmp.lodging += r.lodging
    projEmp.clientAmount += r.clientAmount
    projMap.set(r.projectId, proj)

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
    totalLodging: round2(totalLodging),
    totalClientAmount: round2(totalClientAmount),
    // Koszt zleceniodawcy to samo wynagrodzenie: noclegi wracaja jako potracenie z wyplaty.
    margin: round2(totalClientAmount - totalGross),
    totalDriverBonus: 0,
    toPay: round2(totalGross - totalAdvance - totalLodging),
    daysWorked: days.size,
    driverDays,
    lodgingNights,
    avgHoursPerDay: days.size ? round2(totalHours / days.size) : 0
  }

  return {
    totals,
    byEmployee: [...empMap.values()]
      .map((e) => ({
        ...e,
        hours: round2(e.hours),
        gross: round2(e.gross),
        advance: round2(e.advance),
        lodging: round2(e.lodging),
        toPay: round2(e.toPay)
      }))
      .sort((a, b) => b.gross - a.gross),
    lodgingByEmployee: [...lodgingMap.values()]
      .map((l) => ({
        ...l,
        nights: [...l.nights].sort((a, b) => a.workDate.localeCompare(b.workDate)),
        total: round2(l.total)
      }))
      .sort((a, b) => b.total - a.total),
    byLocation: [...locMap.values()]
      .map((l) => ({ ...l, hours: round2(l.hours), gross: round2(l.gross) }))
      .sort((a, b) => b.gross - a.gross),
    byProject: [...projMap.values()]
      .map((p) => ({
        ...p,
        hours: round2(p.hours),
        clientAmount: round2(p.clientAmount),
        cost: round2(p.cost),
        lodging: round2(p.lodging),
        margin: round2(p.clientAmount - p.cost),
        employees: p.employees
          .map((e) => ({
            ...e,
            hours: round2(e.hours),
            cost: round2(e.cost),
            lodging: round2(e.lodging),
            clientAmount: round2(e.clientAmount)
          }))
          .sort((a, b) => b.cost - a.cost)
      }))
      .sort((a, b) => b.clientAmount - a.clientAmount || b.cost - a.cost),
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
