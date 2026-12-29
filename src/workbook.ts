import type { WorkSheet } from 'xlsx'
import { parseNumber } from './model'
import { parseRows, type ParsedRows } from './parse'

/** Rough notes sit far to the right; nothing past this column is part of a costing table. */
const MAX_COLUMNS = 40

export interface SheetImport extends ParsedRows {
  sheet: string
}

export interface Workbook {
  fileName: string
  sheets: { name: string; panels: number }[]
  read: (sheet: string) => SheetImport
}

export async function openWorkbook(file: File): Promise<Workbook> {
  const XLSX = await import('xlsx')
  const book = XLSX.read(await file.arrayBuffer(), { cellHTML: false, cellText: false })
  return {
    fileName: file.name,
    sheets: book.SheetNames.map((name) => ({
      name, panels: parseRows(readCells(book.Sheets[name], XLSX)).tables.length,
    })),
    read: (sheet) => ({ ...parseRows(readCells(book.Sheets[sheet], XLSX)), sheet }),
  }
}

type Xlsx = typeof import('xlsx')

function readCells(sheet: WorkSheet | undefined, XLSX: Xlsx): string[][] {
  const rows: string[][] = []
  if (!sheet) return rows
  const put = (r: number, c: number, text: string) => {
    while (rows.length <= r) rows.push([])
    while (rows[r].length <= c) rows[r].push('')
    rows[r][c] = text
  }
  // Walk the cells that exist: some sheets declare a range of 16,384 columns.
  for (const address of Object.keys(sheet)) {
    if (address.startsWith('!')) continue
    const { r, c } = XLSX.utils.decode_cell(address)
    const cell = sheet[address]
    if (c >= MAX_COLUMNS || (cell.t !== 'e' && cell.v === undefined)) continue
    put(r, c, cell.t === 'e' ? '#ERROR' : String(cell.v))
  }
  // A make or reference merged down several rows applies to each of them.
  for (const { s, e } of sheet['!merges'] ?? []) {
    const top = rows[s.r]?.[s.c]
    if (s.c !== e.c || !top || parseNumber(top) !== null) continue
    for (let r = s.r + 1; r <= e.r; r++) put(r, s.c, top)
  }
  return rows
}
