import { ipcMain } from 'electron'
import * as db from './db'
import { buildReport, computeEntries } from './reports'
import { exportXlsx, exportPdf, saveBinaryFile } from './export'
import type {
  EmployeeInput,
  ProjectInput,
  WorkEntryInput,
  RangeQuery,
  Settings
} from '../shared/types'

export function registerIpc(): void {
  ipcMain.handle('employees:list', () => db.listEmployees())
  ipcMain.handle('employees:create', (_e, input: EmployeeInput) => db.createEmployee(input))
  ipcMain.handle('employees:update', (_e, id: number, input: EmployeeInput) =>
    db.updateEmployee(id, input)
  )
  ipcMain.handle('employees:delete', (_e, id: number) => db.deleteEmployee(id))

  ipcMain.handle('projects:list', () => db.listProjects())
  ipcMain.handle('projects:create', (_e, input: ProjectInput) => db.createProject(input))
  ipcMain.handle('projects:update', (_e, id: number, input: ProjectInput) =>
    db.updateProject(id, input)
  )
  ipcMain.handle('projects:delete', (_e, id: number) => db.deleteProject(id))

  ipcMain.handle('entries:listRange', (_e, from: string, to: string, employeeId?: number | null) =>
    db.listEntriesByRange(from, to, employeeId)
  )
  ipcMain.handle('entries:create', (_e, input: WorkEntryInput) => db.createEntry(input))
  ipcMain.handle(
    'entries:createRange',
    (_e, input: WorkEntryInput, from: string, to: string, skipWeekends: boolean) =>
      db.createEntriesRange(input, from, to, skipWeekends)
  )
  ipcMain.handle('entries:update', (_e, id: number, input: WorkEntryInput) =>
    db.updateEntry(id, input)
  )
  ipcMain.handle('entries:delete', (_e, id: number) => db.deleteEntry(id))

  ipcMain.handle('locations:list', () => db.listLocations())

  ipcMain.handle('settings:get', () => db.getSettings())
  ipcMain.handle('settings:save', (_e, s: Settings) => db.saveSettings(s))

  ipcMain.handle('report:build', (_e, range: RangeQuery) => buildReport(range))
  ipcMain.handle('report:entries', (_e, range: RangeQuery) => computeEntries(range))

  ipcMain.handle('export:xlsx', (_e, range: RangeQuery) => exportXlsx(range))
  ipcMain.handle('export:pdf', (_e, range: RangeQuery) => exportPdf(range))
  ipcMain.handle('file:save', (_e, name: string, data: Uint8Array, ext: string) =>
    saveBinaryFile(name, data, ext)
  )
}
