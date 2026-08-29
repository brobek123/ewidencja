import { useState } from 'react'
import { useApp } from '../store'
import { Modal, Confirm } from '../components/Modal'
import { eur } from '../lib/format'
import type { Employee, EmployeeInput } from '@shared/types'

const emptyForm: EmployeeInput = {
  firstName: '',
  lastName: '',
  hourlyRate: 0,
  lodgingRate: 0,
  isDriverDefault: false,
  active: true,
  note: ''
}

export function EmployeesPage(): JSX.Element {
  const { employees, reloadEmployees, toast } = useApp()
  const [open, setOpen] = useState(false)
  const [editId, setEditId] = useState<number | null>(null)
  const [form, setForm] = useState<EmployeeInput>(emptyForm)
  const [toDelete, setToDelete] = useState<Employee | null>(null)

  function openNew(): void {
    setEditId(null)
    setForm(emptyForm)
    setOpen(true)
  }

  function openEdit(e: Employee): void {
    setEditId(e.id)
    setForm({
      firstName: e.firstName,
      lastName: e.lastName,
      hourlyRate: e.hourlyRate,
      lodgingRate: e.lodgingRate,
      isDriverDefault: e.isDriverDefault,
      active: e.active,
      note: e.note
    })
    setOpen(true)
  }

  async function save(): Promise<void> {
    if (!form.firstName.trim() && !form.lastName.trim()) {
      toast('Podaj imię lub nazwisko', 'error')
      return
    }
    try {
      if (editId) {
        await window.api.employees.update(editId, form)
        toast('Zapisano zmiany')
      } else {
        await window.api.employees.create(form)
        toast('Dodano pracownika')
      }
      await reloadEmployees()
      setOpen(false)
    } catch (err) {
      toast('Błąd zapisu: ' + String(err), 'error')
    }
  }

  async function confirmDelete(): Promise<void> {
    if (!toDelete) return
    await window.api.employees.remove(toDelete.id)
    await reloadEmployees()
    toast('Usunięto pracownika wraz z jego wpisami')
    setToDelete(null)
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-3xl font-bold text-slate-800">Pracownicy</h1>
        <button className="btn-primary !text-base !px-5 !py-3" onClick={openNew}>
          + Dodaj pracownika
        </button>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="bg-brand-700">
              <th className="th !text-sm">Pracownik</th>
              <th className="th !text-sm">Stawka</th>
              <th className="th !text-sm">Nocleg</th>
              <th className="th !text-sm">Kierowca</th>
              <th className="th !text-sm text-right">Akcje</th>
            </tr>
          </thead>
          <tbody>
            {employees.length === 0 && (
              <tr>
                <td className="td text-slate-400" colSpan={5}>
                  Brak pracowników. Kliknij „Dodaj pracownika”.
                </td>
              </tr>
            )}
            {employees.map((e) => (
              <tr key={e.id} className="hover:bg-slate-50">
                <td className="td !text-base font-medium">
                  {e.firstName} {e.lastName}
                  {!e.active && <span className="ml-2 text-xs text-slate-400">(nieaktywny)</span>}
                </td>
                <td className="td !text-base">{eur(e.hourlyRate)}/h</td>
                <td className="td !text-base">
                  {e.lodgingRate > 0 ? `${eur(e.lodgingRate)}/dzień` : '—'}
                </td>
                <td className="td !text-base">{e.isDriverDefault ? 'Tak' : 'Nie'}</td>
                <td className="td text-right">
                  <button className="btn-ghost !py-1 !text-base" onClick={() => openEdit(e)}>
                    Edytuj
                  </button>
                  <button
                    className="btn-ghost !py-1 !text-base text-red-600"
                    onClick={() => setToDelete(e)}
                  >
                    Usuń
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        open={open}
        title={editId ? 'Edytuj pracownika' : 'Nowy pracownik'}
        onClose={() => setOpen(false)}
        footer={
          <>
            <button className="btn-secondary !text-base !px-5 !py-2.5" onClick={() => setOpen(false)}>
              Anuluj
            </button>
            <button className="btn-primary !text-base !px-5 !py-2.5" onClick={save}>
              Zapisz
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Imię</label>
              <input
                className="input !text-base !py-2.5"
                value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })}
              />
            </div>
            <div>
              <label className="label">Nazwisko</label>
              <input
                className="input !text-base !py-2.5"
                value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Stawka godzinowa (€/h)</label>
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
            <div>
              <label className="label">Stawka noclegowa (€/dzień)</label>
              <input
                className="input !text-base !py-2.5"
                type="number"
                min={0}
                step={1}
                placeholder="0"
                value={form.lodgingRate || ''}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setForm({ ...form, lodgingRate: Number(e.target.value) })}
              />
              <p className="mt-1 text-xs text-slate-400">
                Kwota potrącana z wypłaty za każdy dzień z noclegiem.
              </p>
            </div>
          </div>
          <div>
            <label className="label">Czy zwykle jest kierowcą?</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setForm({ ...form, isDriverDefault: false })}
                className={
                  'flex-1 rounded-md border px-4 py-2.5 text-base font-medium ' +
                  (!form.isDriverDefault
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50')
                }
              >
                Nie
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, isDriverDefault: true })}
                className={
                  'flex-1 rounded-md border px-4 py-2.5 text-base font-medium ' +
                  (form.isDriverDefault
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50')
                }
              >
                Tak
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              To tylko domyślne ustawienie. Przy każdym wpisie możesz zaznaczyć inaczej.
            </p>
          </div>
          {editId && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={form.active}
                onChange={(e) => setForm({ ...form, active: e.target.checked })}
              />
              <span className="text-sm text-slate-700">
                Aktywny (odznacz, jeśli pracownik już nie pracuje)
              </span>
            </label>
          )}
        </div>
      </Modal>

      <Confirm
        open={!!toDelete}
        title="Usunąć pracownika?"
        message={`Czy na pewno usunąć ${toDelete?.firstName} ${toDelete?.lastName}? Usunięte zostaną także wszystkie jego wpisy. Tej operacji nie można cofnąć.`}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  )
}
