import { dialog, BrowserWindow } from 'electron'
import { writeFileSync } from 'fs'
import ExcelJS from 'exceljs'
import { format, parseISO } from 'date-fns'
import type { ExportResult, RangeQuery } from '../shared/types'
import { buildReport, computeEntries } from './reports'
import { eur, hoursStr, escapeHtml } from './format-server'

const EUR = '#,##0.00 "\u20ac"'
const HRS = '#,##0.00'

export async function exportXlsx(range: RangeQuery): Promise<ExportResult> {
  const defaultName = `Ewidencja_${range.from}_${range.to}.xlsx`
  const { filePath, canceled } = await dialog.showSaveDialog({
    title: 'Zapisz raport Excel',
    defaultPath: defaultName,
    filters: [{ name: 'Excel', extensions: ['xlsx'] }]
  })
  if (canceled || !filePath) return { ok: false, canceled: true }

  const rows = computeEntries(range)
  const report = buildReport(range)
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Ewidencja Czasu Pracy'
  wb.created = new Date()

  // Arkusz 1: Wpisy
  const ws = wb.addWorksheet('Wpisy')
  ws.columns = [
    { header: 'Data', key: 'workDate', width: 12 },
    { header: 'Pracownik', key: 'employeeName', width: 24 },
    { header: 'Godziny', key: 'hours', width: 10 },
    { header: 'Stawka', key: 'hourlyRate', width: 10 },
    { header: 'Kierowca', key: 'isDriver', width: 10 },
    { header: 'Brutto', key: 'gross', width: 12 },
    { header: 'Zaliczka', key: 'advance', width: 10 },
    { header: 'Nocleg', key: 'lodging', width: 10 },
    { header: 'Projekt', key: 'projectName', width: 24 },
    { header: 'Stawka klienta', key: 'clientRate', width: 14 },
    { header: 'Dla klienta', key: 'clientAmount', width: 14 }
  ]
  styleHeader(ws.getRow(1))
  for (const r of rows) {
    ws.addRow({
      workDate: format(parseISO(r.workDate), 'dd.MM.yyyy'),
      employeeName: r.employeeName,
      hours: r.hours,
      hourlyRate: r.hourlyRate,
      isDriver: r.isDriver ? 'Tak' : 'Nie',
      advance: r.advance,
      gross: r.gross,
      lodging: r.lodging,
      projectName: r.projectName || r.location,
      clientRate: r.clientRate,
      clientAmount: r.clientAmount
    })
  }
  ws.getColumn('hours').numFmt = HRS
  ws.getColumn('hourlyRate').numFmt = EUR
  ws.getColumn('gross').numFmt = EUR
  ws.getColumn('advance').numFmt = EUR
  ws.getColumn('lodging').numFmt = EUR
  ws.getColumn('clientRate').numFmt = EUR
  ws.getColumn('clientAmount').numFmt = EUR
  ws.autoFilter = 'A1:K1'
  ws.views = [{ state: 'frozen', ySplit: 1 }]

  // Arkusz 2: Podsumowanie
  const s = wb.addWorksheet('Podsumowanie')
  s.getColumn('A').width = 26
  s.getColumn('B').width = 16
  s.addRow(['PODSUMOWANIE OKRESU']).font = { bold: true, size: 14 }
  s.addRow([`Zakres: ${range.from} \u2013 ${range.to}`])
  s.addRow([])
  const t = report.totals
  addKeyVal(s, 'Razem godzin', t.totalHours, HRS)
  addKeyVal(s, 'Razem brutto', t.totalGross, EUR)
  addKeyVal(s, 'Razem zaliczki (potr\u0105cone)', t.totalAdvance, EUR)
  addKeyVal(s, 'Razem noclegi (potr\u0105cone)', t.totalLodging, EUR)
  addKeyVal(s, 'Do wyp\u0142aty (brutto - zaliczki - noclegi)', t.toPay, EUR)
  addKeyVal(s, 'Do zafakturowania klientowi', t.totalClientAmount, EUR)
  addKeyVal(s, 'Zysk (mar\u017ca)', t.margin, EUR)
  addKeyVal(s, 'Dni z wpisem', t.daysWorked)
  addKeyVal(s, '\u015arednio godzin/dzie\u0144', t.avgHoursPerDay, HRS)
  addKeyVal(s, 'Dni jako kierowca', t.driverDays)
  addKeyVal(s, 'Liczba nocleg\u00f3w', t.lodgingNights)

  s.addRow([])
  const empHead = s.addRow([
    'Pracownik',
    'Godziny',
    'Brutto',
    'Zaliczka (-)',
    'Noclegi (-)',
    'Do wyp\u0142aty'
  ])
  styleHeader(empHead)
  for (const e of report.byEmployee) {
    const row = s.addRow([e.employeeName, e.hours, e.gross, e.advance, e.lodging, e.toPay])
    row.getCell(2).numFmt = HRS
    row.getCell(3).numFmt = EUR
    row.getCell(4).numFmt = EUR
    row.getCell(5).numFmt = EUR
    row.getCell(6).numFmt = EUR
  }

  s.addRow([])
  const locHead = s.addRow(['Miejsce pracy', 'Godziny', 'Brutto', 'Wpisy'])
  styleHeader(locHead)
  for (const l of report.byLocation) {
    const row = s.addRow([l.location, l.hours, l.gross, l.entries])
    row.getCell(2).numFmt = HRS
    row.getCell(3).numFmt = EUR
  }

  // Arkusz 3: Projekty (rozliczenie z klientem)
  const p = wb.addWorksheet('Projekty')
  p.getColumn('A').width = 26
  for (const col of ['B', 'C', 'D', 'E', 'F']) p.getColumn(col).width = 15
  p.addRow(['ROZLICZENIE PROJEKT\u00d3W']).font = { bold: true, size: 14 }
  p.addRow([`Zakres: ${range.from} \u2013 ${range.to}`])
  p.addRow([])
  const projHead = p.addRow([
    'Projekt',
    'Stawka klienta',
    'Godziny',
    'Dla klienta',
    'Koszt pracownik\u00f3w',
    'Zysk'
  ])
  styleHeader(projHead)
  for (const pr of report.byProject) {
    const row = p.addRow([
      pr.projectName,
      pr.clientRate,
      pr.hours,
      pr.clientAmount,
      pr.cost,
      pr.margin
    ])
    row.getCell(2).numFmt = EUR
    row.getCell(3).numFmt = HRS
    row.getCell(4).numFmt = EUR
    row.getCell(5).numFmt = EUR
    row.getCell(6).numFmt = EUR
  }

  // Arkusz 4: Noclegi dzien po dniu
  const n = wb.addWorksheet('Noclegi')
  n.getColumn('A').width = 24
  n.getColumn('B').width = 12
  n.getColumn('C').width = 24
  n.getColumn('D').width = 12
  n.addRow(['NOCLEGI \u2013 DZIE\u0143 PO DNIU']).font = { bold: true, size: 14 }
  n.addRow([`Zakres: ${range.from} \u2013 ${range.to}`])
  n.addRow(['Hotele op\u0142aca zleceniodawca, kwoty s\u0105 potr\u0105cane z wyp\u0142aty pracownika.'])
  n.addRow([])
  const nightHead = n.addRow(['Pracownik', 'Data', 'Projekt', 'Potr\u0105cenie'])
  styleHeader(nightHead)
  for (const emp of report.lodgingByEmployee) {
    for (const night of emp.nights) {
      const row = n.addRow([
        emp.employeeName,
        format(parseISO(night.workDate), 'dd.MM.yyyy'),
        night.projectName,
        night.amount
      ])
      row.getCell(4).numFmt = EUR
    }
    const sum = n.addRow([`Razem \u2013 ${emp.employeeName}`, '', '', emp.total])
    sum.font = { bold: true }
    sum.getCell(4).numFmt = EUR
  }

  const buffer = await wb.xlsx.writeBuffer()
  writeFileSync(filePath, Buffer.from(buffer))
  return { ok: true, path: filePath }
}

