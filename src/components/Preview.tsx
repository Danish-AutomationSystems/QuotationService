import { memo, type CSSProperties, type ReactNode } from 'react'
import { COLORS, PAGE_WIDTH, type Block, type Run } from '../document'
import { fitPicture } from '../pictures'

const px = (twips: number) => (twips / 20) * (96 / 72)

/** Marks anything still in [ brackets ] so blanks stand out. */
function mark(text: string): ReactNode {
  return text.split(/(\[ [^\]]+ \])/).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))
}
const runs = (items: Run[]) => items.map((r, i) => (
  <span key={i} style={{ fontWeight: r.bold ? 700 : 400, fontStyle: r.italic ? 'italic' : undefined, color: r.color && `#${r.color}` }}>{mark(r.text)}</span>
))

function draw(block: Block, key: number): ReactNode {
  switch (block.type) {
    case 'logo': return <img key={key} src="/logo.png" alt="Automation Systems" width={240} height={43} style={{ marginBottom: 8 }} />
    case 'text': {
      const style: CSSProperties = { fontSize: px(block.size * 10), marginTop: px(block.before ?? 0), marginBottom: px(block.after) }
      if (block.rule) Object.assign(style, { paddingBottom: 8, borderBottom: `1.5px solid #${COLORS.green}` })
      return <p key={key} style={style}>{runs(block.runs)}</p>
    }
    case 'heading': return <h3 key={key}>{block.text}</h3>
    case 'subheading': return <h4 key={key}>{block.text}</h4>
    case 'bullet': return <p key={key} className="bullet">{runs(block.runs)}</p>
    case 'gap': return <div key={key} style={{ height: 17 + px(block.after) }} />
    case 'pageBreak': return null
    case 'facts': return (
      <table key={key}>
        <colgroup>{block.widths.map((w, i) => <col key={i} style={{ width: `${(w / PAGE_WIDTH) * 100}%` }} />)}</colgroup>
        <tbody>{block.rows.map(([label, value], i) => (
          <tr key={i}><td className={block.shaded ? 'shaded strong' : 'strong'}>{label}</td><td>{mark(value)}</td></tr>
        ))}</tbody>
      </table>
    )
    case 'table': return (
      <table key={key}>
        <colgroup>{block.columns.map((c) => <col key={c.title} style={{ width: `${(c.width / PAGE_WIDTH) * 100}%` }} />)}</colgroup>
        <thead><tr>{block.columns.map((c) => <th key={c.title} style={{ textAlign: c.align }}>{c.title}</th>)}</tr></thead>
        <tbody>{block.rows.map((row, i) => (
          <tr key={i} className={`row-${row.style}`}>
            {row.style === 'section'
              ? <td colSpan={block.columns.length}>{mark(row.cells[0])}</td>
              : row.cells.map((text, c) => <td key={c} style={{ textAlign: block.columns[c].align }}>{mark(text)}</td>)}
          </tr>
        ))}</tbody>
      </table>
    )
    case 'picture': {
      const size = fitPicture(block.picture, 640, 760)
      return <img key={key} src={block.picture.src} alt="" {...size} style={{ display: 'block', margin: '5px auto 11px' }} />
    }
  }
}

export const Preview = memo(function Preview({ blocks }: { blocks: Block[] }) {
  const sheets: Block[][] = [[]]
  for (const block of blocks) {
    if (block.type === 'heading' || block.type === 'pageBreak') sheets.push([])
    sheets[sheets.length - 1].push(block)
  }
  return (
    <div className="sheets">
      {sheets.map((sheet, i) => (
        <article className="sheet" key={i}>
          {i > 0 && <img className="sheet-mark" src="/mark.png" alt="" width={48} height={44} />}
          {sheet.map(draw)}
        </article>
      ))}
    </div>
  )
})
