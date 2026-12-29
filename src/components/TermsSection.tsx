import type { SetBody } from '../App'
import { newTerm, PAYMENT_OPTIONS, type Body, type QuoteType, type Term } from '../model'
import { BulletField, Section } from './fields'

const isPayment = (t: Term) => /^payment/i.test(t.label.trim())

export function TermsSection({ type, body, setBody }: { type: QuoteType; body: Body; setBody: SetBody }) {
  const edit = (id: string, change: Partial<Term>) =>
    setBody((b) => ({ terms: b.terms.map((t) => (t.id === id ? { ...t, ...change } : t)) }))
  return (
    <>
      <Section id="terms" title="Commercial terms">
        <div className="terms">
          {body.terms.map((t) => (
            <div key={t.id} className="term">
              <input aria-label="Term" value={t.label} placeholder="Term" onChange={(e) => edit(t.id, { label: e.target.value })} />
              <div>
                {isPayment(t) && (
                  <select aria-label="Usual payment terms" value={PAYMENT_OPTIONS.includes(t.value) ? t.value : ''} onChange={(e) => e.target.value && edit(t.id, { value: e.target.value })}>
                    <option value="">Own wording</option>
                    {PAYMENT_OPTIONS.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                )}
                <textarea rows={1} aria-label={`${t.label || 'Term'} text`} value={t.value} onChange={(e) => edit(t.id, { value: e.target.value })} />
              </div>
              <button type="button" className="icon" aria-label={`Remove ${t.label || 'term'}`} onClick={() => setBody((b) => ({ terms: b.terms.filter((x) => x.id !== t.id) }))}>×</button>
            </div>
          ))}
        </div>
        <button type="button" className="quiet" onClick={() => setBody((b) => ({ terms: [...b.terms, newTerm()] }))}>Add term</button>
        <p className="hint">Offer validity follows the number of days under Customer. General terms and the signature are the same on every quotation.</p>
      </Section>
      <Section title={type === 'product' ? 'Notes' : 'Notes and scope'}>
        <p className="hint">One point per line.</p>
        <BulletField label="Notes below the bill of material" items={body.notes} onChange={(notes) => setBody(() => ({ notes }))} />
        {type !== 'product' && (
          <>
            <BulletField label="Inclusions" items={body.inclusions} onChange={(inclusions) => setBody(() => ({ inclusions }))} />
            <BulletField label="Exclusions" items={body.exclusions} onChange={(exclusions) => setBody(() => ({ exclusions }))} />
            <BulletField label="Customer's scope" items={body.customerScope} onChange={(customerScope) => setBody(() => ({ customerScope }))} />
          </>
        )}
      </Section>
    </>
  )
}
