# AGENTS.md

Guidance for coding agents working on this repository. [`README.md`](README.md) is the
human-facing documentation (features, architecture, limitations); this file is the short version
for making changes safely.

## Project

Local-first PDF form editor: drop in a PDF, then move, resize, rename, retype, add and delete
AcroForm fields. Everything runs in the browser — the file never leaves the machine.

- **SvelteKit 3** as a client-only SPA (`ssr = false`, `prerender = true`, `adapter-static`); there
  is no server-side code and no API route.
- **Svelte 5 runes** with **TypeScript** in `strict` mode; Vite 8, Vitest 5. Node 22.17+.
- **pdf.js** (`pdfjs-dist`) renders pages; **pdf-lib** reads and rewrites the AcroForm.
- Data flow: `originalBytes` (immutable) → `DocState` model (single source of truth) →
  `applyModel(originalBytes, state)` on export.

## Commands

| Command             | Purpose                                                                  |
| ------------------- | ------------------------------------------------------------------------ |
| `npm install`       | Install dependencies.                                                    |
| `npm run dev`       | Dev server at <http://localhost:5173>.                                   |
| `npm run build`     | Static SPA output in `build/`.                                           |
| `npm run preview`   | Serve the production build.                                              |
| `npm run check`     | `svelte-kit sync` + `svelte-check` + TypeScript 7 `tsc` (the type gate). |
| `npm run typecheck` | TypeScript 7 `tsc` only.                                                 |
| `npm test`          | Vitest run, `node` environment.                                          |
| `npm run sample`    | Regenerate `static/sample-form.pdf`.                                     |

- `typescript` stays on 6 for SvelteKit and `svelte-check`; `@typescript/native` (an npm alias
  to `typescript@7`) provides the TypeScript 7 `tsc`. Do not bump `typescript` itself to 7 until
  SvelteKit supports the native compiler API.

- No Prettier or ESLint is configured: match the surrounding file instead. Tabs in `src/`,
  `tests/` and `src/app.css`; 2-space indent in root `*.config.ts` and `tsconfig.json`. Single
  quotes, semicolons, no trailing commas.

## Repository map

| Path                              | Contents                                                                    |
| --------------------------------- | --------------------------------------------------------------------------- |
| `src/routes/+page.svelte`         | App shell: open/drop, zoom, keyboard shortcuts, export wiring.               |
| `src/routes/+layout.ts`           | `ssr = false`, `prerender = true`.                                          |
| `src/lib/components/`             | `Toolbar`, `Dropzone`, `PageView` (canvas + render), `FieldBox` (overlay gestures), `Inspector`. |
| `src/lib/model/editor.svelte.ts`  | Reactive `Editor`: state, selection, undo/redo, mutation API.                |
| `src/lib/model/fields.ts`         | Field/widget factories, default sizes, `newId`, `uniqueName`.                |
| `src/lib/pdf/types.ts`            | `DocState` / `FieldModel` / `WidgetModel` contract.                          |
| `src/lib/pdf/extract.ts`          | AcroForm → model (geometry, values, options, flags).                         |
| `src/lib/pdf/apply.ts`            | Model → PDF: reconcile, create, remove, appearances, save.                   |
| `src/lib/pdf/coords.ts`           | PDF points ↔ CSS pixels via the pdf.js viewport; clamping.                   |
| `src/lib/pdf/style.ts`            | Per-widget border/background read and write.                                 |
| `src/lib/pdf/color.ts`            | Hex ↔ PDF colour components (grey, RGB, CMYK).                               |
| `src/lib/pdf/radio.ts`            | Radio on-value ↔ option mapping.                                             |
| `src/lib/pdf/document.ts`         | pdf.js loading, worker setup, page rendering.                                |
| `src/app.css`                     | Global styles and design tokens.                                             |
| `tests/`                          | Vitest suites (see below).                                                   |
| `scripts/make-sample.mjs`         | Builds `static/sample-form.pdf`.                                             |
| `static/`                         | Committed sample PDF and favicon.                                            |
| `build/`                          | Generated static output — never edit by hand.                                |

## Invariants

- **Never mutate `originalBytes`.** Export is a pure function of `(originalBytes, DocState)`;
  rebuilding the form from the model is the design, not a workaround.
- **`DocState` is plain data and every edit replaces it immutably.** Undo/redo stores whole
  snapshots, so mutating `editor.doc`, a field or a widget in place silently corrupts history.
  Go through the `Editor` methods, which commit with a history key.
