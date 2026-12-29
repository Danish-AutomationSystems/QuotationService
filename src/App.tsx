import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { BomSection } from './components/BomSection'
import { CoverSection } from './components/CoverSection'
import { Preview } from './components/Preview'
import { PriceSection } from './components/PriceSection'
import { SolutionSection } from './components/SolutionSection'
import { TermsSection } from './components/TermsSection'
import { newQuote } from './defaults'
import { buildDocument, fileName } from './document'
import { findMissing, TYPE_LABELS, type Body, type Quote, type QuoteType } from './model'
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

export default function App({ saved }: { saved: Quote | null }) {
  const [quote, setQuote] = useState<Quote>(() => saved ?? newQuote())
  const [view, setView] = useState<'edit' | 'preview'>('edit')
  const [busy, setBusy] = useState<'docx' | 'pdf' | null>(null)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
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
      const blob = kind === 'docx'
        ? await (await import('./exportDocx')).exportDocx(current, title)
        : await (await import('./exportPdf')).exportPdf(current, title)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = name
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      const blanks = missing.length
      setMessage({ text: `Downloaded ${name}${blanks ? ` with ${blanks} blank${blanks === 1 ? '' : 's'} still in brackets` : ''}.` })
    } catch (error) {
      console.error(error)
      setMessage({ error: true, text: `The ${kind === 'docx' ? 'Word file' : 'PDF'} could not be made. Your work is still here; try again.` })
    } finally {
      setBusy(null)
    }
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
        {message && <p className={message.error ? 'notice error' : 'notice'} role="status">{message.text}</p>}
        <CoverSection quote={quote} setQuote={setQuote} setBody={setBody} />
        {quote.type === 'automation' && <SolutionSection body={body} setBody={setBody} />}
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
