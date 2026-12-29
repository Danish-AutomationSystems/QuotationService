import { memo, useCallback, useState } from 'react'
import type { SetBody } from '../App'
import {
  formatInr, isCombined, itemRows, lineAmount, newRow, newTable, sumAmounts, tableAmount,
  type Body, type BomRow, type BomTable, type QuoteType, type RowKind,
} from '../model'
import type { ParsedRows } from '../parse'
import type { SheetImport } from '../workbook'
import { ExcelImport } from './ExcelImport'
import { Choice, Field, Section, Toggle } from './fields'
import { PasteBox } from './PasteBox'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function BomSection({ type, body, setBody }: { type: QuoteType; body: Body; setBody: SetBody }) {
  const [notes, setNotes] = useState<string[]>([])
  const panels = type !== 'product'
  const combined = isCombined(type, body)
  const word = panels ? 'panel' : 'table'

  const updateTable = useCallback((id: string, change: (table: BomTable) => Partial<BomTable>) =>
    setBody((b) => ({ tables: b.tables.map((t) => (t.id === id ? { ...t, ...change(t) } : t)) })), [setBody])
  const removeTable = useCallback((table: BomTable) => {
    if (table.rows.length && !window.confirm(`Remove ${table.title || 'this table'} and its ${plural(table.rows.length, 'row')}?`)) return
    setBody((b) => ({ tables: b.tables.filter((t) => t.id !== table.id) }))
  }, [setBody])

  function pasted(parsed: ParsedRows) {
    setBody((b) => ({ tables: [...b.tables, ...parsed.tables], extras: [...b.extras, ...parsed.loose] }))
    const rows = parsed.tables.reduce((n, t) => n + itemRows(t).length, 0)
    setNotes([
      `Added ${plural(rows, 'item')} in ${plural(parsed.tables.length, word)}.`,
      ...(parsed.hasCosting ? ['The pasted table has a discount or cost column, so its rates were left out.'] : []),
      ...(combined && parsed.mismatches ? [`${plural(parsed.mismatches, 'row')} had an amount different from quantity × unit price. The amount is now worked out from the unit price; check those rows.`] : []),
    ])
  }

  function imported(data: SheetImport, mode: 'replace' | 'add') {
    const replace = mode === 'replace'
    const priced = data.priceSource !== null
    const total = sumAmounts(data.tables.map((t) => lineAmount(t.qty, t.unit)))
    setBody((b) => {
      const known = new Set(data.loose.map((l) => l.desc))
      return {
        tables: replace ? data.tables : [...b.tables, ...data.tables],
        extras: [...b.extras.filter((l) => !known.has(l.desc)), ...data.loose],
        // A package price or typed total belongs to the old bill of material.
        packageLine: { ...b.packageLine, unit: replace && total !== null ? String(total) : '' },
        totalOverride: '',
      }
    })
    const items = data.tables.reduce((n, t) => n + itemRows(t).length, 0)
    const unpriced = data.tables.filter((t) => !t.unit).length
    setNotes([
      `Read ${plural(data.tables.length, word)} with ${plural(items, 'item')} from ${data.sheet}.`,
      priced
        ? `Prices are the selling prices in ${data.priceSource!.sheet}, after the ${data.priceSource!.margins.join('% / ')}% margin.${unpriced ? ` ${plural(unpriced, word)} had no match there and need a price.` : ''}`
        : 'No selling prices were found for this sheet, so type them in the price bid.',
      ...data.loose.map((l) => `${l.desc} was listed below the ${word}s, so it is a separate line in the price bid. ${l.unit ? `Check its price: ₹${formatInr(Number(l.unit))}.` : 'It needs a price.'}`),
    ])
  }

  return (
    <Section id="bom" title="Bill of material">
      {type === 'product' && (
        <Choice
          label="Where prices go" name="combined" value={body.combined ? 'combined' : 'separate'}
          onChange={(v) => setBody(() => ({ combined: v === 'combined' }))}
          options={[
            { value: 'separate', label: 'Separate price bid', hint: 'One package price in its own section' },
            { value: 'combined', label: 'In the bill of material', hint: 'Unit price and amount on every line' },
          ]}
        />
      )}
      <Toggle label="Show product reference numbers" checked={body.showRef} onChange={(showRef) => setBody(() => ({ showRef }))} />

      <ExcelImport hasTables={body.tables.length > 0} onImport={imported} />
      <PasteBox label={`Click here and press Ctrl+V to paste ${panels ? 'a panel' : 'a table'} from Excel or Word`} prices={combined} onParsed={pasted} />
      {notes.length > 0 && (
        <div className="notice" role="status">
          {notes.map((n) => <p key={n}>{n}</p>)}
        </div>
      )}

      {body.tables.map((t, i) => (
        <TableEditor
          key={t.id} table={t} index={i} panels={panels} showRef={body.showRef} combined={combined}
          startOpen={body.tables.length === 1} update={updateTable} remove={removeTable}
        />
      ))}
      <button type="button" className="quiet" onClick={() => setBody((b) => ({ tables: [...b.tables, newTable({ rows: [newRow({ sr: '1' })] })] }))}>
        Add empty {word}
      </button>
      <Field label="Line above the bill of material" value={body.bomIntro} onChange={(bomIntro) => setBody(() => ({ bomIntro }))} wide />
    </Section>
  )
}

