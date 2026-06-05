import { json, error } from '@sveltejs/kit';
import { getApp, getVersionSource, getVersionCompiled } from '$lib/server/store';
import type { RequestHandler } from './$types';

/** GET /api/apps/:id/versions/:n -> the source + compiled module for a specific version. */
export const GET: RequestHandler = async ({ params }) => {
	const n = Number(params.n);
	const app = await getApp(params.id);
	if (!app || !app.versions.some((v) => v.n === n)) throw error(404, 'Version not found.');
	const [source, compiled] = await Promise.all([
		getVersionSource(params.id, n),
		getVersionCompiled(params.id, n)
	]);
	return json({ version: n, source, compiled });
};
