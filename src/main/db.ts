import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { parseISO, addDays, format } from 'date-fns'
import initSqlJs, { type Database, type SqlValue } from 'sql.js'
import type {
  Employee,
  EmployeeInput,
  Project,
  ProjectInput,
  WorkEntry,
  WorkEntryInput,
  Settings
} from '../shared/types'

let db: Database
let dbPath: string

function resolveWasmBinary(): ArrayBuffer {
  const candidates = [
    join(process.resourcesPath || '', 'sql-wasm.wasm'),
    join(app.getAppPath(), 'node_modules/sql.js/dist/sql-wasm.wasm'),
    join(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm')
  ]
  for (const c of candidates) {
    if (c && existsSync(c)) {
      const u8 = new Uint8Array(readFileSync(c))
      return u8.buffer as ArrayBuffer
    }
  }
  throw new Error('Nie znaleziono pliku sql-wasm.wasm')
}

export async function initDb(): Promise<void> {
  const SQL = await initSqlJs({ wasmBinary: resolveWasmBinary() })
  dbPath = join(app.getPath('userData'), 'ewidencja.sqlite')
  if (!existsSync(dirname(dbPath))) mkdirSync(dirname(dbPath), { recursive: true })

  if (existsSync(dbPath)) {
    db = new SQL.Database(new Uint8Array(readFileSync(dbPath)))
  } else {
    db = new SQL.Database()
  }
  migrate()
  persist()
}

function migrate(): void {
  db.run(`
    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      firstName TEXT NOT NULL,
      lastName TEXT NOT NULL,
      hourlyRate REAL NOT NULL DEFAULT 0,
      isDriverDefault INTEGER NOT NULL DEFAULT 0,
      driverBonusPerDay REAL NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      note TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS work_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employeeId INTEGER NOT NULL,
      workDate TEXT NOT NULL,
      hours REAL NOT NULL DEFAULT 0,
      hourlyRate REAL NOT NULL DEFAULT 0,
      isDriver INTEGER NOT NULL DEFAULT 0,
      advance REAL NOT NULL DEFAULT 0,
      location TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (employeeId) REFERENCES employees(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      clientRate REAL NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      note TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_entries_date ON work_entries(workDate);
    CREATE INDEX IF NOT EXISTS idx_entries_emp ON work_entries(employeeId);
  `)
  // Migracje starszych baz: kolumny dodane w nowszych wersjach programu
  ensureColumn('work_entries', 'hours', 'REAL NOT NULL DEFAULT 0')
  ensureColumn('work_entries', 'projectId', 'INTEGER NOT NULL DEFAULT 0')
  ensureColumn('work_entries', 'lodging', 'REAL NOT NULL DEFAULT 0')
  ensureColumn('employees', 'lodgingRate', 'REAL NOT NULL DEFAULT 0')
  linkExistingLocationsToProjects()
}

function readFlag(key: string): string | null {
  const rows = query<Record<string, unknown>>('SELECT value FROM settings WHERE key = ?', [key])
  return rows.length > 0 ? String(rows[0].value) : null
}

function writeFlag(key: string, value: string): void {
  db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=?', [
    key,
    value,
    value
  ])
}

/**
 * Starsze wpisy mialy tylko tekstowe "miejsce pracy". Zamieniamy kazde
 * unikalne miejsce na projekt (stawka klienta 0 do uzupelnienia) i wiazemy wpisy.
 * Uruchamiane tylko raz - inaczej usuniety projekt wracalby przy kazdym starcie.
 */
function linkExistingLocationsToProjects(): void {
  if (readFlag('locationsMigrated') === 'true') return
  const locations = query<Record<string, unknown>>(
    "SELECT DISTINCT location FROM work_entries WHERE location <> '' AND projectId = 0"
  )
  for (const row of locations) {
    const name = String(row.location)
    const existing = query<Record<string, unknown>>('SELECT id FROM projects WHERE name = ?', [name])
    let projectId: number
    if (existing.length > 0) {
      projectId = Number(existing[0].id)
    } else {
      db.run(
        `INSERT INTO projects (name, clientRate, active, note, createdAt) VALUES (?, 0, 1, '', ?)`,
        [name, new Date().toISOString()]
      )
      projectId = lastInsertId()
    }
    db.run('UPDATE work_entries SET projectId = ? WHERE location = ? AND projectId = 0', [
      projectId,
      name
    ])
  }
  writeFlag('locationsMigrated', 'true')
}

