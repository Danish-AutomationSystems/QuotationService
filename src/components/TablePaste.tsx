import { useState } from 'react'
import { clipboardRows, trimTable } from '../parse'

/** Takes the price table from the clipboard without reading anything into its columns. */
export function TablePaste({ hasTable, onPaste }: { hasTable: boolean; onPaste: (table: string[][]) => void }) {
  const [error, setError] = useState('')
  const label = `Click here and press Ctrl+V to paste the price table from Excel, with its heading row${hasTable ? '. This replaces the table below' : ''}`
  return (
    <>
      <textarea
        className="pastebox" rows={2} value="" aria-label={label} placeholder={label}
        onChange={() => {}}
        onPaste={(e) => {
          e.preventDefault()
          const table = trimTable(clipboardRows(e.clipboardData))
          if (table.length < 2) return setError('Copy the price table with its heading row and at least one line, then paste here.')
          if (hasTable && !window.confirm('Replace the price table with the pasted one?')) return
          setError('')
          onPaste(table)
        }}
      />
      {error && <p className="notice error" role="alert">{error}</p>}
    </>
  )
}
