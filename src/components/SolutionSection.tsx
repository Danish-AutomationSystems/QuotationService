import { useState, type ClipboardEvent } from 'react'
import type { SetBody } from '../App'
import { SOLUTION_PARTS } from '../document'
import type { Body, SolutionKey, SolutionPart } from '../model'
import { readPicture } from '../pictures'
import { Section, Toggle } from './fields'

export function SolutionSection({ body, setBody }: { body: Body; setBody: SetBody }) {
  const [error, setError] = useState('')
  const edit = (key: SolutionKey, change: (part: SolutionPart) => Partial<SolutionPart>) =>
    setBody((b) => ({ solution: { ...b.solution, [key]: { ...b.solution[key], ...change(b.solution[key]) } } }))

  async function addFiles(key: SolutionKey, files: File[]) {
    setError('')
    for (const file of files) {
      try {
        const picture = await readPicture(file)
        edit(key, (p) => ({ pictures: [...p.pictures, picture] }))
      } catch {
        setError(`${file.name || 'That picture'} could not be read. Use a PNG or JPG.`)
      }
    }
  }
  function paste(key: SolutionKey, event: ClipboardEvent) {
    const files = [...event.clipboardData.files].filter((f) => f.type.startsWith('image/'))
    // Word puts a picture of the text on the clipboard too; prefer the text.
    if (!files.length || event.clipboardData.getData('text/plain').trim()) return
    event.preventDefault()
    void addFiles(key, files)
  }

  return (
    <Section title="Requirement and solution">
      <Toggle label="Include this section" hint="Adds “Your Requirement & Our Solution” before the bill of material." checked={body.solutionOn} onChange={(solutionOn) => setBody(() => ({ solutionOn }))} />
      {body.solutionOn && SOLUTION_PARTS.map(([key, title]) => (
        <div key={key} className="part">
          <label className="field wide">
            <span>{title}</span>
            <textarea
              rows={4}
              value={body.solution[key].text}
              placeholder="Type here, or paste a picture with Ctrl+V. Start a line with - for a bullet."
              onChange={(e) => edit(key, () => ({ text: e.target.value }))}
              onPaste={(e) => paste(key, e)}
            />
          </label>
          <div className="pictures">
            {body.solution[key].pictures.map((p) => (
              <figure key={p.id}>
                <img src={p.src} alt="" />
                <button type="button" className="quiet" onClick={() => edit(key, (part) => ({ pictures: part.pictures.filter((x) => x.id !== p.id) }))}>Remove picture</button>
              </figure>
            ))}
          </div>
          <label className="filebutton">
            Add picture
            <input type="file" accept="image/*" multiple onChange={(e) => { void addFiles(key, [...(e.target.files ?? [])]); e.target.value = '' }} />
          </label>
        </div>
      ))}
      {error && <p className="notice error" role="alert">{error}</p>}
    </Section>
  )
}
