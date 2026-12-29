import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { BomSection } from './components/BomSection'
import { CoverSection } from './components/CoverSection'
import { Preview } from './components/Preview'
import { PriceSection } from './components/PriceSection'
import { SolutionSection } from './components/SolutionSection'
import { TermsSection } from './components/TermsSection'
import { Section, Toggle } from './components/fields'
import { newQuote, withAutomation } from './defaults'
import { buildDocument, fileName } from './document'
import { findMissing, REF_PREFIX, TYPE_LABELS, todayIso, type Body, type Quote, type QuoteType } from './model'
import { encodeQuote, readQuoteFile, shareable } from './quoteFile'
import { restoreQuote } from './restore'
import { saveQuote } from './storage'

export type SetBody = (change: (body: Body) => Partial<Body>) => void
type SaveState = 'saved' | 'saving' | 'failed'

/** Saves shortly after each change, and at once when the tab is hidden or closed. */
function useAutosave(quote: Quote): SaveState {
  const [state, setState] = useState<SaveState>('saved')
  const pending = useRef<Quote | null>(null)
  const first = useRef(quote)

  const flush = useCallback(() => {
    const next = pending.current
    if (!next) return
    pending.current = null
    saveQuote(next).then(
      () => { if (!pending.current) setState('saved') },
      () => setState('failed'),
    )
  }, [])

  useEffect(() => {
    if (quote === first.current) return
    pending.current = quote
    setState('saving')
    const timer = setTimeout(flush, 300)
    return () => clearTimeout(timer)
  }, [quote, flush])

  useEffect(() => {
    document.addEventListener('visibilitychange', flush)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', flush)
      window.removeEventListener('pagehide', flush)
    }
  }, [flush])
  return state
}

function goTo(id: string) {
  const element = document.getElementById(id)
  element?.scrollIntoView({ block: 'center' })
  element?.focus({ preventScroll: true })
}

const SAVE_TEXT: Record<SaveState, string> = {
  saved: 'Saved on this device',
  saving: 'Saving',
  failed: 'Not saved. Download the Word file before closing this tab.',
}

function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

const nextRevision = (revision: string) => {
  const number = revision.trim().match(/^(?:rev(?:ision)?|r)?[\s.-]*(\d+)$/i)
  return number ? `R${Number(number[1]) + 1}` : 'R1'
}

