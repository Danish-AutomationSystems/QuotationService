import { newQuote } from './defaults'
import {
  formatDate, grandTotal, isCombined, parseNumber, priceLines, priceModeOf,
  type Body, type BomRow, type PriceLine, type Quote, type SolutionPart,
} from './model'

/** Saved quote files, and the quote data carried invisibly by the exported Word and PDF. */

const PREFIX = 'ASQUOTE1:'
export const DOCX_NAMESPACE = 'urn:automationsystems:quote'
const MAX_BYTES = 100 * 1024 * 1024

/**
 * The quote with everything that is not printed removed, for files that go to customers.
 * It must print the same document as the original; see buildDocument.
 */
export function shareable(quote: Quote): Quote {
  const { type, customer: c } = quote
  return {
    version: 1,
    type,
    customer: {
      name: c.name, location: c.location, contact: c.contact, salutation: c.salutation, ref: c.ref,
      revision: c.revision, date: /^\d{4}-\d{2}-\d{2}$/.test(c.date) && formatDate(c.date) ? c.date : '', validityDays: c.validityDays,
    },
    bodies: { ...newQuote(type).bodies, [type]: shareableBody(quote) },
  }
}

/** A printed price as a bare number, so that no words typed around it travel along. */
const price = (text: string) => String(parseNumber(text) ?? '')

function shareableBody(quote: Quote): Body {
  const { type } = quote
  const body = quote.bodies[type]
  const blank = newQuote(type).bodies[type]
  const panels = type === 'panels'
  const combined = isCombined(type, body)
  const mode = priceModeOf(type, body)
  const total = !combined && mode === 'total' ? grandTotal(type, body) : null
  const showPrices = mode !== 'total'

  const line = (l: PriceLine): PriceLine => ({
    id: l.id, desc: l.desc, qty: l.qty,
    // An extra line with a price but no description is printed, so it must not become empty.
    unit: (showPrices && price(l.unit)) || (!l.desc.trim() && l.unit.trim() ? '-' : ''),
  })
  const row = (r: BomRow): BomRow => {
    const section = r.kind === 'section'
    return {
      id: r.id, kind: r.kind, sr: r.sr, desc: r.desc,
      ref: !section && body.showRef ? r.ref : '',
      qty: section ? '' : r.qty,
      make: section ? '' : r.make,
      unit: combined && r.kind === 'item' ? price(r.unit) : '',
    }
  }
  // Panel prices are printed only when each panel, or the grand total alone, is listed.
  const tablesListed = !combined && mode !== 'package'
  const solutionShown = panels && body.automation && body.solutionOn
    && Object.values(body.solution).some((p) => p.text.trim() || p.pictures.length)
  const part = ({ text, pictures }: SolutionPart): SolutionPart => ({
    text, pictures: pictures.map(({ id, src, width, height }) => ({ id, src, width, height })),
  })
  const listed = (items: string[]) => items.filter((i) => i.trim())
  const optionalShown = body.optionalOn && body.optional.length > 0
  const usesPackageLine = !combined && mode === 'package'

  return {
    title: body.title,
    subtitle: body.subtitle,
    subject: body.subject,
    automation: panels && body.automation,
    bomIntro: body.bomIntro,
    tables: body.tables.map((t) => ({
      id: t.id,
      title: t.title,
      qty: tablesListed ? t.qty : '1',
      unit: tablesListed && showPrices ? price(t.unit) : '',
      rows: t.rows.map(row),
    })),
    showRef: body.showRef,
    combined,
    priceMode: panels ? body.priceMode : blank.priceMode,
    packageLine: usesPackageLine ? line(body.packageLine) : blank.packageLine,
    // priceLines has already dropped the empty extras; they follow the package line or the tables.
    extras: combined ? [] : priceLines(type, body).slice(mode === 'package' ? 1 : body.tables.length).map(line),
    totalOverride: total === null ? '' : String(total),
    optionalOn: optionalShown,
    optional: optionalShown
      ? body.optional.map((l) => ({ id: l.id, desc: l.desc, qty: l.qty, unit: price(l.unit) }))
      : [],
    notes: listed(body.notes),
    inclusions: panels ? listed(body.inclusions) : blank.inclusions,
    exclusions: panels ? listed(body.exclusions) : blank.exclusions,
    customerScope: panels ? listed(body.customerScope) : blank.customerScope,
    terms: body.terms.filter((t) => t.label.trim()).map(({ id, label, value }) => ({ id, label, value })),
    solutionOn: solutionShown,
    solution: solutionShown
      ? {
          requirement: part(body.solution.requirement),
          solution: part(body.solution.solution),
          architecture: part(body.solution.architecture),
        }
      : blank.solution,
  }
}

