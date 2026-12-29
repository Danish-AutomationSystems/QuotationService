import type { SetBody } from '../App'
import {
  formatInr, grandTotal, isCombined, lineAmount, priceModeOf,
  type Body, type BomTable, type PriceMode, type QuoteType,
} from '../model'
import { toPriceLines } from '../parse'
import { Choice, Field, LineEditor, Section, Toggle } from './fields'
import { PasteBox } from './PasteBox'

const MODES: { value: PriceMode; label: string; hint: string }[] = [
  { value: 'each', label: 'Price for each panel', hint: 'Unit price and amount on every line, then the grand total' },
  { value: 'total', label: 'Grand total only', hint: 'Panels are listed with quantity; only the total has a price' },
  { value: 'package', label: 'One package line', hint: 'A single line covers everything in the bill of material' },
]

export function PriceSection({ type, body, setBody }: { type: QuoteType; body: Body; setBody: SetBody }) {
  const combined = isCombined(type, body)
  const mode = priceModeOf(type, body)
  const total = grandTotal(type, body)
  const editPanel = (id: string, change: Partial<BomTable>) =>
    setBody((b) => ({ tables: b.tables.map((t) => (t.id === id ? { ...t, ...change } : t)) }))

  return (
    <Section id="price" title={combined ? 'Price' : 'Price bid'}>
      {combined && <p className="hint">Prices are on the bill of material lines above.</p>}
      {type !== 'product' && (
        <Choice label="How prices are shown" name="price-mode" value={mode} options={MODES} onChange={(priceMode) => setBody(() => ({ priceMode }))} />
      )}
      {!combined && mode === 'package' && (
        <LineEditor fixed lines={[body.packageLine]} addLabel="" onChange={([packageLine]) => setBody(() => ({ packageLine }))} />
      )}
      {!combined && mode !== 'package' && (body.tables.length ? (
        <div className="price-rows"><table className="grid">
          <thead><tr><th>Panel</th><th className="c-qty">Qty</th><th className="c-price num">Unit price</th><th className="c-price num">Amount</th></tr></thead>
          <tbody>
            {body.tables.map((t, i) => {
              const amount = lineAmount(t.qty, t.unit)
              return (
                <tr key={t.id}>
                  <td className="readonly">{t.title || `Panel ${i + 1}`}</td>
                  <td><input aria-label={`Quantity of panel ${i + 1}`} value={t.qty} onChange={(e) => editPanel(t.id, { qty: e.target.value })} /></td>
                  <td><input aria-label={`Unit price of panel ${i + 1}`} className="num" inputMode="decimal" value={t.unit} onChange={(e) => editPanel(t.id, { unit: e.target.value })} /></td>
                  <td className="num readonly">{amount === null ? '' : formatInr(amount)}</td>
                </tr>
              )
            })}
          </tbody>
        </table></div>
      ) : <p className="hint">Panels appear here once they are in the bill of material.</p>)}

      {!combined && (
        <div className="part">
          <h3>Other lines in the price bid</h3>
          <LineEditor lines={body.extras} onChange={(extras) => setBody(() => ({ extras }))} addLabel="Add line" />
        </div>
      )}
      {!combined && mode === 'total' && (
        <Field label="Grand total (leave empty to add up the lines above)" value={body.totalOverride} inputMode="decimal" onChange={(totalOverride) => setBody(() => ({ totalOverride }))} />
      )}
      <p className="total">Grand total <strong>{total === null ? 'Add the missing prices' : `₹${formatInr(total)}`}</strong></p>

      <Toggle label="Add optional prices" hint="Listed below the price, outside the grand total." checked={body.optionalOn} onChange={(optionalOn) => setBody(() => ({ optionalOn }))} />
      {body.optionalOn && (
        <div className="part">
          <PasteBox label="Click here and press Ctrl+V to paste optional items" prices onParsed={(p) => setBody((b) => ({ optional: [...b.optional, ...toPriceLines(p.tables)] }))} />
          <LineEditor lines={body.optional} onChange={(optional) => setBody(() => ({ optional }))} addLabel="Add optional item" />
        </div>
      )}
    </Section>
  )
}
