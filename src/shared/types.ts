export interface Employee {
  id: number
  firstName: string
  lastName: string
  hourlyRate: number
  isDriverDefault: boolean
  active: boolean
  note: string
  createdAt: string
}

export type EmployeeInput = Omit<Employee, 'id' | 'createdAt'>

export interface WorkEntry {
  id: number
  employeeId: number
  workDate: string
  hours: number
  hourlyRate: number
  isDriver: boolean
  advance: number
  location: string
  note: string
}

export type WorkEntryInput = Omit<WorkEntry, 'id'>

export interface WorkEntryComputed extends WorkEntry {
  gross: number
  employeeName: string
}

export interface Settings {
  driverBonusEnabled: boolean
  defaultDriverBonus: number
}

export interface RangeQuery {
  from: string
  to: string
  employeeId?: number | null
  employeeIds?: number[] | null
  location?: string | null
}

export interface SummaryTotals {
  totalHours: number
  totalGross: number
  totalAdvance: number
  totalDriverBonus: number
  toPay: number
  daysWorked: number
  driverDays: number
  avgHoursPerDay: number
}

export interface EmployeeSummary {
  employeeId: number
  employeeName: string
  hours: number
  gross: number
  advance: number
  driverDays: number
  toPay: number
}

export interface LocationSummary {
  location: string
  hours: number
  gross: number
  entries: number
}

export interface PeriodBucket {
  key: string
  label: string
  hours: number
  gross: number
}

export interface ReportResult {
  totals: SummaryTotals
  byEmployee: EmployeeSummary[]
  byLocation: LocationSummary[]
  byDay: PeriodBucket[]
  byWeek: PeriodBucket[]
  byMonth: PeriodBucket[]
}

export interface ExportResult {
  ok: boolean
  path?: string
  canceled?: boolean
  error?: string
}