export const encodeQuote = (quote: Quote): string => PREFIX + JSON.stringify(quote)

export function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

const NO_DATA = 'This file has no quotation data in it.'
const DAMAGED = 'The quotation data in this file is damaged.'

/** Reads a saved quote file, or a Word or PDF file exported by this app. The result is not yet validated. */
export async function readQuoteFile(file: Blob): Promise<unknown> {
  if (file.size > MAX_BYTES) throw new Error('This file is too large.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const start = new TextDecoder().decode(bytes.subarray(0, 64))
  const data = start.startsWith('%PDF') ? await fromPdf(bytes)
    : start.startsWith('PK') ? await fromDocx(bytes)
    : new TextDecoder().decode(bytes).trimStart()
  if (!data?.startsWith(PREFIX)) throw new Error(NO_DATA)
  let value: unknown
  try {
    value = JSON.parse(data.slice(PREFIX.length))
  } catch {
    throw new Error(DAMAGED)
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(DAMAGED)
  return value
}

async function fromDocx(bytes: Uint8Array): Promise<string | null> {
  const { unzipSync } = await import('fflate')
  try {
    let size = 0
    // fflate never unpacks more than the size the zip declares, so this caps the memory used.
    const parts = unzipSync(bytes, {
      filter: (f) => {
        if (!/^customXml\/item\d*\.xml$/i.test(f.name)) return false
        size += f.originalSize
        if (size > MAX_BYTES) throw new Error(DAMAGED)
        return true
      },
    })
    for (const part of Object.values(parts)) {
      // Word may save the part again in another encoding.
      const encoding = part[0] === 0xff && part[1] === 0xfe ? 'utf-16le' : part[0] === 0xfe && part[1] === 0xff ? 'utf-16be' : 'utf-8'
      const xml = new TextDecoder(encoding).decode(part)
      if (!xml.includes(DOCX_NAMESPACE)) continue
      const payload = xml.match(/>\s*([A-Za-z0-9+/]+=*)\s*</)
      if (!payload) throw new Error(DAMAGED)
      return new TextDecoder().decode(Uint8Array.from(atob(payload[1]), (ch) => ch.charCodeAt(0)))
    }
    return null
  } catch {
    throw new Error(DAMAGED)
  }
}

/** The data is an embedded file, which the PDF holds as one compressed stream. */
async function fromPdf(bytes: Uint8Array): Promise<string | null> {
  // One character per byte, so positions in the text are positions in the file.
  const raw = new TextDecoder('latin1').decode(bytes)
  // After the dictionary only: "stream" also ends the embedded file's type, "octet-stream".
  const opening = /(?<=>>\s{0,4})stream\r?\n/g
  while (opening.exec(raw)) {
    const from = opening.lastIndex
    let to = raw.indexOf('endstream', from)
    if (to < 0) break
    opening.lastIndex = to
    if (raw[to - 1] === '\n') to--
    const data = await inflateQuote(bytes.slice(from, to))
    if (data) return data
  }
  return null
}

/** Unpacks a stream, giving up as soon as it turns out to be something else, such as a font. */
async function inflateQuote(packed: Uint8Array<ArrayBuffer>): Promise<string | null> {
  const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  let found = false
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > MAX_BYTES) throw new Error(DAMAGED)
      text += decoder.decode(value, { stream: true })
      found = text.startsWith(PREFIX)
      if (!found && text.length >= PREFIX.length) break
    }
  } catch {
    if (found) throw new Error(DAMAGED)
    return null
  }
  if (found) return text + decoder.decode()
  await reader.cancel().catch(() => {})
  return null
}
