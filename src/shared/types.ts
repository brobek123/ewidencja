export interface Employee {
  id: number
  firstName: string
  lastName: string
  hourlyRate: number
  lodgingRate: number
  isDriverDefault: boolean
  active: boolean
  note: string
  createdAt: string
}

export type EmployeeInput = Omit<Employee, 'id' | 'createdAt'>

/** Projekt (budowa) rozliczany z klientem wlasna stawka godzinowa. */
export interface Project {
  id: number
  name: string
  clientRate: number
  active: boolean
  note: string
  createdAt: string
}

export type ProjectInput = Omit<Project, 'id' | 'createdAt'>

export interface WorkEntry {
  id: number
  employeeId: number
  projectId: number
  workDate: string
  hours: number
  hourlyRate: number
  lodging: number
  isDriver: boolean
  advance: number
  location: string
  note: string
}

export type WorkEntryInput = Omit<WorkEntry, 'id'>

export interface WorkEntryComputed extends WorkEntry {
  gross: number
  employeeName: string
  projectName: string
  clientRate: number
  clientAmount: number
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
  projectId?: number | null
  location?: string | null
}

export interface SummaryTotals {
  totalHours: number
  totalGross: number
  totalAdvance: number
  totalLodging: number
  totalClientAmount: number
  margin: number
  totalDriverBonus: number
  toPay: number
  daysWorked: number
  driverDays: number
  lodgingNights: number
  avgHoursPerDay: number
}

export interface EmployeeSummary {
  employeeId: number
  employeeName: string
  hours: number
  gross: number
  advance: number
  lodging: number
  lodgingNights: number
  driverDays: number
  toPay: number
}

/** Nocleg w konkretnym dniu - do tabeli dzien po dniu przy pracowniku. */
export interface LodgingNight {
  workDate: string
  amount: number
  projectName: string
}

export interface EmployeeLodging {
  employeeId: number
  employeeName: string
  nights: LodgingNight[]
  total: number
}

export interface ProjectEmployeeSummary {
  employeeId: number
  employeeName: string
  hours: number
  cost: number
  lodging: number
  clientAmount: number
}

export interface ProjectSummary {
  projectId: number
  projectName: string
  clientRate: number
  hours: number
  clientAmount: number
  cost: number
  lodging: number
  margin: number
  entries: number
  employees: ProjectEmployeeSummary[]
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
  byProject: ProjectSummary[]
  lodgingByEmployee: EmployeeLodging[]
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
