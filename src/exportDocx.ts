import {
  AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, ImageRun, LevelFormat, Packer,
  PageBreak, PageNumber, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, VerticalAlign, WidthType,
} from 'docx'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { COLORS, PAGE_WIDTH, SIGNATORY, type Align, type Block, type Run } from './document'
import { fitPicture } from './pictures'
import { DOCX_NAMESPACE, toBase64 } from './quoteFile'

const LINE = { line: 276 }
const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT }

const textRuns = (runs: Run[], size: number) =>
  runs.flatMap((r) => r.text.split('\n').map((text, i) => new TextRun({
    text, size, bold: r.bold, italics: r.italic, color: r.color ?? COLORS.ink, break: i ? 1 : undefined,
  })))

const border = { style: BorderStyle.SINGLE, size: 4, color: COLORS.line }
const borders = { top: border, bottom: border, left: border, right: border }

function cell(text: string, width: number, options: { align?: Align; bold?: boolean; color?: string; fill?: string; span?: number; keepNext?: boolean } = {}) {
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    columnSpan: options.span,
    borders,
    shading: options.fill ? { fill: options.fill, type: ShadingType.CLEAR } : undefined,
    margins: { top: 50, bottom: 50, left: 90, right: 90 },
    verticalAlign: VerticalAlign.CENTER,
    children: [new Paragraph({
      spacing: { before: 0, after: 0 },
      keepNext: options.keepNext,
      alignment: ALIGN[options.align ?? 'left'],
      children: textRuns([{ text, bold: options.bold, color: options.color }], 19),
    })],
  })
}

const table = (widths: number[], rows: TableRow[]) =>
  new Table({ width: { size: PAGE_WIDTH, type: WidthType.DXA }, columnWidths: widths, rows })

const picture = (data: ArrayBuffer | string, type: 'png' | 'jpg', width: number, height: number) =>
  new ImageRun({ type, data, transformation: { width, height } })

function render(block: Block, logo: ArrayBuffer): Paragraph | Table {
  switch (block.type) {
    case 'logo':
      return new Paragraph({ spacing: { after: 120 }, children: [picture(logo, 'png', 240, 43)] })
    case 'text':
      return new Paragraph({
        spacing: { before: block.before ?? 0, after: block.after, ...LINE },
        keepNext: block.keepNext,
        border: block.rule ? { bottom: { style: BorderStyle.SINGLE, size: 8, color: COLORS.green, space: 6 } } : undefined,
        children: textRuns(block.runs, block.size),
      })
    case 'heading':
      return new Paragraph({
        heading: HeadingLevel.HEADING_1,
        pageBreakBefore: true,
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: COLORS.green, space: 4 } },
        children: [new TextRun(block.text)],
      })
    case 'subheading':
      return new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(block.text)] })
    case 'bullet':
      return new Paragraph({
        style: 'ListParagraph', numbering: { reference: 'bullets', level: 0 },
        spacing: { after: 80, ...LINE }, children: textRuns(block.runs, 21),
      })
    case 'gap':
      return new Paragraph({ spacing: { before: 0, after: block.after } })
    case 'pageBreak':
      return new Paragraph({ children: [new PageBreak()] })
    case 'facts':
      return table(block.widths, block.rows.map(([label, value]) => new TableRow({
        cantSplit: true,
        children: [
          cell(label, block.widths[0], { bold: true, fill: block.shaded ? COLORS.shade : undefined }),
          cell(value, block.widths[1]),
        ],
      })))
    case 'table': {
      const widths = block.columns.map((c) => c.width)
      const head = new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: block.columns.map((c) => cell(c.title, c.width, { align: c.align, bold: true, color: 'FFFFFF', fill: COLORS.green })),
      })
      const rows = block.rows.map((row) => new TableRow({
        cantSplit: true,
        children: row.style === 'section'
          ? [cell(row.cells[0], PAGE_WIDTH, { bold: true, fill: COLORS.shade, span: widths.length, keepNext: true })]
          : row.cells.map((text, i) => cell(text, widths[i], {
              align: block.columns[i].align,
              bold: row.style !== 'item',
              keepNext: row.style === 'group',
              fill: row.style === 'total' ? COLORS.shade : row.style === 'group' ? COLORS.tint : undefined,
            })),
      }))
      return table(widths, [head, ...rows])
    }
    case 'picture': {
      const size = fitPicture(block.picture, 640, 760)
      const type = block.picture.src.startsWith('data:image/png') ? 'png' : 'jpg'
      return new Paragraph({
        alignment: AlignmentType.CENTER, spacing: { before: 80, after: 160 },
        children: [picture(block.picture.src, type, size.width, size.height)],
      })
    }
  }
}

