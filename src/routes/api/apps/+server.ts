import { json, error } from '@sveltejs/kit';
import { listApps, createApp } from '$lib/server/store';
import { generateApp } from '$lib/server/openai';
import type { RequestHandler } from './$types';

/** GET /api/apps -> list of all apps (metadata only). */
export const GET: RequestHandler = async () => {
	return json(await listApps());
};

/** POST /api/apps { description } -> generate a new app, persist v1, return { id }. */
export const POST: RequestHandler = async ({ request }) => {
	const body = await request.json().catch(() => null);
	const description = body?.description?.trim();
	if (!description) throw error(400, 'A description is required.');

	let generated;
	try {
		generated = await generateApp(description);
	} catch (e) {
		throw error(502, e instanceof Error ? e.message : 'Generation failed.');
	}

	const meta = await createApp({
		name: generated.name,
		shortDescription: generated.shortDescription,
		source: generated.source,
		compiled: generated.compiled,
		server: generated.server,
		prompt: description
	});
	return json({ id: meta.id }, { status: 201 });
};