function ensureColumn(table: string, column: string, definition: string): void {
  const info = db.exec(`PRAGMA table_info(${table})`)
  const cols = info[0]?.values.map((v) => String(v[1])) ?? []
  if (!cols.includes(column)) {
    db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
  }
}

export function persist(): void {
  const data = db.export()
  writeFileSync(dbPath, Buffer.from(data))
}

function query<T>(sql: string, params: SqlValue[] = []): T[] {
  const stmt = db.prepare(sql)
  stmt.bind(params)
  const rows: T[] = []
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as unknown as T)
  }
  stmt.free()
  return rows
}

function lastInsertId(): number {
  const res = db.exec('SELECT last_insert_rowid() AS id')
  return Number(res[0]?.values[0]?.[0] ?? 0)
}

function toBool(v: unknown): boolean {
  return Number(v) === 1
}

function mapEmployee(r: Record<string, unknown>): Employee {
  return {
    id: Number(r.id),
    firstName: String(r.firstName ?? ''),
    lastName: String(r.lastName ?? ''),
    hourlyRate: Number(r.hourlyRate ?? 0),
    lodgingRate: Number(r.lodgingRate ?? 0),
    isDriverDefault: toBool(r.isDriverDefault),
    active: toBool(r.active),
    note: String(r.note ?? ''),
    createdAt: String(r.createdAt ?? '')
  }
}

function mapProject(r: Record<string, unknown>): Project {
  return {
    id: Number(r.id),
    name: String(r.name ?? ''),
    clientRate: Number(r.clientRate ?? 0),
    active: toBool(r.active),
    note: String(r.note ?? ''),
    createdAt: String(r.createdAt ?? '')
  }
}

function mapEntry(r: Record<string, unknown>): WorkEntry {
  return {
    id: Number(r.id),
    employeeId: Number(r.employeeId),
    projectId: Number(r.projectId ?? 0),
    workDate: String(r.workDate ?? ''),
    hours: Number(r.hours ?? 0),
    hourlyRate: Number(r.hourlyRate ?? 0),
    lodging: Number(r.lodging ?? 0),
    isDriver: toBool(r.isDriver),
    advance: Number(r.advance ?? 0),
    location: String(r.location ?? ''),
    note: String(r.note ?? '')
  }
}

// ---------- Employees ----------

export function listEmployees(includeInactive = true): Employee[] {
  const sql = includeInactive
    ? 'SELECT * FROM employees ORDER BY active DESC, lastName, firstName'
    : 'SELECT * FROM employees WHERE active = 1 ORDER BY lastName, firstName'
  return query<Record<string, unknown>>(sql).map(mapEmployee)
}

export function createEmployee(input: EmployeeInput): Employee {
  db.run(
    `INSERT INTO employees (firstName, lastName, hourlyRate, lodgingRate, isDriverDefault, active, note, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.firstName,
      input.lastName,
      input.hourlyRate,
      input.lodgingRate ?? 0,
      input.isDriverDefault ? 1 : 0,
      input.active ? 1 : 0,
      input.note ?? '',
      new Date().toISOString()
    ]
  )
  const id = lastInsertId()
  persist()
  return listEmployees().find((e) => e.id === id)!
}

export function updateEmployee(id: number, input: EmployeeInput): Employee {
  db.run(
    `UPDATE employees SET firstName=?, lastName=?, hourlyRate=?, lodgingRate=?, isDriverDefault=?, active=?, note=? WHERE id=?`,
    [
      input.firstName,
      input.lastName,
      input.hourlyRate,
      input.lodgingRate ?? 0,
      input.isDriverDefault ? 1 : 0,
      input.active ? 1 : 0,
      input.note ?? '',
      id
    ]
  )
  persist()
  return listEmployees().find((e) => e.id === id)!
}

export function deleteEmployee(id: number): void {
  db.run('DELETE FROM work_entries WHERE employeeId = ?', [id])
  db.run('DELETE FROM employees WHERE id = ?', [id])
  persist()
}

// ---------- Projects ----------

export function listProjects(): Project[] {
  return query<Record<string, unknown>>(
    'SELECT * FROM projects ORDER BY active DESC, name'
  ).map(mapProject)
}

export function createProject(input: ProjectInput): Project {
  db.run(
    `INSERT INTO projects (name, clientRate, active, note, createdAt) VALUES (?, ?, ?, ?, ?)`,
    [
      input.name.trim(),
      input.clientRate,
      input.active ? 1 : 0,
      input.note ?? '',
      new Date().toISOString()
    ]
  )
  const id = lastInsertId()
  persist()
  return listProjects().find((p) => p.id === id)!
}

export function updateProject(id: number, input: ProjectInput): Project {
  db.run(`UPDATE projects SET name=?, clientRate=?, active=?, note=? WHERE id=?`, [
    input.name.trim(),
    input.clientRate,
    input.active ? 1 : 0,
    input.note ?? '',
    id
  ])
  // Nazwa projektu jest kopiowana do wpisow, zeby raporty po miejscach dalej dzialaly.
  db.run('UPDATE work_entries SET location=? WHERE projectId=?', [input.name.trim(), id])
  persist()
  return listProjects().find((p) => p.id === id)!
}

/** Usuwa projekt; wpisy zostaja, ale traca powiazanie ze stawka klienta. */
export function deleteProject(id: number): void {
  db.run('UPDATE work_entries SET projectId = 0 WHERE projectId = ?', [id])
  db.run('DELETE FROM projects WHERE id = ?', [id])
  persist()
}

// ---------- Work entries ----------

export function listEntriesByRange(from: string, to: string, employeeId?: number | null): WorkEntry[] {
  let sql = 'SELECT * FROM work_entries WHERE workDate >= ? AND workDate <= ?'
  const params: SqlValue[] = [from, to]
  if (employeeId) {
    sql += ' AND employeeId = ?'
    params.push(employeeId)
  }
  sql += ' ORDER BY workDate, id'
  return query<Record<string, unknown>>(sql, params).map(mapEntry)
}

function insertEntryRow(input: WorkEntryInput): void {
  db.run(
    `INSERT INTO work_entries (employeeId, projectId, workDate, hours, hourlyRate, lodging, isDriver, advance, location, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.employeeId,
      input.projectId ?? 0,
      input.workDate,
      input.hours,
      input.hourlyRate,
      input.lodging ?? 0,
      input.isDriver ? 1 : 0,
      input.advance,
      input.location,
      input.note ?? ''
    ]
  )
}

