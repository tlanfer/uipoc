# AI App Generator (POC)

Describe an internal app in plain language and an LLM generates a working, interactive
Svelte UI for it on the fly — backed by mock data. Apps are persisted to disk and
versioned; every change creates a new version you can preview and restore.

This is a proof-of-concept focused on the **generator** experience. There is no real
backend data yet — each generated app embeds its own realistic mock data.

## How it works

1. You describe an app on `/new`. The server (`src/lib/server/openai.ts`) calls OpenAI
   with a structured-output schema and gets back a `name`, `shortDescription`, and a single
   self-contained **Svelte 5** component as source.
2. The app + version are stored on disk under `./data` (`src/lib/server/store.ts`).
3. When you open an app, the source is compiled **in the browser** and mounted:
   `src/lib/render/runtime.ts` runs `svelte/compiler`, rewrites the compiled module's
   imports to use the exact Svelte runtime the page already loaded, then imports it as a
   Blob module and `mount()`s it. `src/lib/AppRenderer.svelte` wraps this with loading and
   error states so a bad generation never crashes the host shell.
4. A host **top bar** (always our code) provides the app-switcher burger menu, an **Edit**
   action (describe a change → new version) and **version history** (preview + restore).

## Setup

```bash
npm install
cp .env.example .env   # then put a real key in OPENAI_API_KEY
npm run dev
```

`.env`:

```
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o   # any chat model that supports JSON-schema structured outputs
```

## Notes

- Generated apps may only import Svelte built-in modules (`svelte`, `svelte/transition`,
  etc.). The renderer rejects anything else with a friendly error.
- Generated data lives in `./data` (git-ignored). Delete it to start fresh.
- The Svelte compiler (~1 MB) is dynamically imported, so it only loads on pages that
  actually render a generated app.

## Useful scripts

- `npm run dev` — dev server
- `npm run check` — type-check (svelte-check)
- `npm run build` / `npm run preview` — production build (adapter-node)
