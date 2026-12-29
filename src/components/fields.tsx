import type { ReactNode } from 'react'
import { newLine, type PriceLine, lineAmount, formatInr } from '../model'

export function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section className="section" id={id} tabIndex={-1}>
      <h2>{title}</h2>
      {children}
    </section>
  )
}

interface FieldProps {
  id?: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  type?: 'text' | 'date'
  wide?: boolean
  inputMode?: 'numeric' | 'decimal'
}

export function Field({ id, label, value, onChange, placeholder, type = 'text', wide, inputMode }: FieldProps) {
  return (
    <label className={wide ? 'field wide' : 'field'}>
      <span>{label}</span>
      <input id={id} type={type} value={value} placeholder={placeholder} inputMode={inputMode} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}{hint && <small>{hint}</small>}</span>
    </label>
  )
}

export function Choice<T extends string>({ label, name, value, options, onChange }: {
  label: string
  name: string
  value: T
  options: { value: T; label: string; hint?: string }[]
  onChange: (value: T) => void
}) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      {options.map((o) => (
        <label key={o.value} className="toggle">
          <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span>{o.label}{o.hint && <small>{o.hint}</small>}</span>
        </label>
      ))}
    </fieldset>
  )
}

/** One point per line; each line prints as a bullet. */
export function BulletField({ label, items, onChange }: { label: string; items: string[]; onChange: (items: string[]) => void }) {
  return (
    <label className="field wide">
      <span>{label}</span>
      <textarea value={items.join('\n')} rows={3} onChange={(e) => onChange(e.target.value === '' ? [] : e.target.value.split('\n'))} />
    </label>
  )
}

export function LineEditor({ lines, onChange, addLabel, showPrices = true, fixed = false }: {
  lines: PriceLine[]
  onChange: (lines: PriceLine[]) => void
  addLabel: string
  showPrices?: boolean
  /** Hides add and remove, for the single package line. */
  fixed?: boolean
}) {
  const edit = (id: string, change: Partial<PriceLine>) => onChange(lines.map((l) => (l.id === id ? { ...l, ...change } : l)))
  return (
    <>
      {lines.length > 0 && (
        <div className="price-rows"><table className="grid">
          <thead>
            <tr>
              <th>Description</th><th className="c-qty">Qty</th>
              {showPrices && <><th className="c-price num">Unit price</th><th className="c-price num">Amount</th></>}
              {!fixed && <th className="c-act"><span className="sr-only">Remove</span></th>}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const amount = lineAmount(l.qty, l.unit)
              return (
                <tr key={l.id}>
                  <td><textarea aria-label="Description" rows={1} value={l.desc} onChange={(e) => edit(l.id, { desc: e.target.value })} /></td>
                  <td><input aria-label="Quantity" value={l.qty} onChange={(e) => edit(l.id, { qty: e.target.value })} /></td>
                  {showPrices && (
                    <>
                      <td><input aria-label="Unit price" className="num" inputMode="decimal" value={l.unit} onChange={(e) => edit(l.id, { unit: e.target.value })} /></td>
                      <td className="num readonly">{amount === null ? '' : formatInr(amount)}</td>
                    </>
                  )}
                  {!fixed && <td><button type="button" className="icon" aria-label={`Remove ${l.desc || 'line'}`} onClick={() => onChange(lines.filter((x) => x.id !== l.id))}>×</button></td>}
                </tr>
              )
            })}
          </tbody>
        </table></div>
      )}
      {!fixed && <button type="button" className="quiet" onClick={() => onChange([...lines, newLine()])}>{addLabel}</button>}
    </>
  )
}
