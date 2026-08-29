import { useEffect, useState } from 'react'
import { Modal } from './Modal'
import { useApp } from '../store'
import { computeGross } from '@shared/calc'
import { eur } from '../lib/format'
import { countDaysInRange } from '../lib/dates'
import type { Employee, WorkEntry, WorkEntryInput } from '@shared/types'

interface Props {
  open: boolean
  editing: WorkEntry | null
  presetDate?: string
  presetEmployeeId?: number | null
  onClose: () => void
  onSaved: () => void
}

function defaultsFor(emp: Employee | undefined, date: string): WorkEntryInput {
  return {
    employeeId: emp?.id ?? 0,
    projectId: 0,
    workDate: date,
    hours: 8,
    hourlyRate: emp?.hourlyRate ?? 0,
    lodging: 0,
    isDriver: emp?.isDriverDefault ?? false,
    advance: 0,
    location: '',
    note: ''
  }
}

const NEW_PROJECT = -1

export function EntryModal({
  open,
  editing,
  presetDate,
  presetEmployeeId,
  onClose,
  onSaved
}: Props): JSX.Element {
  const { employees, projects, reloadProjects, reloadLocations, toast } = useApp()
  const [form, setForm] = useState<WorkEntryInput>(defaultsFor(undefined, presetDate ?? ''))
  const [rangeMode, setRangeMode] = useState(false)
  const [dateTo, setDateTo] = useState('')
  const [skipWeekends, setSkipWeekends] = useState(false)
  const [projectChoice, setProjectChoice] = useState(0)
  const [newProjectName, setNewProjectName] = useState('')
  const [newProjectRate, setNewProjectRate] = useState(0)
  const [lodgingOn, setLodgingOn] = useState(false)

  useEffect(() => {
    if (!open) return
    setRangeMode(false)
    setSkipWeekends(false)
    setNewProjectName('')
    setNewProjectRate(0)
    if (editing) {
      const { id: _id, ...rest } = editing
      void _id
      setForm(rest)
      setProjectChoice(rest.projectId)
      setLodgingOn(rest.lodging > 0)
      setDateTo(rest.workDate)
    } else {
      const emp =
        employees.find((e) => e.id === presetEmployeeId) ??
        employees.find((e) => e.active) ??
        employees[0]
      const d = presetDate ?? new Date().toISOString().slice(0, 10)
      setForm(defaultsFor(emp, d))
      setProjectChoice(0)
      setLodgingOn(false)
      setDateTo(d)
    }
  }, [open, editing, presetDate, presetEmployeeId, employees])

  function applyEmployeeDefaults(id: number): void {
    const emp = employees.find((e) => e.id === id)
    setForm((f) => ({
      ...f,
      employeeId: id,
      hourlyRate: emp?.hourlyRate ?? f.hourlyRate,
      isDriver: emp?.isDriverDefault ?? f.isDriver,
      // nocleg przeliczamy na domyslna stawke nowego pracownika, jesli byl wlaczony
      lodging: lodgingOn ? emp?.lodgingRate || f.lodging : 0
    }))
  }

  function selectProject(value: number): void {
    setProjectChoice(value)
    if (value === NEW_PROJECT) {
      setForm((f) => ({ ...f, projectId: 0, location: '' }))
      return
    }
    const project = projects.find((p) => p.id === value)
    setForm((f) => ({ ...f, projectId: value, location: project?.name ?? '' }))
  }

  function toggleLodging(on: boolean): void {
    const emp = employees.find((e) => e.id === form.employeeId)
    setLodgingOn(on)
    setForm((f) => ({ ...f, lodging: on ? f.lodging || emp?.lodgingRate || 0 : 0 }))
  }

  /** Zwraca id projektu do zapisu; tworzy nowy projekt, jesli uzytkownik wpisal nazwe. */
  async function resolveProjectId(): Promise<{ id: number; name: string } | null> {
    if (projectChoice !== NEW_PROJECT) {
      const project = projects.find((p) => p.id === form.projectId)
      // bez projektu zachowujemy dotychczasowy opis miejsca ze starszych wpisow
      return { id: form.projectId, name: project?.name ?? form.location }
    }
    const name = newProjectName.trim()
    if (!name) {
      toast('Podaj nazwę nowego projektu', 'error')
      return null
    }
    const existing = projects.find((p) => p.name.toLowerCase() === name.toLowerCase())
    if (existing) return { id: existing.id, name: existing.name }
    const created = await window.api.projects.create({
      name,
      clientRate: newProjectRate,
      active: true,
      note: ''
    })
    await reloadProjects()
    return { id: created.id, name: created.name }
  }

  async function save(): Promise<void> {
    if (!form.employeeId) {
      toast('Wybierz pracownika', 'error')
      return
    }
    if (!form.workDate) {
      toast('Podaj datę', 'error')
      return
    }
    if (lodgingOn && form.lodging <= 0) {
      toast('Podaj stawkę noclegową albo wybierz „Bez noclegu”', 'error')
      return
    }
    if (form.hours <= 0 && form.lodging <= 0) {
      toast('Podaj liczbę godzin', 'error')
      return
    }
    try {
      const project = await resolveProjectId()
      if (!project) return
      const payload = { ...form, projectId: project.id, location: project.name }

      if (editing) {
        await window.api.entries.update(editing.id, payload)
        toast('Zapisano zmiany')
      } else if (rangeMode) {
        if (!dateTo || dateTo < form.workDate) {
          toast('Data „do” musi być taka sama lub późniejsza niż „od”', 'error')
          return
        }
        const count = await window.api.entries.createRange(
          payload,
          form.workDate,
          dateTo,
          skipWeekends
        )
        if (count === 0) {
          toast('Brak dni do dodania w tym zakresie', 'error')
          return
        }
        toast(`Dodano ${count} ${count === 1 ? 'dzień' : 'dni'} pracy`)
      } else {
        await window.api.entries.create(payload)
        toast('Dodano wpis')
      }
      await reloadLocations()
      onSaved()
    } catch (err) {
      toast('Błąd zapisu: ' + String(err), 'error')
    }
  }

  const daysCount = rangeMode ? countDaysInRange(form.workDate, dateTo, skipWeekends) : 1
  const multiplier = daysCount > 0 ? daysCount : 1
  const previewGross = computeGross(form) * multiplier
  const previewLodging = (form.lodging || 0) * multiplier
  const previewAdvance = (form.advance || 0) * multiplier
  // Hotel oplaca zleceniodawca, wiec nocleg i zaliczka pomniejszaja wyplate
  const previewToPay = previewGross - previewAdvance - previewLodging
  const clientRate =
    projectChoice === NEW_PROJECT
      ? newProjectRate
      : (projects.find((p) => p.id === form.projectId)?.clientRate ?? 0)
  const previewClient = (form.hours || 0) * clientRate * multiplier

  return (
    <Modal
      open={open}
      title={editing ? 'Edytuj pracę' : 'Dodaj pracę'}
      onClose={onClose}
      width="max-w-xl"
      footer={
        <>
          <button className="btn-secondary !text-base !px-5 !py-2.5" onClick={onClose}>
            Anuluj
          </button>
          <button className="btn-primary !text-base !px-5 !py-2.5" onClick={save}>
            Zapisz
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="label">Pracownik</label>
          <select
            className="input !text-base !py-2.5"
            value={form.employeeId}
            onChange={(e) => applyEmployeeDefaults(Number(e.target.value))}
          >
            <option value={0}>— wybierz —</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.firstName} {emp.lastName}
                {!emp.active ? ' (nieaktywny)' : ''}
              </option>
            ))}
          </select>
        </div>

        {!editing && (
          <div>
            <label className="label">Okres</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRangeMode(false)}
                className={
                  'flex-1 rounded-md border px-4 py-2.5 text-base font-medium ' +
                  (!rangeMode
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50')
                }
              >
                Jeden dzień
              </button>
              <button
                type="button"
                onClick={() => {
                  setRangeMode(true)
                  setForm((f) => ({ ...f, advance: 0 }))
                }}
                className={
                  'flex-1 rounded-md border px-4 py-2.5 text-base font-medium ' +
                  (rangeMode
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50')
                }
              >
                Zakres dni
              </button>
            </div>
          </div>
        )}

        {rangeMode && !editing ? (
          <>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Od dnia</label>
                <input
                  className="input !text-base !py-2.5"
                  type="date"
                  value={form.workDate}
                  onChange={(e) => setForm({ ...form, workDate: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Do dnia</label>
                <input
                  className="input !text-base !py-2.5"
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                />
              </div>
            </div>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={skipWeekends}
                onChange={(e) => setSkipWeekends(e.target.checked)}
              />
              <span className="text-sm text-slate-700">
                Pomiń soboty i niedziele
              </span>
            </label>
          </>
        ) : (
          <div>
            <label className="label">Data</label>
            <input
              className="input !text-base !py-2.5"
              type="date"
              value={form.workDate}
              onChange={(e) => setForm({ ...form, workDate: e.target.value })}
            />
          </div>
        )}

        <div>
          <label className="label">{rangeMode ? 'Ile godzin dziennie' : 'Ile godzin'}</label>
          <input
            className="input !text-base !py-2.5"
            type="number"
            min={0}
            step={0.5}
            placeholder="0"
            value={form.hours || ''}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setForm({ ...form, hours: Number(e.target.value) })}
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label">Stawka za godzinę (€)</label>
            <input
              className="input !text-base !py-2.5"
              type="number"
              min={0}
              step={0.5}
              placeholder="0"
              value={form.hourlyRate || ''}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setForm({ ...form, hourlyRate: Number(e.target.value) })}
            />
          </div>
          {!rangeMode && (
            <div>
              <label className="label">Zaliczka (€)</label>
              <input
                className="input !text-base !py-2.5"
                type="number"
                min={0}
                step={1}
                placeholder="0"
                value={form.advance || ''}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setForm({ ...form, advance: Number(e.target.value) })}
              />
            </div>
          )}
        </div>

        <div>
          <label className="label">Czy był kierowcą?</label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setForm({ ...form, isDriver: false })}
              className={
                'flex-1 rounded-md border px-4 py-2.5 text-base font-medium ' +
                (!form.isDriver
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50')
              }
            >
              Nie
            </button>
            <button
              type="button"
              onClick={() => setForm({ ...form, isDriver: true })}
              className={
                'flex-1 rounded-md border px-4 py-2.5 text-base font-medium ' +
                (form.isDriver
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50')
              }
            >
              Tak, kierowca
            </button>
          </div>
        </div>

        <div>
          <label className="label">Nocleg {rangeMode ? '(za każdy dzień)' : ''}</label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => toggleLodging(false)}
              className={
                'flex-1 rounded-md border px-4 py-2.5 text-base font-medium ' +
                (!lodgingOn
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50')
              }
            >
              Bez noclegu
            </button>
            <button
              type="button"
              onClick={() => toggleLodging(true)}
              className={
                'flex-1 rounded-md border px-4 py-2.5 text-base font-medium ' +
                (lodgingOn
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50')
              }
            >
              Tak, nocleg
            </button>
          </div>
          {lodgingOn && (
            <div className="mt-2">
              <label className="label">Stawka noclegowa za dzień (€)</label>
              <input
                className="input !text-base !py-2.5"
                type="number"
                min={0}
                step={1}
                placeholder="0"
                value={form.lodging || ''}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setForm({ ...form, lodging: Number(e.target.value) })}
              />
              <p className="mt-1 text-xs text-slate-400">
                Hotel opłacasz Ty, a ta kwota zostanie potrącona z wypłaty pracownika.
              </p>
            </div>
          )}
        </div>

        <div>
          <label className="label">Projekt / miejsce pracy</label>
          <select
            className="input !text-base !py-2.5"
            value={projectChoice}
            onChange={(e) => selectProject(Number(e.target.value))}
          >
            <option value={0}>— brak projektu —</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.clientRate > 0 ? ` (klient ${p.clientRate} €/h)` : ''}
                {!p.active ? ' (zakończony)' : ''}
              </option>
            ))}
            <option value={NEW_PROJECT}>+ nowy projekt…</option>
          </select>
          {projectChoice === NEW_PROJECT && (
            <div className="mt-2 grid grid-cols-2 gap-4">
              <div>
                <label className="label">Nazwa projektu</label>
                <input
                  className="input !text-base !py-2.5"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="np. Berlin"
                />
              </div>
              <div>
                <label className="label">Stawka klienta (€/h)</label>
                <input
                  className="input !text-base !py-2.5"
                  type="number"
                  min={0}
                  step={0.5}
                  placeholder="0"
                  value={newProjectRate || ''}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setNewProjectRate(Number(e.target.value))}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-5 space-y-2 rounded-lg bg-brand-50 px-4 py-3">
        <div className="flex items-center justify-between">
          <span className="text-base text-slate-600">
            {rangeMode
              ? `Koszt pracownika za ${daysCount} ${daysCount === 1 ? 'dzień' : 'dni'}:`
              : 'Koszt pracownika za ten dzień:'}
          </span>
          <span className="text-2xl font-bold text-brand-700">{eur(previewGross)}</span>
        </div>
        {(previewLodging > 0 || previewAdvance > 0) && (
          <>
            {previewAdvance > 0 && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500">Zaliczka (potrącona):</span>
                <span className="font-semibold text-amber-600">− {eur(previewAdvance)}</span>
              </div>
            )}
            {previewLodging > 0 && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500">Nocleg (potrącony):</span>
                <span className="font-semibold text-sky-700">− {eur(previewLodging)}</span>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-brand-100 pt-2 text-sm">
              <span className="font-medium text-slate-600">Pracownik dostanie na rękę:</span>
              <span className="text-lg font-bold text-brand-700">{eur(previewToPay)}</span>
            </div>
          </>
        )}
        {clientRate > 0 && (
          <div className="flex items-center justify-between border-t border-brand-100 pt-2 text-sm">
            <span className="text-slate-500">Do zafakturowania klientowi ({clientRate} €/h):</span>
            <span className="font-semibold text-emerald-700">{eur(previewClient)}</span>
          </div>
        )}
      </div>
    </Modal>
  )
}
