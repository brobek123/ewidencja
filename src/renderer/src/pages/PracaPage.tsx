import { useCallback, useEffect, useMemo, useState } from 'react'
import { useApp } from '../store'
import { EntryModal } from '../components/EntryModal'
import { Confirm } from '../components/Modal'
import { eur, hours as fmtHours, datePL, plural } from '../lib/format'
import { MONTHS_PL, daysInMonth, shiftMonth } from '../lib/dates'
import type { WorkEntry, WorkEntryComputed } from '@shared/types'

export function PracaPage(): JSX.Element {
  const { employees, toast } = useApp()
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month0, setMonth0] = useState(now.getMonth())
  const [employeeId, setEmployeeId] = useState<number | 'all'>('all')
  const [sortBy, setSortBy] = useState<'date' | 'name'>('date')
  const [rows, setRows] = useState<WorkEntryComputed[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<WorkEntry | null>(null)
  const [toDelete, setToDelete] = useState<WorkEntry | null>(null)

  const days = daysInMonth(year, month0)
  const from = days[0]
  const to = days[days.length - 1]

  const load = useCallback(async () => {
    const data = await window.api.report.entries({
      from,
      to,
      employeeId: employeeId === 'all' ? null : employeeId
    })
    setRows(data)
  }, [from, to, employeeId])

  useEffect(() => {
    void load()
  }, [load])

  const sortedRows = useMemo(() => {
    const copy = [...rows]
    if (sortBy === 'name') {
      copy.sort(
        (a, b) =>
          a.employeeName.localeCompare(b.employeeName, 'pl', { sensitivity: 'base' }) ||
          b.workDate.localeCompare(a.workDate) ||
          b.id - a.id
      )
    } else {
      copy.sort((a, b) => b.workDate.localeCompare(a.workDate) || b.id - a.id)
    }
    return copy
  }, [rows, sortBy])

  const total = useMemo(() => {
    const gross = rows.reduce((s, r) => s + r.gross, 0)
    const hrs = rows.reduce((s, r) => s + r.hours, 0)
    const lodging = rows.reduce((s, r) => s + r.lodging, 0)
    const advance = rows.reduce((s, r) => s + r.advance, 0)
    return { gross, hrs, lodging, advance }
  }, [rows])

  function move(delta: number): void {
    const s = shiftMonth(year, month0, delta)
    setYear(s.year)
    setMonth0(s.month0)
  }

  function openNew(): void {
    if (employees.length === 0) {
      toast('Najpierw dodaj pracownika w zakładce „Pracownicy”', 'error')
      return
    }
    setEditing(null)
    setModalOpen(true)
  }

  async function confirmDelete(): Promise<void> {
    if (!toDelete) return
    await window.api.entries.remove(toDelete.id)
    setToDelete(null)
    await load()
    toast('Usunięto wpis')
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold text-slate-800">Praca</h1>
        <button className="btn-primary !text-lg !px-6 !py-3" onClick={openNew}>
          + Dodaj pracę
        </button>
      </div>

      <div className="card mb-4 flex flex-wrap items-center gap-3 p-4">
        <button className="btn-secondary !text-lg !px-4" onClick={() => move(-1)}>
          ‹
        </button>
        <div className="min-w-[180px] text-center text-xl font-semibold">
          {MONTHS_PL[month0]} {year}
        </div>
        <button className="btn-secondary !text-lg !px-4" onClick={() => move(1)}>
          ›
        </button>
        <select
          className="input ml-2 min-w-[220px] !text-base !py-2.5"
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value === 'all' ? 'all' : Number(e.target.value))}
        >
          <option value="all">Wszyscy pracownicy</option>
          {employees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.firstName} {emp.lastName}
            </option>
          ))}
        </select>

        <div className="ml-auto flex items-center gap-2">
          <span className="text-sm font-medium text-slate-500">Sortuj:</span>
          <div className="flex overflow-hidden rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setSortBy('date')}
              className={
                'px-4 py-2 text-base font-medium transition-all ' +
                (sortBy === 'date'
                  ? 'bg-brand-600 text-white'
                  : 'bg-white text-slate-600 hover:bg-slate-50')
              }
            >
              Datami
            </button>
            <button
              type="button"
              onClick={() => setSortBy('name')}
              className={
                'px-4 py-2 text-base font-medium transition-all ' +
                (sortBy === 'name'
                  ? 'bg-brand-600 text-white'
                  : 'bg-white text-slate-600 hover:bg-slate-50')
              }
            >
              Alfabetycznie
            </button>
          </div>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px]">
            <thead>
              <tr className="bg-brand-700">
                <th className="th !text-sm">Data</th>
                <th className="th !text-sm">Pracownik</th>
                <th className="th !text-sm text-right">Godziny</th>
                <th className="th !text-sm text-right">Stawka</th>
                <th className="th !text-sm text-right">Kwota</th>
                <th className="th !text-sm text-right">Zaliczka −</th>
                <th className="th !text-sm text-right">Nocleg −</th>
                <th className="th !text-sm">Kierowca</th>
                <th className="th !text-sm">Projekt / miejsce</th>
                <th className="th !text-sm text-right">Akcje</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td className="td !text-base text-slate-400" colSpan={10}>
                    Brak wpisów w tym miesiącu. Kliknij „+ Dodaj pracę”.
                  </td>
                </tr>
              )}
              {sortedRows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="td !text-base whitespace-nowrap font-medium">{datePL(r.workDate)}</td>
                  <td className="td !text-base">{r.employeeName}</td>
                  <td className="td !text-base text-right">{fmtHours(r.hours)}</td>
                  <td className="td !text-base text-right">{eur(r.hourlyRate)}</td>
                  <td className="td !text-base text-right font-semibold text-brand-700">
                    {eur(r.gross)}
                  </td>
                  <td className="td !text-base text-right text-amber-600">
                    {r.advance > 0 ? eur(r.advance) : '—'}
                  </td>
                  <td className="td !text-base text-right text-sky-700">
                    {r.lodging > 0 ? eur(r.lodging) : '—'}
                  </td>
                  <td className="td !text-base">{r.isDriver ? 'Tak' : 'Nie'}</td>
                  <td className="td !text-base">{r.projectName || r.location}</td>
                  <td className="td whitespace-nowrap text-right">
                    <button
                      className="btn-ghost !py-1 !text-base"
                      onClick={() => {
                        setEditing(r)
                        setModalOpen(true)
                      }}
                    >
                      Edytuj
                    </button>
                    <button
                      className="btn-ghost !py-1 !text-base text-red-600"
                      onClick={() => setToDelete(r)}
                    >
                      Usuń
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="bg-slate-100 font-semibold">
                  <td className="td !text-base" colSpan={2}>
                    Razem ({plural(rows.length, 'wpis', 'wpisy', 'wpisów')})
                  </td>
                  <td className="td !text-base text-right">{fmtHours(total.hrs)}</td>
                  <td className="td"></td>
                  <td className="td !text-base text-right text-brand-700">{eur(total.gross)}</td>
                  <td className="td !text-base text-right text-amber-600">
                    {total.advance > 0 ? eur(total.advance) : '—'}
                  </td>
                  <td className="td !text-base text-right text-sky-700">
                    {total.lodging > 0 ? eur(total.lodging) : '—'}
                  </td>
                  <td className="td" colSpan={3}></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      <EntryModal
        open={modalOpen}
        editing={editing}
        presetEmployeeId={employeeId === 'all' ? null : employeeId}
        onClose={() => setModalOpen(false)}
        onSaved={async () => {
          setModalOpen(false)
          await load()
        }}
      />

      <Confirm
        open={!!toDelete}
        title="Usunąć wpis?"
        message="Czy na pewno usunąć ten wpis pracy?"
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  )
}
