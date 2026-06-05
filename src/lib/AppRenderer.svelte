<script lang="ts">
	import { renderApp, type MountedApp } from '$lib/render/runtime';

	let {
		compiled,
		appId,
		version
	}: { compiled: string; appId: string; version: number } = $props();

	let host = $state<HTMLElement | null>(null);
	let status = $state<'idle' | 'loading' | 'error'>('idle');
	let errorMessage = $state('');
	let mounted: MountedApp | null = null;

	async function render(code: string, target: HTMLElement, ctx: { appId: string; version: number }) {
		// Tear down any previously mounted app first.
		if (mounted) {
			mounted.destroy();
			mounted = null;
		}
		target.innerHTML = '';
		status = 'loading';
		errorMessage = '';
		try {
			mounted = await renderApp(code, target, ctx);
			status = 'idle';
		} catch (err) {
			status = 'error';
			errorMessage = err instanceof Error ? err.message : String(err);
			console.error('Failed to render generated app:', err);
		}
	}

	// Re-render whenever the compiled module, host element, or version context changes.
	$effect(() => {
		const code = compiled;
		const target = host;
		const ctx = { appId, version };
		if (!target) return;
		render(code, target, ctx);
		return () => {
			if (mounted) {
				mounted.destroy();
				mounted = null;
			}
		};
	});
</script>

<div class="app-frame">
	{#if status === 'loading'}
		<div class="overlay">
			<div class="spinner"></div>
			<span>Loading app…</span>
		</div>
	{/if}

	{#if status === 'error'}
		<div class="error">
			<h2>This version couldn't be rendered</h2>
			<p>The generated code failed to compile or run. You can edit the app or restore an
				earlier version.</p>
			<pre>{errorMessage}</pre>
		</div>
	{/if}

	<!-- Generated component mounts here. Hidden while erroring to avoid partial UI. -->
	<div class="mount" bind:this={host} class:hidden={status === 'error'}></div>
</div>

<style>
	.app-frame {
		position: relative;
		min-height: 100%;
		height: 100%;
	}
	.mount {
		height: 100%;
	}
	.mount.hidden {
		display: none;
	}
	.overlay {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		background: rgba(255, 255, 255, 0.8);
		color: #475569;
		z-index: 10;
	}
	.spinner {
		width: 2rem;
		height: 2rem;
		border: 3px solid #cbd5e1;
		border-top-color: #2563eb;
		border-radius: 50%;
		animation: spin 0.8s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	.error {
		margin: 2rem auto;
		max-width: 42rem;
		padding: 1.5rem;
		border: 1px solid #fecaca;
		background: #fef2f2;
		border-radius: 0.75rem;
		color: #991b1b;
	}
	.error h2 {
		margin: 0 0 0.5rem;
		font-size: 1.1rem;
	}
	.error p {
		margin: 0 0 1rem;
		color: #7f1d1d;
	}
	.error pre {
		margin: 0;
		padding: 0.75rem;
		background: #1e1e1e;
		color: #f87171;
		border-radius: 0.5rem;
		overflow: auto;
		white-space: pre-wrap;
		font-size: 0.8rem;
	}
</style>
