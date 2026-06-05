/**
 * Mount a precompiled generated app in the browser.
 *
 * Compilation + import-rewriting happen server-side now (see compile.ts); the browser just
 * receives a ready-to-run module that references `globalThis[REGISTRY_KEY]`, makes a Blob,
 * imports it, and mounts the default export. We expose the exact Svelte runtime this page
 * already loaded so there is no version mismatch.
 *
 * This file must only run in the browser.
 */
import * as svelte from 'svelte';
// svelte/internal/* ships no public type declarations; we only need it at runtime.
// @ts-expect-error - no published types for Svelte internals
import * as internalClient from 'svelte/internal/client';
import 'svelte/internal/disclose-version';
import * as transition from 'svelte/transition';
import * as easing from 'svelte/easing';
import * as store from 'svelte/store';
import * as animate from 'svelte/animate';
import * as motion from 'svelte/motion';
import { REGISTRY_KEY } from './allowlist';

/** The Svelte runtime modules a generated component may use, keyed by import specifier. */
const REGISTRY: Record<string, unknown> = {
	svelte,
	'svelte/internal/client': internalClient,
	'svelte/transition': transition,
	'svelte/easing': easing,
	'svelte/store': store,
	'svelte/animate': animate,
	'svelte/motion': motion
};

// Expose the registry to the dynamically-imported Blob module.
(globalThis as Record<string, unknown>)[REGISTRY_KEY] = REGISTRY;

export interface MountedApp {
	destroy: () => void;
}

/** Context passed to renderApp so it can bind callServer to the correct app version. */
export interface AppRenderContext {
	appId: string;
	version: number;
}

/**
 * Import a precompiled module (Blob URL) and mount its default export into `target`.
 * Returns a handle whose destroy() unmounts the component and frees the Blob URL.
 *
 * `ctx` is used to build a per-mount closure-bound `callServer` so that server-function
 * calls are always routed to the correct app + version, even after a preview/restore switch.
 */
export async function renderApp(
	compiledCode: string,
	target: HTMLElement,
	ctx: AppRenderContext
): Promise<MountedApp> {
	// Build a callServer function bound to this specific app+version. Install it on the registry
	// BEFORE importing the Blob module — the rewritten code destructures it at module-eval time.
	const callServer = async (fn: string, args: unknown): Promise<unknown> => {
		const res = await fetch(`/api/apps/${ctx.appId}/call`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ fn, args, version: ctx.version })
		});
		if (!res.ok) {
			const err = await res.json().catch(() => ({})) as { message?: string };
			throw new Error(err.message || `Server call failed (${res.status})`);
		}
		return (await res.json() as { value: unknown }).value;
	};
	((globalThis as Record<string, unknown>)[REGISTRY_KEY] as Record<string, unknown>)['app:server'] = { callServer };

	const blob = new Blob([compiledCode], { type: 'text/javascript' });
	const url = URL.createObjectURL(blob);
	let mod: { default?: unknown };
	try {
		mod = await import(/* @vite-ignore */ url);
	} catch (err) {
		URL.revokeObjectURL(url);
		throw err;
	}
	if (!mod.default) {
		URL.revokeObjectURL(url);
		throw new Error('Generated module has no default export.');
	}

	const instance = svelte.mount(mod.default as Parameters<typeof svelte.mount>[0], { target });
	return {
		destroy() {
			try {
				svelte.unmount(instance);
			} finally {
				URL.revokeObjectURL(url);
			}
		}
	};
}