export function createEntry(input: WorkEntryInput): WorkEntry {
  insertEntryRow(input)
  const id = lastInsertId()
  persist()
  return query<Record<string, unknown>>('SELECT * FROM work_entries WHERE id = ?', [id]).map(mapEntry)[0]
}

export function createEntriesRange(
  input: WorkEntryInput,
  from: string,
  to: string,
  skipWeekends: boolean
): number {
  let d = parseISO(from)
  const end = parseISO(to)
  if (d > end) return 0
  let count = 0
  while (d <= end) {
    const dow = d.getDay()
    const isWeekend = dow === 0 || dow === 6
    if (!(skipWeekends && isWeekend)) {
      insertEntryRow({ ...input, workDate: format(d, 'yyyy-MM-dd') })
      count++
    }
    d = addDays(d, 1)
  }
  persist()
  return count
}

export function updateEntry(id: number, input: WorkEntryInput): WorkEntry {
  db.run(
    `UPDATE work_entries SET employeeId=?, projectId=?, workDate=?, hours=?, hourlyRate=?, lodging=?, isDriver=?, advance=?, location=?, note=? WHERE id=?`,
    [
      input.employeeId,
      input.projectId ?? 0,
      input.workDate,
      input.hours,
      input.hourlyRate,
      input.lodging ?? 0,
      input.isDriver ? 1 : 0,
      input.advance,
      input.location,
      input.note ?? '',
      id
    ]
  )
  persist()
  return query<Record<string, unknown>>('SELECT * FROM work_entries WHERE id = ?', [id]).map(mapEntry)[0]
}

export function deleteEntry(id: number): void {
  db.run('DELETE FROM work_entries WHERE id = ?', [id])
  persist()
}

export function listLocations(): string[] {
  const rows = query<Record<string, unknown>>(
    "SELECT DISTINCT location FROM work_entries WHERE location <> '' ORDER BY location"
  )
  return rows.map((r) => String(r.location))
}

// ---------- Settings ----------

export function getSettings(): Settings {
  const rows = query<Record<string, unknown>>('SELECT key, value FROM settings')
  const map = new Map(rows.map((r) => [String(r.key), String(r.value)]))
  return {
    driverBonusEnabled: map.get('driverBonusEnabled') === 'true',
    defaultDriverBonus: Number(map.get('defaultDriverBonus') ?? '0')
  }
}

export function saveSettings(settings: Settings): Settings {
  const entries: [string, string][] = [
    ['driverBonusEnabled', String(settings.driverBonusEnabled)],
    ['defaultDriverBonus', String(settings.defaultDriverBonus)]
  ]
  for (const [k, v] of entries) {
    db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=?', [k, v, v])
  }
  persist()
  return getSettings()
}
