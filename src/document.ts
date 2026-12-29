import {
  formatDate, formatInr, grandTotal, isCombined, lineAmount, priceLines, priceModeOf, refIsComplete,
  tableAmount, type BomTable, type Picture, type PriceLine, type Quote, type SolutionKey,
} from './model'

/** One description of the document, drawn by the preview, the Word export and the PDF export. */

export const COLORS = {
  green: '326A3E', ink: '1B2A33', slate: '5D6B72', line: 'BFC8CC', shade: 'E9F0EB', tint: 'F5FAF6',
}

export interface Run { text: string; bold?: boolean; italic?: boolean; color?: string }
export type Align = 'left' | 'center' | 'right'
export type RowStyle = 'section' | 'group' | 'item' | 'total'
export interface TableRow { style: RowStyle; cells: string[] }

/** Font sizes are half-points and distances are twips (1/20 point), as in Word. */
export type Block =
  | { type: 'logo' }
  | { type: 'text'; runs: Run[]; size: number; before?: number; after: number; rule?: boolean; keepNext?: boolean }
  | { type: 'heading'; text: string }
  | { type: 'subheading'; text: string }
  | { type: 'bullet'; runs: Run[] }
  | { type: 'gap'; after: number }
  | { type: 'pageBreak' }
  | { type: 'facts'; rows: [string, string][]; widths: [number, number]; shaded: boolean }
  | { type: 'table'; columns: { title: string; width: number; align: Align }[]; rows: TableRow[] }
  | { type: 'picture'; picture: Picture }

export const PAGE_WIDTH = 9638
export const SIGNATORY = { name: 'Ajay Neb', designation: 'Managing Director' }

const COMPANY = {
  tagline: 'Certified System Integrator & Panel Manufacturer',
  address: 'Head Office: 90-C, Shakti Enclave, Near Toor Complex & Matta Palace, Dugri Road, Ludhiana',
  locations: 'Other Locations: Mohali | Gurugram | Bengaluru | Hyderabad',
  contact: 'Phone: 9216712421  ·  sales@automationsystems.org  ·  www.automationsystems.org',
}

const ABOUT = {
  lead: "A Schneider Electric authorised and one of India's top system integrators for industrial automation and electrical panels, engineering outcomes for industry since 1995.",
  paragraphs: [
    'Automation Systems, headquartered in Ludhiana, is a Schneider Electric certified system integrator and a manufacturer of all kinds of electrical control and distribution panels. We supply, integrate and support Schneider Electric drives, PLCs, HMIs, SCADA, switchgear, metering and energy-management systems, and deliver turnkey automation and electrical projects. Since 1995 we have grown to five cities, 70+ in-house experts and 400+ active clients.',
    'Our solutions are trusted across diverse industrial sectors, including pulp & paper, metals & steel, FMCG and food & beverage, pharmaceuticals, tyre & rubber, cement, sugar, textiles and water & waste-water, from a single machine to complex process lines and plant-wide energy platforms. We work with OEMs, machine builders, EPCs, contractors and end-users alike.',
    'Customers choose us because one team takes responsibility for the whole job: design, supply, integration, commissioning and support, and we stay with them after handover. Our engineers are trained and audited by Schneider Electric. Our panels are built in our own workshops at Ludhiana and Bengaluru, which keeps quality and lead times in our hands.',
  ],
  facts: [
    ['Established', '1995, over three decades in industrial automation and electrical engineering'],
    ['Authorisation', 'Schneider Electric Certified System Integrator & EcoXpert Partner'],
    ['Manufacturing', 'In-house LV panels: PrismaSeT type-tested (TTA) and PTTA, at Ludhiana and Bengaluru'],
    ['Scale', '5 cities · 70+ in-house experts · 400+ active clients'],
    ['Industries served', 'Pulp & paper · metals & steel · FMCG & food · pharma · tyre & rubber · cement · sugar · textiles · water'],
    ['Capabilities', 'Industrial automation (PLC, SCADA, HMI, drives), electrical control & distribution panels, energy management & power quality'],
  ] as [string, string][],
}

