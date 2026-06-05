import { json, error } from '@sveltejs/kit';
import { getApp, getVersionSource, releaseVersion } from '$lib/server/store';
import { generateChangelog } from '$lib/server/openai';
import type { RequestHandler } from './$types';

/** POST /api/apps/:id/release -> mark the current version as released, with an AI-generated changelog. */
export const POST: RequestHandler = async ({ params }) => {
	const app = await getApp(params.id);
	if (!app) throw error(404, 'App not found.');

	if (app.releasedVersion === app.currentVersion) {
		return json({ id: app.id, releasedVersion: app.releasedVersion });
	}

	const [previousSource, currentSource] = await Promise.all([
		app.releasedVersion ? getVersionSource(params.id, app.releasedVersion) : Promise.resolve(null),
		getVersionSource(params.id, app.currentVersion)
	]);

	const changelog = await generateChangelog({
		previousSource,
		currentSource,
		appName: app.name
	});

	const meta = await releaseVersion(params.id, changelog);
	return json({ id: meta.id, releasedVersion: meta.releasedVersion }, { status: 201 });
};
