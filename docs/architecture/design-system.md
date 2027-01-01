# Design system

Plain, dense and quick to read on a job site. `apps/web/src/styles.css` holds the tokens and classes, `ui.tsx` the components, `charts.tsx` the charts.

## Rules

- **Colour:** Navy #101E2D for text, sidebar and buttons. Emerald #059669 marks creating, progress, the current page and focus. Background #F5F7FA, white panels. Tailwind's own greens are removed.
- **Contrast:** white on emerald is only 3.8:1, so emerald never sits behind small white text. Setup pages use large bold labels; the application uses navy buttons.
- **Type:** Inter. Page titles 24px, panel titles 16px, body 14px, form text 16px on phones so iOS does not zoom.
- **Status** always shows its name, never colour alone.
- **Unbuilt features** use `PreviewTag` and contain no control that looks usable.
- **Sample records** always show `SampleTag`.
- Writing: plain words, sentence case. A button says what happens, and the message afterwards uses the same word.

## Components

| Need | Use |
|---|---|
| Buttons | `.button`, `.button-quiet`, `.button-danger`, `.icon-button`, `.link` |
| Fields | `TextField`, `TextArea`, `SelectField`, `Segments` |
| Dialog, drawer, confirmation | `Dialog` (`side` makes it a drawer), `ConfirmDialog`. Built on the browser's `<dialog>`: focus stays inside, Escape closes |
| Dropdown, tooltip, toast | `Menu`, `Tooltip`, `toast()` |
| Page and panels | `PageHeader`, `Panel`, `EmptyState`, `Pagination` |
| Tables | `.table`, `.num` for figures |
| Loading and errors | `Loaded`, `Skeleton`, `FormError` |
| Status | `StatusTag`, `PriorityTag`, `SampleTag`, `PreviewTag` |
| Data | `useApi` to load, `useAction` to save (one at a time, error beside the form) |

Charts are plain HTML, without a library. Revenue emerald and expenses #C2410C were checked for colour-blind readers, and every chart has a table.

## Public website

- Code is in `apps/web/src/marketing`; it shares colours, buttons, labels and scenes with the app and has its own `marketing.css`.
- Headlines use the `display` class (Inter's display cut). Dark sections use `blueprint` and `on-dark`.
- Every feature claim carries a stage label: Works today, Simulated or Planned.
- Photos go through `Photo`, which needs an entry with author and source in `photos.ts`. That entry also fills `/photo-credits`.
- Product pictures are components in `screens.tsx`, marked inert and described by one label.

