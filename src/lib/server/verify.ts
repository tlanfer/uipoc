/**
 * Mount-verification of a compiled generated app, run in an isolated Node subprocess.
 *
 * Spawns scripts/verify-mount.mjs against the compiled module (written to a temp file),
 * with a timeout so a pathological app can't hang or crash the main server. Returns whether
 * the app mounts and renders without throwing — catching runtime/logic errors that compile
 * cleanly but fail at execution.
 */
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type VerifyResult = { ok: true } | { ok: false; error: string };

const SCRIPT = join(process.cwd(), 'scripts', 'verify-mount.mjs');
const TIMEOUT_MS = 10_000;

/**
 * Verify a compiled module mounts in a headless DOM.
 * Pass `serverSource` (the generated server module ESM) to also verify server-function
 * loading — the verifier pre-imports it and registers it as the `app:server` provider.
 */
export async function verifyMount(
	compiledCode: string,
	serverSource?: string
): Promise<VerifyResult> {
	let dir: string | null = null;
	try {
		dir = await mkdtemp(join(tmpdir(), 'app-verify-'));
		const modulePath = join(dir, 'app.mjs');
		await writeFile(modulePath, compiledCode, 'utf-8');

		let serverPath: string | undefined;
		if (serverSource?.trim()) {
			serverPath = join(dir, 'server.mjs');
			await writeFile(serverPath, serverSource, 'utf-8');
		}

		const result = await runScript(modulePath, serverPath);
		return result;
	} catch (e) {
		return { ok: false, error: e instanceof Error ? e.message : String(e) };
	} finally {
		if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
	}
}

function runScript(modulePath: string, serverPath?: string): Promise<VerifyResult> {
	const args = serverPath ? [SCRIPT, modulePath, serverPath] : [SCRIPT, modulePath];
	return new Promise((resolve) => {
		const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });

		let stdout = '';
		let stderr = '';
		child.stdout.on('data', (d) => (stdout += d.toString()));
		child.stderr.on('data', (d) => (stderr += d.toString()));

		const timer = setTimeout(() => {
			child.kill('SIGKILL');
			resolve({ ok: false, error: 'It did not finish mounting in time (possible infinite loop).' });
		}, TIMEOUT_MS);

		child.on('error', (err) => {
			clearTimeout(timer);
			resolve({ ok: false, error: `Could not run the verifier: ${err.message}` });
		});

		child.on('close', () => {
			clearTimeout(timer);
			const line = stdout
				.split('\n')
				.reverse()
				.find((l) => l.startsWith('RESULT:'));
			if (!line) {
				resolve({
					ok: false,
					error: `Verifier produced no result.${stderr ? ' ' + stderr.trim().slice(0, 300) : ''}`
				});
				return;
			}
			try {
				resolve(JSON.parse(line.slice('RESULT:'.length)) as VerifyResult);
			} catch {
				resolve({ ok: false, error: 'Could not parse verifier result.' });
			}
		});
	});
}
