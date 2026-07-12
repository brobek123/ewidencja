import { useCallback, useEffect, useMemo, useState } from 'react'
import { useApp } from '../store'
import { eur, hours as fmtHours, datePL } from '../lib/format'
import { dayRange, weekRange, monthRange } from '../lib/dates'
import { parseISO } from 'date-fns'
import type { ReportResult } from '@shared/types'

type Granularity = 'day' | 'week' | 'month' | 'custom'

const SELECTED_KEY = 'koszty.selectedEmployees'

function readSavedSelection(): number[] | null {
  try {
    const raw = localStorage.getItem(SELECTED_KEY)
    if (!raw) return null
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.map(Number) : null
  } catch {
    return null
  }
}

function writeSavedSelection(ids: number[]): void {
  try {
    localStorage.setItem(SELECTED_KEY, JSON.stringify(ids))
  } catch {
    // ignore
  }
}

export function KosztyPage(): JSX.Element {
  const { employees, toast } = useApp()
  const now = new Date()
  const [granularity, setGranularity] = useState<Granularity>('month')
  const [refDate, setRefDate] = useState(now.toISOString().slice(0, 10))
  const [customFrom, setCustomFrom] = useState(monthRange(now.getFullYear(), now.getMonth()).from)
  const [customTo, setCustomTo] = useState(monthRange(now.getFullYear(), now.getMonth()).to)
  const [selected, setSelected] = useState<Set<number>>(() => new Set(readSavedSelection() ?? []))
  const [report, setReport] = useState<ReportResult | null>(null)

  useEffect(() => {
    if (employees.length === 0) return
    const ids = new Set(employees.map((e) => e.id))
    const saved = readSavedSelection()
    const next = saved === null ? [...ids] : saved.filter((id) => ids.has(id))
    setSelected(new Set(next))
  }, [employees])

  function updateSelected(next: Set<number>): void {
    setSelected(next)
    writeSavedSelection([...next])
  }

  const range = useMemo(() => {
    if (granularity === 'custom') return { from: customFrom, to: customTo }
    const d = parseISO(refDate)
    if (granularity === 'day') return dayRange(d)
    if (granularity === 'week') return weekRange(d)
    return monthRange(d.getFullYear(), d.getMonth())
  }, [granularity, refDate, customFrom, customTo])

  const load = useCallback(async () => {
    const r = await window.api.report.build({ from: range.from, to: range.to })
    setReport(r)
  }, [range])

  useEffect(() => {
    void load()
  }, [load])

  function toggle(id: number): void {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    updateSelected(next)
  }

  const selectedRows = useMemo(
    () => (report ? report.byEmployee.filter((e) => selected.has(e.employeeId)) : []),
    [report, selected]
  )

  const totals = useMemo(() => {
    return selectedRows.reduce(
      (acc, e) => {
        acc.gross += e.gross
        acc.hours += e.hours
        acc.advance += e.advance
        acc.toPay += e.toPay
        return acc
      },
      { gross: 0, hours: 0, advance: 0, toPay: 0 }
    )
  }, [selectedRows])

  async function doExport(kind: 'xlsx' | 'pdf'): Promise<void> {
    if (selected.size === 0) {
      toast('Zaznacz przynajmniej jednego pracownika', 'error')
      return
    }
    try {
      const q = { from: range.from, to: range.to, employeeIds: [...selected] }
      const res = kind === 'xlsx' ? await window.api.exportXlsx(q) : await window.api.exportPdf(q)
      if (res.ok) toast(`Zapisano plik: ${res.path}`)
      else if (!res.canceled) toast('Nie udało się zapisać pliku', 'error')
    } catch (err) {
      toast('Błąd eksportu: ' + String(err), 'error')
    }
  }

  const allSelected = employees.length > 0 && selected.size === employees.length

  return (
    <div>
      <h1 className="mb-6 text-3xl font-bold text-slate-800">Ile wydałem</h1>

      <div className="card mb-5 p-5">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          {(
            [
              ['day', 'Dzień'],
              ['week', 'Tydzień'],
              ['month', 'Miesiąc'],
              ['custom', 'Zakres dat']
            ] as [Granularity, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setGranularity(id)}
              className={
                'rounded-lg px-6 py-3 text-lg font-semibold transition-colors ' +
                (granularity === id
                  ? 'bg-brand-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200')
              }
            >
              {label}
            </button>
          ))}
          {granularity === 'custom' ? (
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <span className="text-sm text-slate-500">Od:</span>
              <input
                className="input !w-auto !text-base !py-2.5"
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
              />
              <span className="text-sm text-slate-500">Do:</span>
              <input
                className="input !w-auto !text-base !py-2.5"
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
              />
            </div>
          ) : (
            <div className="ml-auto flex items-center gap-2">
              <span className="text-sm text-slate-500">dla daty:</span>
              <input
                className="input !w-auto !text-base !py-2.5"
                type="date"
                value={refDate}
                onChange={(e) => setRefDate(e.target.value)}
              />
            </div>
          )}
        </div>
        {granularity === 'custom' && range.from > range.to ? (
          <div className="text-sm font-medium text-red-600">
            Data „Od” jest późniejsza niż „Do” – popraw zakres.
          </div>
        ) : (
          <div className="text-sm text-slate-500">
            Okres: <span className="font-medium text-slate-700">{datePL(range.from)}</span> –{' '}
            <span className="font-medium text-slate-700">{datePL(range.to)}</span>
          </div>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-700">Wybierz pracowników</h2>
            <button
              className="text-sm text-brand-600 hover:underline"
              onClick={() =>
                updateSelected(allSelected ? new Set() : new Set(employees.map((e) => e.id)))
              }
            >
              {allSelected ? 'Odznacz wszystkich' : 'Zaznacz wszystkich'}
            </button>
          </div>
          <div className="space-y-1">
            {employees.length === 0 && (
              <div className="text-sm text-slate-400">Brak pracowników.</div>
            )}
            {employees.map((e) => (
              <label
                key={e.id}
                className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={selected.has(e.id)}
                  onChange={() => toggle(e.id)}
                />
                <span className="text-base text-slate-700">
                  {e.firstName} {e.lastName}
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="mb-5 rounded-2xl bg-brand-600 p-6 text-white shadow">
            <div className="text-sm uppercase tracking-wide text-brand-100">
              Razem wydane ({selected.size}{' '}
              {selected.size === 1 ? 'pracownik' : 'pracowników'})
            </div>
            <div key={totals.gross} className="animate-pop-in mt-1 text-5xl font-extrabold">
              {eur(totals.gross)}
            </div>
            <div className="mt-3 flex flex-wrap gap-6 text-sm text-brand-50">
              <span>Godziny: {fmtHours(totals.hours)}</span>
              <span>Zaliczki: {eur(totals.advance)}</span>
              <span>Do wypłaty: {eur(totals.toPay)}</span>
            </div>
          </div>

          <div className="card mb-5 p-5">
            <h2 className="mb-4 font-semibold text-slate-700">Wydatki na pracownika</h2>
            {selectedRows.length === 0 ? (
              <div className="text-sm text-slate-400">
                Zaznacz pracowników, aby zobaczyć słupki wydatków.
              </div>
            ) : (
              <div className="flex items-end gap-5 overflow-x-auto pb-1">
                <BarColumn
                  label="Razem"
                  value={eur(totals.gross)}
                  heightPct={100}
                  highlight
                />
                {selectedRows.map((e) => (
                  <BarColumn
                    key={e.employeeId}
                    label={e.employeeName}
                    value={eur(e.gross)}
                    heightPct={totals.gross > 0 ? (e.gross / totals.gross) * 100 : 0}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <h2 className="font-semibold text-slate-700">Rozbicie na pracowników</h2>
              <div className="flex gap-2">
                <button className="btn-secondary !py-1.5" onClick={() => doExport('xlsx')}>
                  ⬇ Excel
                </button>
                <button className="btn-secondary !py-1.5" onClick={() => doExport('pdf')}>
                  ⬇ PDF
                </button>
              </div>
            </div>
            <table className="w-full">
              <thead>
                <tr className="bg-slate-100">
                  <th className="px-4 py-2 text-left text-xs font-semibold uppercase text-slate-500">
                    Pracownik
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-semibold uppercase text-slate-500">
                    Godziny
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-semibold uppercase text-slate-500">
                    Kwota
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-semibold uppercase text-slate-500">
                    Zaliczka
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-semibold uppercase text-slate-500">
                    Do wypłaty
                  </th>
                </tr>
              </thead>
              <tbody>
                {selectedRows.length === 0 && (
                  <tr>
                    <td className="td !text-base text-slate-400" colSpan={5}>
                      Brak danych dla wybranych pracowników w tym okresie.
                    </td>
                  </tr>
                )}
                {selectedRows.map((e) => (
                  <tr key={e.employeeId} className="hover:bg-slate-50">
                    <td className="td !text-base font-medium">{e.employeeName}</td>
                    <td className="td !text-base text-right">{fmtHours(e.hours)}</td>
                    <td className="td !text-base text-right font-semibold text-brand-700">
                      {eur(e.gross)}
                    </td>
                    <td className="td !text-base text-right text-amber-600">
                      {e.advance > 0 ? eur(e.advance) : '—'}
                    </td>
                    <td className="td !text-base text-right">{eur(e.toPay)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Eksport (Excel / PDF) obejmuje tylko zaznaczonych pracowników z wybranego okresu.
          </p>
        </div>
      </div>
    </div>
  )
}

function BarColumn({
  label,
  value,
  heightPct,
  highlight
}: {
  label: string
  value: string
  heightPct: number
  highlight?: boolean
}): JSX.Element {
  return (
    <div className="flex w-20 flex-shrink-0 flex-col items-center">
      <div
        className={
          'mb-1 text-xs font-semibold ' + (highlight ? 'text-emerald-700' : 'text-brand-700')
        }
      >
        {value}
      </div>
      <div className="flex h-48 w-full items-end">
        <div
          className={
            'w-full rounded-t-md transition-all duration-700 ease-out ' +
            (highlight
              ? 'bg-gradient-to-t from-emerald-600 to-emerald-400'
              : 'bg-gradient-to-t from-brand-600 to-brand-400')
          }
          style={{ height: `${Math.max(heightPct, 2)}%` }}
        />
      </div>
      <div
        className={
          'mt-2 w-full truncate text-center text-xs ' +
          (highlight ? 'font-semibold text-emerald-700' : 'text-slate-600')
        }
        title={label}
      >
        {label}
      </div>
    </div>
  )
}
