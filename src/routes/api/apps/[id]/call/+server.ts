import { json, error } from '@sveltejs/kit';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { getApp } from '$lib/server/store';
import { makeAppDb } from '$lib/server/appdb';
import type { RequestHandler } from './$types';

const DATA_DIR = join(process.cwd(), 'data', 'apps');

/** Absolute path to the persisted server module for a given app version. */
function versionServerPath(id: string, n: number): string {
	return join(DATA_DIR, id, 'versions', `${n}.server.mjs`);
}

/** Reject a server call after this many milliseconds to bound in-process hangs. */
const CALL_TIMEOUT_MS = 10_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
	return Promise.race([
		promise,
		new Promise<never>((_, reject) =>
			setTimeout(() => reject(new Error(`Server function timed out after ${ms}ms.`)), ms)
		)
	]);
}

/**
 * POST /api/apps/:id/call { fn, args, version? }
 *
 * Calls a named export from the app's persisted server module for the given version.
 * Returns { value } on success. 404 if the version has no server module, 400 for bad input.
 */
export const POST: RequestHandler = async ({ params, request }) => {
	const body = await request.json().catch(() => null);

	// Validate fn.
	const fn = body?.fn;
	if (typeof fn !== 'string' || !fn.trim()) {
		throw error(400, 'A function name (fn) is required.');
	}

	// Validate args (must be a plain object or absent).
	const args = body?.args ?? {};
	if (typeof args !== 'object' || Array.isArray(args) || args === null) {
		throw error(400, 'args must be a plain object.');
	}

	// Resolve version (default to current).
	const meta = await getApp(params.id);
	if (!meta) throw error(404, 'App not found.');

	const rawVersion = body?.version;
	const version =
		typeof rawVersion === 'number' && Number.isInteger(rawVersion) && rawVersion > 0
			? rawVersion
			: meta.currentVersion;

	const serverPath = versionServerPath(params.id, version);
	if (!existsSync(serverPath)) {
		throw error(404, 'This app version has no server functions.');
	}

	// Dynamic-import via file:// URL — raw Windows paths are not valid ESM specifiers.
	let mod: Record<string, unknown>;
	try {
		mod = (await import(/* @vite-ignore */ pathToFileURL(serverPath).href)) as Record<
			string,
			unknown
		>;
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		throw error(500, `Failed to load server module: ${msg}`);
	}

	// Prototype-pollution guard: fn must be an own enumerable function export.
	if (
		!Object.prototype.hasOwnProperty.call(mod, fn) ||
		typeof mod[fn] !== 'function'
	) {
		throw error(400, `Server function "${fn}" does not exist.`);
	}

	const db = makeAppDb(params.id);

	let value: unknown;
	try {
		value = await withTimeout(
			(mod[fn] as (args: unknown, ctx: { db: typeof db }) => Promise<unknown>)(args, { db }),
			CALL_TIMEOUT_MS
		);
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		throw error(500, msg);
	}

	return json({ value });
};
