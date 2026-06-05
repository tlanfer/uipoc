/**
 * Rewrite a compiled Svelte module's `import` statements so they read from a global
 * registry (`globalThis[REGISTRY_KEY]`) instead of resolving bare specifiers — which a
 * Blob-imported module cannot do.
 *
 * Pure string transform with no browser or runtime dependencies, so it runs server-side
 * (during generation) as well as anywhere else. The same rewritten output is what the
 * browser mounts and what the mount verifier executes.
 */
import { REGISTRY_KEY, SIDE_EFFECT_ONLY, ALLOWED_SPECIFIERS } from './allowlist';

const SIDE_EFFECT_SET = new Set<string>(SIDE_EFFECT_ONLY);

/** True once a string is a complete import statement (specifier is closed). */
function isCompleteImport(stmt: string): boolean {
	return (
		/from\s+['"][^'"]+['"]\s*;?\s*$/.test(stmt) || // import ... from '...'
		/^\s*import\s+['"][^'"]+['"]\s*;?\s*$/.test(stmt) // side-effect: import '...'
	);
}

/** Transform a single complete import statement into a registry lookup. */
function transformImport(stmt: string): string {
	const m = stmt.match(/^\s*import\s+(?:([\s\S]+?)\s+from\s+)?['"]([^'"]+)['"]\s*;?\s*$/);
	if (!m) return stmt; // not an import we recognise; leave as-is
	const clause = m[1];
	const spec = m[2];

	if (SIDE_EFFECT_SET.has(spec)) return '';
	if (!ALLOWED_SPECIFIERS.has(spec)) {
		throw new Error(
			`Generated app imported "${spec}", which is not available. ` +
				`Only Svelte built-in modules can be used.`
		);
	}
	const ref = `globalThis[${JSON.stringify(REGISTRY_KEY)}][${JSON.stringify(spec)}]`;
	if (!clause) return ''; // side-effect import of an allowed module

	const trimmed = clause.trim();

	// import * as ns from '...'  (Svelte uses "$" as the namespace identifier)
	const ns = trimmed.match(/^\*\s+as\s+([\w$]+)$/);
	if (ns) return `const ${ns[1]} = ${ref};`;

	// import Default, { a, b } / import Default / import { a, b }
	let defaultName = '';
	let named = '';
	const namedMatch = trimmed.match(/\{([\s\S]*)\}/);
	if (namedMatch) named = namedMatch[1];
	const beforeBrace = trimmed.split('{')[0].replace(/,\s*$/, '').trim();
	if (beforeBrace) defaultName = beforeBrace;

	const parts: string[] = [];
	if (defaultName) parts.push(`const ${defaultName} = ${ref}.default;`);
	if (named.trim()) parts.push(`const {${named}} = ${ref};`);
	return parts.join(' ');
}

/**
 * Rewrite every top-level import in compiled module code. Processes one statement at a
 * time (accumulating across lines for rare multi-line import clauses) so specifiers never
 * get mismatched. Throws if a disallowed specifier is encountered.
 */
export function rewriteImports(code: string): string {
	const lines = code.split('\n');
	const out: string[] = [];
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		if (!/^\s*import\b/.test(line)) {
			out.push(line);
			continue;
		}
		let stmt = line;
		while (!isCompleteImport(stmt) && i + 1 < lines.length) {
			i++;
			stmt += '\n' + lines[i];
		}
		out.push(transformImport(stmt));
	}
	return out.join('\n');
}