const GENERAL_TERMS: [string, string][] = [
  ['Force majeure:', "neither party is liable for delay or failure caused by events beyond its reasonable control. If such an event continues beyond 90 days, either party may terminate."],
  ['Liability:', 'we are not liable for any indirect, special, incidental or consequential loss. Our total aggregate liability shall not exceed the contract price.'],
  ['Confidentiality:', "each party shall keep the other's confidential information, including the terms and pricing of this proposal, confidential and use it only for this engagement."],
  ['Sub-contracting & assignment:', 'we may subcontract part or whole of the work. The customer shall not assign the contract or directly engage our sub-contractors without our written consent.'],
  ['Arbitration & governing law:', 'disputes not resolved amicably within 30 days shall be referred to arbitration under the Arbitration and Conciliation Act, 1996, seated at New Delhi, in English. Indian law governs and the courts at New Delhi have exclusive jurisdiction.'],
]

export const SOLUTION_PARTS: [SolutionKey, string][] = [
  ['requirement', 'Your requirement'],
  ['solution', 'Proposed solution'],
  ['architecture', 'System architecture'],
]

const blank = (value: string, placeholder: string) => value.trim() || `[ ${placeholder} ]`
const money = (value: number | null) => (value === null ? '[ Amount ]' : formatInr(value))

const text = (value: string, options: Partial<Run> & { size?: number; before?: number; after?: number; keepNext?: boolean } = {}): Block => {
  const { size = 21, before, after = 120, keepNext, ...run } = options
  return { type: 'text', runs: [{ text: value, ...run }], size, before, after, keepNext }
}
const bullets = (items: string[]): Block[] =>
  items.filter((i) => i.trim()).map((i) => ({ type: 'bullet', runs: [{ text: i.trim() }] }))

/** Widens the description to fill whatever the visible columns leave free. */
function columns(defs: ([string, number, Align] | false)[]) {
  const shown = defs.filter((d) => d !== false)
  const free = PAGE_WIDTH - shown.reduce((sum, d) => sum + d[1], 0)
  return shown.map(([title, width, align]) => ({
    title, align, width: title === 'Description' ? width + free : width,
  }))
}

function bomTable(table: BomTable, showRef: boolean, priced: boolean): Block {
  const pick = (cells: (string | false)[]) => cells.filter((c) => c !== false)
  const rows: TableRow[] = table.rows.map((r) => {
    if (r.kind === 'section') return { style: 'section', cells: [r.sr ? `${r.sr}.   ${r.desc}` : r.desc] }
    const item = r.kind === 'item'
    return {
      style: r.kind,
      cells: pick([
        r.sr, showRef && r.ref, r.desc, r.qty, r.make,
        priced && (item ? money(lineAmount('1', r.unit)) : ''),
        priced && (item ? money(lineAmount(r.qty, r.unit)) : ''),
      ]),
    }
  })
  if (!rows.length) rows.push({ style: 'item', cells: pick(['', showRef && '', '[ Bill of material ]', '', '', priced && '', priced && '']) })
  return {
    type: 'table',
    columns: columns([
      ['Sr.', priced ? 620 : 780, 'center'],
      showRef && ['Product Reference', priced ? 1650 : 1900, 'left'],
      ['Description', 0, 'left'],
      ['Qty', priced ? 700 : 783, 'center'],
      ['Make', priced ? 1250 : showRef ? 1900 : 2552, 'left'],
      priced && ['Unit Price (INR)', 1250, 'right'],
      priced && ['Amount (INR)', 1300, 'right'],
    ]),
    rows,
  }
}

function totalRow(label: string, amount: string, width: number): TableRow {
  const cells = Array<string>(width).fill('')
  cells[1] = label
  cells[width - 1] = amount
  return { style: 'total', cells }
}

function priceTable(lines: PriceLine[], showPrices: boolean, total: number | null | undefined): Block {
  const rows: TableRow[] = lines.map((l, i) => ({
    style: 'item',
    cells: [
      String(i + 1), blank(l.desc, 'Description'), blank(l.qty, 'Qty'),
      ...(showPrices ? [money(lineAmount('1', l.unit)), money(lineAmount(l.qty, l.unit))] : []),
    ],
  }))
  // Without price columns the total needs room of its own, so it takes the last column.
  if (total !== undefined) rows.push(totalRow('Grand Total (INR)', money(total), showPrices ? 5 : 3))
  return {
    type: 'table',
    columns: columns([
      ['Sr.', 700, 'center'],
      ['Description', 0, 'left'],
      ['Qty', showPrices ? 900 : 1700, showPrices ? 'center' : 'right'],
      showPrices && ['Unit Price (INR)', 1600, 'right'],
      showPrices && ['Amount (INR)', 1700, 'right'],
    ]),
    rows,
  }
}

