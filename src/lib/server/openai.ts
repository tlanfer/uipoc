/**
 * Server-side app generation via the OpenAI API.
 *
 * Both entry points return a name, a short description and a single self-contained
 * Svelte 5 component source string, using structured outputs so we never have to
 * parse free-form text or strip markdown fences.
 */
import OpenAI from 'openai';
import { env } from '$env/dynamic/private';
import { compileSource } from '$lib/render/compile';
import { verifyMount } from '$lib/server/verify';

/** How many times to ask the model to fix a broken component before giving up. */
const MAX_REPAIR_ATTEMPTS = 3;

function client(): OpenAI {
	const apiKey = env.OPENAI_API_KEY;
	if (!apiKey || apiKey === 'sk-...') {
		throw new Error(
			'OPENAI_API_KEY is not set. Add it to your .env file (see .env.example).'
		);
	}
	return new OpenAI({ apiKey });
}

function model(): string {
	return env.OPENAI_MODEL || 'gpt-4o';
}

/** What the model returns (structured output). */
interface ModelApp {
	name: string;
	shortDescription: string;
	source: string;
	/** ESM server module source. Empty string when the app needs no server functions. */
	server: string;
}

/** A fully verified app: the model output plus its compiled, runnable module. */
export interface GeneratedApp extends ModelApp {
	/** Server-compiled + import-rewritten module, ready to mount in the browser. */
	compiled: string;
}

/** Shared rules describing exactly what kind of Svelte the model may emit. */
const SYSTEM_PROMPT = `You generate internal business web apps as a SINGLE self-contained Svelte 5 component, plus an optional server module for operations that must run on the server.

The app runs inside a host shell that already provides a top bar with an app switcher and an edit button, so:
- Do NOT render your own top navigation bar, app name header, hamburger menu, or "edit" controls. Render only the app's body/content.

Hard requirements for the Svelte source:
- Svelte 5 runes syntax only: use $state, $derived, $effect, $props. Do NOT use Svelte 4 "export let" or stores-as-state unless idiomatic.
- The component MUST be self-contained. The ONLY allowed imports are Svelte built-ins ("svelte", "svelte/transition", "svelte/easing", "svelte/store", "svelte/animate", "svelte/motion") and the server bridge "app:server" (described below). Import NOTHING else (no UI libraries, no icons packages, no fetch to external URLs, no images from the web).
- Style the app with a single scoped <style> block. Make it look clean, modern and professional (good spacing, readable typography, subtle borders/shadows, a sensible color accent). The content area fills its container; assume it sits below a top bar.
- Use only standard browser/Svelte features. Build any charts with inline SVG or CSS — do not import charting libraries.
- Do not include <html>, <head> or <body>. Output a component only.
- The app must be genuinely interactive and useful for the described purpose: include relevant filtering, sorting, search, tabs, forms, charts-as-HTML/CSS/SVG, summaries, etc. as appropriate.

Server functions (the "server" field):
- Use server functions for any operation that reads or writes persistent data, or that belongs on the server (business logic, filtering large datasets, etc.). For purely presentational or purely local-state apps, return server: "".
- The server module is plain ESM: export named async functions. No imports are allowed.
- Each function signature is: async function fn(args, { db }) — args is the object sent by the component; db is an injected persistent document store (see below).
- Calling server functions from the component:
  import { callServer } from 'app:server';
  callServer(functionName, argsObject) — returns a Promise.

Persistent database (the "db" argument):
- db.collection(name) opens (or creates) a named collection. Use one collection per entity type (e.g. 'tasks', 'contacts').
- Collection methods (all async):
    insert(item)              → stored doc (adds id, createdAt, updatedAt)
    get(id)                   → doc | null
    find(filter?, options?)   → doc[]   ← DO filtering here, not in JS after the call
    list(options?)            → doc[]   (all items)
    update(id, patch)         → updated doc | null
    remove(id)                → true | false
    count(filter?)            → number  (use this to seed: if count===0 → insert defaults)
- filter: { field: value } for equality, or { field: { op: value } } for operators:
    eq, ne, gt, gte, lt, lte — comparisons
    in: [...]                 — value is in array
    nin: [...]                — value is not in array
    contains: "str"           — case-insensitive substring (strings only)
    exists: true|false        — field is/isn't present and non-null
  Multiple keys are ANDed.
- options: { sort: "field", order: "asc"|"desc", limit: N, skip: N }
- Data persists across calls, page reloads, and app versions.
- Example server module using the db:
  export async function listTasks({ status } = {}, { db }) {
    const tasks = db.collection('tasks');
    if (await tasks.count() === 0) {
      await tasks.insert({ title: 'Buy groceries', status: 'open' });
      await tasks.insert({ title: 'Write report', status: 'done' });
    }
    return tasks.find(status ? { status } : {}, { sort: 'createdAt', order: 'desc' });
  }
  export async function addTask({ title } = {}, { db }) {
    return db.collection('tasks').insert({ title, status: 'open' });
  }
  export async function updateTask({ id, patch } = {}, { db }) {
    return db.collection('tasks').update(id, patch);
  }
  export async function deleteTask({ id } = {}, { db }) {
    return db.collection('tasks').remove(id);
  }
- Only use inline mock data (and omit the db arg) for purely read-only, sample/demo apps where persistence is not needed.
- CRITICAL async idiom — NEVER write $effect(async () => {...}). That is wrong in Svelte 5 (async functions return a Promise, not a cleanup function). Always use this pattern:
  $effect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await callServer('fnName', { arg });
        if (!cancelled) myState = result;
      } catch (e) {
        if (!cancelled) errorMsg = e instanceof Error ? e.message : String(e);
      } finally {
        if (!cancelled) loading = false;
      }
    })();
    return () => { cancelled = true; };
  });
- ALWAYS render a non-empty loading state (e.g. a skeleton row or "Loading…") before data arrives, so the app is never visually blank.

Return only the structured fields requested.`;

