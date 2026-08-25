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

/** Polska odmiana rzeczownika: 1 wpis, 2 wpisy, 5 wpisow. */
export function plural(count: number, one: string, few: string, many: string): string {
  const n = Math.abs(count)
  if (n === 1) return `${count} ${one}`
  const last = n % 10
  const last2 = n % 100
  if (last >= 2 && last <= 4 && !(last2 >= 12 && last2 <= 14)) return `${count} ${few}`
  return `${count} ${many}`
}
