export type QuoteType = 'product' | 'panels'
export type RowKind = 'section' | 'group' | 'item'

export interface BomRow {
  id: string
  kind: RowKind
  sr: string
  ref: string
  desc: string
  qty: string
  make: string
  /** Selling price per unit. Only used by product quotations with prices in the BOM. */
  unit: string
}

export interface BomTable {
  id: string
  title: string
  qty: string
  unit: string
  rows: BomRow[]
}

export interface PriceLine {
  id: string
  desc: string
  qty: string
  unit: string
}

export interface Term {
  id: string
  label: string
  value: string
}

export interface Picture {
  id: string
  src: string
  width: number
  height: number
}

export interface SolutionPart {
  text: string
  pictures: Picture[]
}

export type SolutionKey = 'requirement' | 'solution' | 'architecture'

/**
 * each:    every panel is listed with its own price
 * total:   every panel is listed, only the grand total carries a price
 * package: one line covers everything in the BOM
 */
export type PriceMode = 'each' | 'total' | 'package'

export interface Body {
  title: string
  subtitle: string
  subject: string
  /** Panel quotations only: industrial automation wording and the requirement and solution section. */
  automation: boolean
  bomIntro: string
  tables: BomTable[]
  showRef: boolean
  /** Product quotations only: prices inside the BOM table instead of a separate price bid. */
  combined: boolean
  priceMode: PriceMode
  packageLine: PriceLine
  extras: PriceLine[]
  /** Typed grand total for the "total" mode. Empty means the sum of the lines. */
  totalOverride: string
  optionalOn: boolean
  optional: PriceLine[]
  notes: string[]
  inclusions: string[]
  exclusions: string[]
  customerScope: string[]
  terms: Term[]
  solutionOn: boolean
  solution: Record<SolutionKey, SolutionPart>
}

export interface Customer {
  name: string
  location: string
  contact: string
  salutation: string
  ref: string
  revision: string
  /** yyyy-mm-dd */
  date: string
  validityDays: string
}

export interface Quote {
  version: 1
  type: QuoteType
  customer: Customer
  bodies: Record<QuoteType, Body>
}

export const TYPE_LABELS: Record<QuoteType, string> = {
  product: 'Product supply',
  panels: 'Panels & automation',
}

export const PAYMENT_OPTIONS = [
  '100% advance against proforma invoice prior to dispatch.',
  '50% advance against a firm Purchase Order; balance against proforma invoice prior to dispatch.',
  '30% advance against a firm Purchase Order; balance within 30 days from the date of invoice, against PDC.',
]

export const REF_PREFIX = 'AS/RJS/K'

export const uid = () => crypto.randomUUID()

export const newRow = (row: Partial<BomRow> = {}): BomRow => ({
  id: uid(), kind: 'item', sr: '', ref: '', desc: '', qty: '', make: '', unit: '', ...row,
})
export const newTable = (table: Partial<BomTable> = {}): BomTable => ({
  id: uid(), title: '', qty: '1', unit: '', rows: [], ...table,
})
export const newLine = (line: Partial<PriceLine> = {}): PriceLine => ({
  id: uid(), desc: '', qty: '1', unit: '', ...line,
})
export const newTerm = (label = '', value = ''): Term => ({ id: uid(), label, value })

/** Reads "24,10,000", "₹ 500", "1 lot" and "500/-". Returns null when there is no usable number. */
export function parseNumber(text: string): number | null {
  const match = text
    .replace(/₹|\bINR\b|\bRs\.?/gi, '')
    .trim()
    .match(/^(\d[\d,]*(?:\.\d+)?|\.\d+)(?:\s*\/-|\s+[a-z.]+|[a-z]+\.?)?$/i)
  if (!match) return null
  const value = Number(match[1].replace(/,/g, ''))
  return Number.isFinite(value) ? value : null
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export function formatInr(value: number): string {
  const n = round2(value)
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  })
}

export function lineAmount(qty: string, unit: string): number | null {
  const q = parseNumber(qty)
  const u = parseNumber(unit)
  return q === null || u === null ? null : round2(q * u)
}