const APP_SCHEMA = {
	type: 'object',
	additionalProperties: false,
	properties: {
		name: {
			type: 'string',
			description: 'Short, human-friendly app name (2-4 words), e.g. "Sales Invoice Explorer".'
		},
		shortDescription: {
			type: 'string',
			description: 'One sentence (max ~120 chars) describing what the app does, for a card on the home page.'
		},
		source: {
			type: 'string',
			description: 'The complete Svelte 5 component source code (the full .svelte file contents).'
		},
		server: {
			type: 'string',
			description:
				'ESM module source exporting named async server functions. ' +
				'Each function receives (args, { db }) — args from the component, db is the injected ' +
				'persistent document store. No imports allowed. ' +
				'Use db.collection(name).find/insert/update/remove/count for all data operations. ' +
				'Return an empty string if the app needs no server functions.'
		}
	},
	required: ['name', 'shortDescription', 'source', 'server']
} as const;

async function generateOnce(
	messages: OpenAI.Chat.ChatCompletionMessageParam[]
): Promise<ModelApp> {
	const completion = await client().chat.completions.create({
		model: model(),
		messages,
		response_format: {
			type: 'json_schema',
			json_schema: { name: 'generated_app', strict: true, schema: APP_SCHEMA }
		}
	});
	const content = completion.choices[0]?.message?.content;
	if (!content) throw new Error('The model returned an empty response.');
	const parsed = JSON.parse(content) as ModelApp;
	if (!parsed.source?.trim()) throw new Error('The model did not return any app source.');
	return parsed;
}

/**
 * Compile the source (catches syntax/import errors) and then mount it in a headless DOM
 * (catches runtime errors). Returns the runnable module on success, or a readable error.
 * When `server` is provided it is passed to the verifier so server-function calls are exercised.
 */
async function buildAndVerify(
	source: string,
	server?: string
): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
	const compiled = compileSource(source);
	if (!compiled.ok) return compiled;
	const mounted = await verifyMount(compiled.code, server || undefined);
	if (!mounted.ok) return mounted;
	return { ok: true, code: compiled.code };
}

/**
 * Generate an app and verify it actually compiles AND mounts before returning it. If it
 * fails either check, feed the exact error back to the model and let it self-repair,
 * up to MAX_REPAIR_ATTEMPTS. Throws if it can't produce a working app.
 */
