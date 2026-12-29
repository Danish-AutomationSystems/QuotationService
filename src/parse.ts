import { newRow, newTable, parseNumber, type BomRow, type BomTable, type RowKind } from './model'

export type Field = 'sr' | 'ref' | 'desc' | 'qty' | 'make'
export type ColumnMap = Partial<Record<Field, number>>

export interface ParsedRows {
  tables: BomTable[]
  /** False when no heading row was recognised and the columns must be chosen by hand. */
  recognised: boolean
  /** Everything that may be missing or wrong in the bill of material, for the person to check. */
  problems: string[]
}

const clean = (text: string) => text.replace(/\s+/g, ' ').trim()
const key = (text: string) => text.toLowerCase().replace(/[^a-z0-9%]/g, '')

const HEADERS: [Field, RegExp][] = [
  ['sr', /^(s|sr|sl|si|srl|serial|item)?(no|number|nos)$|^(s|sr|sl)$/],
  ['ref', /^(ref|part|cat|catalogue|catalog|catalouge|model|product|ordering|material|article)(no|number|code|ref|reference|refno|referenceno)$|^(ref|reference|mlfb|model|partreference)$/],
  ['desc', /^(item|product|material)?(particulars?|descriptions?)(of.*)?$|^(material|itemname|productname)$/],
  ['qty', /^(total)?(qty|quantity|qnty)(nos|no|inno|innos)?$/],
  ['make', /^(make|brand|manufacturer)s?$/],
]

function readHeader(cells: string[]): ColumnMap | null {
  const map: ColumnMap = {}
  cells.map(key).forEach((k, i) => {
    const field = k && HEADERS.find(([f, re]) => map[f] === undefined && re.test(k))?.[0]
    if (field) map[field] = i
  })
  if (map.desc === undefined) return null
  if (map.qty === undefined && map.sr === undefined && map.make === undefined) return null
  return map
}

const filled = (cells: string[]) => cells.filter((c) => clean(c) !== '')
const isTotalText = (text: string) => /^(grand |sub ?|net )?total\b/i.test(clean(text))

/** A panel name sits on its own row just above the heading row, sometimes with its number. */
function titleAbove(rows: string[][], header: number, floor: number): { index: number; title: string } | null {
  for (let i = header - 1; i >= Math.max(floor, header - 3); i--) {
    const cells = filled(rows[i]).map(clean)
    if (!cells.length) continue
    const text = cells.reduce((a, b) => (b.length > a.length ? b : a))
    const others = cells.filter((c) => c !== text)
    const plain = others.length <= 1 && others.every((c) => /^\d{1,3}[.)]?$/.test(c))
    if (!plain || !/[a-z]{3}/i.test(text) || isTotalText(text)) return null
    return { index: i, title: text.replace(/^\d{1,3}[.)]\s+/, '') }
  }
  return null
}

function kindOf(sr: string, qty: string, ref: string, make: string): RowKind {
  if (/^[A-Z]{1,2}[.)]?$/i.test(sr)) return qty || make ? 'group' : 'section'
  if (/^[A-Z]{1,2}[.-]?\d{1,3}[.)]?$/i.test(sr)) return 'group'
  if (!sr && !qty && !ref && !make) return 'section'
  return 'item'
}

function readRow(cells: string[], map: ColumnMap): BomRow | null {
  const get = (f: Field) => (map[f] === undefined ? '' : clean(cells[map[f]!] ?? ''))
  let sr = get('sr')
  let desc = get('desc')
  const qty = get('qty')
  const make = get('make')
  const ref = /^[-–—]+$/.test(get('ref')) ? '' : get('ref')

  // "A.  INCOMER SECTION" merged across the table lands in the first cell only.
  const merged = !desc && filled(cells).length === 1 ? clean(filled(cells)[0]).match(/^([A-Z]{1,2})[.)]\s+(.+)$/) : null
  if (merged) [, sr, desc] = merged
  if (!desc && !ref) return null
  if (isTotalText(desc) || isTotalText(sr)) return null

  const kind = kindOf(sr, qty, ref, make)
  return newRow({ kind, sr: kind === 'section' ? sr.replace(/[.)]$/, '') : sr, ref, desc, qty, make })
}