export default function App({ saved }: { saved: Quote | null }) {
  const [quote, setQuote] = useState<Quote>(() => saved ?? newQuote())
  const [view, setView] = useState<'edit' | 'preview'>('edit')
  const [busy, setBusy] = useState<'docx' | 'pdf' | null>(null)
  const [message, setMessage] = useState<{ text: string; error?: boolean; opened?: boolean } | null>(null)
  // Remounts the form for a new quotation so open panels and import results are cleared too.
  const [session, setSession] = useState(0)
  const saveState = useAutosave(quote)

  const setBody = useCallback<SetBody>((change) => {
    setQuote((q) => {
      const body = q.bodies[q.type]
      return { ...q, bodies: { ...q.bodies, [q.type]: { ...body, ...change(body) } } }
    })
  }, [])

  const deferred = useDeferredValue(quote)
  const blocks = useMemo(() => buildDocument(deferred), [deferred])
  const missing = useMemo(() => findMissing(quote), [quote])
  const body = quote.bodies[quote.type]

  async function download(kind: 'docx' | 'pdf') {
    setBusy(kind)
    setMessage(null)
    try {
      const current = buildDocument(quote)
      const name = fileName(quote, kind)
      const title = name.replace(/\.\w+$/, '')
      // The file goes to the customer, so it carries only what it prints.
      const data = encodeQuote(shareable(quote))
      const blob = kind === 'docx'
        ? await (await import('./exportDocx')).exportDocx(current, title, data)
        : await (await import('./exportPdf')).exportPdf(current, title, data)
      saveFile(blob, name)
      const blanks = missing.length
      setMessage({ text: `Downloaded ${name}${blanks ? ` with ${blanks} blank${blanks === 1 ? '' : 's'} still in brackets` : ''}.` })
    } catch (error) {
      console.error(error)
      setMessage({ error: true, text: `The ${kind === 'docx' ? 'Word file' : 'PDF'} could not be made. Your work is still here; try again.` })
    } finally {
      setBusy(null)
    }
  }

  function saveCopy() {
    const name = fileName(quote, 'asquote')
    saveFile(new Blob([encodeQuote(quote)], { type: 'application/octet-stream' }), name)
    setMessage({ text: `Saved ${name}. It holds every price and hidden field, so keep it inside the company.` })
  }

  async function openFile(file: File | undefined) {
    if (!file) return
    setMessage(null)
    try {
      const opened = restoreQuote(await readQuoteFile(file))
      if (!opened) throw new Error('This file does not hold a quotation this app can read.')
      if (!window.confirm(`Open ${file.name}? It replaces the quotation now on this device.`)) return
      setQuote(opened)
      setSession((s) => s + 1)
      const body = opened.bodies[opened.type]
      const fixed = opened.type === 'panels' && body.priceMode === 'total' && body.totalOverride
      setMessage({
        opened: true,
        text: `Opened ${file.name}.${fixed ? ' The grand total is fixed as it was sent; clear it in the price bid to add up prices again.' : ''}`,
      })
    } catch (error) {
      console.error(error)
      setMessage({ error: true, text: error instanceof Error ? error.message : 'That file could not be opened.' })
    }
  }

  function reuse(as: 'revision' | 'customer') {
    setQuote((q) => ({
      ...q,
      customer: as === 'revision'
        ? { ...q.customer, revision: nextRevision(q.customer.revision), date: todayIso() }
        : { ...q.customer, name: '', location: '', contact: '', salutation: 'Dear Sir,', ref: REF_PREFIX, revision: 'R0', date: todayIso() },
    }))
    setMessage({ text: as === 'revision' ? 'Revision number and date updated.' : 'Customer details cleared. Fill in the new customer.' })
  }

  function startNew() {
    if (!window.confirm('Start a new quotation? This clears the current one from this device.')) return
    setQuote(newQuote(quote.type))
    setSession((s) => s + 1)
    setMessage(null)
  }

  return (
    <div className="app" data-view={view}>
      <header className="topbar">
        <img src="/logo.png" alt="Automation Systems" className="topbar-logo" />
        <div className="types" role="radiogroup" aria-label="Quotation type">
          {(Object.keys(TYPE_LABELS) as QuoteType[]).map((type) => (
            <label key={type}>
              <input type="radio" name="quote-type" checked={quote.type === type} onChange={() => setQuote((q) => ({ ...q, type }))} />
              <span>{TYPE_LABELS[type]}</span>
            </label>
          ))}
        </div>
        <span className={`save save-${saveState}`} role="status">{SAVE_TEXT[saveState]}</span>
        <div className="actions">
          <button type="button" className="quiet" onClick={startNew}>New quotation</button>
          <label className="filebutton" title="Open a Word, PDF or saved copy made by this app">
            Import quote
            <input type="file" accept=".asquote,.docx,.pdf" onChange={(e) => { void openFile(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          <button type="button" className="quiet" onClick={saveCopy}>Save copy</button>
          <button type="button" className="primary" disabled={busy !== null} onClick={() => download('docx')}>
            {busy === 'docx' ? 'Making Word file' : 'Download Word'}
          </button>
          <button type="button" className="primary" disabled={busy !== null} onClick={() => download('pdf')}>
            {busy === 'pdf' ? 'Making PDF' : 'Download PDF'}
          </button>
        </div>
      </header>

      <div className="viewswitch">
        <button type="button" aria-pressed={view === 'edit'} onClick={() => setView('edit')}>Edit</button>
        <button type="button" aria-pressed={view === 'preview'} onClick={() => setView('preview')}>Preview</button>
      </div>

      <main className="editor" key={`${session}-${quote.type}`}>
        {message && (
          <div className={message.error ? 'notice error' : 'notice'} role="status">
            <p>{message.text}</p>
            {message.opened && (
              <div className="row">
                <button type="button" className="quiet" onClick={() => reuse('revision')}>Make it a revision</button>
                <button type="button" className="quiet" onClick={() => reuse('customer')}>Use for another customer</button>
              </div>
            )}
          </div>
        )}
        {quote.type === 'panels' && (
          <Section title="Industrial automation">
            <Toggle label="Include industrial automation" hint="Adds the requirement and solution section and switches unedited wording to the automation template." checked={body.automation} onChange={(on) => setBody((b) => withAutomation(b, on))} />
          </Section>
        )}
        <CoverSection quote={quote} setQuote={setQuote} setBody={setBody} />
        {quote.type === 'panels' && body.automation && <SolutionSection body={body} setBody={setBody} />}
        <BomSection type={quote.type} body={body} setBody={setBody} />
        <PriceSection type={quote.type} body={body} setBody={setBody} />
        <TermsSection type={quote.type} body={body} setBody={setBody} />
      </main>

      <aside className="desk" aria-label="Preview">
        <details className="missing" key={missing.length ? 'open' : 'done'}>
          <summary>{missing.length ? `${missing.length} still to fill` : 'Nothing left to fill'}</summary>
          {missing.length > 0 && (
            <ul>
              {missing.map((m) => (
                <li key={m.label}>
                  <button type="button" onClick={() => { setView('edit'); requestAnimationFrame(() => goTo(m.target)) }}>{m.label}</button>
                </li>
              ))}
            </ul>
          )}
        </details>
        <Preview blocks={blocks} />
      </aside>
    </div>
  )
}
