/**
 * Per-app filesystem-backed document store for generated apps.
 *
 * Each collection is a JSON file at:
 *   data/apps/<id>/db/<name>.json
 *
 * Generated server functions receive a `db` handle injected as a second argument by the
 * /api/apps/[id]/call endpoint:
 *
 *   export async function fn(args, { db }) { ... }
 *
 * The same API shape (with in-memory storage) is used in scripts/verify-mount.mjs
 * during headless verification — keep filter/sort semantics in sync with that copy.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const DATA_DIR = join(process.cwd(), 'data', 'apps');

// ---------------------------------------------------------------------------
// Write mutex — serializes read-modify-write cycles per collection file so
// concurrent server-function calls don't clobber each other.
// ---------------------------------------------------------------------------

const writeLocks = new Map<string, Promise<void>>();

function withLock<T>(path: string, fn: () => Promise<T>): Promise<T> {
	const prev = writeLocks.get(path) ?? Promise.resolve();
	let resolve!: () => void;
	const next = new Promise<void>((r) => (resolve = r));
	writeLocks.set(path, next);
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	return prev.then(fn).finally(resolve) as Promise<T>;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A stored document. Always has id, createdAt, updatedAt. */
export type DbItem = Record<string, unknown> & {
	id: string;
	createdAt: string;
	updatedAt: string;
};

/**
 * Filter value for a single field:
 *  - A primitive → strict equality.
 *  - A plain (non-array) object → operator map: eq, ne, gt, gte, lt, lte,
 *    in (array), nin (array), contains (case-insensitive substring), exists (boolean).
 */
type FieldFilter =
	| string
	| number
	| boolean
	| null
	| {
			eq?: unknown;
			ne?: unknown;
			gt?: unknown;
			gte?: unknown;
			lt?: unknown;
			lte?: unknown;
			in?: unknown[];
			nin?: unknown[];
			contains?: string;
			exists?: boolean;
	  };

/** Filter object — each key is ANDed. */
export type DbFilter = Record<string, FieldFilter>;

/** Query options for find / list. */
export interface DbQueryOptions {
	/** Field name to sort by. */
	sort?: string;
	/** Sort direction; defaults to 'asc'. */
	order?: 'asc' | 'desc';
	/** Maximum number of items to return. */
	limit?: number;
	/** Number of items to skip (for pagination). */
	skip?: number;
}

/** A named collection of JSON documents. */
export interface DbCollection {
	/** Insert a new document. Assigns id, createdAt, updatedAt. Returns the stored document. */
	insert(item: Record<string, unknown>): Promise<DbItem>;
	/** Fetch a single document by id. Returns null if not found. */
	get(id: string): Promise<DbItem | null>;
	/** Return all documents matching filter, with optional sorting and pagination. */
	find(filter?: DbFilter, options?: DbQueryOptions): Promise<DbItem[]>;
	/** Return all documents (shorthand for find({}, options)). */
	list(options?: DbQueryOptions): Promise<DbItem[]>;
	/** Shallow-merge patch into an existing document; bumps updatedAt. Returns null if not found. */
	update(id: string, patch: Record<string, unknown>): Promise<DbItem | null>;
	/** Delete a document by id. Returns true if it existed. */
	remove(id: string): Promise<boolean>;
	/** Count documents matching filter (defaults to all). Useful for seeding: if count === 0. */
	count(filter?: DbFilter): Promise<number>;
}

/** App-scoped DB handle. */
export interface AppDb {
	/** Open (or create) a named collection. */
	collection(name: string): DbCollection;
}

// ---------------------------------------------------------------------------
// Filter + sort helpers (keep in sync with the in-memory copy in verify-mount.mjs)
// ---------------------------------------------------------------------------

const NAME_RE = /^[A-Za-z0-9_-]+$/;

