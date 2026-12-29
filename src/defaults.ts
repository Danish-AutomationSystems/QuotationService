import {
  newLine, newTerm, PAYMENT_OPTIONS, REF_PREFIX, todayIso,
  type Body, type PriceLine, type Quote, type QuoteType,
} from './model'

const PO = 'Purchase Order to be released in the name of "Automation Systems, Ludhiana".'
const FIELD_SCOPE = "Field wiring is in the customer's scope."
const BOM_SCOPE = "Material other than the BOM is in the customer's scope."
const TRAVEL = 'Boarding, lodging and to-and-fro travel of our engineers.'
const NOT_LISTED = 'Any item or service not listed in the Bill of Material.'
const ACTUALS = 'Extra at actuals.'

const base = (): Omit<Body, 'title' | 'subtitle' | 'subject' | 'bomIntro' | 'terms' | 'notes'> => ({
  automation: false,
  tables: [],
  showRef: false,
  combined: false,
  priceMode: 'each',
  packageLine: newLine(),
  extras: [],
  totalOverride: '',
  optionalOn: false,
  optional: [],
  inclusions: [],
  exclusions: [],
  customerScope: [],
  solutionOn: false,
  solution: {
    requirement: { text: '', pictures: [] },
    solution: { text: '', pictures: [] },
    architecture: { text: '', pictures: [] },
  },
})

/** Wording taken from the 2026 quotation templates. */
export function defaultBody(type: QuoteType): Body {
  switch (type) {
    case 'product':
      return {
        ...base(),
        title: '',
        subtitle: 'Schneider Electric drives / PLC / switchgear / metering, as per your enquiry',
        subject: '',
        bomIntro: 'Supply of the following products as per your enquiry.',
        showRef: true,
        packageLine: newLine({ desc: 'Supply of products as per Annexure I', qty: '1 lot' }),
        notes: [
          'Product references and ratings are as per your enquiry; please check them against your requirement before ordering.',
          'Any item not listed above is not included in this offer.',
        ],
        terms: [
          newTerm('Ordering', PO),
          newTerm('Price basis', 'Ex-works, in INR, for the quantities listed in the Bill of Material. Prices are subject to change if the manufacturer revises its prices before the order is placed.'),
          newTerm('GST', 'Extra as applicable at the time of dispatch (present rate 18%).'),
          newTerm('Freight & insurance', ACTUALS),
          newTerm('Packing & forwarding', ACTUALS),
          newTerm('Payment', PAYMENT_OPTIONS[0]),
          newTerm('Delivery', '3–4 weeks from the date of receipt of a techno-commercially clear Purchase Order.'),
          newTerm('Warranty', "12 months from the date of invoice against manufacturing defects, as per the manufacturer's standard warranty."),
          newTerm('Commissioning', 'Where required, at ₹10,000 per day per engineer; boarding, lodging and to-and-fro travel extra at actuals.'),
        ],
      }
    case 'panels':
      return {
        ...base(),
        title: 'Electrical Control & Distribution Panels',
        subtitle: 'LT / PCC / distribution panels with Schneider switchgear, built in-house (TTA / PTTA)',
        subject: 'Offer of Electrical Control Panels',
        bomIntro: 'Electrical control panels with the necessary switchgear as per the bill of material below.',
        packageLine: newLine({ desc: 'Supply of electrical control panels as per Annexure I', qty: '1 lot' }),
        notes: [
          'Final feeders, ratings and quantities are confirmed against the approved SLD and drawings.',
          FIELD_SCOPE,
          BOM_SCOPE,
        ],
        inclusions: [
          'Design, fabrication, internal wiring and routine testing of the panels at our works.',
          'Supply of all items listed in the Bill of Material.',
          'GA and wiring drawings for approval, factory acceptance test and dispatch.',
          'Commissioning assistance at site where required (chargeable, as per the commercial terms).',
        ],
        exclusions: [
          'Field cable laying, termination and wiring to field devices.',
          'Erection at site, civil and foundation work, and site earthing.',
          TRAVEL,
          NOT_LISTED,
        ],
        customerScope: [
          'Approval of GA and wiring drawings before manufacturing starts.',
          'Safe access, power and space at site for commissioning, where in scope.',
        ],
        terms: [
          newTerm('Ordering', PO),
          newTerm('Price basis', 'Ex-works, in INR, for the quantities listed in the Bill of Material. Items beyond the BOM are chargeable separately.'),
          newTerm('GST', 'Extra as applicable at the time of dispatch (present rate 18%).'),
          newTerm('Freight & insurance', ACTUALS),
          newTerm('Packing & forwarding', ACTUALS),
          newTerm('Payment', PAYMENT_OPTIONS[1]),
          newTerm('Delivery', '10–12 weeks from the date of drawing approval and receipt of advance.'),
          newTerm('Warranty', '12 months from the date of invoice against manufacturing defects under normal use.'),
          newTerm('Erection & commissioning', 'Where required, at ₹15,000 per day per engineer; boarding, lodging and to-and-fro travel extra at actuals.'),
        ],
      }
  }
}

