# QueryPlayground

Practice PostgreSQL and MongoDB queries in your browser. No signup, no server, no
database to install — PostgreSQL runs as WebAssembly and MongoDB is evaluated
client-side. Nothing you write leaves the page.

## Features

- **Two engines, one editor** — switch between PostgreSQL and MongoDB; each gets
  its own syntax highlighting, autocomplete and starter query.
- **Real PostgreSQL** — [PGlite](https://github.com/electric-sql/pglite) compiles
  PostgreSQL 17 to WebAssembly. Full SQL: DDL, joins, CTEs, window functions.
  Persists to IndexedDB, so your tables survive a reload.
- **MongoDB queries** — [mingo](https://github.com/kofrasa/mingo) evaluates
  `find`, the `insert`/`update`/`delete` families, `countDocuments` and
  `aggregate` (including `$lookup`).
- **Sample data on first open** — a relational dataset
  (`users` → `orders` → `order_items` → `products`) plus MongoDB collections
  (`users`, `posts`, `comments`), so every example query returns rows immediately.
- **Tabbed editor** with per-tab drafts, saved queries and query history.
- **Schema explorer** — searchable tree of tables/collections with column types,
  primary and foreign keys, nullability and row counts.
- **Results panel** — sortable, paginated, filterable table view for SQL; a
  collapsible JSON tree for MongoDB; copy and export.
- **Import & export** — CSV/JSON data import, plus workspace export/import to
  move your whole playground between browsers.
- **AI assistant (BYOK)** — explain a query, generate one from a description,
  validate it, or generate graded practice questions. Requires your own
  [Gemini API key](https://aistudio.google.com/apikey), stored only in your
  browser's localStorage and sent only to Google's API.
- **Light and dark themes**, resizable panels, keyboard shortcuts.

## Quick start

Requires Node.js 20+ and [pnpm](https://pnpm.io/).

```bash
pnpm install
pnpm dev
```

Then open the URL Vite prints (usually <http://localhost:5173>).

> **First load fetches ~14 MB** of PostgreSQL WebAssembly and its filesystem
> image, and can take a while on a cold cache. It is cached afterwards, and
> MongoDB mode does not need it at all.

### Commands

| Command        | What it does                       |
| -------------- | ---------------------------------- |
| `pnpm dev`     | Start the dev server               |
| `pnpm build`   | Typecheck and build to `dist/`     |
| `pnpm preview` | Serve the production build locally |
| `pnpm lint`    | Run ESLint                         |
| `pnpm format`  | Format `src/` with Prettier        |

## Deploying

`pnpm build` emits a fully static `dist/`. The build uses a relative base path,
so it works when served from a subdirectory — including GitHub Pages project
sites — with no extra configuration.

## Architecture

Everything runs client-side. There is no backend.

```
React + TypeScript (Vite)
  └─ Zustand stores (editor, UI, AI)
       ├─ PGlite  — PostgreSQL via WebAssembly, persisted in IndexedDB
       └─ mingo   — MongoDB query evaluation, persisted in localStorage
```

| Path                      | Responsibility                                   |
| ------------------------- | ------------------------------------------------ |
| `src/db/postgres/`        | PGlite client, query execution, schema reads     |
| `src/db/mongodb/`         | Query-string parser and mingo-backed executor    |
| `src/components/editor/`  | Monaco editor, SQL and MongoDB language config   |
| `src/components/schema/`  | Schema explorer, import modals                   |
| `src/components/results/` | Table view, JSON view, error and empty states    |
| `src/components/ai/`      | AI drawer: explain, generate, validate, practice |
| `src/services/`           | Gemini client, prompts, CSV/JSON, export         |

### Known limitations

- The MongoDB query parser accepts a practical subset of shell syntax, not the
  full language.
- PostgreSQL data lives in IndexedDB, which is per-browser and per-origin.
  Opening the app in two tabs at once can stall database startup while they
  contend for the same IndexedDB handle.
- The AI features are rate limited client-side and depend on your own API quota.

## Documentation

- [Project plan and design notes](./queryplayground-plan-v2.md)

## Contributing

Issues and pull requests are welcome. Please make sure `pnpm build` and
`pnpm lint` both pass before opening a PR.

## License

[MIT](./LICENSE)
