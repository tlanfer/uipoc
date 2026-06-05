import { json, error } from '@sveltejs/kit';
import { getApp, restoreVersion } from '$lib/server/store';
import type { RequestHandler } from './$types';

/** POST /api/apps/:id/restore { n } -> append a copy of version n as the new current version. */
export const POST: RequestHandler = async ({ params, request }) => {
	const body = await request.json().catch(() => null);
	const n = Number(body?.n);
	if (!Number.isInteger(n)) throw error(400, 'A version number (n) is required.');

	const app = await getApp(params.id);
	if (!app) throw error(404, 'App not found.');
	if (!app.versions.some((v) => v.n === n)) throw error(404, 'Version not found.');

	const meta = await restoreVersion(params.id, n);
	return json({ id: meta.id, version: meta.currentVersion }, { status: 201 });
};
