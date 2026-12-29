import { useState } from 'react'
import { Problems } from './Problems'
import { openWorkbook, type SheetImport, type Workbook } from '../workbook'

/** Reads a costing workbook in the browser. The file is not uploaded or kept. */
export function ExcelImport({ hasTables, onImport }: {
  hasTables: boolean
  onImport: (data: SheetImport, mode: 'replace' | 'add') => void
}) {
  const [book, setBook] = useState<Workbook | null>(null)
  const [sheet, setSheet] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [over, setOver] = useState(false)
  const [held, setHeld] = useState<{ data: SheetImport; mode: 'replace' | 'add' } | null>(null)

  async function open(file: File | undefined) {
    if (!file) return
    setError('')
    setHeld(null)
    setLoading(true)
    try {
      const next = await openWorkbook(file)
      setBook(next)
      const usable = next.sheets.filter((s) => s.panels)
      // Revisions are added as later sheets, so start from the last one.
      const working = usable.filter((s) => /work/i.test(s.name))
      setSheet((working.at(-1) ?? usable.at(-1) ?? next.sheets[0]).name)
      if (!usable.length) setError('No bill of material was found in this file. Copy the table and paste it below instead.')
    } catch {
      setBook(null)
      setError(`${file.name} could not be opened. Use an .xlsx or .xls file without a password.`)
    } finally {
      setLoading(false)
    }
  }
  function run(mode: 'replace' | 'add') {
    if (!book) return
    const data = book.read(sheet)
    if (!data.tables.length) return setError(`“${sheet}” is not in a form this app reads. Each panel needs a heading row with PARTICULARS or Description, and QTY. Choose another sheet, or paste the table below.`)
    setError('')
    if (data.problems.length) setHeld({ data, mode })
    else onImport(data, mode)
  }

  return (
    <div
      className={over ? 'excel over' : 'excel'}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); void open(e.dataTransfer.files[0]) }}
    >
      <div className="row">
        <label className="filebutton strong">
          {loading ? 'Opening file' : book ? 'Choose another file' : 'Choose costing Excel'}
          <input type="file" accept=".xlsx,.xls,.xlsm,.xlsb" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} />
        </label>
        <span className="hint">{book ? book.fileName : 'or drop the file here. Rates, discounts, costs and prices are left out.'}</span>
      </div>
      {book && (
        <div className="row">
          <label className="inline">Sheet
            <select value={sheet} onChange={(e) => { setSheet(e.target.value); setHeld(null) }}>
              {book.sheets.map((s) => (
                <option key={s.name} value={s.name}>{s.name}{s.panels ? ` (${s.panels} table${s.panels === 1 ? '' : 's'})` : ''}</option>
              ))}
            </select>
          </label>
          <button type="button" className="primary" onClick={() => run('replace')}>{hasTables ? 'Replace bill of material' : 'Use this sheet'}</button>
          {hasTables && <button type="button" className="quiet" onClick={() => run('add')}>Add to existing</button>}
        </div>
      )}
      {error && <p className="notice error" role="alert">{error}</p>}
      {held && (
        <Problems problems={held.data.problems} onAccept={() => { onImport(held.data, held.mode); setHeld(null) }} onCancel={() => setHeld(null)} />
      )}
    </div>
  )
}
