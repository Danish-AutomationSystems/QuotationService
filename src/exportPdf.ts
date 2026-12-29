import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces'
import { COLORS, SIGNATORY, type Align, type Block, type Run } from './document'
import { fitPicture } from './pictures'
import { toBase64 } from './quoteFile'

const pt = (twips: number) => twips / 20
const hex = (color: string) => `#${color}`
const PAD = { x: 4.5, y: 2.5 }
const TEXT_WIDTH = pt(9638)

const textRuns = (runs: Run[]) =>
  runs.map((r) => ({ text: r.text, bold: r.bold, italics: r.italic, color: hex(r.color ?? COLORS.ink) }))

/** Word centres cell text vertically; pdfmake does so through verticalAlignment. */
const cell = (text: string, options: { align?: Align; bold?: boolean; color?: string; fill?: string; span?: number } = {}): TableCell => ({
  text, fontSize: 9.5, bold: options.bold, alignment: options.align ?? 'left',
  color: hex(options.color ?? COLORS.ink), fillColor: options.fill ? hex(options.fill) : undefined,
  colSpan: options.span, verticalAlignment: 'middle',
} as TableCell)

function table(widths: number[], body: TableCell[][], headerRows: number): Content {
  // Column widths exclude padding and rules.
  const inner = widths.map((w) => pt(w) - PAD.x * 2 - 0.5)
  return {
    table: { widths: inner, body, headerRows, dontBreakRows: true, keepWithHeaderRows: headerRows ? 1 : undefined },
    layout: {
      hLineWidth: () => 0.5, vLineWidth: () => 0.5,
      hLineColor: () => hex(COLORS.line), vLineColor: () => hex(COLORS.line),
      paddingLeft: () => PAD.x, paddingRight: () => PAD.x, paddingTop: () => PAD.y, paddingBottom: () => PAD.y,
    },
  }
}

const rule = (weight: number): Content => ({
  canvas: [{ type: 'line', x1: 0, y1: 0, x2: TEXT_WIDTH, y2: 0, lineWidth: weight, lineColor: hex(COLORS.green) }],
})

function render(block: Block, breakBefore: boolean): Content {
  const pageBreak = breakBefore ? ('before' as const) : undefined
  switch (block.type) {
    case 'logo':
      return { image: 'logo', width: 180, margin: [0, -16, 0, 9] }
    case 'text': {
      const content: Content = {
        text: textRuns(block.runs), fontSize: block.size / 2, lineHeight: 1.12, pageBreak,
        margin: [0, pt(block.before ?? 0), 0, block.rule ? 4 : pt(block.after)],
        headlineLevel: block.keepNext ? 2 : undefined,
      }
      return block.rule ? { stack: [content, { ...(rule(1) as object), margin: [0, 0, 0, pt(block.after)] } as Content] } : content
    }
    case 'heading':
      return {
        stack: [
          { text: block.text, fontSize: 15, bold: true, color: hex(COLORS.green), margin: [0, 0, 0, 3] },
          { ...(rule(0.75) as object), margin: [0, 0, 0, 10] } as Content,
        ],
        pageBreak: 'before',
      }
    case 'subheading':
      return { text: block.text, fontSize: 12, bold: true, color: hex(COLORS.ink), margin: [0, 8, 0, 5], headlineLevel: 2, pageBreak }
    case 'bullet':
      return {
        columns: [
          { text: '•', width: 13, margin: [5, 0, 0, 0], fontSize: 10.5 },
          { text: textRuns(block.runs), width: '*', fontSize: 10.5, lineHeight: 1.12 },
        ],
        columnGap: 7, margin: [0, 0, 0, 4],
      }
    case 'gap':
      return { text: ' ', fontSize: 10.5, margin: [0, 0, 0, pt(block.after)] }
    case 'pageBreak':
      return ''
    case 'facts':
      return table(block.widths, block.rows.map(([label, value]) => [
        cell(label, { bold: true, fill: block.shaded ? COLORS.shade : undefined }), cell(value),
      ]), 0)
    case 'table': {
      const body: TableCell[][] = [
        block.columns.map((c) => cell(c.title, { align: c.align, bold: true, color: 'FFFFFF', fill: COLORS.green })),
        ...block.rows.map((row) => row.style === 'section'
          ? [cell(row.cells[0], { bold: true, fill: COLORS.shade, span: block.columns.length }), ...block.columns.slice(1).map(() => ({}) as TableCell)]
          : row.cells.map((text, i) => cell(text, {
              align: block.columns[i].align,
              bold: row.style !== 'item',
              fill: row.style === 'total' ? COLORS.shade : row.style === 'group' ? COLORS.tint : undefined,
            }))),
      ]
      return table(block.columns.map((c) => c.width), body, 1)
    }
    case 'picture': {
      const size = fitPicture(block.picture, 480, 570)
      return { image: block.picture.src, width: size.width, height: size.height, alignment: 'center', margin: [0, 4, 0, 8] }
    }
  }
}

export function pdfDefinition(blocks: Block[], title: string, images: { logo: string; mark: string }): TDocumentDefinitions {
  return {
    info: { title, author: 'Automation Systems', creator: SIGNATORY.name },
    pageSize: 'A4',
    pageMargins: [56.7, 73, 56.7, 50],
    defaultStyle: { font: 'Carlito', fontSize: 10.5, color: hex(COLORS.ink) },
    images,
    header: (page) => (page === 1 ? null : { image: 'mark', width: 36, alignment: 'right', margin: [0, 25, 56.7, 0] }),
    footer: (page) => (page === 1 ? null : { text: `Page | ${page}`, alignment: 'center', fontSize: 8.5, color: hex(COLORS.slate), margin: [0, 16, 0, 0] }),
    content: blocks.map((b, i) => render(b, blocks[i - 1]?.type === 'pageBreak')),
    // A panel title must not be left alone at the foot of a page.
    pageBreakBefore: (node, nodes) => {
      if (node.headlineLevel !== 2 || !node.startPosition) return false
      const following = 'getFollowingNodesOnPage' in nodes ? nodes.getFollowingNodesOnPage() : []
      return following.length === 0 || node.startPosition.top > 841.9 - 50 - 75
    },
  }
}

const absolute = (path: string) => new URL(path, window.location.origin).href

async function toDataUrl(path: string): Promise<string> {
  const response = await fetch(path)
  if (!response.ok) throw new Error(`Could not load ${path}`)
  const blob = await response.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function exportPdf(blocks: Block[], title: string, data?: string): Promise<Blob> {
  const [module, logo, mark] = await Promise.all([
    import('pdfmake/build/pdfmake'), toDataUrl('/logo.png'), toDataUrl('/mark.png'),
  ])
  const pdfMake = module.default
  pdfMake.addFonts({
    Carlito: {
      normal: absolute('/fonts/Carlito-Regular.ttf'), bold: absolute('/fonts/Carlito-Bold.ttf'),
      italics: absolute('/fonts/Carlito-Italic.ttf'), bolditalics: absolute('/fonts/Carlito-BoldItalic.ttf'),
    },
  })
  const definition = pdfDefinition(blocks, title, { logo, mark })
  // Hidden: kept in the file for reopening the quotation, but not listed as an attachment.
  if (data) {
    definition.files = {
      // The typings leave out `hidden`, which pdfkit reads.
      quote: { src: `data:application/octet-stream;base64,${toBase64(data)}`, name: 'quotation.asquote', hidden: true } as { src: string },
    }
  }
  return pdfMake.createPdf(definition).getBlob()
}
