/**
 * The set of module specifiers a generated app is allowed to import.
 *
 * Single source of truth shared by:
 *  - the browser runtime (runtime.ts), which maps these to live modules, and
 *  - the server-side validator (validate.ts), which rejects anything else.
 *
 * The list covers both what the AI writes ("svelte", "svelte/transition", …) and
 * the internal modules the compiler emits into its output.
 */
export const RUNTIME_SPECIFIERS = [
	'svelte',
	'svelte/internal/client',
	'svelte/transition',
	'svelte/easing',
	'svelte/store',
	'svelte/animate',
	'svelte/motion'
] as const;

/** Side-effect-only specifiers the compiler emits; allowed but carry no bindings. */
export const SIDE_EFFECT_ONLY = ['svelte/internal/disclose-version'] as const;

/**
 * Global property name under which the Svelte runtime registry is exposed.
 * The server-side import rewrite (rewrite.ts) emits `globalThis[REGISTRY_KEY][spec]`
 * lookups; the browser runtime (runtime.ts) and the mount verifier both populate it.
 */
export const REGISTRY_KEY = '__SVELTE_RT__';

/**
 * Virtual specifiers a generated app may import that resolve to host-provided helpers
 * (not Svelte built-ins). These are added to the registry by the browser runtime and the
 * mount verifier, and the import rewriter maps them to globalThis[REGISTRY_KEY][spec] lookups.
 */
export const VIRTUAL_SPECIFIERS = ['app:server'] as const;

/** Every specifier that may legitimately appear in compiled generated code. */
export const ALLOWED_SPECIFIERS: ReadonlySet<string> = new Set<string>([
	...RUNTIME_SPECIFIERS,
	...SIDE_EFFECT_ONLY,
	...VIRTUAL_SPECIFIERS
]);

/** Compiler options used for BOTH validation and runtime rendering — keep in sync. */
export const COMPILE_OPTIONS = {
	generate: 'client',
	runes: true,
	name: 'GeneratedApp',
	dev: false,
	// Inject scoped styles into the JS so a mounted component is actually styled.
	css: 'injected'
} as const;
