/**
 * Filesystem-backed persistence for generated apps, with append-only versioning.
 *
 * Layout under ./data:
 *   data/apps/<id>/app.json              -- AppMeta
 *   data/apps/<id>/versions/<n>.svelte   -- Svelte source for version n
 *   data/apps/<id>/versions/<n>.js       -- compiled, runnable module for version n
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { AppMeta, AppWithSource } from '$lib/types';
import { compileSource } from '$lib/render/compile';

const DATA_DIR = join(process.cwd(), 'data', 'apps');

function appDir(id: string): string {
	return join(DATA_DIR, id);
}

function metaPath(id: string): string {
	return join(appDir(id), 'app.json');
}

function versionPath(id: string, n: number): string {
	return join(appDir(id), 'versions', `${n}.svelte`);
}

function versionCompiledPath(id: string, n: number): string {
	return join(appDir(id), 'versions', `${n}.js`);
}

function versionServerPath(id: string, n: number): string {
	return join(appDir(id), 'versions', `${n}.server.mjs`);
}

/** Read the server module for a version. Returns '' if none exists (backward-compat). */
export async function getVersionServer(id: string, n: number): Promise<string> {
	const path = versionServerPath(id, n);
	if (!existsSync(path)) return '';
	return readFile(path, 'utf-8');
}

async function readMeta(id: string): Promise<AppMeta> {
	const raw = await readFile(metaPath(id), 'utf-8');
	const meta = JSON.parse(raw) as AppMeta;
	// Back-compat: apps created before the per-version `released` flag was added have a
	// `changelog` on the released version but no `released: true`. Normalise in-memory so
	// the UI can use `v.released` unconditionally without a migration script.
	for (const v of meta.versions) {
		if (v.released === undefined && v.changelog) v.released = true;
	}
	return meta;
}

async function writeMeta(meta: AppMeta): Promise<void> {
	await writeFile(metaPath(meta.id), JSON.stringify(meta, null, 2), 'utf-8');
}

/** List all apps, newest first. Returns [] if nothing has been created yet. */
export async function listApps(): Promise<AppMeta[]> {
	if (!existsSync(DATA_DIR)) return [];
	const ids = await readdir(DATA_DIR, { withFileTypes: true });
	const metas: AppMeta[] = [];
	for (const entry of ids) {
		if (!entry.isDirectory()) continue;
		try {
			metas.push(await readMeta(entry.name));
		} catch {
			// Skip directories without a valid app.json.
		}
	}
	metas.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	return metas;
}

/** Get app metadata, or null if it doesn't exist. */
export async function getApp(id: string): Promise<AppMeta | null> {
	if (!existsSync(metaPath(id))) return null;
	return readMeta(id);
}

/** Read the Svelte source for a specific version. */
export async function getVersionSource(id: string, n: number): Promise<string> {
	return readFile(versionPath(id, n), 'utf-8');
}

/**
 * Read the compiled module for a version, compiling from source on the fly (and caching it
 * to disk) if it's missing — e.g. for apps created before compilation moved server-side.
 */
export async function getVersionCompiled(id: string, n: number): Promise<string> {
	const path = versionCompiledPath(id, n);
	if (existsSync(path)) return readFile(path, 'utf-8');

	const source = await getVersionSource(id, n);
	const result = compileSource(source);
	if (!result.ok) {
		throw new Error(`Stored source for version ${n} no longer compiles: ${result.error}`);
	}
	await writeFile(path, result.code, 'utf-8').catch(() => {});
	return result.code;
}

/** Get app metadata plus the source and compiled module for a version (defaults to current). */
export async function getAppWithSource(
	id: string,
	version?: number
): Promise<AppWithSource | null> {
	const meta = await getApp(id);
	if (!meta) return null;
	const v = version ?? meta.currentVersion;
	const [source, compiled] = await Promise.all([
		getVersionSource(id, v),
		getVersionCompiled(id, v)
	]);
	return { ...meta, version: v, source, compiled };
}

/** Create a new app with its first version. Returns the created metadata. */
export async function createApp(input: {
	name: string;
	shortDescription: string;
	source: string;
	compiled: string;
	prompt: string;
	server?: string;
}): Promise<AppMeta> {
	const id = randomUUID();
	const now = new Date().toISOString();
	await mkdir(join(appDir(id), 'versions'), { recursive: true });
	await writeFile(versionPath(id, 1), input.source, 'utf-8');
	await writeFile(versionCompiledPath(id, 1), input.compiled, 'utf-8');
	if (input.server) await writeFile(versionServerPath(id, 1), input.server, 'utf-8');
	const meta: AppMeta = {
		id,
		name: input.name,
		shortDescription: input.shortDescription,
		createdAt: now,
		updatedAt: now,
		currentVersion: 1,
		versions: [{ n: 1, createdAt: now, prompt: input.prompt }]
	};
	await writeMeta(meta);
	return meta;
}

/** Append a new version produced by a change request. Returns the updated metadata. */
export async function addVersion(
	id: string,
	input: {
		source: string;
		compiled: string;
		prompt: string;
		name?: string;
		shortDescription?: string;
		server?: string;
	}
): Promise<AppMeta> {
	const meta = await readMeta(id);
	const n = meta.versions.reduce((max, v) => Math.max(max, v.n), 0) + 1;
	const now = new Date().toISOString();
	await writeFile(versionPath(id, n), input.source, 'utf-8');
	await writeFile(versionCompiledPath(id, n), input.compiled, 'utf-8');
	if (input.server) await writeFile(versionServerPath(id, n), input.server, 'utf-8');
	meta.versions.push({ n, createdAt: now, prompt: input.prompt });
	meta.currentVersion = n;
	meta.updatedAt = now;
	if (input.name) meta.name = input.name;
	if (input.shortDescription) meta.shortDescription = input.shortDescription;
	await writeMeta(meta);
	return meta;
}

/**
 * Mark the current version as the released version and attach a changelog to it.
 * The changelog is generated externally (by the AI) and passed in.
 */
export async function releaseVersion(id: string, changelog: string): Promise<AppMeta> {
	const meta = await readMeta(id);
	const vIdx = meta.versions.findIndex((v) => v.n === meta.currentVersion);
	if (vIdx !== -1) {
		meta.versions[vIdx] = { ...meta.versions[vIdx], changelog, released: true };
	}
	meta.releasedVersion = meta.currentVersion;
	await writeMeta(meta);
	return meta;
}

/** Permanently delete an app and all its versions. */
export async function deleteApp(id: string): Promise<void> {
	await rm(appDir(id), { recursive: true, force: true });
}

/**
 * Restore an older version by appending a copy of it as the newest version and
 * pointing currentVersion at the copy. History is never destroyed.
 */
export async function restoreVersion(id: string, from: number): Promise<AppMeta> {
	const meta = await readMeta(id);
	const source = await getVersionSource(id, from);
	const compiled = await getVersionCompiled(id, from);
	const n = meta.versions.reduce((max, v) => Math.max(max, v.n), 0) + 1;
	const now = new Date().toISOString();
	await writeFile(versionPath(id, n), source, 'utf-8');
	await writeFile(versionCompiledPath(id, n), compiled, 'utf-8');
	// Copy server module if it exists (old versions without server module are fine).
	const serverSrc = await getVersionServer(id, from);
	if (serverSrc) await writeFile(versionServerPath(id, n), serverSrc, 'utf-8');
	meta.versions.push({ n, createdAt: now, prompt: `Restored version ${from}`, restoredFrom: from });
	meta.currentVersion = n;
	meta.updatedAt = now;
	await writeMeta(meta);
	return meta;
}
