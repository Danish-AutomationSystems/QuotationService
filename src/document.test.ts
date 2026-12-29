import { describe, expect, it } from 'vitest'
import { newQuote } from './defaults'
import { buildDocument, fileName, type Block } from './document'
import { findMissing, formatDate, newRow, newTable, parseNumber, type Quote, type QuoteType } from './model'

function quote(type: QuoteType, change: Partial<Quote['bodies'][QuoteType]> = {}): Quote {
  const q = newQuote(type)
  q.bodies[type] = { ...q.bodies[type], ...change }
  return q
}
const headings = (blocks: Block[]) => blocks.filter((b) => b.type === 'heading').map((b) => b.text)
const tables = (blocks: Block[]) => blocks.filter((b) => b.type === 'table')
const panels = () => [
  newTable({ title: 'P1', rows: [newRow({ sr: '1', desc: 'ACB', ref: 'REF-1', qty: '1', make: 'Schneider' })] }),
  newTable({ title: 'P2', rows: [newRow({ desc: 'MCB', qty: '1' })] }),
]

describe('numbers', () => {
  it('reads quantities and dates', () => {
    expect(['24,10,000', '₹ 500', '1 lot', '500/-', '10 Nos.', '', 'TBC', '12-14'].map(parseNumber)).toEqual([2410000, 500, 1, 500, 10, null, null, null])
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

  const table = [['Sr.', 'Description', 'Price (INR)'], ['1', 'Panel set', '41,60,988'], ['2', 'Spares', '200']]

  it('prints the pasted price table as it is, without calculating', () => {
    const price = tables(buildDocument(quote('panels', { tables: panels(), priceTable: table }))).at(-1)!
    expect(price.columns.map((c) => c.title)).toEqual(table[0])
    expect(price.columns.reduce((n, c) => n + c.width, 0)).toBe(9638)
    expect(price.rows.map((r) => r.cells)).toEqual(table.slice(1))
  })

  it('adds the typed grand total only when asked', () => {
    const price = tables(buildDocument(quote('panels', { priceTable: table, grandTotalOn: true, grandTotal: '42 lakh' }))).at(-1)!
    expect(price.rows.at(-1)).toEqual({ style: 'total', cells: ['', 'Grand Total (INR)', '42 lakh'] })
    expect(findMissing(quote('panels', { priceTable: table, grandTotalOn: true })).map((m) => m.label)).toContain('Grand total')
  })

  it('shows references only when asked and fills the page width', () => {
    for (const showRef of [true, false]) {
      const bom = tables(buildDocument(quote('panels', { tables: panels(), showRef })))[0]
      expect(JSON.stringify(bom).includes('REF-1')).toBe(showRef)
      expect(bom.columns.reduce((n, c) => n + c.width, 0)).toBe(9638)
      expect(bom.rows.every((r) => r.style === 'section' || r.cells.length === bom.columns.length)).toBe(true)
    }
  })

  it('uses the price table as the bill of material when combined', () => {
    const list = tables(buildDocument(quote('product', { combined: true, priceTable: table, tables: panels() })))
    expect(list).toHaveLength(1)
    expect(JSON.stringify(list)).not.toContain('ACB')
  })

  it('is signed by the managing director', () => {
    for (const type of ['product', 'panels'] as const) {
      expect(JSON.stringify(buildDocument(quote(type)))).toContain('Ajay Neb')
    }
  })
})

it('lists what is missing and clears when filled', () => {
  const q = quote('panels', { tables: panels(), priceTable: [['Description', 'Amount'], ['Panels', '100']] })
  expect(findMissing(q).map((m) => m.label)).toEqual(['Customer name', 'Site / location', 'Contact person', 'Proposal reference'])
  Object.assign(q.customer, { name: 'M/s A/B: Ltd', location: 'Pune', contact: 'Ms. X', ref: 'AS/RJS/K1' })
  expect(findMissing(q)).toEqual([])
  expect(fileName(q, 'pdf')).toBe('Quotation - M s A B Ltd - K1 - R0.pdf')
})
