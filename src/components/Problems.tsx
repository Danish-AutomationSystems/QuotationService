/** Shown before a bill of material that may be incomplete or wrong is added. */
export function Problems({ problems, onAccept, onCancel }: { problems: string[]; onAccept: () => void; onCancel: () => void }) {
  return (
    <div className="notice error" role="alert">
      <p><strong>Check the sheet. The bill of material may be incomplete or wrong, so nothing has been added.</strong></p>
      <ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
      <div className="row">
        <button type="button" className="quiet" onClick={onCancel}>Cancel, I will fix the sheet</button>
        <button type="button" className="quiet" onClick={onAccept}>Checked, add anyway</button>
      </div>
    </div>
  )
}
