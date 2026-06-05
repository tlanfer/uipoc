// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

// Svelte's compiled output imports these internal modules; they have no public
// type declarations, so declare them for the runtime renderer (runtime.ts).
declare module 'svelte/internal/client';
declare module 'svelte/internal/disclose-version';

export {};
