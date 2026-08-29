import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { useApp } from '../store'
import { eur, hours as fmtHours, datePL, plural } from '../lib/format'
import { dayRange, weekRange, monthRange } from '../lib/dates'
import { parseISO } from 'date-fns'
import type { ReportResult, WorkEntryComputed } from '@shared/types'

type Granularity = 'day' | 'week' | 'month' | 'custom'

/** Jeden dzien pracy pracownika - suma wszystkich wpisow z tego dnia. */
interface DayRow {
  workDate: string
  hours: number
  gross: number
  advance: number
  lodging: number
  places: string
}

function groupByDay(entries: WorkEntryComputed[]): DayRow[] {
  const map = new Map<string, DayRow & { placeSet: Set<string> }>()
  for (const e of entries) {
    const row = map.get(e.workDate) ?? {
      workDate: e.workDate,
      hours: 0,
      gross: 0,
      advance: 0,
      lodging: 0,
      places: '',
      placeSet: new Set<string>()
    }
    row.hours += e.hours
    row.gross += e.gross
    row.advance += e.advance
    row.lodging += e.lodging
    const place = (e.projectName || e.location || '').trim()
    if (place) row.placeSet.add(place)
    map.set(e.workDate, row)
  }
  return [...map.values()]
    .map(({ placeSet, ...row }) => ({ ...row, places: [...placeSet].join(', ') }))
    .sort((a, b) => a.workDate.localeCompare(b.workDate))
}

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
  const [entries, setEntries] = useState<WorkEntryComputed[]>([])
  const [openEmployee, setOpenEmployee] = useState<number | null>(null)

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
    const query = { from: range.from, to: range.to }
    const [r, rows] = await Promise.all([
      window.api.report.build(query),
      window.api.report.entries(query)
    ])
    setReport(r)
    setEntries(rows)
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
        acc.lodging += e.lodging
        acc.toPay += e.toPay
        return acc
      },
      { gross: 0, hours: 0, advance: 0, lodging: 0, toPay: 0 }
    )
  }, [selectedRows])

  const lodgingRows = useMemo(
    () =>
      report ? report.lodgingByEmployee.filter((l) => selected.has(l.employeeId)) : [],
    [report, selected]
  )

  const daysByEmployee = useMemo(() => {
    const byEmployee = new Map<number, WorkEntryComputed[]>()
    for (const e of entries) {
      const list = byEmployee.get(e.employeeId) ?? []
      list.push(e)
      byEmployee.set(e.employeeId, list)
    }
    const result = new Map<number, DayRow[]>()
    for (const [id, list] of byEmployee) {
      result.set(id, groupByDay(list))
    }
    return result
  }, [entries])

  function toggleDetails(employeeId: number): void {
    setOpenEmployee((prev) => (prev === employeeId ? null : employeeId))
  }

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
                  {!e.active && <span className="ml-1 text-xs text-slate-400">(nieaktywny)</span>}
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="mb-5 rounded-2xl bg-brand-600 p-6 text-white shadow">
            <div className="text-sm uppercase tracking-wide text-brand-100">
              Razem wydane ({plural(selected.size, 'pracownik', 'pracowników', 'pracowników')})
            </div>
            <div key={totals.gross} className="animate-pop-in mt-1 text-5xl font-extrabold">
              {eur(totals.gross)}
            </div>
            <div className="mt-3 flex flex-wrap gap-6 text-sm text-brand-50">
              <span>Godziny: {fmtHours(totals.hours)}</span>
              <span>Zaliczki: {eur(totals.advance)}</span>
              <span>Noclegi: {eur(totals.lodging)}</span>
              <span>Do wypłaty: {eur(totals.toPay)}</span>
            </div>
            <div className="mt-1 text-xs text-brand-100">
              Do wypłaty = zarobek − zaliczki − noclegi
            </div>
          </div>

          <div className="card mb-5 p-5">
            <h2 className="mb-1 font-semibold text-slate-700">Wydatki na pracownika</h2>
            <p className="mb-4 text-xs text-slate-400">Zarobek za pracę w wybranym okresie</p>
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
                    active={openEmployee === e.employeeId}
                    onClick={() => toggleDetails(e.employeeId)}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <div>
                <h2 className="font-semibold text-slate-700">Rozbicie na pracowników</h2>
                <p className="text-xs text-slate-400">
                  Zaliczki i noclegi są odejmowane od wypłaty · kliknij pracownika, aby zobaczyć
                  każdy dzień osobno
                </p>
              </div>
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
                    Zaliczka −
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-semibold uppercase text-slate-500">
                    Noclegi −
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-semibold uppercase text-slate-500">
                    Do wypłaty
                  </th>
                </tr>
              </thead>
              <tbody>
                {selectedRows.length === 0 && (
                  <tr>
                    <td className="td !text-base text-slate-400" colSpan={6}>
                      Brak danych dla wybranych pracowników w tym okresie.
                    </td>
                  </tr>
                )}
                {selectedRows.map((e) => {
                  const isOpen = openEmployee === e.employeeId
                  const days = daysByEmployee.get(e.employeeId) ?? []
                  return (
                    <Fragment key={e.employeeId}>
                      <tr
                        className={
                          'cursor-pointer transition-colors ' +
                          (isOpen ? 'bg-brand-50' : 'hover:bg-slate-50')
                        }
                        onClick={() => toggleDetails(e.employeeId)}
                        title="Kliknij, aby zobaczyć każdy dzień osobno"
                      >
                        <td className="td !text-base font-medium">
                          <span
                            className={
                              'mr-2 inline-block text-slate-400 transition-transform duration-200 ' +
                              (isOpen ? 'rotate-90' : '')
                            }
                          >
                            ▶
                          </span>
                          {e.employeeName}
                        </td>
                        <td className="td !text-base text-right">{fmtHours(e.hours)}</td>
                        <td className="td !text-base text-right font-semibold text-brand-700">
                          {eur(e.gross)}
                        </td>
                        <td className="td !text-base text-right text-amber-600">
                          {e.advance > 0 ? eur(e.advance) : '—'}
                        </td>
                        <td className="td !text-base text-right text-sky-700">
                          {e.lodging > 0 ? eur(e.lodging) : '—'}
                        </td>
                        <td className="td !text-base text-right">{eur(e.toPay)}</td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={6} className="bg-brand-50/60 px-4 py-3">
                            <DayTable employeeName={e.employeeName} days={days} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Eksport (Excel / PDF) obejmuje tylko zaznaczonych pracowników z wybranego okresu.
          </p>

          <div className="card mt-5 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <div>
                <h2 className="font-semibold text-slate-700">Noclegi dzień po dniu</h2>
                <p className="text-xs text-slate-400">
                  Hotele opłaca zleceniodawca, kwoty są potrącane z wypłaty pracownika
                </p>
              </div>
              <span className="text-sm font-semibold text-sky-700">
                Razem: {eur(totals.lodging)}
              </span>
            </div>
            {lodgingRows.length === 0 ? (
              <div className="px-5 py-4 text-sm text-slate-400">
                Brak noclegów w tym okresie. Zaznacz nocleg przy dodawaniu pracy.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {lodgingRows.map((l) => (
                  <div key={l.employeeId}>
                    <div className="flex items-center justify-between bg-slate-50 px-5 py-2">
                      <span className="font-medium text-slate-700">{l.employeeName}</span>
                      <span className="text-sm text-slate-500">
                        {plural(l.nights.length, 'nocleg', 'noclegi', 'noclegów')} ·{' '}
                        <span className="font-semibold text-sky-700">{eur(l.total)}</span>
                      </span>
                    </div>
                    <table className="w-full">
                      <thead>
                        <tr>
                          <th className="px-5 py-1.5 text-left text-xs font-semibold uppercase text-slate-400">
                            Data
                          </th>
                          <th className="px-5 py-1.5 text-left text-xs font-semibold uppercase text-slate-400">
                            Projekt
                          </th>
                          <th className="px-5 py-1.5 text-right text-xs font-semibold uppercase text-slate-400">
                            Potrącenie
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {l.nights.map((n) => (
                          <tr key={n.workDate + n.projectName} className="hover:bg-slate-50">
                            <td className="td !text-base whitespace-nowrap">{datePL(n.workDate)}</td>
                            <td className="td !text-base">{n.projectName || '—'}</td>
                            <td className="td !text-base text-right text-sky-700">
                              {eur(n.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="font-semibold">
                          <td className="td !text-base" colSpan={2}>
                            Razem noclegi – {l.employeeName}
                          </td>
                          <td className="td !text-base text-right text-sky-700">{eur(l.total)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function DayTable({
  employeeName,
  days
}: {
  employeeName: string
  days: DayRow[]
}): JSX.Element {
  if (days.length === 0) {
    return <div className="text-sm text-slate-400">Brak dni pracy w tym okresie.</div>
  }
  const sum = days.reduce(
    (acc, d) => {
      acc.hours += d.hours
      acc.gross += d.gross
      acc.advance += d.advance
      acc.lodging += d.lodging
      return acc
    },
    { hours: 0, gross: 0, advance: 0, lodging: 0 }
  )
  return (
    <div className="animate-fade-in overflow-hidden rounded-lg border border-brand-100 bg-white">
      <div className="flex items-center justify-between border-b border-brand-100 bg-white px-4 py-2">
        <span className="text-sm font-semibold text-slate-700">
          {employeeName} – dzień po dniu
        </span>
        <span className="text-xs text-slate-400">
          {plural(days.length, 'dzień pracy', 'dni pracy', 'dni pracy')}
        </span>
      </div>
      <table className="w-full">
        <thead>
          <tr className="bg-slate-50">
            <th className="px-4 py-1.5 text-left text-xs font-semibold uppercase text-slate-500">
              Data
            </th>
            <th className="px-4 py-1.5 text-right text-xs font-semibold uppercase text-slate-500">
              Godziny
            </th>
            <th className="px-4 py-1.5 text-right text-xs font-semibold uppercase text-slate-500">
              Zarobek
            </th>
            <th className="px-4 py-1.5 text-left text-xs font-semibold uppercase text-slate-500">
              Gdzie pracował
            </th>
            <th className="px-4 py-1.5 text-right text-xs font-semibold uppercase text-slate-500">
              Zaliczka
            </th>
            <th className="px-4 py-1.5 text-right text-xs font-semibold uppercase text-slate-500">
              Nocleg
            </th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.workDate} className="hover:bg-slate-50">
              <td className="td !text-base whitespace-nowrap font-medium">{datePL(d.workDate)}</td>
              <td className="td !text-base text-right">{fmtHours(d.hours)}</td>
              <td className="td !text-base text-right font-semibold text-brand-700">
                {eur(d.gross)}
              </td>
              <td className="td !text-base">{d.places || '—'}</td>
              <td className="td !text-base text-right text-amber-600">
                {d.advance > 0 ? eur(d.advance) : '—'}
              </td>
              <td className="td !text-base text-right text-sky-700">
                {d.lodging > 0 ? eur(d.lodging) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-slate-50 font-semibold">
            <td className="td !text-base">Razem</td>
            <td className="td !text-base text-right">{fmtHours(sum.hours)}</td>
            <td className="td !text-base text-right text-brand-700">{eur(sum.gross)}</td>
            <td className="td"></td>
            <td className="td !text-base text-right text-amber-600">
              {sum.advance > 0 ? eur(sum.advance) : '—'}
            </td>
            <td className="td !text-base text-right text-sky-700">
              {sum.lodging > 0 ? eur(sum.lodging) : '—'}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

function BarColumn({
  label,
  value,
  heightPct,
  highlight,
  active,
  onClick
}: {
  label: string
  value: string
  heightPct: number
  highlight?: boolean
  active?: boolean
  onClick?: () => void
}): JSX.Element {
  return (
    <div
      className={
        'flex w-20 flex-shrink-0 flex-col items-center ' +
        (onClick ? 'cursor-pointer rounded-md p-1 hover:bg-slate-50' : '')
      }
      onClick={onClick}
      title={onClick ? `${label} – kliknij, aby zobaczyć każdy dzień` : label}
    >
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
              : 'bg-gradient-to-t from-brand-600 to-brand-400') +
            (active ? ' ring-2 ring-brand-700 ring-offset-1' : '')
          }
          style={{ height: `${Math.max(heightPct, 2)}%` }}
        />
      </div>
      <div
        className={
          'mt-2 w-full truncate text-center text-xs ' +
          (highlight ? 'font-semibold text-emerald-700' : 'text-slate-600') +
          (active ? ' font-semibold text-brand-700' : '')
        }
      >
        {label}
      </div>
    </div>
  )
}