/** Names rows by number, shortening long lists. */
const rowList = (numbers: number[]) =>
  `${numbers.length === 1 ? 'row' : 'rows'} ${numbers.slice(0, 8).join(', ')}${numbers.length > 8 ? ` and ${numbers.length - 8} more` : ''}`

/** A heading row the reader did not understand would silently mix or lose a panel. */
const looksLikeHeading = (cells: string[]) =>
  cells.some((c) => HEADERS[3][1].test(key(c))) && filled(cells).filter((c) => parseNumber(c) === null).length >= 3

interface Found { rows: BomRow[]; lost: number[]; noQty: number[]; noDesc: number[]; errors: number[]; headings: number[] }
const found = (): Found => ({ rows: [], lost: [], noQty: [], noDesc: [], errors: [], headings: [] })

/** Reads the rows under one heading; offset is the sheet row number of the first one. */
function readBlock(body: string[][], map: ColumnMap, offset: number, out = found()): Found {
  body.forEach((cells, i) => {
    const at = offset + i
    if (!filled(cells).length) return
    if (looksLikeHeading(cells)) return void out.headings.push(at)
    const row = readRow(cells, map)
    if (!row) {
      const value = (f: Field) => (map[f] === undefined ? '' : clean(cells[map[f]!] ?? ''))
      if ((value('qty') || value('make')) && !cells.some(isTotalText)) out.lost.push(at)
      return
    }
    out.rows.push(row)
    if ([row.sr, row.ref, row.desc, row.qty, row.make].some((v) => v.includes('#ERROR'))) out.errors.push(at)
    if (row.kind !== 'item') return
    if (!row.desc) out.noDesc.push(at)
    if (map.qty !== undefined && parseNumber(row.qty) === null) out.noQty.push(at)
  })
  return out
}

function problemsIn(f: Found): string[] {
  const say = (numbers: number[], text: string) => (numbers.length ? [`${text}: ${rowList(numbers)}.`] : [])
  return [
    ...say(f.lost, 'Left out of the bill of material because there is no description'),
    ...say(f.headings, 'Looks like a heading row but was not understood'),
    ...say(f.errors, 'Excel formula error'),
    ...say(f.noQty, 'No readable quantity'),
    ...say(f.noDesc, 'No description'),
  ]
}

/** Splits spreadsheet rows into one table per heading row. */
export function parseRows(rows: string[][]): ParsedRows {
  const headers = rows.flatMap((cells, index) => {
    const map = readHeader(cells)
    return map ? [{ index, map }] : []
  })
  const starts = headers.map((h, i) => titleAbove(rows, h.index, i ? headers[i - 1].index + 1 : 0))
  const all = found()
  const tables: BomTable[] = []
  const problems: string[] = []
  headers.forEach((header, i) => {
    const next = headers[i + 1]
    const end = next ? (starts[i + 1]?.index ?? next.index) : rows.length
    const before = all.rows.length
    readBlock(rows.slice(header.index + 1, end), header.map, header.index + 2, all)
    const block = all.rows.slice(before)
    const at = `the heading in row ${header.index + 1}`
    if (!block.length) return void problems.push(`Nothing could be read under ${at}.`)
    if (header.map.qty === undefined) problems.push(`No Qty column under ${at}.`)
    if (header.map.make === undefined) problems.push(`No Make column under ${at}.`)
    const title = starts[i]?.title ?? ''
    if (!title && headers.length > 1) problems.push(`No panel name above ${at}.`)
    tables.push(newTable({ title, rows: block }))
  })
  // Rows above the first heading are never read, so say so if they look like material.
  const above = rows.slice(0, starts[0]?.index ?? headers[0]?.index ?? 0)
    .flatMap((cells, i) => (filled(cells).length >= 3 && cells.some((c) => parseNumber(c) !== null) ? [i + 1] : []))
  if (above.length) problems.push(`Left out because it is above the first heading row: ${rowList(above)}.`)
  return { tables, recognised: headers.length > 0, problems: [...problems, ...problemsIn(all)] }
}

/** Reads rows with columns chosen by hand. */
export function parseWithMap(rows: string[][], map: ColumnMap): ParsedRows {
  const block = readBlock(rows, map, 1)
  return {
    tables: block.rows.length ? [newTable({ rows: block.rows })] : [],
    recognised: true, problems: problemsIn(block),
  }
}

