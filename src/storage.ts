import { get, set } from 'idb-keyval'
import { newQuote } from './defaults'
import type { Quote, QuoteType } from './model'

// IndexedDB rather than localStorage: pasted pictures soon exceed its 5 MB limit.
const KEY = 'current-quotation'

/** Returns the saved draft, or null when there is none or it cannot be read. */
export async function loadQuote(): Promise<Quote | null> {
  try {
    const saved = await get<Quote>(KEY)
    if (saved?.version !== 1) return null
    // Fill in anything added to the app since the draft was saved.
    const fresh = newQuote(saved.type)
    const bodies = { ...fresh.bodies }
    for (const type of Object.keys(bodies) as QuoteType[]) {
      bodies[type] = { ...bodies[type], ...saved.bodies[type] }
    }
    return { ...fresh, ...saved, customer: { ...fresh.customer, ...saved.customer }, bodies }
  } catch {
    return null
  }
}

export const saveQuote = (quote: Quote) => set(KEY, quote)
