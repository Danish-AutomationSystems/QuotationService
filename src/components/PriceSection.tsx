import type { SetBody } from '../App'
import { isCombined, type Body, type QuoteType } from '../model'
import { costingHeadings } from '../parse'
import { Field, Section, Toggle } from './fields'
import { TablePaste } from './TablePaste'

/** The price table is pasted and printed as it is; nothing is calculated. */
export function PriceSection({ type, body, setBody }: { type: QuoteType; body: Body; setBody: SetBody }) {
  const table = body.priceTable
  const [head = [], ...rows] = table
  const costing = costingHeadings(head)
  const edit = (change: (table: string[][]) => string[][]) => setBody((b) => ({ priceTable: change(b.priceTable) }))

  return (
    <Section id="price" title={isCombined(type, body) ? 'Bill of material and price' : 'Price bid'}>
      <TablePaste hasTable={table.length > 0} onPaste={(priceTable) => setBody(() => ({ priceTable }))} />
      {costing.length > 0 && (
        <p className="notice error" role="alert">
          {costing.join(', ')} looks like your costing. The customer will see every column here, so remove it with × above the column.
        </p>
      )}
      {table.length > 0 && (
        <>
          <p className="hint">This prints exactly as shown. The first row is the heading.</p>
          <div className="price-rows">
            <table className="grid" style={{ minWidth: head.length * 100 }}>
              <thead>
                <tr>
                  {head.map((_, c) => (
                    <th key={c}>
                      <button type="button" className="icon" aria-label={`Remove column ${c + 1}`} title="Remove column" onClick={() => edit((t) => (t[0].length > 1 ? t.map((r) => r.filter((_, i) => i !== c)) : []))}>×</button>
                    </th>
                  ))}
                  <th className="c-act"><span className="sr-only">Remove row</span></th>
                </tr>
              </thead>
              <tbody>
                {[head, ...rows].map((r, i) => (
                  <tr key={i} className={i ? undefined : 'kind-section'}>
                    {head.map((_, c) => (
                      <td key={c}>
                        <textarea
                          rows={1} aria-label={`Row ${i + 1}, column ${c + 1}`} value={r[c] ?? ''}
                          onChange={(e) => edit((t) => t.map((row, y) => (y === i ? head.map((_, x) => (x === c ? e.target.value : row[x] ?? '')) : row)))}
                        />
                      </td>
                    ))}
                    <td className="rowacts">
                      <button type="button" className="icon" aria-label={`Remove row ${i + 1}`} title="Remove row" onClick={() => edit((t) => t.filter((_, y) => y !== i))}>×</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="quiet" onClick={() => edit((t) => [...t, t[0].map(() => '')])}>Add row</button>
        </>
      )}

      <Toggle label="Add a Grand Total row" hint="You type the total; it is not calculated." checked={body.grandTotalOn} onChange={(grandTotalOn) => setBody(() => ({ grandTotalOn }))} />
      {body.grandTotalOn && (
        <Field label="Grand total" value={body.grandTotal} onChange={(grandTotal) => setBody(() => ({ grandTotal }))} />
      )}
    </Section>
  )
}
