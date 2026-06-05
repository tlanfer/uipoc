/**
 * Server-side compilation of generated Svelte source into a runnable module.
 *
 * Runs svelte/compiler (which works fine in Node) with the same options the browser uses,
 * then rewrites its imports to registry lookups (rewrite.ts). The returned `code` is a
 * self-contained module that mounts via `globalThis[REGISTRY_KEY]` — the exact artifact the
 * browser and the mount verifier both execute.
 *
 * This both validates (compile errors + disallowed imports become a friendly error) and
 * produces the artifact to persist, so what we verify is what runs.
 */
import { compile } from 'svelte/compiler';
import { COMPILE_OPTIONS } from './allowlist';
import { rewriteImports } from './rewrite';

export type CompileResult = { ok: true; code: string } | { ok: false; error: string };

/** Compile + rewrite generated source. Returns the runnable module, or a readable error. */
export function compileSource(source: string): CompileResult {
	if (!source?.trim()) return { ok: false, error: 'The component source was empty.' };

	let js: string;
	try {
		js = compile(source, COMPILE_OPTIONS).js.code;
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return { ok: false, error: `It failed to compile: ${msg}` };
	}

	try {
		// rewriteImports throws if the component imports a non-allow-listed module.
		const code = rewriteImports(js);
		return { ok: true, code };
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return {
			ok: false,
			error: `${msg} Only Svelte built-in modules may be imported; inline everything else.`
		};
	}
}
