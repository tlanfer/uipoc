import { json, error } from '@sveltejs/kit';
import { getAppWithSource, getApp, deleteApp } from '$lib/server/store';
import type { RequestHandler } from './$types';

/** GET /api/apps/:id[?version=N] -> app metadata plus the requested version's source. */
export const GET: RequestHandler = async ({ params, url }) => {
	const versionParam = url.searchParams.get('version');
	const version = versionParam ? Number(versionParam) : undefined;
	const app = await getAppWithSource(params.id, version);
	if (!app) throw error(404, 'App not found.');
	return json(app);
};

/** DELETE /api/apps/:id -> permanently deletes the app and all its versions. */
export const DELETE: RequestHandler = async ({ params }) => {
	const app = await getApp(params.id);
	if (!app) throw error(404, 'App not found.');
	await deleteApp(params.id);
	return new Response(null, { status: 204 });
};
