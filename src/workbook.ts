import type { WorkBook, WorkSheet } from 'xlsx'
import { parseNumber, type BomTable } from './model'
import { parseRows, type ParsedRows } from './parse'

/** Rough notes sit far to the right; nothing past this column is part of a costing table. */
const MAX_COLUMNS = 40

interface Cell { text: string; formula: string }

export interface SheetImport extends ParsedRows {
  sheet: string
  priceSource: { sheet: string; margins: number[] } | null
}

export interface Workbook {
  fileName: string
  sheets: { name: string; panels: number }[]
  read: (sheet: string) => SheetImport
}

export async function openWorkbook(file: File): Promise<Workbook> {
  const XLSX = await import('xlsx')
  const book = XLSX.read(await file.arrayBuffer(), { cellFormula: true, cellHTML: false, cellText: false })
  return {
    fileName: file.name,
    sheets: book.SheetNames.map((name) => ({
      name, panels: parseRows(texts(readCells(book.Sheets[name], XLSX))).tables.length,
    })),
    read: (sheet) => readSheet(book, sheet, XLSX),
  }
}

type Xlsx = typeof import('xlsx')

function readCells(sheet: WorkSheet | undefined, XLSX: Xlsx): Cell[][] {
  const rows: Cell[][] = []
  if (!sheet) return rows
  const put = (r: number, c: number, cell: Cell) => {
    while (rows.length <= r) rows.push([])
    while (rows[r].length <= c) rows[r].push({ text: '', formula: '' })
    rows[r][c] = cell
  }
  // Walk the cells that exist: some sheets declare a range of 16,384 columns.
  for (const address of Object.keys(sheet)) {
    if (address.startsWith('!')) continue
    const { r, c } = XLSX.utils.decode_cell(address)
    const cell = sheet[address]
    if (c >= MAX_COLUMNS || cell.v === undefined || cell.t === 'e') continue
    put(r, c, { text: String(cell.v), formula: cell.f ?? '' })
  }
  // A make or reference merged down several rows applies to each of them.
  for (const { s, e } of sheet['!merges'] ?? []) {
    const top = rows[s.r]?.[s.c]
    if (s.c !== e.c || !top?.text || parseNumber(top.text) !== null) continue
    for (let r = s.r + 1; r <= e.r; r++) put(r, s.c, top)
  }
  return rows
}

const texts = (rows: Cell[][]) => rows.map((r) => r.map((c) => c.text))

function readSheet(book: WorkBook, name: string, XLSX: Xlsx): SheetImport {
  const parsed = parseRows(texts(readCells(book.Sheets[name], XLSX)))
  let priceSource: SheetImport['priceSource'] = null
  for (const other of book.SheetNames) {
    if (other === name) continue
    const margins = applySummary(readCells(book.Sheets[other], XLSX), name, parsed.tables)
    if (margins) {
      priceSource = { sheet: other, margins }
      break
    }
  }
  return { ...parsed, sheet: name, priceSource }
}

const titleKey = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '')

function sheetsIn(formula: string): string[] {
  return [...formula.matchAll(/(?:'((?:[^']|'')+)'|([A-Za-z0-9_.]+))!/g)]
    .map((m) => (m[1] ?? m[2]).replace(/''/g, "'"))
}

/**
 * Fills selling prices from a summary sheet laid out as cost | margin % | selling price.
 * The selling column has no heading in our costing files, so a column is accepted only when
 * cost + margin reproduces it on every panel. The cost itself is never returned.
 */
export function applySummary(rows: Cell[][], sheet: string, tables: BomTable[]): number[] | null {
  const headerAt = rows.findIndex((r) => {
    const keys = r.map((c) => titleKey(c.text))
    return keys.some((k) => k.startsWith('description') || k.startsWith('particular')) && keys.some((k) => k.includes('cost'))
  })
  if (headerAt < 0 || !tables.length) return null
  const header = rows[headerAt].map((c) => titleKey(c.text))
  const descCol = header.findIndex((k) => k.startsWith('description') || k.startsWith('particular'))
  const qtyCol = header.findIndex((k) => k.startsWith('qty') || k.startsWith('quantity'))
  const costCol = header.findIndex((k) => k.includes('cost'))

  const pool = rows.slice(headerAt + 1)
  const matches = tables.map((t) => {
    const i = pool.findIndex((r) => t.title && titleKey(r[descCol]?.text ?? '') === titleKey(t.title))
    return i < 0 ? null : pool.splice(i, 1)[0]
  })
  const found = matches.filter((m) => m !== null)
  if (!found.length) return null
  // With several working sheets, a summary linked to another one would give wrong prices.
  if (found.some((r) => sheetsIn(r[costCol]?.formula ?? '').some((s) => s !== sheet))) return null

  const num = (r: Cell[], c: number) => {
    const text = r[c]?.text ?? ''
    return text !== '' && Number.isFinite(Number(text)) ? Number(text) : null
  }
  const width = Math.max(...found.map((r) => r.length))
  for (let m = costCol + 1; m < width - 1; m++) {
    const sell = m + 1
    const holds = found.every((r) => {
      const cost = num(r, costCol)
      const margin = num(r, m)
      const price = num(r, sell)
      return cost !== null && margin !== null && price !== null && cost > 0
        && margin >= 0 && Math.abs(cost * (1 + margin / 100) - price) < 0.5
    })
    if (!holds) continue
    matches.forEach((r, i) => {
      if (!r) return
      tables[i].unit = String(Math.round(num(r, sell)!))
      if (qtyCol >= 0 && num(r, qtyCol)) tables[i].qty = r[qtyCol].text
    })
    return [...new Set(found.map((r) => num(r, m)!))]
  }
  return null
}
