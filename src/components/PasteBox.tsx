import { useState } from 'react'
import { Problems } from './Problems'
import { clipboardRows, guessColumns, parseRows, parseWithMap, type ColumnMap, type Field, type ParsedRows } from '../parse'

const FIELD_LABELS: Record<Field, string> = {
  sr: 'Sr. no.', ref: 'Reference', desc: 'Description', qty: 'Qty', make: 'Make',
}

/** Takes a table from the clipboard. Asks which column is which when there is no heading row. */
export function PasteBox({ label, onParsed }: {
  label: string
  onParsed: (parsed: ParsedRows) => void
}) {
  const [rows, setRows] = useState<string[][] | null>(null)
  const [map, setMap] = useState<ColumnMap>({})
  const [error, setError] = useState('')
  const [held, setHeld] = useState<ParsedRows | null>(null)

  /** Nothing is added until any problems have been seen. */
  const offer = (parsed: ParsedRows) => (parsed.problems.length ? setHeld(parsed) : onParsed(parsed))

  function take(pasted: string[][]) {
    setError('')
    if (!pasted.length) return setError('The clipboard has no table. Select the cells in Excel, copy them, then paste here.')
    const parsed = parseRows(pasted)
    if (parsed.recognised && parsed.tables.length) return offer(parsed)
    setRows(pasted)
    setMap(guessColumns(pasted))
  }

  if (rows) {
    const width = Math.max(...rows.map((r) => r.length))
    const fields = Object.keys(FIELD_LABELS) as Field[]
    const assign = (column: number, field: Field | '') => setMap((m) => {
      const next = Object.fromEntries(Object.entries(m).filter(([f, c]) => c !== column && f !== field)) as ColumnMap
      return field ? { ...next, [field]: column } : next
    })
    return (
      <div className="chooser">
        <p>No heading row was found. Choose what each column holds. Columns left as “Skip” are not used.</p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {Array.from({ length: width }, (_, c) => (
                  <th key={c}>
                    <select aria-label={`Column ${c + 1}`} value={fields.find((f) => map[f] === c) ?? ''} onChange={(e) => assign(c, e.target.value as Field | '')}>
                      <option value="">Skip</option>
                      {fields.map((f) => <option key={f} value={f}>{FIELD_LABELS[f]}</option>)}
                    </select>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 5).map((r, i) => <tr key={i}>{Array.from({ length: width }, (_, c) => <td key={c}>{r[c]}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
        <div className="row">
          <button type="button" className="primary" disabled={map.desc === undefined} onClick={() => { offer(parseWithMap(rows, map)); setRows(null) }}>Add {rows.length} rows</button>
          <button type="button" className="quiet" onClick={() => setRows(null)}>Cancel</button>
        </div>
      </div>
    )
  }
  if (held) {
    return <Problems problems={held.problems} onAccept={() => { onParsed(held); setHeld(null) }} onCancel={() => setHeld(null)} />
  }
  return (
    <>
      <textarea
        className="pastebox" rows={2} value="" aria-label={label} placeholder={label}
        onChange={() => {}}
        onPaste={(e) => { e.preventDefault(); take(clipboardRows(e.clipboardData)) }}
      />
      {error && <p className="notice error" role="alert">{error}</p>}
    </>
  )
}
