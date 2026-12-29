import { describe, expect, it } from 'vitest'
import { newTable } from './model'
import { guessColumns, parseRows, parseWithMap, textRows } from './parse'
import { applySummary } from './workbook'

const HEAD = ['SR. NO.', 'PARTICULARS', 'QTY.', 'RATE', 'DIS%', 'UNIT PRICE', 'AMOUNT', 'REF. NO.', 'MAKE', '']
const costing = [
  ['1', 'MAIN PANEL'],
  HEAD,
  ['A', 'INCOMER SECTION'],
  ['A1', 'I/C 800A ACB', '1'],
  ['1', '800A   ACB', '1', '1000', '60', '400', '400', 'REF-1', 'Schneider', 'rough note'],
  ['2', 'NEUTRAL LINK', '2', '60', '0', '60', '120', '-', 'Reputed'],
  ['', '', '', '1060', '', 'TOTAL', '520'],
  [],
  ['2', 'STREET PANEL'],
  HEAD,
  ['1', 'MCB', '4', '500', '70', '150', '600', 'A9N', 'Schneider'],
  ['', '', '', '500', '', 'TOTAL', '600'],
]

describe('costing sheets', () => {
  it('splits panels and classifies rows', () => {
    const { tables, hasCosting } = parseRows(costing)
    expect(hasCosting).toBe(true)
    expect(tables.map((t) => t.title)).toEqual(['MAIN PANEL', 'STREET PANEL'])
    expect(tables[0].rows.map((r) => r.kind)).toEqual(['section', 'group', 'item', 'item'])
    expect(tables[0].rows[2]).toMatchObject({ sr: '1', desc: '800A ACB', qty: '1', ref: 'REF-1', make: 'Schneider' })
    expect(tables[0].rows[3].ref).toBe('')
    expect(tables[1].rows).toHaveLength(1)
  })

  it('never carries rates, discounts, costs or rough notes', () => {
    const { tables } = parseRows(costing)
    expect(tables.every((t) => t.unit === '' && t.rows.every((r) => r.unit === ''))).toBe(true)
    expect(JSON.stringify(tables.map((t) => t.rows.map((r) => ({ ...r, id: '' }))))).not.toMatch(/rough|1000|"400"/)
  })

  it('treats items under their own heading as loose lines, priced only above the listed rate', () => {
    const loose = (discounted: string) => parseRows([
      ...costing, [], ['S.NO', 'Description', 'Qty', 'MRP', 'DIS%', 'UNIT PRICE', 'Amount', 'Part.ref', 'Make'],
      ['1', 'METER', '1', '100', '15', discounted, discounted, 'M1', 'Schneider'],
    ])
    expect(loose('115').tables).toHaveLength(2)
    expect(loose('115').loose).toMatchObject([{ desc: 'METER', qty: '1', unit: '115' }])
    expect(loose('85').loose[0].unit).toBe('')
  })
})

describe('pasted tables', () => {
  it('reads prices when there is no costing column', () => {
    const { tables, mismatches } = parseRows([
      ['Sr.', 'Product Reference', 'Description', 'Qty', 'Make', 'Unit Price (INR)', 'Amount (INR)'],
      ['1', 'ATV310', 'Drive', '2', 'Schneider', '24,000', '48,000'],
      ['2', '', 'Choke', '3', 'Reputed', '', '3,000'],
      ['3', '', 'Cable', '2', 'Reputed', '10', '99'],
      ['', '', 'Grand Total (INR)', '', '', '', '51,099'],
    ])
    expect(tables[0].rows.map((r) => r.unit)).toEqual(['24,000', '1000', '10'])
    expect(tables[0].rows[0].ref).toBe('ATV310')
    expect(mismatches).toBe(1)
  })

  it('asks for columns when there is no heading row', () => {
    const rows = [['1', 'ATV310HU55', 'Drive 5.5 kW, three phase', '2', 'Schneider'], ['2', 'ATV930D75', 'Drive 75 kW, three phase', '1', 'Schneider']]
    expect(parseRows(rows).recognised).toBe(false)
    const map = guessColumns(rows)
    expect(map).toEqual({ sr: 0, ref: 1, desc: 2, qty: 3, make: 4 })
    expect(parseWithMap(rows, map).tables[0].rows).toHaveLength(2)
  })

  it('keeps line breaks inside quoted cells in one row', () => {
    expect(textRows('1\t"Drive\n5.5 kW"\t2\r\n2\t6" pipe\t1\r\n')).toEqual([['1', 'Drive 5.5 kW', '2'], ['2', '6" pipe', '1']])
  })
})

describe('summary prices', () => {
  const cells = (rows: (string | [string, string])[][]) =>
    rows.map((r) => r.map((c) => (typeof c === 'string' ? { text: c, formula: '' } : { text: c[0], formula: c[1] })))
  const summary = (sheet: string, sell = '1125') => cells([
    ['SR.NO.', 'DESCRIPTION', 'QTY', 'EACH PANEL (RM COST)', 'TOTAL AMOUNT (RM COST)'],
    ['1', 'MAIN PANEL', '2', ['1000', `${sheet}!G9`], '2000', '12.5', sell, '2250'],
  ])
  const table = () => [newTable({ title: 'Main  Panel' })]

  it('uses the selling price, not the cost', () => {
    const tables = table()
    expect(applySummary(summary("'WORKING 2'"), 'WORKING 2', tables)).toEqual([12.5])
    expect(tables[0]).toMatchObject({ unit: '1125', qty: '2' })
  })
  it('ignores a summary linked to another working sheet', () => {
    const tables = table()
    expect(applySummary(summary('WORKING'), 'WORKING 2', tables)).toBeNull()
    expect(tables[0].unit).toBe('')
  })
  it('leaves prices empty when cost and margin do not explain the column', () => {
    const tables = table()
    expect(applySummary(summary('WORKING', '1300'), 'WORKING', tables)).toBeNull()
    expect(tables[0].unit).toBe('')
  })
})
