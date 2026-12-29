import { describe, expect, it } from 'vitest'
import { newQuote } from './defaults'
import { buildDocument, fileName, type Block } from './document'
import { findMissing, formatDate, formatInr, newLine, newRow, newTable, parseNumber, type Quote, type QuoteType } from './model'

function quote(type: QuoteType, change: Partial<Quote['bodies'][QuoteType]> = {}): Quote {
  const q = newQuote(type)
  q.bodies[type] = { ...q.bodies[type], ...change }
  return q
}
const headings = (blocks: Block[]) => blocks.filter((b) => b.type === 'heading').map((b) => b.text)
const tables = (blocks: Block[]) => blocks.filter((b) => b.type === 'table')
const panels = () => [
  newTable({ title: 'P1', unit: '4160988', rows: [newRow({ sr: '1', desc: 'ACB', ref: 'REF-1', qty: '1', make: 'Schneider' })] }),
  newTable({ title: 'P2', qty: '2', unit: '100', rows: [newRow({ desc: 'MCB', qty: '1' })] }),
]

describe('numbers', () => {
  it('reads and writes Indian amounts', () => {
    expect(['24,10,000', '₹ 500', '1 lot', '500/-', '10 Nos.', '', 'TBC', '12-14'].map(parseNumber)).toEqual([2410000, 500, 1, 500, 10, null, null, null])
    expect(formatInr(8831207)).toBe('88,31,207')
    expect(formatInr(10.5)).toBe('10.50')
    expect(formatDate('2026-12-05')).toBe('05 December 2026')
  })
})

describe('document', () => {
  it('numbers sections for each type', () => {
    expect(headings(buildDocument(quote('product')))).toEqual([
      '1.  About Automation Systems', '2.  Bill of Material (Annexure I)', '3.  Price Bid (Annexure II)',
      '4.  Commercial Terms & Conditions (Annexure III)',
    ])
    expect(headings(buildDocument(quote('product', { combined: true })))[2]).toBe('3.  Commercial Terms & Conditions (Annexure II)')
    const q = quote('panels', { automation: true, solutionOn: true })
    expect(headings(buildDocument(q))[1]).toBe('2.  Bill of Material (Annexure I)')
    q.bodies.panels.solution.requirement.text = 'Automate the line'
    expect(headings(buildDocument(q))[1]).toBe('2.  Your Requirement & Our Solution')
    q.bodies.panels.automation = false
    expect(headings(buildDocument(q))[1]).toBe('2.  Bill of Material (Annexure I)')
  })

  it('shows each panel price with extra lines', () => {
    const price = tables(buildDocument(quote('panels', { tables: panels(), extras: [newLine({ desc: 'Meter', unit: '50' })] }))).at(-1)!
    expect(price.rows.map((r) => r.cells.at(-1))).toEqual(['41,60,988', '200', '50', '41,61,238'])
  })

  it('prints only the total in total mode', () => {
    const price = tables(buildDocument(quote('panels', { tables: panels(), priceMode: 'total' }))).at(-1)!
    expect(price.columns.map((c) => c.title)).toEqual(['Sr.', 'Description', 'Qty'])
    expect(JSON.stringify(price.rows)).not.toContain('41,60,988')
    expect(price.rows.at(-1)!.cells).toEqual(['', 'Grand Total (INR)', '41,61,188'])
  })

  it('never prints a partial total', () => {
    const list = panels()
    list[1].unit = ''
    expect(tables(buildDocument(quote('panels', { tables: list }))).at(-1)!.rows.at(-1)!.cells.at(-1)).toBe('[ Amount ]')
  })

  it('shows references only when asked and fills the page width', () => {
    for (const showRef of [true, false]) {
      const bom = tables(buildDocument(quote('panels', { tables: panels(), showRef })))[0]
      expect(JSON.stringify(bom).includes('REF-1')).toBe(showRef)
      expect(bom.columns.reduce((n, c) => n + c.width, 0)).toBe(9638)
      expect(bom.rows.every((r) => r.style === 'section' || r.cells.length === bom.columns.length)).toBe(true)
    }
  })

  it('puts prices in the bill of material when combined', () => {
    const list = [newTable({ rows: [newRow({ desc: 'Drive', qty: '2', unit: '1,000' })] })]
    const [bom, ...rest] = tables(buildDocument(quote('product', { combined: true, tables: list })))
    expect(rest).toHaveLength(0)
    expect(bom.rows.map((r) => r.cells.at(-1))).toEqual(['2,000', '2,000'])
  })

  it('is signed by the managing director', () => {
    for (const type of ['product', 'panels'] as const) {
      expect(JSON.stringify(buildDocument(quote(type)))).toContain('Ajay Neb')
    }
  })
})

it('lists what is missing and clears when filled', () => {
  const q = quote('panels', { tables: panels() })
  expect(findMissing(q).map((m) => m.label)).toEqual(['Customer name', 'Site / location', 'Contact person', 'Proposal reference'])
  Object.assign(q.customer, { name: 'M/s A/B: Ltd', location: 'Pune', contact: 'Ms. X', ref: 'AS/RJS/K1' })
  expect(findMissing(q)).toEqual([])
  expect(fileName(q, 'pdf')).toBe('Quotation - M s A B Ltd - K1 - R0.pdf')
})
