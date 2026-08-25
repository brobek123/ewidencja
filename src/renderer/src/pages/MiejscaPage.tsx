import { useCallback, useEffect, useMemo, useState } from 'react'
import { eur, hours as fmtHours, datePL, plural } from '../lib/format'
import { dayRange, weekRange, monthRange } from '../lib/dates'
import { parseISO } from 'date-fns'
import type { WorkEntryComputed } from '@shared/types'

type Granularity = 'day' | 'week' | 'month' | 'custom'

interface EmpAgg {
  employeeId: number
  employeeName: string
  hours: number
  gross: number
  lodging: number
}

interface LocAgg {
  location: string
  hours: number
  gross: number
  lodging: number
  employees: EmpAgg[]
}

export function MiejscaPage(): JSX.Element {
  const now = new Date()
  const [granularity, setGranularity] = useState<Granularity>('month')
  const [refDate, setRefDate] = useState(now.toISOString().slice(0, 10))
  const [customFrom, setCustomFrom] = useState(monthRange(now.getFullYear(), now.getMonth()).from)
  const [customTo, setCustomTo] = useState(monthRange(now.getFullYear(), now.getMonth()).to)
  const [rows, setRows] = useState<WorkEntryComputed[]>([])

  const range = useMemo(() => {
    if (granularity === 'custom') return { from: customFrom, to: customTo }
    const d = parseISO(refDate)
    if (granularity === 'day') return dayRange(d)
    if (granularity === 'week') return weekRange(d)
    return monthRange(d.getFullYear(), d.getMonth())
  }, [granularity, refDate, customFrom, customTo])

  const load = useCallback(async () => {
    const data = await window.api.report.entries({ from: range.from, to: range.to })
    setRows(data)
  }, [range])

  useEffect(() => {
    void load()
  }, [load])

  const locations = useMemo<LocAgg[]>(() => {
    const locMap = new Map<string, LocAgg>()
    for (const r of rows) {
      const key = (r.projectName || r.location)?.trim() || '(brak miejsca)'
      const loc = locMap.get(key) ?? { location: key, hours: 0, gross: 0, lodging: 0, employees: [] }
      loc.hours += r.hours
      loc.gross += r.gross
      loc.lodging += r.lodging
      let emp = loc.employees.find((e) => e.employeeId === r.employeeId)
      if (!emp) {
        emp = {
          employeeId: r.employeeId,
          employeeName: r.employeeName,
          hours: 0,
          gross: 0,
          lodging: 0
        }
        loc.employees.push(emp)
      }
      emp.hours += r.hours
      emp.gross += r.gross
      emp.lodging += r.lodging
      locMap.set(key, loc)
    }
    const list = [...locMap.values()]
    list.forEach((l) => l.employees.sort((a, b) => b.gross + b.lodging - (a.gross + a.lodging)))
    return list.sort((a, b) => b.gross + b.lodging - (a.gross + a.lodging))
  }, [rows])

  const grandTotal = useMemo(
    () => locations.reduce((s, l) => s + l.gross + l.lodging, 0),
    [locations]
  )

  return (
    <div>
      <h1 className="mb-6 text-3xl font-bold text-slate-800">Miejsca</h1>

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

      <div className="mb-5 rounded-2xl bg-brand-600 p-6 text-white shadow">
        <div className="text-sm uppercase tracking-wide text-brand-100">
          Razem wydane ({plural(locations.length, 'miejsce', 'miejsca', 'miejsc')})
        </div>
        <div key={grandTotal} className="animate-pop-in mt-1 text-5xl font-extrabold">
          {eur(grandTotal)}
        </div>
      </div>

      {locations.length === 0 ? (
        <div className="card p-8 text-center text-slate-400">
          Brak wpisów w tym okresie.
        </div>
      ) : (
        <div className="space-y-5">
          {locations.map((loc) => (
            <div key={loc.location} className="card overflow-hidden">
              <div className="flex items-center justify-between bg-brand-700 px-5 py-3 text-white">
                <div className="flex items-center gap-2 text-lg font-semibold">
                  <span>📍</span>
                  {loc.location}
                </div>
                <div className="text-right">
                  <div className="text-2xl font-extrabold">{eur(loc.gross + loc.lodging)}</div>
                  <div className="text-xs text-brand-100">
                    {fmtHours(loc.hours)} godz. ·{' '}
                    {plural(loc.employees.length, 'pracownik', 'pracowników', 'pracowników')}
                    {loc.lodging > 0 ? ` · w tym noclegi ${eur(loc.lodging)}` : ''}
                  </div>
                </div>
              </div>
              <table className="w-full">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="px-5 py-2 text-left text-xs font-semibold uppercase text-slate-500">
                      Pracownik
                    </th>
                    <th className="px-5 py-2 text-right text-xs font-semibold uppercase text-slate-500">
                      Godziny
                    </th>
                    <th className="px-5 py-2 text-right text-xs font-semibold uppercase text-slate-500">
                      Noclegi
                    </th>
                    <th className="px-5 py-2 text-right text-xs font-semibold uppercase text-slate-500">
                      Wydane
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loc.employees.map((e) => (
                    <tr key={e.employeeId} className="hover:bg-slate-50">
                      <td className="td !text-base font-medium">{e.employeeName}</td>
                      <td className="td !text-base text-right">{fmtHours(e.hours)}</td>
                      <td className="td !text-base text-right text-sky-700">
                        {e.lodging > 0 ? eur(e.lodging) : '—'}
                      </td>
                      <td className="td !text-base text-right font-semibold text-brand-700">
                        {eur(e.gross + e.lodging)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 font-semibold">
                    <td className="td !text-base">Razem – {loc.location}</td>
                    <td className="td !text-base text-right">{fmtHours(loc.hours)}</td>
                    <td className="td !text-base text-right text-sky-700">
                      {loc.lodging > 0 ? eur(loc.lodging) : '—'}
                    </td>
                    <td className="td !text-base text-right text-brand-700">
                      {eur(loc.gross + loc.lodging)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