/** Sum of amounts, or null as soon as one is missing, so a partial total is never shown. */
export function sumAmounts(amounts: (number | null)[]): number | null {
  if (!amounts.length) return null
  let sum = 0
  for (const amount of amounts) {
    if (amount === null) return null
    sum += amount
  }
  return round2(sum)
}

export const isCombined = (type: QuoteType, body: Body) => type === 'product' && body.combined
export const priceModeOf = (type: QuoteType, body: Body): PriceMode =>
  type === 'product' ? 'package' : body.priceMode

/** The lines printed in the price bid, in order. */
export function priceLines(type: QuoteType, body: Body): PriceLine[] {
  const extras = body.extras.filter((l) => l.desc.trim() || l.unit.trim())
  if (priceModeOf(type, body) === 'package') return [body.packageLine, ...extras]
  return [
    ...body.tables.map((t) => ({ id: t.id, desc: t.title, qty: t.qty, unit: t.unit })),
    ...extras,
  ]
}

export const itemRows = (table: BomTable) => table.rows.filter((r) => r.kind === 'item')

export const tableAmount = (table: BomTable) =>
  sumAmounts(itemRows(table).map((r) => lineAmount(r.qty, r.unit)))

export function grandTotal(type: QuoteType, body: Body): number | null {
  if (isCombined(type, body)) return sumAmounts(body.tables.map(tableAmount))
  if (priceModeOf(type, body) === 'total' && body.totalOverride.trim()) {
    return parseNumber(body.totalOverride)
  }
  return sumAmounts(priceLines(type, body).map((l) => lineAmount(l.qty, l.unit)))
}

export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return ''
  const month = new Date(y, m - 1, d).toLocaleDateString('en-GB', { month: 'long' })
  return `${String(d).padStart(2, '0')} ${month} ${y}`
}

export function todayIso(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export const refIsComplete = (ref: string) => ref.trim() !== '' && ref.trim() !== REF_PREFIX

export interface Missing {
  label: string
  /** id of the form element to jump to */
  target: string
}

/** Everything that would still print as a [ blank ] in the document. */
export function findMissing(quote: Quote): Missing[] {
  const { type, customer: c } = quote
  const body = quote.bodies[type]
  const out: Missing[] = []
  const need = (ok: unknown, label: string, target: string) => {
    if (!ok) out.push({ label, target })
  }
  need(c.name.trim(), 'Customer name', 'customer-name')
  need(c.location.trim(), 'Site / location', 'customer-location')
  need(c.contact.trim(), 'Contact person', 'customer-contact')
  need(refIsComplete(c.ref), 'Proposal reference', 'customer-ref')
  need(c.revision.trim(), 'Revision', 'customer-revision')
  need(formatDate(c.date), 'Date', 'customer-date')
  need(c.validityDays.trim(), 'Offer validity', 'customer-validity')
  need(body.title.trim(), 'Cover title', 'cover-title')
  need(body.subject.trim(), 'Letter subject', 'cover-subject')
  need(body.tables.some((t) => t.rows.length), 'Bill of material', 'bom')
  if (type !== 'product') {
    const untitled = body.tables.filter((t) => !t.title.trim()).length
    need(!untitled, `Name for ${untitled} panel${untitled === 1 ? '' : 's'}`, 'bom')
  }
  if (isCombined(type, body)) {
    const open = body.tables.flatMap(itemRows).filter((r) => lineAmount(r.qty, r.unit) === null).length
    need(!open, `Price or quantity for ${open} item${open === 1 ? '' : 's'}`, 'bom')
  } else if (priceModeOf(type, body) === 'total') {
    need(grandTotal(type, body) !== null, 'Grand total', 'price')
  } else {
    const open = priceLines(type, body).filter((l) => lineAmount(l.qty, l.unit) === null).length
    need(!open, `Price or quantity for ${open} line${open === 1 ? '' : 's'}`, 'price')
  }
  if (body.optionalOn) {
    const open = body.optional.filter((l) => lineAmount(l.qty, l.unit) === null).length
    need(!open, `Price for ${open} optional item${open === 1 ? '' : 's'}`, 'price')
  }
  const emptyTerms = body.terms.filter((t) => t.label.trim() && !t.value.trim()).length
  need(!emptyTerms, `Text for ${emptyTerms} commercial term${emptyTerms === 1 ? '' : 's'}`, 'terms')
  return out
}
