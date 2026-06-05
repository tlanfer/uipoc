# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A proof-of-concept "AI app generator". A user describes an internal business app in plain
language; the server asks OpenAI for a single self-contained **Svelte 5** component (plus a
name and one-line description), verifies it, and persists it. Opening an app mounts that
component live inside a host shell. Editing an app sends a change request and appends a new
version; history is append-only and any version can be restored.

Generated apps can persist data server-side via an injected `db` handle (see storage model below).

## Commands

- `npm run dev` — dev server (Vite)
- `npm run check` — type-check (`svelte-kit sync && svelte-check`); this is the only check, there are no tests or linter configured
- `npm run build` / `npm run preview` — production build via `@sveltejs/adapter-node`

Requires `.env` (copy `.env.example`): `OPENAI_API_KEY` and `OPENAI_MODEL` (default `gpt-4o`;
must support JSON-schema structured outputs). Without a valid key, generation throws.

Node engines are enforced (`engine-strict=true` in `.npmrc`).

## The generation → render pipeline (the heart of this codebase)

The critical invariant: **what gets verified is exactly what runs in the browser.** The same
compiled+rewritten artifact is produced once on the server, mount-tested, persisted, and later
executed in the browser. Understand this flow before touching `src/lib/render/` or `src/lib/server/`.

1. **Generate** (`src/lib/server/openai.ts`) — calls OpenAI with a strict JSON schema
   (`name`, `shortDescription`, `source`) and a `SYSTEM_PROMPT` that constrains the output to a
   single self-contained Svelte 5 runes component with no top-bar chrome and no imports beyond
   Svelte built-ins. `generate()` runs a self-repair loop (`MAX_REPAIR_ATTEMPTS`): if the result
   fails verification, the exact error is fed back to the model for a full rewrite.
2. **Compile** (`src/lib/render/compile.ts`) — runs `svelte/compiler` server-side with
   `COMPILE_OPTIONS`, then rewrites imports. Compile errors and disallowed imports become friendly errors.
3. **Rewrite imports** (`src/lib/render/rewrite.ts`) — a pure string transform that turns every
   `import ... from 'svelte/...'` into a lookup on `globalThis[REGISTRY_KEY]`. A Blob-imported
   module can't resolve bare specifiers, so this is what makes the compiled module runnable. It
   **throws on any non-allow-listed specifier** — this is the import sandbox.
4. **Verify mount** (`src/lib/server/verify.ts` → `scripts/verify-mount.mjs`) — spawns an isolated
   Node subprocess that mounts the compiled module under jsdom (using Svelte's *browser* build) with
   a 10s timeout. Catches runtime/logic errors that compile cleanly but throw, infinite loops, and
   components that render nothing.
5. **Persist** (`src/lib/server/store.ts`) — see storage below.
6. **Render** (`src/lib/render/runtime.ts` + `src/lib/AppRenderer.svelte`, browser-only) — the
   browser receives the already-compiled module, populates `globalThis[REGISTRY_KEY]` with the live
   Svelte runtime the page loaded (no version mismatch), imports it as a Blob URL, and `mount()`s the
   default export. `AppRenderer.svelte` wraps this with loading/error states so a bad app never
   crashes the host shell.

**`src/lib/render/allowlist.ts` is the single source of truth** for allowed import specifiers,
`REGISTRY_KEY`, and `COMPILE_OPTIONS`. The browser runtime (`runtime.ts`), the import rewriter
(`rewrite.ts`), and the verifier subprocess (`scripts/verify-mount.mjs`, which hardcodes
`REGISTRY_KEY` with a "keep in sync" comment) all depend on these staying consistent. Change them
in lockstep.

> Note: the README describes compilation as happening *in the browser*; that is stale — compilation
> and import-rewriting now happen server-side (steps 2–3). The browser only mounts.

## Storage model

### App versioning (`src/lib/server/store.ts`)

Filesystem-backed, append-only versioning under `./data` (git-ignored):

```
data/apps/<id>/app.json              -- AppMeta (see src/lib/types.ts)
data/apps/<id>/versions/<n>.svelte   -- Svelte source for version n
data/apps/<id>/versions/<n>.js       -- compiled, runnable module for version n
data/apps/<id>/versions/<n>.server.mjs  -- optional server ESM module for version n
```

- Versions are never mutated or deleted. `addVersion` appends; `restoreVersion` appends a *copy* of
  an old version as the new current version (preserving history). `currentVersion` is just a pointer.
- `getVersionCompiled` lazily compiles+caches the `.js` if missing (back-compat for apps created
  before compilation moved server-side).

### Per-app data store (`src/lib/server/appdb.ts`)

Generated server modules receive a `db` handle injected as a second argument by the call
endpoint (`src/routes/api/apps/[id]/call/+server.ts`):

```
data/apps/<id>/db/<collection>.json  -- JSON array of documents (one file per collection)
```

- Scoped to the app, not to a version — data survives edits, restores, and reloads.
- `deleteApp` already removes the entire `data/apps/<id>/` tree, so the DB is cleaned up automatically.
- The call convention: `export async function fn(args, { db }) { ... }`
  - `db.collection(name)` opens a named collection.
  - Methods: `insert`, `get`, `find`, `list`, `update`, `remove`, `count`.
  - `find(filter, options)` filters in the DB layer — don't fetch-all-then-filter in JS.
  - `count(filter?)` is the idiomatic way to seed: `if (await col.count() === 0) { ... }`.
- During verification (`scripts/verify-mount.mjs`) an equivalent in-memory DB is injected so
  server functions that use `db` are exercised without writing to disk.

> **Coupling note:** the `fn(args, { db })` calling convention is shared by the call endpoint,
> the verifier, and the `SYSTEM_PROMPT` in `openai.ts`. If the second-argument shape changes,
> update all three in lockstep (mirroring the `REGISTRY_KEY` / `app:server` invariant above).

Delete `./data` to start fresh (wipes both app versions and all persisted app data).

## App surface

- Routes: `/` (home, lists apps), `/new` (describe a new app), `/apps/[id]` (run/edit/version-history).
- JSON API under `/api/apps`: `GET`/`POST /api/apps`, `GET /api/apps/[id]`,
  `POST /api/apps/[id]/versions` (revise), `POST /api/apps/[id]/restore`, plus version read endpoints.
- Host shell components in `src/lib/components/` (`TopBar`, `AppSwitcher`, `EditPanel`,
  `VersionHistory`) provide the app-switcher, edit action, and history UI — generated apps must NOT
  render their own top nav (enforced by the system prompt, not code).
