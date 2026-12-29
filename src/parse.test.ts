import { describe, expect, it } from 'vitest'
import { costingHeadings, guessColumns, parseRows, parseWithMap, textRows, trimTable } from './parse'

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
    const { tables, problems } = parseRows(costing)
    expect(problems).toEqual([])
    expect(tables.map((t) => t.title)).toEqual(['MAIN PANEL', 'STREET PANEL'])
    expect(tables[0].rows.map((r) => r.kind)).toEqual(['section', 'group', 'item', 'item'])
    expect(tables[0].rows[2]).toMatchObject({ sr: '1', desc: '800A ACB', qty: '1', ref: 'REF-1', make: 'Schneider' })
    expect(tables[0].rows[3].ref).toBe('')
    expect(tables[1].rows).toHaveLength(1)
  })

  it('never carries rates, discounts, costs or rough notes', () => {
    const { tables } = parseRows(costing)
    expect(JSON.stringify(tables.map((t) => t.rows.map((r) => ({ ...r, id: '' }))))).not.toMatch(/rough|1000|"400"/)
  })

  it('keeps items listed below the panels and says they have no panel name', () => {
    const { tables, problems } = parseRows([
      ...costing, [], ['S.NO', 'Description', 'Qty', 'MRP', 'DIS%', 'UNIT PRICE', 'Amount', 'Part.ref', 'Make'],
      ['1', 'METER', '1', '100', '15', '85', '85', 'M1', 'Schneider'],
    ])
    expect(tables.map((t) => t.rows.at(-1)!.desc)).toContain('METER')
    expect(problems.join()).toContain('No panel name')
  })
})

describe('sheet check', () => {
  const head = ['SR. NO.', 'PARTICULARS', 'QTY.', 'MAKE']
  const problems = (...rows: string[][]) => parseRows([['1', 'PANEL'], head, ['1', 'MCB', '1', 'S'], ...rows]).problems.join(' ')

  it('reports rows that would be left out or are incomplete', () => {
    expect(problems(['2', '', '3', 'S'])).toContain('no description: row 4')
    expect(problems(['2', 'MCCB', '', 'S'])).toContain('No readable quantity: row 4')
    expect(problems(['2', 'MCCB', '#ERROR', 'S'])).toContain('formula error: row 4')
    expect(problems(['SR', 'ITEM DETAIL', 'QTY', 'BRAND'])).toContain('not understood: row 4')
    expect(problems(['', '', '', '', 'TOTAL'])).toBe('')
  })

  it('reports a missing column and material above the first heading', () => {
    expect(parseRows([['PANEL'], ['SR. NO.', 'PARTICULARS', 'QTY.'], ['1', 'MCB', '1']]).problems.join()).toContain('No Make column')
    expect(parseRows([['1', 'ACB', '2'], ['PANEL'], head, ['1', 'MCB', '1', 'S']]).problems.join()).toContain('above the first heading row: row 1')
  })

  it('finds nothing to read in an unknown layout', () => {
    expect(parseRows([['Item Detail', 'Nos'], ['MCB', '1']])).toMatchObject({ recognised: false, tables: [] })
  })
})

describe('pasted tables', () => {
  it('keeps a pasted price table as it is, dropping only empty rows and columns', () => {
    expect(trimTable([['Sr.', '', 'Description', 'Rate'], ['', '', '', ''], ['1', '', 'Panel  set', '24,000']]))
      .toEqual([['Sr.', 'Description', 'Rate'], ['1', 'Panel set', '24,000']])
    expect(costingHeadings(['Description', 'DIS%', 'Total Cost', 'Unit Price', 'Margin'])).toEqual(['DIS%', 'Total Cost', 'Margin'])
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