/** The template wording that differs when a panel quotation includes industrial automation. */
function automationWording() {
  return {
    title: 'Industrial Automation System',
    subtitle: 'PLC · HMI / SCADA · drives, engineered and built into our own control panels',
    subject: 'Offer of Industrial Automation System with Control Panels',
    bomIntro: 'Supply, engineering and commissioning of the automation system with control panels as per the bill of material below. Makes are indicative.',
    priceMode: 'package',
    packageLine: newLine({ desc: 'Supply of automation hardware with control panels as per Annexure I', qty: '1 lot' }),
    extras: [newLine({ desc: 'Engineering, programming, testing & commissioning' })],
    notes: [
      'Final I/O count, tag count and drive ratings are confirmed after detailed engineering; any change will attract revision.',
      FIELD_SCOPE,
      BOM_SCOPE,
    ],
    inclusions: [
      'Supply of all items listed in the Bill of Material, built into our control panels.',
      'PLC / HMI / SCADA programming and configuration with standard screens and reports; additional or customised engineering is chargeable.',
      'Drive parameterisation and integration of compatible field devices.',
      'Factory testing, site testing and commissioning as per the BOM.',
      'Operator training, documentation and handover.',
    ],
    exclusions: [
      'Field instrumentation, field cabling, erection and civil / mechanical work.',
      "Modification or operation of the customer's existing process or SCADA systems by our engineers.",
      TRAVEL,
      NOT_LISTED,
    ],
    customerScope: [
      'Approval of drawings, I/O list and control philosophy before manufacturing starts.',
      'Process inputs, loop checks support and safe access at site during commissioning.',
    ],
    terms: [
      newTerm('Ordering', PO),
      newTerm('Price basis', 'Ex-works, in INR, for the quantities listed in the Bill of Material. Items beyond the BOM are chargeable separately.'),
      newTerm('GST', 'Extra as applicable at the time of dispatch / invoicing (present rate 18%, on both supply and services).'),
      newTerm('Freight & insurance', ACTUALS),
      newTerm('Packing & forwarding', ACTUALS),
      newTerm('Payment', PAYMENT_OPTIONS[1]),
      newTerm('Delivery', '10–12 weeks from the date of drawing approval and receipt of advance.'),
      newTerm('Warranty', '12 months from the date of invoice against manufacturing defects under normal use.'),
      newTerm('Engineering & commissioning', 'Programming, testing and commissioning as per the Price Bid. Additional site days at ₹15,000 per day per engineer; boarding, lodging and to-and-fro travel extra at actuals.'),
    ],
  } satisfies Partial<Body>
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Switches industrial automation on or off. Template wording changes to the other
 * template only where it has not been edited.
 */
export function withAutomation(body: Body, on: boolean): Partial<Body> {
  if (body.automation === on) return {}
  const panels = defaultBody('panels')
  const automation = { ...panels, ...automationWording() }
  const [from, to] = on ? [panels, automation] : [automation, panels]
  const swap = <K extends keyof Body>(key: K): Body[K] => (same(body[key], from[key]) ? to[key] : body[key])

  const engineering = automation.extras[0].desc
  const isEngineering = (l: PriceLine) => l.desc === engineering
  const extras = !on
    ? body.extras.filter((l) => !isEngineering(l) || l.unit.trim())
    : body.extras.some(isEngineering) ? body.extras : [...body.extras, ...automation.extras]

  return {
    automation: on,
    title: swap('title'),
    subtitle: swap('subtitle'),
    subject: swap('subject'),
    bomIntro: swap('bomIntro'),
    // Switching to one package line would hide panel prices that are already in.
    priceMode: on && body.tables.some((t) => t.unit.trim()) ? body.priceMode : swap('priceMode'),
    notes: swap('notes'),
    inclusions: swap('inclusions'),
    exclusions: swap('exclusions'),
    customerScope: swap('customerScope'),
    packageLine: body.packageLine.desc === from.packageLine.desc
      ? { ...body.packageLine, desc: to.packageLine.desc }
      : body.packageLine,
    extras,
    // Both templates list their terms in the same order.
    terms: body.terms.map((t) => {
      const other = to.terms[from.terms.findIndex((f) => f.label === t.label && f.value === t.value)]
      return other ? { ...t, label: other.label, value: other.value } : t
    }),
  }
}

export const newQuote = (type: QuoteType = 'product'): Quote => ({
  version: 1,
  type,
  customer: {
    name: '', location: '', contact: '', salutation: 'Dear Sir,', ref: REF_PREFIX,
    revision: 'R0', date: todayIso(), validityDays: '30',
  },
  bodies: {
    product: defaultBody('product'),
    panels: defaultBody('panels'),
  },
})
