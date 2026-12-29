import {
  newLine, newRow, newTable, parseNumber,
  type BomRow, type BomTable, type PriceLine, type RowKind,
} from './model'

export type Field = 'sr' | 'ref' | 'desc' | 'qty' | 'make' | 'unit' | 'amount'
export type ColumnMap = Partial<Record<Field, number>>

export interface ParsedRows {
  tables: BomTable[]
  /** Items listed under their own heading below the panels, outside any panel. */
  loose: PriceLine[]
  /** False when no heading row was recognised and the columns must be chosen by hand. */
  recognised: boolean
  /** True when discount or cost columns were seen, so rates were left out on purpose. */
  hasCosting: boolean
  /** Rows whose pasted amount differs from quantity x unit price. */
  mismatches: number
}

const clean = (text: string) => text.replace(/\s+/g, ' ').trim()
const key = (text: string) => text.toLowerCase().replace(/[^a-z0-9%]/g, '')

const HEADERS: [Field, RegExp][] = [
  ['sr', /^(s|sr|sl|si|srl|serial|item)?(no|number|nos)$|^(s|sr|sl)$/],
  ['ref', /^(ref|part|cat|catalogue|catalog|catalouge|model|product|ordering|material|article)(no|number|code|ref|reference|refno|referenceno)$|^(ref|reference|mlfb|model|partreference)$/],
  ['desc', /^(item|product|material)?(particulars?|descriptions?)(of.*)?$|^(material|itemname|productname)$/],
  ['qty', /^(total)?(qty|quantity|qnty)(nos|no|inno|innos)?$/],
  ['make', /^(make|brand|manufacturer)s?$/],
  ['amount', /^(total|net)?(amount|value)(inr|rs)?$|^(totalprice|total)(inr|rs)?$/],
  ['unit', /^(unit|net|selling)(price|rate)(inr|rs)?$/],
]
const FALLBACK_UNIT = /^(rate|price)(inr|rs)?$/
const COSTING = /^(dis|disc|discount)%?$|cost|^mrp$|^listprice|^lp$|margin/

function readHeader(cells: string[]): { map: ColumnMap; costing: boolean } | null {
  const keys = cells.map(key)
  const map: ColumnMap = {}
  keys.forEach((k, i) => {
    const field = k && HEADERS.find(([f, re]) => map[f] === undefined && re.test(k))?.[0]
    if (field) map[field] = i
  })
  if (map.unit === undefined) {
    const i = keys.findIndex((k) => FALLBACK_UNIT.test(k))
    if (i >= 0) map.unit = i
  }
  if (map.desc === undefined) return null
  if (map.qty === undefined && map.sr === undefined && map.make === undefined) return null
  const costing = keys.some((k) => COSTING.test(k))
  // Rates that sit next to a discount are purchase costs. They must never reach a customer.
  if (costing) {
    delete map.unit
    delete map.amount
  }
  return { map, costing }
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

function readRow(cells: string[], map: ColumnMap): { row: BomRow; mismatch: boolean } | null {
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
  let unit = get('unit')
  const amount = parseNumber(get('amount'))
  const q = parseNumber(qty)
  const u = parseNumber(unit)
  if (u === null && amount !== null && q) unit = String(Math.round((amount / q) * 100) / 100)
  const mismatch = u !== null && q !== null && amount !== null && Math.abs(u * q - amount) > 1
  return {
    row: newRow({ kind, sr: kind === 'section' ? sr.replace(/[.)]$/, '') : sr, ref, desc, qty, make, unit }),
    mismatch,
  }
}

function readBlock(rows: string[][], map: ColumnMap) {
  const parsed = rows.map((r) => readRow(r, map)).filter((r) => r !== null)
  return { rows: parsed.map((p) => p.row), mismatches: parsed.filter((p) => p.mismatch).length }
}

/** Splits spreadsheet rows into one table per heading row. */
export function parseRows(rows: string[][]): ParsedRows {
  const headers = rows.flatMap((cells, index) => {
    const header = readHeader(cells)
    return header ? [{ index, ...header }] : []
  })
  const result: ParsedRows = {
    tables: [], loose: [], recognised: headers.length > 0,
    hasCosting: headers.some((h) => h.costing), mismatches: 0,
  }
  const starts = headers.map((h, i) => titleAbove(rows, h.index, i ? headers[i - 1].index + 1 : 0))
  headers.forEach((header, i) => {
    const next = headers[i + 1]
    const end = next ? (starts[i + 1]?.index ?? next.index) : rows.length
    const body = rows.slice(header.index + 1, end)
    const block = readBlock(body, header.map)
    if (!block.rows.length) return
    result.mismatches += block.mismatches
    const title = starts[i]?.title ?? ''
    if (!title && header.costing && result.tables.some((t) => t.title)) {
      result.loose.push(...looseLines(rows[header.index], body, header.map))
    } else {
      result.tables.push(newTable({ title, rows: block.rows }))
    }
  })
  return result
}

/**
 * Loose material below the panels. Its unit price is used only when it is the listed
 * rate or higher; a price below the listed rate is a discounted purchase cost.
 */
function looseLines(header: string[], body: string[][], map: ColumnMap): PriceLine[] {
  const keys = header.map(key)
  const listed = keys.findIndex((k) => /^(mrp|rate|listprice|lp)$/.test(k))
  const unit = keys.findIndex((k) => /^unit(price|rate)$/.test(k))
  return body.flatMap((cells) => {
    const parsed = readRow(cells, map)
    if (!parsed || parsed.row.kind !== 'item') return []
    const rate = parseNumber(cells[listed] ?? '')
    const price = parseNumber(cells[unit] ?? '')
    const usable = rate !== null && price !== null && rate > 0 && price > rate
    return [newLine({
      desc: parsed.row.desc,
      qty: parsed.row.qty || '1',
      unit: usable ? String(Math.round(price)) : '',
    })]
  })
}

/** Reads rows with columns chosen by hand. */
export function parseWithMap(rows: string[][], map: ColumnMap): ParsedRows {
  const block = readBlock(rows, map)
  return {
    tables: block.rows.length ? [newTable({ rows: block.rows })] : [],
    loose: [], recognised: true, hasCosting: false, mismatches: block.mismatches,
  }
}

/** Best guess for the column chooser. Prices are left for the person to assign. */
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

export function toPriceLines(tables: BomTable[]): PriceLine[] {
  return tables.flatMap((t) => t.rows.filter((r) => r.kind !== 'section')).map((r) =>
    newLine({ desc: [r.ref, r.desc].filter(Boolean).join(', '), qty: r.qty || '1', unit: r.unit }))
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

export function clipboardRows(data: DataTransfer): string[][] {
  const html = data.getData('text/html')
  const rows = (html && htmlRows(html)) || textRows(data.getData('text/plain'))
  return rows.filter((r) => r.some(Boolean))
}