interface TableEditorProps {
  table: BomTable
  index: number
  panels: boolean
  showRef: boolean
  combined: boolean
  startOpen: boolean
  update: (id: string, change: (table: BomTable) => Partial<BomTable>) => void
  remove: (table: BomTable) => void
}

const TableEditor = memo(function TableEditor({ table, index, panels, showRef, combined, startOpen, update, remove }: TableEditorProps) {
  const [open, setOpen] = useState(startOpen)
  const editRow = (id: string, change: Partial<BomRow>) =>
    update(table.id, (t) => ({ rows: t.rows.map((r) => (r.id === id ? { ...r, ...change } : r)) }))
  const addAfter = (id: string | null) => update(table.id, (t) => {
    const at = id ? t.rows.findIndex((r) => r.id === id) + 1 : t.rows.length
    const before = t.rows[at - 1]
    const sr = !before || before.kind !== 'item' ? '1' : /^\d+$/.test(before.sr) ? String(Number(before.sr) + 1) : ''
    return { rows: [...t.rows.slice(0, at), newRow({ sr }), ...t.rows.slice(at)] }
  })
  const total = combined ? tableAmount(table) : null
  const name = panels ? 'Panel name' : 'Table name (optional)'

  return (
    <div className="panel">
      <div className="panel-head">
        <button type="button" className="icon" aria-expanded={open} aria-label={open ? 'Hide rows' : 'Show rows'} onClick={() => setOpen(!open)}>{open ? '▾' : '▸'}</button>
        <span className="panel-no">{index + 1}</span>
        <textarea rows={1} aria-label={name} placeholder={name} value={table.title} onChange={(e) => update(table.id, () => ({ title: e.target.value }))} />
        <span className="hint">{plural(itemRows(table).length, 'item')}{total !== null && `, ₹${formatInr(total)}`}</span>
        <button type="button" className="quiet" onClick={() => remove(table)}>Remove</button>
      </div>
      {open && (
        <div className="panel-rows">
          <table className="grid">
            <thead>
              <tr>
                <th className="c-kind">Row</th><th className="c-sr">Sr.</th>
                {showRef && <th className="c-ref">Reference</th>}
                <th>Description</th><th className="c-qty">Qty</th><th className="c-make">Make</th>
                {combined && <><th className="c-price num">Unit price</th><th className="c-price num">Amount</th></>}
                <th className="c-act2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r) => {
                const amount = lineAmount(r.qty, r.unit)
                const text = (field: 'sr' | 'ref' | 'qty' | 'unit', label: string, className?: string) => (
                  <td><input aria-label={label} className={className} value={r[field]} onChange={(e) => editRow(r.id, { [field]: e.target.value })} /></td>
                )
                return (
                  <tr key={r.id} className={`kind-${r.kind}`}>
                    <td>
                      <select aria-label="Row type" value={r.kind} onChange={(e) => editRow(r.id, { kind: e.target.value as RowKind })}>
                        <option value="item">Item</option><option value="group">Feeder</option><option value="section">Section</option>
                      </select>
                    </td>
                    {text('sr', 'Serial number')}
                    {showRef && text('ref', 'Reference')}
                    <td><textarea aria-label="Description" rows={1} value={r.desc} onChange={(e) => editRow(r.id, { desc: e.target.value })} /></td>
                    {r.kind === 'section' ? <td colSpan={combined ? 4 : 2} /> : (
                      <>
                        {text('qty', 'Quantity')}
                        <td><textarea aria-label="Make" rows={1} value={r.make} onChange={(e) => editRow(r.id, { make: e.target.value })} /></td>
                        {combined && (r.kind === 'item'
                          ? <>{text('unit', 'Unit price', 'num')}<td className="num readonly">{amount === null ? '' : formatInr(amount)}</td></>
                          : <td colSpan={2} />)}
                      </>
                    )}
                    <td className="rowacts">
                      <button type="button" className="icon" aria-label="Add row below" title="Add row below" onClick={() => addAfter(r.id)}>+</button>
                      <button type="button" className="icon" aria-label={`Remove ${r.desc || 'row'}`} title="Remove row" onClick={() => update(table.id, (t) => ({ rows: t.rows.filter((x) => x.id !== r.id) }))}>×</button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!table.rows.length && <button type="button" className="quiet" onClick={() => addAfter(null)}>Add row</button>}
        </div>
      )}
    </div>
  )
})
