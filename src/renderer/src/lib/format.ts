const eurFmt = new Intl.NumberFormat('pl-PL', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2
})

const numFmt = new Intl.NumberFormat('pl-PL', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})

export function eur(value: number): string {
  return eurFmt.format(value || 0)
}

export function hours(value: number): string {
  return numFmt.format(value || 0)
}

export function datePL(iso: string): string {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return `${d}.${m}.${y}`
}

export function minutesToHM(min: number): string {
  const h = Math.floor((min || 0) / 60)
  const m = (min || 0) % 60
  if (h === 0) return `${m} min`
  return `${h} h ${m} min`
}
