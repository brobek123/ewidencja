import { contextBridge, ipcRenderer } from 'electron'
import type {
  Employee,
  EmployeeInput,
  Project,
  ProjectInput,
  WorkEntry,
  WorkEntryInput,
  RangeQuery,
  Settings,
  ReportResult,
  WorkEntryComputed,
  ExportResult
} from '../shared/types'

const api = {
  employees: {
    list: (): Promise<Employee[]> => ipcRenderer.invoke('employees:list'),
    create: (input: EmployeeInput): Promise<Employee> =>
      ipcRenderer.invoke('employees:create', input),
    update: (id: number, input: EmployeeInput): Promise<Employee> =>
      ipcRenderer.invoke('employees:update', id, input),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('employees:delete', id)
  },
  projects: {
    list: (): Promise<Project[]> => ipcRenderer.invoke('projects:list'),
    create: (input: ProjectInput): Promise<Project> =>
      ipcRenderer.invoke('projects:create', input),
    update: (id: number, input: ProjectInput): Promise<Project> =>
      ipcRenderer.invoke('projects:update', id, input),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('projects:delete', id)
  },
  entries: {
    listRange: (from: string, to: string, employeeId?: number | null): Promise<WorkEntry[]> =>
      ipcRenderer.invoke('entries:listRange', from, to, employeeId),
    create: (input: WorkEntryInput): Promise<WorkEntry> =>
      ipcRenderer.invoke('entries:create', input),
    createRange: (
      input: WorkEntryInput,
      from: string,
      to: string,
      skipWeekends: boolean
    ): Promise<number> =>
      ipcRenderer.invoke('entries:createRange', input, from, to, skipWeekends),
    update: (id: number, input: WorkEntryInput): Promise<WorkEntry> =>
      ipcRenderer.invoke('entries:update', id, input),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('entries:delete', id)
  },
  locations: {
    list: (): Promise<string[]> => ipcRenderer.invoke('locations:list')
  },
  settings: {
    get: (): Promise<Settings> => ipcRenderer.invoke('settings:get'),
    save: (s: Settings): Promise<Settings> => ipcRenderer.invoke('settings:save', s)
  },
  report: {
    build: (range: RangeQuery): Promise<ReportResult> => ipcRenderer.invoke('report:build', range),
    entries: (range: RangeQuery): Promise<WorkEntryComputed[]> =>
      ipcRenderer.invoke('report:entries', range)
  },
  exportXlsx: (range: RangeQuery): Promise<ExportResult> =>
    ipcRenderer.invoke('export:xlsx', range),
  exportPdf: (range: RangeQuery): Promise<ExportResult> =>
    ipcRenderer.invoke('export:pdf', range),
  saveFile: (name: string, data: Uint8Array, ext: string): Promise<ExportResult> =>
    ipcRenderer.invoke('file:save', name, data, ext)
}

contextBridge.exposeInMainWorld('api', api)

export type Api = typeof api