async function generate(
	messages: OpenAI.Chat.ChatCompletionMessageParam[]
): Promise<GeneratedApp> {
	const convo = [...messages];
	let lastError = '';

	for (let attempt = 1; attempt <= MAX_REPAIR_ATTEMPTS; attempt++) {
		const result = await generateOnce(convo);
		const verdict = await buildAndVerify(result.source, result.server);
		if (verdict.ok) {
			if (attempt > 1) console.info(`[generator] app verified after ${attempt} attempts`);
			return { ...result, compiled: verdict.code };
		}

		lastError = verdict.error;
		console.warn(`[generator] attempt ${attempt} failed verification: ${lastError}`);

		// Show the model its own broken output and the exact error, ask for a full fix.
		convo.push(
			{ role: 'assistant', content: result.source },
			{
				role: 'user',
				content:
					`The component you returned is not functional. ${lastError}\n\n` +
					`Return the COMPLETE corrected component (all required fields again), ` +
					`keeping the original intent. Do not explain — just provide a working version.`
			}
		);
	}

	throw new Error(
		`Could not generate a working app after ${MAX_REPAIR_ATTEMPTS} attempts. ` +
			`Last problem: ${lastError}`
	);
}

/**
 * Generate a user-facing changelog by comparing the last released source to the current source.
 * If there was no previous release, describe the initial feature set instead.
 * The diff is intentionally source-level so reverted changes don't appear.
 */
export async function generateChangelog(input: {
	previousSource: string | null;
	currentSource: string;
	appName: string;
}): Promise<string> {
	const prompt =
		input.previousSource === null
			? `You are writing release notes for the initial release of an internal app called "${input.appName}". ` +
				`Based on the Svelte component source below, write 2–4 concise bullet points describing its main features. ` +
				`Use plain language; avoid technical terms. Start each line with "•".\n\n` +
				'```svelte\n' +
				input.currentSource +
				'\n```'
			: `You are writing release notes for an update to an internal app called "${input.appName}". ` +
				`Compare the two Svelte component sources below and write 2–4 concise bullet points describing ` +
				`only the user-visible changes in the NEW version relative to the OLD version. ` +
				`Focus on what changed, was added, or was removed. Ignore intermediate edits that were reverted — ` +
				`only what differs between old and new matters. Start each line with "•".\n\n` +
				'OLD (previous release):\n```svelte\n' +
				input.previousSource +
				'\n```\n\n' +
				'NEW (current version):\n```svelte\n' +
				input.currentSource +
				'\n```';

	const completion = await client().chat.completions.create({
		model: model(),
		messages: [{ role: 'user', content: prompt }],
		max_completion_tokens: 400
	});
	return completion.choices[0]?.message?.content?.trim() ?? '';
}

/** Generate a brand-new app from a natural-language description. */
export async function generateApp(description: string): Promise<GeneratedApp> {
	return generate([
		{ role: 'system', content: SYSTEM_PROMPT },
		{
			role: 'user',
			content: `Create an app for this need:\n\n"""${description}"""\n\nGenerate a fitting name, a one-line description, and the complete Svelte component.`
		}
	]);
}

/** Apply a change request to an existing app, returning a new full version. */
export async function reviseApp(input: {
	currentSource: string;
	currentServer: string;
	changeRequest: string;
	name: string;
	shortDescription: string;
}): Promise<GeneratedApp> {
	const serverSection = input.currentServer.trim()
		? '\n\nIts current server module is:\n\n```js\n' + input.currentServer + '\n```'
		: '\n\n(This app has no server module currently.)';

	return generate([
		{ role: 'system', content: SYSTEM_PROMPT },
		{
			role: 'user',
			content:
				`Here is the current version of an app named "${input.name}" ` +
				`(${input.shortDescription}). Its Svelte source is:\n\n` +
				'```svelte\n' +
				input.currentSource +
				'\n```' +
				serverSection +
				'\n\n' +
				`Apply this change and return the COMPLETE updated component and server module (not a diff):\n\n` +
				`"""${input.changeRequest}"""\n\n` +
				`Keep everything that still makes sense. You may update the name and short ` +
				`description if the change warrants it, otherwise keep them.`
		}
	]);
}
