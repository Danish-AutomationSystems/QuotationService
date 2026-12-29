import { defaultBody, newQuote, withAutomation } from './defaults'
import {
  newLine, newRow, newTable, newTerm, uid,
  type Body, type Picture, type PriceMode, type Quote, type RowKind, type SolutionKey,
} from './model'

// Saved drafts and quote files are untrusted: every value is type checked and rebuilt,
// and nothing from the input is spread into the result.

type Raw = Record<string, unknown>

const obj = (v: unknown): Raw => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : {})
const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback)
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)
const oneOf = <T extends string>(v: unknown, options: T[], fallback: T) => options.find((o) => o === v) ?? fallback

/** Reads an object whose fields are all text. */
function texts<T extends object>(value: unknown, fallback: T): T {
  const raw = obj(value)
  return Object.fromEntries(Object.entries(fallback).map(([key, v]) => [key, str(raw[key], v as string)])) as T
}

const list = <T>(v: unknown, item: (raw: unknown) => T, fallback: T[]) =>
  Array.isArray(v) ? v.filter((x) => typeof x === 'object' && x !== null).map(item) : fallback

const withId = <T extends { id: string }>(item: T): T => ({ ...item, id: item.id || uid() })
const line = (v: unknown) => withId(texts(v, newLine()))
const term = (v: unknown) => withId(texts(v, newTerm()))

const row = (v: unknown) => {
  const { kind, ...fields } = newRow()
  return withId({ ...texts(v, fields), kind: oneOf<RowKind>(obj(v).kind, ['section', 'group', 'item'], kind) })
}
const table = (v: unknown) => {
  const { rows, ...fields } = newTable()
  return withId({ ...texts(v, fields), rows: list(obj(v).rows, row, rows) })
}

function pictures(v: unknown): Picture[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((value) => {
    const { id, src, width, height } = obj(value)
    const size = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0
    if (typeof src !== 'string' || !/^data:image\/(png|jpeg);base64,/.test(src) || !size(width) || !size(height)) return []
    return [{ id: str(id, '') || uid(), src, width, height }]
  })
}

function restoreBody(value: unknown, fallback: Body): Body {
  const raw = obj(value)
  const text = (key: 'title' | 'subtitle' | 'subject' | 'bomIntro' | 'totalOverride') => str(raw[key], fallback[key])
  const flag = (key: 'automation' | 'showRef' | 'combined' | 'optionalOn' | 'solutionOn') => bool(raw[key], fallback[key])
  const strings = (key: 'notes' | 'inclusions' | 'exclusions' | 'customerScope') => {
    const v = raw[key]
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : fallback[key]
  }
  const part = (key: SolutionKey) => {
    const saved = obj(obj(raw.solution)[key])
    return { text: str(saved.text, ''), pictures: pictures(saved.pictures) }
  }
  return {
    title: text('title'),
    subtitle: text('subtitle'),
    subject: text('subject'),
    automation: flag('automation'),
    bomIntro: text('bomIntro'),
    tables: list(raw.tables, table, fallback.tables),
    showRef: flag('showRef'),
    combined: flag('combined'),
    priceMode: oneOf<PriceMode>(raw.priceMode, ['each', 'total', 'package'], fallback.priceMode),
    packageLine: withId(texts(raw.packageLine, fallback.packageLine)),
    extras: list(raw.extras, line, fallback.extras),
    totalOverride: text('totalOverride'),
    optionalOn: flag('optionalOn'),
    optional: list(raw.optional, line, fallback.optional),
    notes: strings('notes'),
    inclusions: strings('inclusions'),
    exclusions: strings('exclusions'),
    customerScope: strings('customerScope'),
    terms: list(raw.terms, term, fallback.terms),
    solutionOn: flag('solutionOn'),
    solution: { requirement: part('requirement'), solution: part('solution'), architecture: part('architecture') },
  }
}

const hasWork = (body: Body) =>
  body.tables.length > 0 || Object.values(body.solution).some((p) => p.text.trim() || p.pictures.length)

/**
 * Reads a saved draft or quote file, filling in anything missing. Drafts from before
 * panels and automation were merged are upgraded. Returns null if it is not a quotation.
 */
export function restoreQuote(saved: unknown): Quote | null {
  const raw = obj(saved)
  if (raw.version !== 1) return null
  const fresh = newQuote()
  const bodies = obj(raw.bodies)
  const panelsTemplate = defaultBody('panels')
  const automationTemplate = { ...panelsTemplate, ...withAutomation(panelsTemplate, true) }

  let panels = restoreBody(bodies.panels, obj(bodies.panels).automation === true ? automationTemplate : panelsTemplate)
  // The former "automation" type had a body of its own.
  const old = { ...restoreBody(bodies.automation, automationTemplate), automation: true }
  // Keep whichever side holds work. When both or neither do, the tab that was open wins.
  const oldHasWork = Boolean(hasWork(old))
  const useOld = Boolean(bodies.automation) && (oldHasWork === Boolean(hasWork(panels)) ? raw.type === 'automation' : oldHasWork)
  if (useOld) panels = old

  return {
    version: 1,
    type: raw.type === 'automation' ? 'panels' : oneOf(raw.type, ['product', 'panels'], fresh.type),
    customer: texts(raw.customer, fresh.customer),
    bodies: { product: { ...restoreBody(bodies.product, fresh.bodies.product), automation: false }, panels },
  }
}
