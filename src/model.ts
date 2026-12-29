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
}

export interface BomTable {
  id: string
  title: string
  rows: BomRow[]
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
  /** The price table exactly as pasted; the first row holds the headings. */
  priceTable: string[][]
  grandTotalOn: boolean
  /** Typed by hand; nothing is calculated. */
  grandTotal: string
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
  id: uid(), kind: 'item', sr: '', ref: '', desc: '', qty: '', make: '', ...row,
})
export const newTable = (table: Partial<BomTable> = {}): BomTable => ({
  id: uid(), title: '', rows: [], ...table,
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

export const isCombined = (type: QuoteType, body: Body) => type === 'product' && body.combined

export const itemRows = (table: BomTable) => table.rows.filter((r) => r.kind === 'item')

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
  if (!isCombined(type, body)) {
    need(body.tables.some((t) => t.rows.length), 'Bill of material', 'bom')
    if (type !== 'product') {
      const untitled = body.tables.filter((t) => !t.title.trim()).length
      need(!untitled, `Name for ${untitled} panel${untitled === 1 ? '' : 's'}`, 'bom')
    }
  }
  need(body.priceTable.length > 1, 'Price table', 'price')
  if (body.grandTotalOn) need(body.grandTotal.trim(), 'Grand total', 'price')
  const emptyTerms = body.terms.filter((t) => t.label.trim() && !t.value.trim()).length
  need(!emptyTerms, `Text for ${emptyTerms} commercial term${emptyTerms === 1 ? '' : 's'}`, 'terms')
  return out
}
