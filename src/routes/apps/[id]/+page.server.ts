import { error } from '@sveltejs/kit';
import { getApp, getAppWithSource, listApps } from '$lib/server/store';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
	const meta = await getApp(params.id);
	if (!meta) throw error(404, 'App not found.');
	const vParam = url.searchParams.get('v');
	const requested = vParam ? parseInt(vParam, 10) : NaN;
	const displayVersion =
		Number.isInteger(requested) && requested >= 1 && requested <= meta.currentVersion
			? requested
			: (meta.releasedVersion ?? meta.currentVersion);
	const app = await getAppWithSource(params.id, displayVersion);
	if (!app) throw error(404, 'App not found.');
	return { app, apps: await listApps() };
};
