import type { Dispatch, SetStateAction } from 'react'
import type { SetBody } from '../App'
import type { Customer, Quote } from '../model'
import { Field, Section } from './fields'

export function CoverSection({ quote, setQuote, setBody }: {
  quote: Quote
  setQuote: Dispatch<SetStateAction<Quote>>
  setBody: SetBody
}) {
  const c = quote.customer
  const body = quote.bodies[quote.type]
  const set = (key: keyof Customer) => (value: string) =>
    setQuote((q) => ({ ...q, customer: { ...q.customer, [key]: value } }))
  return (
    <>
      <Section title="Customer">
        <div className="fields">
          <Field id="customer-name" label="Customer name" value={c.name} onChange={set('name')} placeholder="M/s Company Private Limited" wide />
          <Field id="customer-location" label="Site / location" value={c.location} onChange={set('location')} placeholder="City" />
          <Field id="customer-contact" label="Contact person" value={c.contact} onChange={set('contact')} placeholder="Mr. / Ms. Name" />
          <Field id="customer-ref" label="Proposal reference" value={c.ref} onChange={set('ref')} />
          <Field id="customer-revision" label="Revision" value={c.revision} onChange={set('revision')} />
          <Field id="customer-date" label="Date" type="date" value={c.date} onChange={set('date')} />
          <Field id="customer-validity" label="Offer valid for (days)" value={c.validityDays} onChange={set('validityDays')} inputMode="numeric" />
        </div>
      </Section>
      <Section title="Cover and letter">
        <div className="fields">
          <Field id="cover-title" label="Cover title" value={body.title} onChange={(title) => setBody(() => ({ title }))} placeholder="Schneider AC Drives & Line Chokes" wide />
          <Field label="Line below the title" value={body.subtitle} onChange={(subtitle) => setBody(() => ({ subtitle }))} wide />
          <Field id="cover-subject" label="Letter subject" value={body.subject} onChange={(subject) => setBody(() => ({ subject }))} placeholder="Offer of Schneider Make AC Drives" wide />
          <Field label="Greeting" value={c.salutation} onChange={set('salutation')} />
        </div>
      </Section>
    </>
  )
}
