/**
 * Mount-smoke-test for a generated app, run as an isolated Node subprocess.
 *
 * Usage: node scripts/verify-mount.mjs <path-to-compiled-module.mjs> [path-to-server-module.mjs]
 *
 * The compiled module is the server-rewritten form that references
 * globalThis.__SVELTE_RT__. We populate that registry from Svelte's BROWSER build (Node's
 * default `import('svelte')` is the server build, whose mount() is a stub), import the
 * module, mount it under jsdom, force effects to flush, and report whether it rendered
 * without throwing.
 *
 * When a server module path is provided (argv[3]), it is pre-imported and registered as the
 * `app:server` provider so server-function calls within $effects are exercised during
 * verification. A syntax/load error in the server module fails verification immediately.
 *
 * Prints exactly one line `RESULT:<json>` where json is {ok:true} or {ok:false,error}.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { JSDOM } from 'jsdom';

// Keep in sync with REGISTRY_KEY in src/lib/render/allowlist.ts
const REGISTRY_KEY = '__SVELTE_RT__';

function report(result) {
	process.stdout.write('RESULT:' + JSON.stringify(result) + '\n');
	process.exit(result.ok ? 0 : 1);
}

async function main() {
	const modulePath = process.argv[2];
	if (!modulePath) return report({ ok: false, error: 'No module path provided.' });
	const serverPath = process.argv[3] ?? null;

	// 1. Browser-like globals — copy everything from the jsdom window so we don't have to
	// enumerate individual HTML*Element constructors as Svelte adds new checks over time.
	const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { pretendToBeVisual: true });
	const { window } = dom;
	for (const k of Object.getOwnPropertyNames(window)) {
		if (k in globalThis) continue; // don't shadow Node.js built-ins
		try {
			globalThis[k] = window[k];
		} catch {
			// some globals are read-only; skip
		}
	}
	// Override RAF/CAF with synchronous-friendly versions.
	globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
	globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

	// 2. Resolve Svelte's BROWSER build and build the runtime registry.
	const require = createRequire(import.meta.url);
	const pkgPath = require.resolve('svelte/package.json');
	const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
	const pkgDir = dirname(pkgPath);
	const browserEntry = pkg.exports?.['.']?.browser;
	if (!browserEntry) return report({ ok: false, error: 'Could not locate Svelte browser entry.' });
	const sveltePath = join(pkgDir, browserEntry);

	const svelte = await import(pathToFileURL(sveltePath).href);
	const registry = { svelte };

	// Load each submodule via a file:// URL derived from package.json exports so they share
	// the same module-instance cache as the browser entry's own internal imports. Loading via
	// bare specifiers (e.g. `import('svelte/internal/client')`) produces a separate instance
	// whose signals are invisible to the browser entry's scheduler, causing $.get() to return
	// undefined and array-method calls to throw at mount time.
	for (const sub of ['internal/client', 'transition', 'easing', 'store', 'animate', 'motion']) {
		try {
			const exp = pkg.exports?.['./' + sub];
			// Prefer the browser condition (e.g. svelte/store has a client build); fall back to default.
			const rel = exp?.browser ?? exp?.default;
			const subPath = rel ? pathToFileURL(join(pkgDir, rel)).href : null;
			registry['svelte/' + sub] = await import(subPath ?? 'svelte/' + sub);
		} catch {
			// optional submodule not resolvable; the rewrite only references what's imported
		}
	}

	// 3. Pre-import the server module (if provided) and register it as the `app:server` provider.
	// A syntax or load error here fails verification immediately so the repair loop can fix it.
	//
	// Server functions receive a second argument `{ db }` — an in-memory document store with the
	// same API as the disk-backed store in src/lib/server/appdb.ts.
	// Keep the filter/sort semantics in sync with matchesFilter / applyOptions there.

	// --- In-memory DB for verification (keep in sync with src/lib/server/appdb.ts) ---
	function makeMemoryDb() {
		const store = new Map(); // name → DbItem[]
		let _idCounter = 0;

		function matchesFilter(item, filter) {
			for (const [key, condition] of Object.entries(filter)) {
				const val = item[key];
				if (condition === null || typeof condition !== 'object' || Array.isArray(condition)) {
					if (val !== condition) return false;
				} else {
					if ('eq' in condition && val !== condition.eq) return false;
					if ('ne' in condition && val === condition.ne) return false;
					if ('gt' in condition && !(val > condition.gt)) return false;
					if ('gte' in condition && !(val >= condition.gte)) return false;
					if ('lt' in condition && !(val < condition.lt)) return false;
					if ('lte' in condition && !(val <= condition.lte)) return false;
					if ('in' in condition && !condition.in.includes(val)) return false;
					if ('nin' in condition && condition.nin.includes(val)) return false;
					if ('contains' in condition) {
						if (typeof val !== 'string' || typeof condition.contains !== 'string') return false;
						if (!val.toLowerCase().includes(condition.contains.toLowerCase())) return false;
					}
					if ('exists' in condition) {
						const exists = val !== undefined && val !== null;
						if (Boolean(exists) !== Boolean(condition.exists)) return false;
					}
				}
			}
			return true;
		}

		function applyOptions(items, options = {}) {
			let result = [...items];
			if (options.sort) {
				const field = options.sort;
				const dir = options.order === 'desc' ? -1 : 1;
				result.sort((a, b) => {
					if (a[field] < b[field]) return -dir;
					if (a[field] > b[field]) return dir;
					return 0;
				});
			}
			if (options.skip) result = result.slice(options.skip);
			if (options.limit !== undefined) result = result.slice(0, options.limit);
			return result;
		}

		return {
			collection(name) {
				if (!store.has(name)) store.set(name, []);
				const items = () => store.get(name);
				return {
					async insert(item) {
						const now = new Date().toISOString();
						const doc = { ...item, id: String(++_idCounter), createdAt: now, updatedAt: now };
						items().push(doc);
						return doc;
					},
					async get(id) {
						return items().find((i) => i.id === id) ?? null;
					},
					async find(filter = {}, options = {}) {
						return applyOptions(items().filter((i) => matchesFilter(i, filter)), options);
					},
					async list(options = {}) {
						return applyOptions([...items()], options);
					},
					async update(id, patch) {
						const arr = items();
						const idx = arr.findIndex((i) => i.id === id);
						if (idx === -1) return null;
						const now = new Date().toISOString();
						arr[idx] = { ...arr[idx], ...patch, id, updatedAt: now };
						return arr[idx];
					},
					async remove(id) {
						const arr = items();
						const idx = arr.findIndex((i) => i.id === id);
						if (idx === -1) return false;
						arr.splice(idx, 1);
						return true;
					},
					async count(filter = {}) {
						return items().filter((i) => matchesFilter(i, filter)).length;
					}
				};
			}
		};
	}

	const verifyDb = makeMemoryDb();

	let serverCallError = '';
	if (serverPath) {
		let serverMod;
		try {
			serverMod = await import(pathToFileURL(serverPath).href);
		} catch (e) {
			return report({ ok: false, error: 'Server module failed to load: ' + (e?.message || String(e)) });
		}

		const callServer = async (fn, args) => {
			if (
				typeof fn !== 'string' ||
				!Object.prototype.hasOwnProperty.call(serverMod, fn) ||
				typeof serverMod[fn] !== 'function'
			) {
				const err = new Error(`Server function "${fn}" does not exist.`);
				serverCallError ||= err.message;
				throw err;
			}
			try {
				return await serverMod[fn](args, { db: verifyDb });
			} catch (e) {
				serverCallError ||= (e?.message || String(e));
				throw e;
			}
		};
		registry['app:server'] = { callServer };
	} else {
		// No server module — provide a stub callServer that always throws so a component that
		// tries to call server functions without a server module fails verification clearly.
		registry['app:server'] = {
			callServer: async (fn) => {
				const msg = `No server module provided for this app (tried to call "${fn}").`;
				serverCallError ||= msg;
				throw new Error(msg);
			}
		};
	}

	globalThis[REGISTRY_KEY] = registry;

	// 4. Capture async runtime errors (effects may throw off the main mount call).
	let asyncError = '';
	const onError = (e) => {
		asyncError ||= (e?.error?.message || e?.reason?.message || e?.message || String(e?.reason || e));
	};
	window.addEventListener('error', onError);
	process.on('unhandledRejection', (r) => onError({ reason: r }));
	process.on('uncaughtException', (err) => onError({ error: err }));

	// 5. Import + mount.
	let mod;
	try {
		mod = await import(pathToFileURL(modulePath).href);
	} catch (e) {
		return report({ ok: false, error: 'It failed to load: ' + (e?.message || String(e)) });
	}
	if (typeof mod.default !== 'function') {
		return report({ ok: false, error: 'The compiled module has no component default export.' });
	}

	try {
		svelte.mount(mod.default, { target: window.document.body });
		if (typeof svelte.flushSync === 'function') svelte.flushSync();
	} catch (e) {
		return report({ ok: false, error: 'It threw while mounting: ' + (e?.message || String(e)) });
	}

	// 6. Settle → reflush loop.
	//
	// A component that loads data via `await callServer(...)` inside a $effect renders an empty
	// shell on first paint. We give it a ~1.8s budget (well under the 10s parent TIMEOUT_MS) to
	// resolve: each round awaits a macrotask + drains microtasks, then re-flushes Svelte effects,
	// then checks for errors and non-empty body. We exit early on the first success.
	const SETTLE_ROUNDS = 12;
	const SETTLE_DELAY_MS = 150;

	for (let round = 0; round < SETTLE_ROUNDS; round++) {
		// Await a macrotask so promises kicked off by the previous mount/flush can resolve.
		await new Promise((r) => setTimeout(r, SETTLE_DELAY_MS));
		// Drain pending microtasks (e.g. resolved import(), .then chains).
		await Promise.resolve();
		await Promise.resolve();
		// Re-flush Svelte effects that may have been scheduled by resolved promises.
		try {
			if (typeof svelte.flushSync === 'function') svelte.flushSync();
		} catch {
			// flushSync can throw if a reactive update errors; asyncError captures it
		}

		// Check accumulated errors (server call errors count as failures).
		const combinedError = asyncError || serverCallError;
		if (combinedError) {
			return report({ ok: false, error: 'It threw while rendering: ' + combinedError });
		}

		// Early-exit as soon as the body has content.
		const html = window.document.body.innerHTML.trim();
		if (html.length > 0) {
			return report({ ok: true });
		}
	}

	// Final judgment after the full budget.
	const combinedError = asyncError || serverCallError;
	if (combinedError) {
		return report({ ok: false, error: 'It threw while rendering: ' + combinedError });
	}
	const html = window.document.body.innerHTML.trim();
	if (html.length === 0) {
		return report({ ok: false, error: 'It mounted but rendered nothing.' });
	}
	return report({ ok: true });
}

main().catch((e) => report({ ok: false, error: e?.message || String(e) }));