export async function exportPdf(range: RangeQuery): Promise<ExportResult> {
  const defaultName = `Ewidencja_${range.from}_${range.to}.pdf`
  const { filePath, canceled } = await dialog.showSaveDialog({
    title: 'Zapisz raport PDF',
    defaultPath: defaultName,
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  })
  if (canceled || !filePath) return { ok: false, canceled: true }

  const html = buildReportHtml(range)
  const win = new BrowserWindow({
    show: false,
    webPreferences: { offscreen: true }
  })
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
    const pdf = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      landscape: true,
      margins: { top: 0.5, bottom: 0.5, left: 0.4, right: 0.4 }
    })
    writeFileSync(filePath, pdf)
    return { ok: true, path: filePath }
  } finally {
    win.destroy()
  }
}

function buildReportHtml(range: RangeQuery): string {
  const rows = computeEntries(range)
  const report = buildReport(range)
  const t = report.totals

  const entryRows = rows
    .map(
      (r) => `<tr>
        <td>${escapeHtml(format(parseISO(r.workDate), 'dd.MM.yyyy'))}</td>
        <td>${escapeHtml(r.employeeName)}</td>
        <td class="r">${hoursStr(r.hours)}</td>
        <td class="r">${eur(r.hourlyRate)}</td>
        <td class="c">${r.isDriver ? 'Tak' : 'Nie'}</td>
        <td class="r">${eur(r.gross)}</td>
        <td class="r">${eur(r.advance)}</td>
        <td class="r">${r.lodging > 0 ? eur(r.lodging) : '\u2013'}</td>
        <td>${escapeHtml(r.projectName || r.location)}</td>
      </tr>`
    )
    .join('')

  const empRows = report.byEmployee
    .map(
      (e) => `<tr>
        <td>${escapeHtml(e.employeeName)}</td>
        <td class="r">${hoursStr(e.hours)}</td>
        <td class="r">${eur(e.gross)}</td>
        <td class="r">${eur(e.advance)}</td>
        <td class="r">${e.lodging > 0 ? eur(e.lodging) : '\u2013'}</td>
        <td class="r b">${eur(e.toPay)}</td>
      </tr>`
    )
    .join('')

  const projectRows = report.byProject
    .map(
      (p) => `<tr>
        <td>${escapeHtml(p.projectName)}</td>
        <td class="r">${p.clientRate > 0 ? eur(p.clientRate) : '\u2013'}</td>
        <td class="r">${hoursStr(p.hours)}</td>
        <td class="r b">${eur(p.clientAmount)}</td>
        <td class="r">${eur(p.cost)}</td>
        <td class="r b">${eur(p.margin)}</td>
      </tr>`
    )
    .join('')

  const lodgingRows = report.lodgingByEmployee
    .map(
      (emp) =>
        emp.nights
          .map(
            (night) => `<tr>
        <td>${escapeHtml(emp.employeeName)}</td>
        <td>${escapeHtml(format(parseISO(night.workDate), 'dd.MM.yyyy'))}</td>
        <td>${escapeHtml(night.projectName)}</td>
        <td class="r">${eur(night.amount)}</td>
      </tr>`
          )
          .join('') +
        `<tr><td class="b" colspan="3">Razem \u2013 ${escapeHtml(emp.employeeName)}</td><td class="r b">${eur(emp.total)}</td></tr>`
    )
    .join('')

  const locRows = report.byLocation
    .map(
      (l) => `<tr>
        <td>${escapeHtml(l.location)}</td>
        <td class="r">${hoursStr(l.hours)}</td>
        <td class="r">${eur(l.gross)}</td>
      </tr>`
    )
    .join('')

  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b; font-size: 11px; padding: 8px 4px; }
    h1 { color: #215f89; font-size: 18px; margin: 0 0 2px; }
    .sub { color: #64748b; margin: 0 0 12px; }
    .stats { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
    .stat { border: 1px solid #cbd5e1; border-radius: 8px; padding: 6px 12px; min-width: 120px; }
    .stat .k { color: #64748b; font-size: 9px; text-transform: uppercase; letter-spacing: .04em; }
    .stat .v { font-size: 15px; font-weight: 700; color: #19374e; }
    h2 { color: #215f89; font-size: 13px; margin: 14px 0 6px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    th { background: #215f89; color: #fff; text-align: left; padding: 5px 6px; font-size: 9px; text-transform: uppercase; }
    td { padding: 4px 6px; border-bottom: 1px solid #e2e8f0; }
    tr:nth-child(even) td { background: #f8fafc; }
    .r { text-align: right; }
    .c { text-align: center; }
    .b { font-weight: 700; }
  </style></head><body>
    <h1>Ewidencja czasu pracy</h1>
    <p class="sub">Okres: ${escapeHtml(format(parseISO(range.from), 'dd.MM.yyyy'))} \u2013 ${escapeHtml(format(parseISO(range.to), 'dd.MM.yyyy'))}</p>
    <div class="stats">
      <div class="stat"><div class="k">Razem godzin</div><div class="v">${hoursStr(t.totalHours)}</div></div>
      <div class="stat"><div class="k">Razem brutto</div><div class="v">${eur(t.totalGross)}</div></div>
      <div class="stat"><div class="k">Zaliczki (potr\u0105cone)</div><div class="v">${eur(t.totalAdvance)}</div></div>
      <div class="stat"><div class="k">Noclegi (potr\u0105cone)</div><div class="v">${eur(t.totalLodging)}</div></div>
      <div class="stat"><div class="k">Do wyp\u0142aty</div><div class="v">${eur(t.toPay)}</div></div>
      <div class="stat"><div class="k">Dla klienta</div><div class="v">${eur(t.totalClientAmount)}</div></div>
      <div class="stat"><div class="k">Zysk</div><div class="v">${eur(t.margin)}</div></div>
      <div class="stat"><div class="k">Dni z wpisem</div><div class="v">${t.daysWorked}</div></div>
    </div>

    <h2>Rozliczenie projekt\u00f3w (stawka klienta)</h2>
    <table><thead><tr><th>Projekt</th><th class="r">Stawka klienta</th><th class="r">Godziny</th><th class="r">Dla klienta</th><th class="r">Koszt pracownik\u00f3w</th><th class="r">Zysk</th></tr></thead>
    <tbody>${projectRows || '<tr><td colspan="6">Brak danych</td></tr>'}</tbody></table>

    <h2>Podsumowanie per pracownik</h2>
    <p class="sub">Do wyp\u0142aty = brutto \u2212 zaliczki \u2212 noclegi (hotele op\u0142aca zleceniodawca).</p>
    <table><thead><tr><th>Pracownik</th><th class="r">Godziny</th><th class="r">Brutto</th><th class="r">Zaliczka \u2212</th><th class="r">Noclegi \u2212</th><th class="r">Do wyp\u0142aty</th></tr></thead>
    <tbody>${empRows || '<tr><td colspan="6">Brak danych</td></tr>'}</tbody></table>

    <h2>Noclegi \u2013 dzie\u0144 po dniu</h2>
    <table><thead><tr><th>Pracownik</th><th>Data</th><th>Projekt</th><th class="r">Potr\u0105cenie</th></tr></thead>
    <tbody>${lodgingRows || '<tr><td colspan="4">Brak nocleg\u00f3w</td></tr>'}</tbody></table>

    <h2>Podsumowanie per miejsce pracy</h2>
    <table><thead><tr><th>Miejsce pracy</th><th class="r">Godziny</th><th class="r">Brutto</th></tr></thead>
    <tbody>${locRows || '<tr><td colspan="3">Brak danych</td></tr>'}</tbody></table>

    <h2>Szczeg\u00f3\u0142owe wpisy</h2>
    <table><thead><tr><th>Data</th><th>Pracownik</th><th class="r">Godz.</th><th class="r">Stawka</th><th class="c">Kier.</th><th class="r">Brutto</th><th class="r">Zaliczka</th><th class="r">Nocleg</th><th>Projekt</th></tr></thead>
    <tbody>${entryRows || '<tr><td colspan="9">Brak wpis\u00f3w</td></tr>'}</tbody></table>
  </body></html>`
}

export async function saveBinaryFile(
  defaultName: string,
  data: Uint8Array,
  extension: string
): Promise<ExportResult> {
  const { filePath, canceled } = await dialog.showSaveDialog({
    title: 'Zapisz plik',
    defaultPath: defaultName,
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }]
  })
  if (canceled || !filePath) return { ok: false, canceled: true }
  writeFileSync(filePath, Buffer.from(data))
  return { ok: true, path: filePath }
}

function styleHeader(row: ExcelJS.Row): void {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  row.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF215F89' } }
    cell.alignment = { vertical: 'middle' }
  })
}

function addKeyVal(ws: ExcelJS.Worksheet, key: string, value: number, fmt?: string): void {
  const row = ws.addRow([key, value])
  row.getCell(1).font = { bold: true }
  if (fmt) row.getCell(2).numFmt = fmt
}
