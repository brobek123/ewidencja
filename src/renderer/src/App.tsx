import { useState } from 'react'
import { AppProvider, useApp } from './store'
import { PracaPage } from './pages/PracaPage'
import { KosztyPage } from './pages/KosztyPage'
import { MiejscaPage } from './pages/MiejscaPage'
import { ProjektyPage } from './pages/ProjektyPage'
import { EmployeesPage } from './pages/EmployeesPage'

type Page = 'praca' | 'koszty' | 'projekty' | 'miejsca' | 'pracownicy'

const NAV: { id: Page; label: string; icon: string }[] = [
  { id: 'praca', label: 'Praca', icon: '🗓️' },
  { id: 'koszty', label: 'Ile wydałem', icon: '💶' },
  { id: 'projekty', label: 'Projekty', icon: '🏗️' },
  { id: 'miejsca', label: 'Miejsca', icon: '📍' },
  { id: 'pracownicy', label: 'Pracownicy', icon: '👷' }
]

function Shell(): JSX.Element {
  const [page, setPage] = useState<Page>('praca')
  const { loading } = useApp()

  return (
    <div className="flex h-full">
      <aside className="flex w-56 flex-col bg-brand-800 text-white">
        <div className="px-5 py-6">
          <div className="text-xl font-bold leading-tight">Ewidencja Czasu Pracy</div>
          <div className="text-xs text-brand-200">Koszty pracowników · EUR</div>
        </div>
        <nav className="flex-1 space-y-2 px-3">
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => setPage(n.id)}
              className={
                'flex w-full items-center gap-3 rounded-lg px-4 py-3 text-base font-medium transition-all duration-150 hover:translate-x-0.5 ' +
                (page === n.id
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-brand-100 hover:bg-brand-700')
              }
            >
              <span className="text-xl">{n.icon}</span>
              {n.label}
            </button>
          ))}
        </nav>
        <div className="px-5 py-4 text-[11px] text-brand-300">
          Dane zapisywane lokalnie na tym komputerze.
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex h-full items-center justify-center text-slate-400">Ładowanie…</div>
        ) : (
          <div key={page} className="animate-fade-in-up mx-auto max-w-[1200px] p-8">
            {page === 'praca' && <PracaPage />}
            {page === 'koszty' && <KosztyPage />}
            {page === 'projekty' && <ProjektyPage />}
            {page === 'miejsca' && <MiejscaPage />}
            {page === 'pracownicy' && <EmployeesPage />}
          </div>
        )}
      </main>
    </div>
  )
}

export default function App(): JSX.Element {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  )
}
