# Quotation maker

Web tool for making Automation Systems quotations and downloading them as Word or PDF.

Two types: product supply, and panels & automation (industrial automation is a switch on the panel quotation). Wording and styling follow the 2026 quotation templates.

## Run locally

    npm install
    npm run dev

Open http://localhost:5173. Other commands: `npm test`, `npm run build`.

## How it works

Everything runs in the browser. There is no backend and no database.

- The current quotation is saved in the browser (IndexedDB) after every change, so it is still there after closing the tab. It stays on that device and browser only.
- A costing workbook is read in the browser and never uploaded or stored. Rates, discounts and costs are not imported.
- Exported Word and PDF files carry the quotation data, limited to what they print, so **Import quote** can load them for a revision or a new customer. **Save copy** writes a file with every price; keep it inside the company.
- Prices are never read from the costing or calculated. The price table is pasted and printed as it is, with an optional Grand Total row typed by hand.
- Before a bill of material is added, the sheet is checked and anything that may be left out or incomplete is listed.

| File | Purpose |
| --- | --- |
| `src/model.ts` | Data types and the list of blanks still to fill |
| `src/defaults.ts` | Default wording for each quotation type |
| `src/quoteFile.ts` | Quotation data inside Word, PDF and saved copies |
| `src/restore.ts` | Checks and upgrades saved drafts and quote files |
| `src/parse.ts` | Pasted tables and costing rows to bill of material |
| `src/workbook.ts` | Excel files |
| `src/document.ts` | The document itself, shared by preview, Word and PDF |
| `src/exportDocx.ts`, `src/exportPdf.ts` | Word and PDF writers |

## Branches

Development happens on `dev`.

Never commit costing sheets, customer quotations or meeting notes. `.gitignore` blocks the usual file types.

Fonts: Carlito, under the SIL Open Font License (`public/fonts/OFL.txt`).
