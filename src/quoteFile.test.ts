import { readFile } from 'node:fs/promises'
import { unzipSync, zipSync } from 'fflate'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { newQuote } from './defaults'
import { buildDocument } from './document'
import { exportDocx } from './exportDocx'
import { exportPdf } from './exportPdf'
import { newLine, newRow, newTable, type Body, type PriceMode, type Quote, type QuoteType } from './model'
import { encodeQuote, readQuoteFile, shareable } from './quoteFile'

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpEsQAAAABJRU5ErkJggg=='

/** A quote with something to hide in every field that may not be printed. */
function quote(type: QuoteType, change: Partial<Body> = {}): Quote {
  const q = newQuote(type)
  q.customer = { ...q.customer, name: 'Acme ₹ कंपनी', ref: 'AS/RJS/K123' }
  for (const other of Object.values(q.bodies)) other.title = 'HIDDEN-other-type'
  const table = (title: string) => newTable({
    title, qty: '2', unit: '1000 HIDDEN',
    rows: [
      newRow({ kind: 'section', sr: 'A', desc: 'Incomer', ref: 'HIDDEN-section', qty: 'HIDDEN-section', make: 'HIDDEN-section', unit: '7770001' }),
      newRow({ kind: 'group', desc: 'Feeders', ref: 'REF-group', unit: '7770002' }),
      newRow({ sr: '1', desc: 'ACB', ref: 'REF-1', qty: '3', make: 'Schneider', unit: '500' }),
    ],
  })
  q.bodies[type] = {
    ...q.bodies[type],
    title: 'Panels for Acme',
    tables: [table('P1'), table('P2')],
    packageLine: newLine({ desc: 'Everything', qty: '1 lot', unit: '9000' }),
    extras: [newLine({ desc: 'Cartage', unit: '250' }), newLine({ unit: 'HIDDEN-tbc' }), newLine({ qty: 'HIDDEN-empty' })],
    totalOverride: 'HIDDEN-override',
    optional: [newLine({ desc: 'Spare', unit: '40' })],
    solution: {
      requirement: { text: 'आवश्यकता ₹\n- one', pictures: [{ id: 'p', src: PIXEL, width: 1, height: 1 }] },
      solution: { text: 'Solution-text', pictures: [] },
      architecture: { text: '', pictures: [] },
    },
    ...change,
  }
  return q
}

const printed = (q: Quote) => JSON.stringify(buildDocument(q), (key, value) => (key === 'id' ? undefined : value))

function check(q: Quote, hidden: string[] = []) {
  const shared = shareable(q)
  expect(printed(shared)).toBe(printed(q))
  const json = JSON.stringify(shared)
  for (const value of ['HIDDEN', '777000', ...hidden]) expect(json).not.toContain(value)
  return shared.bodies[q.type]
}

describe('shareable', () => {
  it.each([false, true])('product, combined %s', (combined) => {
    const body = check(
      quote('product', { combined, inclusions: ['HIDDEN-scope'], automation: true, solutionOn: true }),
      ['आवश्यकता', 'Solution-text', ...(combined ? ['Everything', 'Cartage', '9000'] : ['"500"'])],
    )
    expect(body.tables[0].unit).toBe('')
  })

  it.each<PriceMode>(['each', 'total', 'package'])('panels, %s', (priceMode) => {
    const body = check(
      quote('panels', { priceMode }),
      ['"500"', 'Solution-text', ...(priceMode === 'total' ? ['9000', '"250"', '"1000"'] : []), ...(priceMode === 'package' ? ['"1000"'] : ['Everything'])],
    )
    expect(body.totalOverride).toBe('')
  })

  it('keeps only the grand total in total mode', () => {
    const q = quote('panels', { priceMode: 'total', totalOverride: '₹ 5,00,000 HIDDEN', extras: [] })
    check(q)
    q.bodies.panels.totalOverride = '₹ 5,00,000'
    expect(check(q, ['9000']).totalOverride).toBe('500000')
    q.bodies.panels.totalOverride = ''
    expect(check(q, ['"1000"']).totalOverride).toBe('4000')
  })

  it.each([false, true])('references %s', (showRef) => {
    check(quote('panels', { showRef }), showRef ? [] : ['REF-'])
  })

  it.each([false, true])('solution %s, optional %s', (on) => {
    const q = quote('panels', { automation: true, solutionOn: on, optionalOn: on })
    check(q, on ? [] : ['Solution-text', PIXEL, 'Spare'])
    expect(printed(shareable(q)).includes('Solution-text')).toBe(on)
  })

  it('drops the solution when automation is off', () => {
    check(quote('panels', { automation: false, solutionOn: true }), ['Solution-text', PIXEL])
  })
})

describe('files', () => {
  beforeAll(() => {
    vi.stubGlobal('window', { location: { origin: 'http://app.test' } })
    vi.stubGlobal('fetch', async (url: string) =>
      new Response(await readFile(`public${new URL(url, 'http://app.test').pathname}`)))
    vi.stubGlobal('FileReader', class {
      result = ''
      onload = () => {}
      async readAsDataURL(blob: Blob) {
        this.result = `data:image/png;base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`
        this.onload()
      }
    })
  })
  afterAll(() => { vi.unstubAllGlobals() })

  const q = shareable(quote('panels', { automation: true, solutionOn: true }))
  // Big enough to be split over several chunks on the way out.
  q.bodies.panels.notes = Array.from({ length: 3000 }, (_, i) => `नोट ${i} ₹ <&>"'`)

  it('reads a saved quote file', async () => {
    expect(await readQuoteFile(new Blob([encodeQuote(q)]))).toEqual(q)
    expect(await readQuoteFile(new Blob([`\ufeff${encodeQuote(q)}\n`]))).toEqual(q)
  })

  it('reads back a Word file, also when zipped again', { timeout: 30_000 }, async () => {
    const docx = await exportDocx(buildDocument(q), 'Test', encodeQuote(q))
    expect(await readQuoteFile(docx)).toEqual(q)
    const again = zipSync(unzipSync(new Uint8Array(await docx.arrayBuffer())))
    expect(await readQuoteFile(new Blob([again as Uint8Array<ArrayBuffer>]))).toEqual(q)
    await expect(readQuoteFile(await exportDocx(buildDocument(q), 'Test'))).rejects.toThrow('no quotation data')
  })

  it('reads back a PDF file without listing an attachment', { timeout: 30_000 }, async () => {
    const pdf = await exportPdf(buildDocument(q), 'Test', encodeQuote(q))
    expect(await readQuoteFile(pdf)).toEqual(q)
    const raw = Buffer.from(await pdf.arrayBuffer()).toString('latin1')
    expect(raw).not.toContain('/EmbeddedFiles')
    expect(raw.trimEnd().endsWith('%%EOF')).toBe(true)
    await expect(readQuoteFile(await exportPdf(buildDocument(q), 'Test'))).rejects.toThrow('no quotation data')
  })

  it('rejects other and damaged files', async () => {
    await expect(readQuoteFile(new Blob(['hello']))).rejects.toThrow('no quotation data')
    await expect(readQuoteFile(new Blob(['%PDF-1.3 nothing']))).rejects.toThrow('no quotation data')
    await expect(readQuoteFile(new Blob(['PK broken']))).rejects.toThrow('damaged')
    await expect(readQuoteFile(new Blob([encodeQuote(q).slice(0, 50)]))).rejects.toThrow('damaged')
  })
})
