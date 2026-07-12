import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { Employee } from '@shared/types'

interface Toast {
  id: number
  message: string
  type: 'success' | 'error' | 'info'
}

interface AppData {
  employees: Employee[]
  locations: string[]
  loading: boolean
  reloadEmployees: () => Promise<void>
  reloadLocations: () => Promise<void>
  toast: (message: string, type?: Toast['type']) => void
}

const Ctx = createContext<AppData | null>(null)

export function useApp(): AppData {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useApp poza providerem')
  return ctx
}

export function AppProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const [employees, setEmployees] = useState<Employee[]>([])
  const [locations, setLocations] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [toasts, setToasts] = useState<Toast[]>([])

  const toast = useCallback((message: string, type: Toast['type'] = 'success') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, message, type }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500)
  }, [])

  const reloadEmployees = useCallback(async () => {
    setEmployees(await window.api.employees.list())
  }, [])
  const reloadLocations = useCallback(async () => {
    setLocations(await window.api.locations.list())
  }, [])

  useEffect(() => {
    ;(async () => {
      await Promise.all([reloadEmployees(), reloadLocations()])
      setLoading(false)
    })()
  }, [reloadEmployees, reloadLocations])

  return (
    <Ctx.Provider
      value={{ employees, locations, loading, reloadEmployees, reloadLocations, toast }}
    >
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={
              'animate-slide-in-right rounded-lg px-4 py-3 text-base text-white shadow-lg ' +
              (t.type === 'success'
                ? 'bg-emerald-600'
                : t.type === 'error'
                  ? 'bg-red-600'
                  : 'bg-slate-700')
            }
          >
            {t.message}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
