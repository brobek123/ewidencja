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
    workDate: date,
    hours: 8,
    hourlyRate: emp?.hourlyRate ?? 0,
    isDriver: emp?.isDriverDefault ?? false,
    advance: 0,
    location: '',
    note: ''
  }
}

export function EntryModal({
  open,
  editing,
  presetDate,
  presetEmployeeId,
  onClose,
  onSaved
}: Props): JSX.Element {
  const { employees, locations, reloadLocations, toast } = useApp()
  const [form, setForm] = useState<WorkEntryInput>(defaultsFor(undefined, presetDate ?? ''))
  const [rangeMode, setRangeMode] = useState(false)
  const [dateTo, setDateTo] = useState('')
  const [skipWeekends, setSkipWeekends] = useState(false)

  useEffect(() => {
    if (!open) return
    setRangeMode(false)
    setSkipWeekends(false)
    if (editing) {
      const { id: _id, ...rest } = editing
      void _id
      setForm(rest)
      setDateTo(rest.workDate)
    } else {
      const emp =
        employees.find((e) => e.id === presetEmployeeId) ??
        employees.find((e) => e.active) ??
        employees[0]
      const d = presetDate ?? new Date().toISOString().slice(0, 10)
      setForm(defaultsFor(emp, d))
      setDateTo(d)
    }
  }, [open, editing, presetDate, presetEmployeeId, employees])

  function applyEmployeeDefaults(id: number): void {
    const emp = employees.find((e) => e.id === id)
    setForm((f) => ({
      ...f,
      employeeId: id,
      hourlyRate: emp?.hourlyRate ?? f.hourlyRate,
      isDriver: emp?.isDriverDefault ?? f.isDriver
    }))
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
    try {
      if (editing) {
        await window.api.entries.update(editing.id, form)
        toast('Zapisano zmiany')
      } else if (rangeMode) {
        if (!dateTo || dateTo < form.workDate) {
          toast('Data „do” musi być taka sama lub późniejsza niż „od”', 'error')
          return
        }
        const count = await window.api.entries.createRange(form, form.workDate, dateTo, skipWeekends)
        if (count === 0) {
          toast('Brak dni do dodania w tym zakresie', 'error')
          return
        }
        toast(`Dodano ${count} ${count === 1 ? 'dzień' : 'dni'} pracy`)
      } else {
        await window.api.entries.create(form)
        toast('Dodano wpis')
      }
      await reloadLocations()
      onSaved()
    } catch (err) {
      toast('Błąd zapisu: ' + String(err), 'error')
    }
  }

  const daysCount = rangeMode ? countDaysInRange(form.workDate, dateTo, skipWeekends) : 1
  const previewGross = computeGross(form) * (daysCount > 0 ? daysCount : 1)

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
          <label className="label">Gdzie pracował (miejsce)</label>
          <input
            className="input !text-base !py-2.5"
            list="loc-list"
            value={form.location}
            onChange={(e) => setForm({ ...form, location: e.target.value })}
            placeholder="np. budowa ul. Kwiatowa"
          />
          <datalist id="loc-list">
            {locations.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </div>
      </div>

      <div className="mt-5 flex items-center justify-between rounded-lg bg-brand-50 px-4 py-3">
        <span className="text-base text-slate-600">
          {rangeMode
            ? `Kwota za ${daysCount} ${daysCount === 1 ? 'dzień' : 'dni'}:`
            : 'Kwota za ten dzień:'}
        </span>
        <span className="text-2xl font-bold text-brand-700">{eur(previewGross)}</span>
      </div>
    </Modal>
  )
}
