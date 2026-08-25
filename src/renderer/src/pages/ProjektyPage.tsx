import { useCallback, useEffect, useMemo, useState } from 'react'
import { useApp } from '../store'
import { Modal, Confirm } from '../components/Modal'
import { eur, hours as fmtHours, datePL } from '../lib/format'
import { dayRange, weekRange, monthRange } from '../lib/dates'
import { parseISO } from 'date-fns'
import type { Project, ProjectInput, ReportResult } from '@shared/types'

type Granularity = 'day' | 'week' | 'month' | 'custom'

const emptyForm: ProjectInput = {
  name: '',
  clientRate: 0,
  active: true,
  note: ''
}

export function ProjektyPage(): JSX.Element {
  const { projects, reloadProjects, toast } = useApp()
  const now = new Date()
  const [granularity, setGranularity] = useState<Granularity>('month')
  const [refDate, setRefDate] = useState(now.toISOString().slice(0, 10))
  const [customFrom, setCustomFrom] = useState(monthRange(now.getFullYear(), now.getMonth()).from)
  const [customTo, setCustomTo] = useState(monthRange(now.getFullYear(), now.getMonth()).to)
  const [report, setReport] = useState<ReportResult | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editId, setEditId] = useState<number | null>(null)
  const [form, setForm] = useState<ProjectInput>(emptyForm)
  const [toDelete, setToDelete] = useState<Project | null>(null)

  const range = useMemo(() => {
    if (granularity === 'custom') return { from: customFrom, to: customTo }
    const d = parseISO(refDate)
    if (granularity === 'day') return dayRange(d)
    if (granularity === 'week') return weekRange(d)
    return monthRange(d.getFullYear(), d.getMonth())
  }, [granularity, refDate, customFrom, customTo])

  const load = useCallback(async () => {
    setReport(await window.api.report.build({ from: range.from, to: range.to }))
  }, [range])

  useEffect(() => {
    void load()
  }, [load])

  const rows = report?.byProject ?? []

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, p) => {
          acc.client += p.clientAmount
          acc.cost += p.cost
          acc.lodging += p.lodging
          acc.margin += p.margin
          acc.hours += p.hours
          return acc
        },
        { client: 0, cost: 0, lodging: 0, margin: 0, hours: 0 }
      ),
    [rows]
  )

  function openNew(): void {
    setEditId(null)
    setForm(emptyForm)
    setModalOpen(true)
  }

  function openEdit(p: Project): void {
    setEditId(p.id)
    setForm({ name: p.name, clientRate: p.clientRate, active: p.active, note: p.note })
    setModalOpen(true)
  }

  async function save(): Promise<void> {
    const name = form.name.trim()
    if (!name) {
      toast('Podaj nazwę projektu', 'error')
      return
    }
    const duplicate = projects.some(
      (p) => p.id !== editId && p.name.toLowerCase() === name.toLowerCase()
    )
    if (duplicate) {
      toast('Projekt o tej nazwie już istnieje', 'error')
      return
    }
    try {
      if (editId) {
        await window.api.projects.update(editId, form)
        toast('Zapisano zmiany')
      } else {
        await window.api.projects.create(form)
        toast('Dodano projekt')
      }
      await reloadProjects()
      await load()
      setModalOpen(false)
    } catch (err) {
      toast('Błąd zapisu: ' + String(err), 'error')
    }
  }

  async function confirmDelete(): Promise<void> {
    if (!toDelete) return
    await window.api.projects.remove(toDelete.id)
    await reloadProjects()
    await load()
    setToDelete(null)
    toast('Usunięto projekt (wpisy pracy zostały zachowane)')
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold text-slate-800">Projekty</h1>
        <button className="btn-primary !text-base !px-5 !py-3" onClick={openNew}>
          + Dodaj projekt
        </button>
      </div>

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
        <div className="text-sm text-slate-500">
          Okres: <span className="font-medium text-slate-700">{datePL(range.from)}</span> –{' '}
          <span className="font-medium text-slate-700">{datePL(range.to)}</span>
        </div>
      </div>

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <SummaryCard
          label="Do zafakturowania klientom"
          value={eur(totals.client)}
          tone="client"
          hint={`${fmtHours(totals.hours)} godz. razem`}
        />
        <SummaryCard
          label="Koszt pracowników"
          value={eur(totals.cost + totals.lodging)}
          tone="cost"
          hint={totals.lodging > 0 ? `w tym noclegi ${eur(totals.lodging)}` : 'wynagrodzenia'}
        />
        <SummaryCard
          label="Zysk (marża)"
          value={eur(totals.margin)}
          tone={totals.margin >= 0 ? 'profit' : 'loss'}
          hint="klient − pracownicy"
        />
      </div>

      {rows.length === 0 ? (
        <div className="card p-8 text-center text-slate-400">
          Brak pracy w tym okresie. Dodaj wpisy w zakładce „Praca” i przypisz je do projektu.
        </div>
      ) : (
        <div className="space-y-5">
          {rows.map((p) => {
            const project = projects.find((x) => x.id === p.projectId)
            return (
              <div key={p.projectId} className="card overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-brand-700 px-5 py-3 text-white">
                  <div>
                    <div className="flex items-center gap-2 text-lg font-semibold">
                      <span>🏗️</span>
                      {p.projectName}
                    </div>
                    <div className="text-xs text-brand-100">
                      {p.clientRate > 0
                        ? `Stawka klienta: ${eur(p.clientRate)}/h · ${fmtHours(p.hours)} godz.`
                        : `Brak stawki klienta · ${fmtHours(p.hours)} godz.`}
                    </div>
                  </div>
                  {project && (
                    <button
                      className="rounded-md bg-white/15 px-3 py-1.5 text-sm font-medium transition-colors hover:bg-white/25"
                      onClick={() => openEdit(project)}
                    >
                      Zmień stawkę klienta
                    </button>
                  )}
                </div>

                <div className="grid gap-3 border-b border-slate-200 bg-slate-50 p-4 sm:grid-cols-4">
                  <MiniStat label="Godziny" value={fmtHours(p.hours)} />
                  <MiniStat label="Dla klienta" value={eur(p.clientAmount)} tone="client" />
                  <MiniStat
                    label="Koszt pracowników"
                    value={eur(p.cost + p.lodging)}
                    tone="cost"
                  />
                  <MiniStat
                    label="Zysk"
                    value={eur(p.margin)}
                    tone={p.margin >= 0 ? 'profit' : 'loss'}
                  />
                </div>

                {p.clientRate === 0 && (
                  <div className="border-b border-amber-200 bg-amber-50 px-5 py-2 text-sm text-amber-700">
                    Ustaw stawkę klienta dla tego projektu, aby policzyć kwotę do faktury.
                  </div>
                )}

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
                        Koszt (wypłata)
                      </th>
                      <th className="px-5 py-2 text-right text-xs font-semibold uppercase text-slate-500">
                        Noclegi
                      </th>
                      <th className="px-5 py-2 text-right text-xs font-semibold uppercase text-slate-500">
                        Dla klienta
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.employees.map((e) => (
                      <tr key={e.employeeId} className="hover:bg-slate-50">
                        <td className="td !text-base font-medium">{e.employeeName}</td>
                        <td className="td !text-base text-right">{fmtHours(e.hours)}</td>
                        <td className="td !text-base text-right">{eur(e.cost)}</td>
                        <td className="td !text-base text-right text-sky-700">
                          {e.lodging > 0 ? eur(e.lodging) : '—'}
                        </td>
                        <td className="td !text-base text-right font-semibold text-emerald-700">
                          {e.clientAmount > 0 ? eur(e.clientAmount) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-semibold">
                      <td className="td !text-base">Razem – {p.projectName}</td>
                      <td className="td !text-base text-right">{fmtHours(p.hours)}</td>
                      <td className="td !text-base text-right">{eur(p.cost)}</td>
                      <td className="td !text-base text-right text-sky-700">
                        {p.lodging > 0 ? eur(p.lodging) : '—'}
                      </td>
                      <td className="td !text-base text-right text-emerald-700">
                        {eur(p.clientAmount)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )
          })}
        </div>
      )}

      {projects.length > 0 && (
        <div className="card mt-6 overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-3">
            <h2 className="font-semibold text-slate-700">Wszystkie projekty i stawki klienta</h2>
          </div>
          <table className="w-full">
            <thead>
              <tr className="bg-slate-100">
                <th className="px-5 py-2 text-left text-xs font-semibold uppercase text-slate-500">
                  Projekt
                </th>
                <th className="px-5 py-2 text-right text-xs font-semibold uppercase text-slate-500">
                  Stawka klienta
                </th>
                <th className="px-5 py-2 text-left text-xs font-semibold uppercase text-slate-500">
                  Status
                </th>
                <th className="px-5 py-2 text-right text-xs font-semibold uppercase text-slate-500">
                  Akcje
                </th>
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="td !text-base font-medium">{p.name}</td>
                  <td className="td !text-base text-right">
                    {p.clientRate > 0 ? `${eur(p.clientRate)}/h` : '—'}
                  </td>
                  <td className="td !text-base">{p.active ? 'W toku' : 'Zakończony'}</td>
                  <td className="td whitespace-nowrap text-right">
                    <button className="btn-ghost !py-1 !text-base" onClick={() => openEdit(p)}>
                      Edytuj
                    </button>
                    <button
                      className="btn-ghost !py-1 !text-base text-red-600"
                      onClick={() => setToDelete(p)}
                    >
                      Usuń
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editId ? 'Edytuj projekt' : 'Nowy projekt'}
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button
              className="btn-secondary !text-base !px-5 !py-2.5"
              onClick={() => setModalOpen(false)}
            >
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
            <label className="label">Nazwa projektu / miejsce</label>
            <input
              className="input !text-base !py-2.5"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="np. Berlin – hala magazynowa"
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
              value={form.clientRate || ''}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setForm({ ...form, clientRate: Number(e.target.value) })}
            />
            <p className="mt-1 text-xs text-slate-400">
              Ile liczysz klientowi za godzinę pracy. Stawki pracowników pozostają osobne.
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
                Projekt w toku (odznacz, jeśli budowa zakończona)
              </span>
            </label>
          )}
        </div>
      </Modal>

      <Confirm
        open={!!toDelete}
        title="Usunąć projekt?"
        message={`Czy usunąć projekt „${toDelete?.name}”? Wpisy pracy zostaną zachowane, ale stracą stawkę klienta.`}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  )
}

type Tone = 'client' | 'cost' | 'profit' | 'loss'

const TONES: Record<Tone, string> = {
  client: 'text-emerald-700',
  cost: 'text-brand-700',
  profit: 'text-emerald-700',
  loss: 'text-red-600'
}

function SummaryCard({
  label,
  value,
  hint,
  tone
}: {
  label: string
  value: string
  hint?: string
  tone: Tone
}): JSX.Element {
  return (
    <div className="card p-5">
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div key={value} className={'animate-pop-in mt-1 text-3xl font-extrabold ' + TONES[tone]}>
        {value}
      </div>
      {hint && <div className="mt-1 text-xs text-slate-400">{hint}</div>}
    </div>
  )
}

function MiniStat({
  label,
  value,
  tone
}: {
  label: string
  value: string
  tone?: Tone
}): JSX.Element {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className={'text-xl font-bold ' + (tone ? TONES[tone] : 'text-slate-700')}>{value}</div>
    </div>
  )
}
