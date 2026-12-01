# PDF Form Editor

A local-first web app for editing PDF form fields. Drop in a PDF, select any field,
then move, resize, rename, retype values, add new fields or delete existing ones.
Everything runs in the browser — the file never leaves your machine.

Built with **SvelteKit 3 + Svelte 5 + TypeScript**, with
[pdf.js](https://mozilla.github.io/pdf.js/) for display and
[pdf-lib](https://pdf-lib.js.org/) for reading and rewriting the AcroForm.

## Features

- **Every editable field type**: text (single and multi-line), check box, radio group,
  dropdown, option list. Push buttons and signature fields are shown read-only.
- **Drag, resize, nudge**: pointer-based gestures on the page, plus arrow-key nudging
  (hold <kbd>Shift</kbd> for 10 pt steps) and exact point values in the inspector.
- **Field properties**: name, tooltip, required / read-only flags, font size, text
  alignment, multi-line, choice options, default value and selection. Value edits are
  previewed live on the page as you type.
- **Border and background**: border width and colour plus a background fill for every
  editable field type, previewed live on the page and written on export.
- **Add and remove** fields of any editable type by drawing directly on a page.
- **Undo / redo** with coalesced history for drags and typing.
- **Rotated pages** are handled: overlay coordinates are converted through the pdf.js
  viewport, so fields land where you drop them on 90°, 180° and 270° pages.
- **Non-destructive export**: the original PDF bytes are never mutated. Export rebuilds
  the form from the current model and downloads `<name>-edited.pdf`.

## Development

Requires Node 22.17 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm run sample     # regenerate static/sample-form.pdf
npm test           # unit + round-trip tests (vitest)
npm run check      # svelte-check + TypeScript 7 (tsc)
npm run typecheck  # TypeScript 7 only (tsc)
npm run build      # static SPA in build/
npm run preview    # serve the production build
```

The app is a client-only SPA (`ssr = false`) prerendered to a single `index.html`.

## Deployment

The app is hosted on Netlify as a static site and rebuilt automatically on every push
to `main` and on every pull request. `netlify.toml` pins the settings:

- build command: `npm run build`
- publish directory: `build`
- Node 22

To deploy a fork, import the GitHub repository in the Netlify UI; there are no
environment variables, server functions or external services to configure.

## How it works

The editor keeps a plain-data model (`DocState`) as the single source of truth:

- `src/lib/pdf/extract.ts` reads the AcroForm into `FieldModel[]` / `WidgetModel[]`,
  including geometry, values, options and flags.
- `src/lib/model/editor.svelte.ts` holds reactive state, selection and undo/redo.
  Every commit replaces the model immutably.
- `src/lib/pdf/apply.ts` loads the original bytes, reconciles fields by name, creates
  and removes fields, applies geometry and values, refreshes dirty appearances, and
  saves. Removed fields can leave dangling `/Annots` references, which are pruned
  before saving.
- `src/lib/pdf/coords.ts` converts between PDF points and CSS pixels through the
  pdf.js viewport transform (used instead of the removed
  `convertToViewportRectangle`).

Because only the model changes while editing, undo/redo, deletion and re-adding
fields are cheap, and export is a pure function of `(originalBytes, state)`.

## Tests

- `tests/coords.test.ts` — viewport conversion for all four page rotations, including
  non-zero crop-box origins.
- `tests/apply.test.ts` — extract → edit → export round trips: renames, moves, value
  changes, option changes, new fields, deletions, non-mutation of the original, and
  values that cannot be encoded in WinAnsi.
- `tests/fields.test.ts` — model factories, duplicate offsets, unique names.
- `tests/sample.test.ts` — the bundled sample contains every field type and flags.

## Known limitations

- The page still shows the PDF's saved appearance until a value changes. Changed values
  are drawn in the overlay as an HTML approximation (the widget is covered with its
  background colour, white when transparent, to hide the saved value), so the font and
  automatic sizing can differ slightly from the export.
- Widgets cannot be moved across pages, only within their page.
- XFA forms are not edited (a warning is shown). AcroForm is required.
- Encrypted PDFs may not export cleanly.
- Radio option labels cannot be renamed — options can only be added or removed.
- Border/background is edited per field and applied to all of its widgets, so a radio
  group's options share the same style after any style change. Only solid borders can
  be authored; rebuilding a field's appearance to apply a style replaces dashed or
  beveled source borders with a solid one.
- Export rewrites the form, so existing digital signatures become invalid.