export function guessColumns(rows: string[][]): ColumnMap {
  const width = Math.max(0, ...rows.map((r) => r.length))
  const stats = Array.from({ length: width }, (_, i) => {
    const values = rows.map((r) => clean(r[i] ?? '')).filter(Boolean)
    return {
      i,
      count: values.length,
      length: values.reduce((n, v) => n + v.length, 0) / (values.length || 1),
      numeric: values.length > 0 && values.every((v) => parseNumber(v) !== null),
      serial: values.length > 0 && values.every((v) => /^([A-Z]{0,2}\d{0,3})[.)]?$/i.test(v)),
    }
  }).filter((s) => s.count)
  const map: ColumnMap = {}
  const text = stats.filter((s) => !s.numeric)
  const desc = text.reduce<(typeof stats)[number] | undefined>((a, b) => (!a || b.length > a.length ? b : a), undefined)
  if (!desc) return map
  map.desc = desc.i
  const before = stats.filter((s) => s.i < desc.i)
  const after = stats.filter((s) => s.i > desc.i)
  const sr = before.find((s) => s.serial)
  if (sr) map.sr = sr.i
  const ref = before.find((s) => s !== sr && !s.numeric)
  if (ref) map.ref = ref.i
  const qty = after.find((s) => s.numeric)
  if (qty) map.qty = qty.i
  const make = after.find((s) => !s.numeric)
  if (make) map.make = make.i
  return map
}

/* ---------- Clipboard ---------- */

function htmlRows(html: string): string[][] | null {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const trs = [...doc.querySelectorAll('tr')]
  if (!trs.length) return null
  const grid: string[][] = trs.map(() => [])
  const taken = new Set<string>()
  trs.forEach((tr, r) => {
    let c = 0
    for (const cell of tr.children) {
      if (!(cell instanceof HTMLTableCellElement)) continue
      while (taken.has(`${r}:${c}`)) c++
      cell.querySelectorAll('br').forEach((br) => br.replaceWith(' '))
      grid[r][c] = clean(cell.textContent ?? '')
      for (let dr = 0; dr < cell.rowSpan; dr++) {
        for (let dc = 0; dc < cell.colSpan; dc++) taken.add(`${r + dr}:${c + dc}`)
      }
      c += cell.colSpan
    }
  })
  return grid.map((row) => Array.from(row, (v) => v ?? ''))
}

/** Tab separated text; Excel quotes cells that hold line breaks. */
export function textRows(text: string): string[][] {
  const rows: string[][] = [['']]
  let quoted = false
  const src = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '')
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    const row = rows[rows.length - 1]
    if (quoted) {
      if (ch !== '"') row[row.length - 1] += ch
      else if (src[i + 1] === '"') { row[row.length - 1] += '"'; i++ }
      else quoted = false
    } else if (ch === '"' && row[row.length - 1] === '' && /"(\t|\n|$)/.test(src.slice(i + 1))) quoted = true
    else if (ch === '\t') row.push('')
    else if (ch === '\n') rows.push([''])
    else row[row.length - 1] += ch
  }
  return rows.map((r) => r.map(clean))
}

/** A pasted price table keeps every column and row; only wholly empty ones are dropped. */
export function trimTable(rows: string[][]): string[][] {
  const width = Math.max(0, ...rows.map((r) => r.length))
  const used = Array.from({ length: width }, (_, c) => c).filter((c) => rows.some((r) => clean(r[c] ?? '')))
  return rows.map((r) => used.map((c) => clean(r[c] ?? ''))).filter((r) => r.some(Boolean))
}

/** Headings that usually belong to the costing sheet, not to the customer. */
export const costingHeadings = (headings: string[]) =>
  headings.filter((h) => /^(dis|disc|discount)%?$|cost|^mrp$|^listprice|^lp$|margin/.test(key(h)))

export function clipboardRows(data: DataTransfer): string[][] {
  const html = data.getData('text/html')
  const rows = (html && htmlRows(html)) || textRows(data.getData('text/plain'))
  return rows.filter((r) => r.some(Boolean))
}
