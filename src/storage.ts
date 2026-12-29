import { get, set } from 'idb-keyval'
import type { Quote } from './model'
import { restoreQuote } from './restore'

// IndexedDB rather than localStorage: pasted pictures soon exceed its 5 MB limit.
const KEY = 'current-quotation'

/** Returns the saved draft, or null when there is none or it cannot be read. */
export async function loadQuote(): Promise<Quote | null> {
  try {
    const saved = await get(KEY)
    // Merging the two panel tabs keeps one of them, so the draft from before is set aside.
    if (saved?.bodies?.automation) await set(`${KEY}-before-merge`, saved)
    return restoreQuote(saved)
  } catch {
    return null
  }
}

export const saveQuote = (quote: Quote) => set(KEY, quote)
