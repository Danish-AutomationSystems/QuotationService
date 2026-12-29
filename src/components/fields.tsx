import type { ReactNode } from 'react'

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