export function buildDocument(quote: Quote): Block[] {
  const { type, customer: c } = quote
  const body = quote.bodies[type]
  const combined = isCombined(type, body)
  const mode = priceModeOf(type, body)
  const total = grandTotal(type, body)
  const { green, slate } = COLORS

  const name = blank(c.name, 'Customer Name')
  const location = blank(c.location, 'Location / City')
  const contact = blank(c.contact, 'Contact Person')
  const ref = refIsComplete(c.ref) ? c.ref.trim() : '[ AS/RJS/K______ ]'
  const date = formatDate(c.date) || '[ DD Month YYYY ]'
  const validity = `${blank(c.validityDays, '30')} days`

  const annexures = combined
    ? ['Bill of Material & Price', 'Commercial Terms & Conditions']
    : ['Bill of Material', 'Price Bid', 'Commercial Terms & Conditions']
  const numerals = ['I', 'II', 'III']
  let section = 0
  let part = 0
  const heading = (title: string): Block => {
    part = 0
    return { type: 'heading', text: `${++section}.  ${title}` }
  }
  const annexure = (i: number) => heading(`${annexures[i]} (Annexure ${numerals[i]})`)
  const subheading = (title: string): Block => ({ type: 'subheading', text: `${section}.${++part}  ${title}` })
  const labelled = (label: string, value: string): Block =>
    ({ type: 'text', size: 21, after: 40, runs: [{ text: label, bold: true }, { text: ` ${value}` }] })

  const blocks: Block[] = [
    { type: 'logo' },
    text(COMPANY.tagline, { bold: true, size: 19, after: 20 }),
    text(COMPANY.address, { color: slate, size: 18, after: 20 }),
    text(COMPANY.locations, { color: slate, size: 18, after: 20 }),
    { type: 'text', runs: [{ text: COMPANY.contact, color: slate }], size: 18, after: 200, rule: true },
    { type: 'gap', after: 120 },
    text(type === 'product' ? 'QUOTATION' : 'TECHNO-COMMERCIAL PROPOSAL', { bold: true, color: green, size: 22 }),
    text(blank(body.title, 'Supply of Product'), { bold: true, size: 44 }),
    text(body.subtitle.trim(), { color: slate, size: 24, after: 500 }),
    {
      type: 'facts', widths: [2800, 6838], shaded: true,
      rows: [
        ['Prepared for', name], ['Site / location', location], ['Kind attention', contact],
        ['Proposal reference', ref], ['Revision', blank(c.revision, 'R0')], ['Date', date],
        ['Offer validity', `${validity} from the date of this proposal`],
      ],
    },
    { type: 'gap', after: 120 },
    text('Submitted by Automation Systems, an authorised Schneider Electric partner.', { color: slate, size: 19 }),

    { type: 'pageBreak' },
    labelled('Date:', date),
    labelled('Ref.:', ref),
    labelled('To:', `${name}, ${location}`),
    labelled('Kind Attn.:', contact),
    { type: 'gap', after: 120 },
    text(`Subject: ${blank(body.subject, 'Offer of Schneider Make Product')}`, { bold: true, after: 200 }),
    text(c.salutation.trim() || 'Dear Sir,'),
    text('We are thankful to you for considering us as a partner in your automation journey. At Automation Systems we are committed to providing our customers the very best of technology, superior products and dependable service, backed by three decades of experience in process control and electrical engineering.'),
    text('With reference to the discussions we had with you regarding your requirement, we are pleased to submit our offer as set out in the sections and annexures that follow:'),
    {
      type: 'facts', widths: [2200, 7438], shaded: false,
      rows: annexures.map((a, i) => [`Annexure ${numerals[i]}`, a]),
    },
    { type: 'gap', after: 160 },
    text('We request you to give us the opportunity to be your partner, and we remain available for any technical or commercial clarification.'),
    text('Thanking you and assuring you of our best services always,', { after: 360 }),
    text('For Automation Systems', { bold: true, after: 480 }),
    text(SIGNATORY.name, { bold: true, after: 20 }),
    text(SIGNATORY.designation, { color: slate }),

    heading('About Automation Systems'),
    text(ABOUT.lead, { italic: true, color: slate, after: 160 }),
    ...ABOUT.paragraphs.map((p) => text(p)),
    { type: 'gap', after: 80 },
    text('At a glance', { bold: true, color: green, after: 80, keepNext: true }),
    { type: 'facts', widths: [2600, 7038], shaded: true, rows: ABOUT.facts },
  ]

  if (type === 'panels' && body.automation && body.solutionOn) {
    const parts = SOLUTION_PARTS.filter(([k]) => body.solution[k].text.trim() || body.solution[k].pictures.length)
    if (parts.length) {
      blocks.push(heading('Your Requirement & Our Solution'))
      for (const [k, title] of parts) {
        blocks.push(subheading(title))
        for (const paragraph of body.solution[k].text.split(/\n+/)) {
          const item = paragraph.match(/^\s*[-•*]\s+(.*)$/)
          if (item) blocks.push(...bullets([item[1]]))
          else if (paragraph.trim()) blocks.push(text(paragraph.trim()))
        }
        for (const picture of body.solution[k].pictures) blocks.push({ type: 'picture', picture })
      }
    }
  }

  blocks.push(annexure(0))
  if (body.bomIntro.trim()) blocks.push(text(body.bomIntro.trim(), { italic: true, color: slate, after: 160 }))
  const tables = body.tables.length ? body.tables : [{ id: '', title: '', qty: '1', unit: '', rows: [] }]
  tables.forEach((t, i) => {
    const title = t.title.trim() || (type !== 'product' ? '[ Panel name ]' : '')
    if (title) {
      blocks.push(text(tables.length > 1 || type !== 'product' ? `${i + 1}.  ${title}` : title, { bold: true, before: 160, after: 80, keepNext: true }))
    } else if (i) blocks.push({ type: 'gap', after: 160 })
    const table = bomTable(t, body.showRef, combined)
    if (combined && table.type === 'table') {
      const width = table.columns.length
      const place = body.showRef ? 2 : 1
      const row = (label: string, value: number | null) => {
        const r = totalRow('', money(value), width)
        r.cells[place] = label
        return r
      }
      if (tables.length > 1) table.rows.push(row('Total (INR)', t.rows.length ? tableAmount(t) : null))
      if (i === tables.length - 1) table.rows.push(row('Grand Total (INR)', total))
    }
    blocks.push(table)
  })
  const notes = bullets(body.notes)
  if (notes.length) blocks.push({ type: 'gap', after: 120 }, text('Note:', { bold: true, after: 60, keepNext: true }), ...notes)

  if (type !== 'product') {
    blocks.push(
      heading('Scope of Supply & Responsibilities'),
      text('Anything not expressly included below or in the Bill of Material is outside our scope and may be quoted separately.'),
    )
    const scope: [string, string[]][] = [
      ["Inclusions: Automation Systems' scope", body.inclusions],
      ['Exclusions', body.exclusions],
      ["Customer's scope & responsibilities", body.customerScope],
    ]
    for (const [title, items] of scope) {
      if (items.some((i) => i.trim())) blocks.push(subheading(title), ...bullets(items))
    }
  }

  if (!combined) blocks.push(annexure(1), priceTable(priceLines(type, body), mode !== 'total', total))
  if (body.optionalOn && body.optional.length) {
    blocks.push(
      { type: 'gap', after: 160 },
      text('Optional prices', { bold: true, size: 24, after: 100, keepNext: true }),
      text('The items below are optional and are not included in the grand total.', { italic: true, color: slate }),
      priceTable(body.optional, true, undefined),
    )
  }

  blocks.push(
    annexure(annexures.length - 1),
    subheading('Key Commercial Terms'),
    {
      type: 'facts', widths: [2600, 7038], shaded: true,
      rows: [
        ...body.terms.filter((t) => t.label.trim()).map((t): [string, string] => [t.label.trim(), blank(t.value, t.label.trim())]),
        ['Offer validity', `${validity} from the date of this offer, unless extended in writing.`],
      ],
    },
    { type: 'gap', after: 80 },
    subheading('General Terms & Conditions'),
    ...GENERAL_TERMS.map(([label, value]): Block => ({
      type: 'bullet', runs: [{ text: label, bold: true }, { text: ` ${value}` }],
    })),
    { type: 'gap', after: 200 },
    text('We trust the above is in line with your requirement. For any clarification, please feel free to contact us.'),
    text('For Automation Systems', { bold: true, before: 200, after: 400 }),
  )
  return blocks
}

export function fileName(quote: Quote, extension: string): string {
  const { name, ref, revision } = quote.customer
  const parts = ['Quotation', name.trim(), refIsComplete(ref) ? ref.trim().split('/').pop()! : '', revision.trim()]
  const base = parts.filter(Boolean).join(' - ').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim()
  return `${base.slice(0, 120)}.${extension}`
}