- `Editor` is a plain class using `$state` / `$state.raw` fields — not a Svelte store. Components
  receive it as a prop and read it reactively.
- **Geometry:** PDF user space is points with a bottom-left origin, and pages may be rotated or
  have a non-zero crop-box origin. Convert only through `coords.ts` and a pdf.js `PageViewport`;
  `convertToViewportRectangle` no longer exists in pdf.js.
- **`apply.ts` matches fields by `originalName`, never by index.** Renames go through
  `setPartialName`; dots are reserved for field hierarchies. After removing fields, dangling
  `/Annots` and `/Fields` entries must be pruned or viewers reject the output.
- Two deliberate workarounds — keep them: the non-WinAnsi fallback (retry with
  `regenerateAppearances: false` and keep the original appearance streams) and the `markAsDirty`
  cast (public at runtime, typed `protected` by pdf-lib).
- `loadPdf` gets `bytes.slice()` because pdf.js may transfer the buffer to its worker, and only
  one render task may run per canvas at a time — cancel the previous one first.
- New ids come from `newId()`; names from `uniqueName()` so duplicates get a numeric suffix.
- Only `text`, `checkbox`, `radio`, `dropdown` and `optionlist` can be created (`CREATABLE_TYPES`);
  `button` and `signature` are layout-only and keep their original appearance.

## Conventions

- Svelte 5 runes only (`$state`, `$derived`, `$props`, `$effect`); type props inline as the
  existing components do. Do not introduce stores.
- Inside `src/`, import app code through the `#lib/*` alias; tests use relative `../src/...` paths.
- Shared rules and tokens live in `src/app.css`; reuse `--bg`, `--panel`, `--surface`, `--line`,
  `--text`, `--muted`, `--accent`, `--danger`, `--radius` and `--shadow`. No hardcoded palette
  values. Use a component-scoped `<style>` only for layout specific to that component.
- TypeScript is strict: prefer a narrow local cast (`as unknown as { ... }`) over `any` when
  pdf-lib's types are wrong or incomplete, as `apply.ts` already does.
- Keep comments at the existing density: explain *why* a non-obvious step exists (pdf-lib quirks,
  coordinate flips, pruning) rather than restating the code.
- User-facing messages are short, plain English and never leak stack traces. PDF-level problems
  are collected in `ApplyResult.warnings` and surfaced in the toast, not thrown.
- Keep the bundle lean: no UI kit, no lodash, no state library, no network calls.

## Tests

- `tests/coords.test.ts` — viewport conversion for all four rotations and crop-box origins; add
  geometry cases here.
- `tests/apply.test.ts` — extract → edit → export round trips: renames, moves, values, options,
  new fields, deletions, non-mutation and non-WinAnsi values.
- `tests/fields.test.ts` — factories, duplicate offsets, unique names.
- `tests/sample.test.ts` — the bundled sample contains every field type and flags.
- Fixtures are built at runtime with pdf-lib. Only `static/sample-form.pdf` is committed; do not
  hand-edit it — regenerate it with `npm run sample`.

## Before finishing

1. Run `npm run check` and `npm test`.
2. Exercise the change in `npm run dev` when it touches rendering, pointer gestures or
   coordinates; check a rotated page if geometry moved.
3. Confirm export still opens and that the original PDF is untouched.
4. Update `README.md` only when behaviour, commands or limitations change, and keep
   "Known limitations" accurate.

## Known limitations

- Widgets cannot move across pages, only within their page.
- XFA forms are not edited: the export strips XFA and warns.
- Rebuilding the form invalidates existing digital signatures.
- A field's style is applied to all its widgets, and rebuilt appearances use solid borders only;
  radio option labels cannot be renamed.
- The README's "Known limitations" section is the complete list.

## Do not

- Edit `build/` or `static/sample-form.pdf` by hand.
- Add dependencies, analytics, telemetry or third-party network calls without an explicit request.
- Introduce SSR, server routes or `ssr = true` — the editor needs `window`, `canvas` and the pdf.js
  worker.
- Mutate the source PDF bytes, `editor.doc`, or any field/widget in place.
- Rename the `#lib` alias, the `sample-form.pdf` filename or the `-edited.pdf` export suffix.
- Reformat or rename unrelated code; keep diffs focused.