/** Returns true when item satisfies every key in filter. */
export function matchesFilter(item: DbItem, filter: DbFilter): boolean {
	for (const [key, condition] of Object.entries(filter)) {
		const val = (item as Record<string, unknown>)[key];
		if (condition === null || typeof condition !== 'object' || Array.isArray(condition)) {
			// Primitive equality
			if (val !== condition) return false;
		} else {
			const ops = condition as Record<string, unknown>;
			if ('eq' in ops && val !== ops.eq) return false;
			if ('ne' in ops && val === ops.ne) return false;
			if ('gt' in ops && !((val as number) > (ops.gt as number))) return false;
			if ('gte' in ops && !((val as number) >= (ops.gte as number))) return false;
			if ('lt' in ops && !((val as number) < (ops.lt as number))) return false;
			if ('lte' in ops && !((val as number) <= (ops.lte as number))) return false;
			if ('in' in ops && !(ops.in as unknown[]).includes(val)) return false;
			if ('nin' in ops && (ops.nin as unknown[]).includes(val)) return false;
			if ('contains' in ops) {
				if (typeof val !== 'string' || typeof ops.contains !== 'string') return false;
				if (!val.toLowerCase().includes((ops.contains as string).toLowerCase())) return false;
			}
			if ('exists' in ops) {
				const exists = val !== undefined && val !== null;
				if (Boolean(exists) !== Boolean(ops.exists)) return false;
			}
		}
	}
	return true;
}

function applyOptions(items: DbItem[], options: DbQueryOptions = {}): DbItem[] {
	let result = [...items];
	if (options.sort) {
		const field = options.sort;
		const dir = options.order === 'desc' ? -1 : 1;
		result.sort((a, b) => {
			const av = a[field] as string | number;
			const bv = b[field] as string | number;
			if (av < bv) return -dir;
			if (av > bv) return dir;
			return 0;
		});
	}
	if (options.skip) result = result.slice(options.skip);
	if (options.limit !== undefined) result = result.slice(0, options.limit);
	return result;
}

// ---------------------------------------------------------------------------
// Disk I/O
// ---------------------------------------------------------------------------

function collectionPath(appId: string, name: string): string {
	if (!NAME_RE.test(name)) {
		throw new Error(`Collection name "${name}" is invalid. Use only A-Z, a-z, 0-9, _ or -.`);
	}
	return join(DATA_DIR, appId, 'db', name + '.json');
}

async function readItems(filePath: string): Promise<DbItem[]> {
	if (!existsSync(filePath)) return [];
	const raw = await readFile(filePath, 'utf-8');
	return JSON.parse(raw) as DbItem[];
}

async function writeItems(filePath: string, items: DbItem[]): Promise<void> {
	await mkdir(join(filePath, '..'), { recursive: true });
	await writeFile(filePath, JSON.stringify(items, null, 2), 'utf-8');
}

// ---------------------------------------------------------------------------
// Public factory
// ---------------------------------------------------------------------------

/** Create a disk-backed DB handle scoped to a single app. */
export function makeAppDb(appId: string): AppDb {
	return {
		collection(name: string): DbCollection {
			const filePath = collectionPath(appId, name);

			return {
				async insert(item) {
					return withLock(filePath, async () => {
						const items = await readItems(filePath);
						const now = new Date().toISOString();
						const doc: DbItem = {
							...item,
							id: randomUUID(),
							createdAt: now,
							updatedAt: now
						};
						items.push(doc);
						await writeItems(filePath, items);
						return doc;
					});
				},

				async get(id) {
					const items = await readItems(filePath);
					return items.find((i) => i.id === id) ?? null;
				},

				async find(filter = {}, options = {}) {
					const items = await readItems(filePath);
					const matched = items.filter((i) => matchesFilter(i, filter));
					return applyOptions(matched, options);
				},

				async list(options = {}) {
					return this.find({}, options);
				},

				async update(id, patch) {
					return withLock(filePath, async () => {
						const items = await readItems(filePath);
						const idx = items.findIndex((i) => i.id === id);
						if (idx === -1) return null;
						const now = new Date().toISOString();
						items[idx] = { ...items[idx], ...patch, id, updatedAt: now };
						await writeItems(filePath, items);
						return items[idx];
					});
				},

				async remove(id) {
					return withLock(filePath, async () => {
						const items = await readItems(filePath);
						const idx = items.findIndex((i) => i.id === id);
						if (idx === -1) return false;
						items.splice(idx, 1);
						await writeItems(filePath, items);
						return true;
					});
				},

				async count(filter = {}) {
					const items = await readItems(filePath);
					return items.filter((i) => matchesFilter(i, filter)).length;
				}
			};
		}
	};
}
