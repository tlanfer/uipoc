import { json, error } from '@sveltejs/kit';
import { getAppWithSource, getVersionServer, addVersion } from '$lib/server/store';
import { reviseApp } from '$lib/server/openai';
import type { RequestHandler } from './$types';

/** POST /api/apps/:id/versions { changeRequest } -> revise the app, append a new version. */
export const POST: RequestHandler = async ({ params, request }) => {
	const body = await request.json().catch(() => null);
	const changeRequest = body?.changeRequest?.trim();
	if (!changeRequest) throw error(400, 'A change request is required.');

	const current = await getAppWithSource(params.id);
	if (!current) throw error(404, 'App not found.');

	// Load the current server module so the model can evolve it coherently.
	const currentServer = await getVersionServer(params.id, current.version);

	let revised;
	try {
		revised = await reviseApp({
			currentSource: current.source,
			currentServer,
			changeRequest,
			name: current.name,
			shortDescription: current.shortDescription
		});
	} catch (e) {
		throw error(502, e instanceof Error ? e.message : 'Revision failed.');
	}

	const meta = await addVersion(params.id, {
		source: revised.source,
		compiled: revised.compiled,
		server: revised.server,
		prompt: changeRequest,
		name: revised.name,
		shortDescription: revised.shortDescription
	});
	return json({ id: meta.id, version: meta.currentVersion }, { status: 201 });
};
