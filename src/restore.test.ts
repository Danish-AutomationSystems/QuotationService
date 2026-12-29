import { describe, expect, it } from 'vitest'
import { defaultBody, newQuote, withAutomation } from './defaults'
import { newLine, newRow, newTable, type Body } from './model'
import { restoreQuote } from './restore'

const panels = () => defaultBody('panels')
const toggle = (body: Body, on: boolean): Body => ({ ...body, ...withAutomation(body, on) })
const oldDraft = (type: string, bodies: object) => ({ version: 1, type, customer: { name: 'Acme' }, bodies })
const work = () => [newTable({ title: 'P1', rows: [newRow({ desc: 'PLC' })] })]

describe('withAutomation', () => {
  it('switches the whole template and back again', () => {
    const start = panels()
    const on = toggle(start, true)
    expect(on).toMatchObject({ automation: true, title: 'Industrial Automation System', priceMode: 'package' })
    expect(on.extras.map((l) => l.desc)).toEqual(['Engineering, programming, testing & commissioning'])
    expect(on.terms.at(-1)!.label).toBe('Engineering & commissioning')
    expect(on.packageLine).toMatchObject({ id: start.packageLine.id, desc: 'Supply of automation hardware with control panels as per Annexure I' })
    expect(toggle(on, false)).toEqual(start)
  })

  it('keeps what the user edited', () => {
    const start = panels()
    start.title = 'My title'
    start.priceMode = 'total'
    start.notes = ['Own note']
    start.packageLine.unit = '500'
    start.terms[5].value = 'Own payment terms'
    start.terms.splice(1, 1)
    start.extras = [newLine({ desc: 'Meter' })]
    const on = toggle(start, true)
    expect(on).toMatchObject({ title: 'My title', priceMode: 'total', notes: ['Own note'] })
    expect(on.packageLine.unit).toBe('500')
    expect(on.terms.find((t) => t.label === 'Payment')!.value).toBe('Own payment terms')
    expect(on.terms.find((t) => t.label === 'GST')!.value).toContain('supply and services')
    expect(on.extras).toHaveLength(2)
    expect(toggle(on, false)).toEqual(start)
  })

  it('keeps a priced engineering line', () => {
    const on = toggle(panels(), true)
    on.extras[0].unit = '1000'
    expect(toggle(on, false).extras).toHaveLength(1)
    expect(toggle(toggle(on, false), true).extras).toHaveLength(1)
  })
})

describe('restoreQuote', () => {
  it('rejects anything that is not a quotation', () => {
    for (const bad of [null, undefined, 'x', 1, [], {}, { version: 2 }]) expect(restoreQuote(bad)).toBeNull()
  })

  it('returns a saved quotation unchanged', () => {
    const q = newQuote('panels')
    q.bodies.panels = { ...toggle(q.bodies.panels, true), tables: work() }
    expect(restoreQuote(JSON.parse(JSON.stringify(q)))).toEqual(q)
  })

  it('moves an automation draft to the panel quotation', () => {
    const q = restoreQuote(oldDraft('automation', { panels: { tables: [] }, automation: { title: 'Line 2' } }))!
    expect(q.type).toBe('panels')
    expect(q.customer).toMatchObject({ name: 'Acme', validityDays: '30' })
    expect(q.bodies.panels).toMatchObject({ automation: true, title: 'Line 2', tables: [], priceMode: 'package' })
    expect(Object.keys(q.bodies)).toEqual(['product', 'panels'])
  })

  it('keeps automation work when the old panel body is empty', () => {
    const q = restoreQuote(oldDraft('product', { panels: { tables: [] }, automation: { tables: work() } }))!
    expect(q.type).toBe('product')
    expect(q.bodies.panels.automation).toBe(true)
    expect(q.bodies.panels.tables).toHaveLength(1)
    const kept = restoreQuote(oldDraft('panels', { panels: { tables: work(), title: 'Panels' }, automation: { tables: work() } }))!
    expect(kept.bodies.panels).toMatchObject({ automation: false, title: 'Panels' })
    expect(restoreQuote(oldDraft('panels', { automation: {} }))!.bodies.panels.automation).toBe(false)
  })

  it('cleans untrusted input', () => {
    const q = restoreQuote(JSON.parse(`{"version":1,"type":"evil","extra":1,"__proto__":{"x":1},
      "customer":{"name":5,"ref":"R"},
      "bodies":{"product":{"title":{},"showRef":"yes","priceMode":"free","notes":["a",2],"terms":"no",
        "tables":[null,7,{"title":"T","junk":1,"rows":[{"kind":"bad","desc":"d","qty":3}, "x"]}],
        "extras":[{"desc":"e"}],
        "solution":{"requirement":{"text":"r","pictures":[
          {"src":"https://example.com/a.png","width":1,"height":1},
          {"src":"data:image/png;base64,AA","width":"1","height":1},
          {"src":"data:image/png;base64,AA","width":2,"height":3}]}}}}}`))!
    const fresh = newQuote()
    const body = q.bodies.product
    expect(q.type).toBe('product')
    expect(q).not.toHaveProperty('extra')
    expect(q.customer).toMatchObject({ name: '', ref: 'R' })
    expect(body).toMatchObject({ title: '', showRef: true, priceMode: fresh.bodies.product.priceMode, notes: ['a'] })
    expect(body.terms).toHaveLength(fresh.bodies.product.terms.length)
    expect(body.tables).toHaveLength(1)
    expect(body.tables[0]).not.toHaveProperty('junk')
    expect(body.tables[0].rows).toEqual([{ id: expect.any(String), kind: 'item', sr: '', ref: '', desc: 'd', qty: '', make: '', unit: '' }])
    expect(body.extras[0].id).toBeTruthy()
    expect(body.solution.requirement.pictures).toEqual([{ id: expect.any(String), src: 'data:image/png;base64,AA', width: 2, height: 3 }])
  })
})

describe('flagged cases', () => {
  it('keeps panel prices visible when automation is switched on', () => {
    const body = { ...defaultBody('panels'), tables: [newTable({ title: 'P1', unit: '100' })] }
    expect(withAutomation(body, true).priceMode).toBe('each')
  })

  it('keeps only PNG and JPEG pictures', () => {
    const q = newQuote('panels')
    q.bodies.panels.solution.requirement.pictures = ['png', 'jpeg', 'svg+xml', 'gif'].map((kind) => (
      { id: kind, src: `data:image/${kind};base64,AAAA`, width: 1, height: 1 }
    ))
    expect(restoreQuote(q)!.bodies.panels.solution.requirement.pictures.map((p) => p.id)).toEqual(['png', 'jpeg'])
  })
})

describe('migration keeps the tab that holds work', () => {
  const filled = (title: string) => ({ tables: [newTable({ title, unit: '1' })] })
  const titles = (type: string, bodies: object) => restoreQuote(oldDraft(type, bodies))!.bodies.panels.tables.map((t) => t.title)

  it('never drops the only filled side', () => {
    expect(titles('automation', { panels: filled('MCC'), automation: { tables: [] } })).toEqual(['MCC'])
    expect(titles('product', { panels: { tables: [] }, automation: filled('PLC') })).toEqual(['PLC'])
  })

  it('follows the open tab when both are filled', () => {
    const both = { panels: filled('MCC'), automation: filled('PLC') }
    expect(titles('automation', both)).toEqual(['PLC'])
    expect(titles('product', both)).toEqual(['MCC'])
  })
})
