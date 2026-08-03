# Marketing Intelligence Hub

Upload a marketing CSV **or** a document (PDF, Markdown, Word, text), inspect metrics or an extract, generate an executive summary, and chat about the report — with OpenAI when configured, or local heuristic insights otherwise.

## Quick start

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

1. Click **Load sample CSV** / **Load sample Markdown**, or drop your own file
2. Review the metrics strip + campaign table **or** the document extract view
3. Click **Generate summary**
4. Ask follow-ups in **Ask the report**

## Supported formats

| Format | Extension | What you get |
|--------|-----------|--------------|
| Campaign CSV | `.csv` | Mapped metrics, campaign table, CPA/CTR/ROAS analysis |
| PDF | `.pdf` | Extracted text + metadata (text-based PDFs) |
| Markdown | `.md` / `.markdown` | UTF-8 text + heading detection |
| Word | `.docx` | Raw text via Mammoth |
| Plain text | `.txt` | UTF-8 text |

Samples ship at `public/sample-campaigns.csv` and `public/sample-brief.md`.

### CSV format

Flexible headers are mapped to a canonical schema:

| Canonical     | Example aliases                          |
|---------------|------------------------------------------|
| `campaign`    | Campaign, Campaign Name                  |
| `spend`       | Spend, Cost, Amount Spent                |
| `impressions` | Impressions                              |
| `clicks`      | Clicks                                   |
| `conversions` | Conversions, Conv.                       |
| `revenue`     | Revenue, Conv. Value *(optional)*        |

Requires `campaign` plus at least one of `spend` / `clicks` / `impressions`.

### Document notes

- Analysis is grounded in **extracted text** (length, headings, marketing keyword hits such as budget / CPA / CTR / campaign / spend). Heuristics do **not** invent fake campaign metrics.
- Long extracts are truncated for `sessionStorage` (browser quota); summary/chat still use the stored extract.
- **Scanned / image-only PDFs** usually have no extractable text and will fail parse — use a text PDF, Markdown, DOCX, or TXT instead.
- Legacy `.doc` (not `.docx`) is not supported.

## Optional OpenAI

Copy `.env.example` to `.env.local` and set a key:

```bash
cp .env.example .env.local
# OPENAI_API_KEY=sk-...
```

Restart `npm run dev`. Summary and chat will use OpenAI when the key is present; without it, `lib/insights.ts` (CSV) and `lib/document-insights.ts` (documents) provide grounded heuristic answers so the demo still works.

## Scripts

| Command         | Description              |
|-----------------|--------------------------|
| `npm run dev`   | Start local dev server   |
| `npm run build` | Production build         |
| `npm run start` | Serve production build   |

## Notes

- No database or auth in V1 — report state lives in `sessionStorage` for the browser session
- API routes: `/api/parse`, `/api/analyze`, `/api/chat`
- Report kinds: `csv` vs `document` (`lib/types.ts`)