const fetchImage = async (path: string) => {
  const response = await fetch(path)
  if (!response.ok) throw new Error(`Could not load ${path}`)
  return response.arrayBuffer()
}

const OOXML = 'http://schemas.openxmlformats.org/officeDocument/2006'

/** Adds the data as a custom XML part, which Word keeps when the document is saved again. */
async function embed(docx: Blob, data: string): Promise<Blob> {
  const files = unzipSync(new Uint8Array(await docx.arrayBuffer()))
  let n = 1
  while (files[`customXml/item${n}.xml`]) n++
  const add = (name: string, xml: string) => {
    files[name] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="no"?>${xml}`)
  }
  const append = (name: string, end: string, entry: string) => {
    files[name] = strToU8(strFromU8(files[name]).replace(end, () => entry + end))
  }
  add(`customXml/item${n}.xml`, `<quote xmlns="${DOCX_NAMESPACE}">${toBase64(data)}</quote>`)
  add(`customXml/itemProps${n}.xml`, `<ds:datastoreItem ds:itemID="{${crypto.randomUUID().toUpperCase()}}" xmlns:ds="${OOXML}/customXml"><ds:schemaRefs><ds:schemaRef ds:uri="${DOCX_NAMESPACE}"/></ds:schemaRefs></ds:datastoreItem>`)
  add(`customXml/_rels/item${n}.xml.rels`, `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${OOXML}/relationships/customXmlProps" Target="itemProps${n}.xml"/></Relationships>`)
  append('word/_rels/document.xml.rels', '</Relationships>', `<Relationship Id="rIdQuoteData" Type="${OOXML}/relationships/customXml" Target="../customXml/item${n}.xml"/>`)
  // The part itself is covered by the default content type for .xml.
  append('[Content_Types].xml', '</Types>', `<Override PartName="/customXml/itemProps${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.customXmlProperties+xml"/>`)
  return new Blob([zipSync(files) as Uint8Array<ArrayBuffer>], { type: docx.type })
}

export async function exportDocx(blocks: Block[], title: string, data?: string): Promise<Blob> {
  const [logo, mark] = await Promise.all([fetchImage('/logo.png'), fetchImage('/mark.png')])
  const font = 'Calibri'
  const doc = new Document({
    title,
    creator: 'Automation Systems',
    lastModifiedBy: SIGNATORY.name,
    styles: {
      default: {
        document: { run: { font, size: 21, color: COLORS.ink } },
        heading1: { run: { font, size: 30, bold: true, color: COLORS.green }, paragraph: { spacing: { before: 0, after: 200 }, keepNext: true } },
        heading2: { run: { font, size: 24, bold: true, color: COLORS.ink }, paragraph: { spacing: { before: 200, after: 100 }, keepNext: true } },
      },
    },
    numbering: {
      config: [{
        reference: 'bullets',
        levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 260 } } } }],
      }],
    },
    sections: [{
      properties: {
        titlePage: true,
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1134, right: 1134, bottom: 1000, left: 1134, header: 500, footer: 450 },
        },
      },
      headers: {
        first: new Header({ children: [new Paragraph({})] }),
        default: new Header({
          children: [new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 280 }, children: [picture(mark, 'png', 48, 44)] })],
        }),
      },
      footers: {
        first: new Footer({ children: [new Paragraph({})] }),
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ size: 17, color: COLORS.slate, children: ['Page | ', PageNumber.CURRENT] })],
          })],
        }),
      },
      children: blocks.map((b) => render(b, logo)),
    }],
  })
  const docx = await Packer.toBlob(doc)
  return data ? embed(docx, data) : docx
}
