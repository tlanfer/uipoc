<script lang="ts">
	import { goto } from '$app/navigation';

	let description = $state('');
	let submitting = $state(false);
	let errorMessage = $state('');

	const examples = [
		'A reporting portal for our sales team to see invoices by customer for each month of the previous year.',
		'A vacation planning tool for HR to see when each employee is out of office, based on vacation requests.',
		'A form to enter a tender and file it into the correct customer.'
	];

	async function submit() {
		const desc = description.trim();
		if (!desc || submitting) return;
		submitting = true;
		errorMessage = '';
		try {
			const res = await fetch('/api/apps', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ description: desc })
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.message || `Generation failed (${res.status}).`);
			}
			const { id } = await res.json();
			await goto(`/apps/${id}`);
		} catch (e) {
			errorMessage = e instanceof Error ? e.message : String(e);
			submitting = false;
		}
	}
</script>

<div class="page">
	<a class="back" href="/">← All apps</a>
	<h1>Create a new app</h1>
	<p class="lede">Describe the app you need in plain language. We'll generate a working,
		interactive app for you.</p>

	<textarea
		bind:value={description}
		rows="5"
		placeholder="e.g. A dashboard for the support team to track open tickets by priority and assignee…"
		disabled={submitting}
	></textarea>

	<div class="examples">
		<span>Try:</span>
		{#each examples as ex}
			<button type="button" class="chip" onclick={() => (description = ex)} disabled={submitting}
				>{ex}</button
			>
		{/each}
	</div>

	{#if errorMessage}
		<p class="error">{errorMessage}</p>
	{/if}

	<button class="submit" onclick={submit} disabled={submitting || !description.trim()}>
		{#if submitting}
			<span class="spinner"></span> Generating your app…
		{:else}
			Generate app
		{/if}
	</button>

	{#if submitting}
		<p class="hint">This usually takes a few seconds while the AI designs and builds your app.</p>
	{/if}
</div>

<style>
	.page {
		max-width: 44rem;
		margin: 0 auto;
		padding: 3rem 1.5rem;
	}
	.back {
		color: #64748b;
		text-decoration: none;
		font-size: 0.9rem;
	}
	.back:hover {
		color: #334155;
	}
	h1 {
		margin: 1rem 0 0.25rem;
	}
	.lede {
		margin: 0 0 1.5rem;
		color: #64748b;
	}
	textarea {
		width: 100%;
		padding: 1rem;
		border: 1px solid #cbd5e1;
		border-radius: 0.75rem;
		font: inherit;
		resize: vertical;
		background: #fff;
	}
	textarea:focus {
		outline: 2px solid #93c5fd;
		border-color: #93c5fd;
	}
	.examples {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		margin: 1rem 0;
	}
	.examples span {
		color: #94a3b8;
		font-size: 0.85rem;
	}
	.chip {
		text-align: left;
		max-width: 100%;
		background: #f1f5f9;
		border: 1px solid #e2e8f0;
		color: #334155;
		border-radius: 999px;
		padding: 0.35rem 0.75rem;
		font-size: 0.8rem;
		cursor: pointer;
	}
	.chip:hover:not(:disabled) {
		background: #e2e8f0;
	}
	.submit {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
		margin-top: 0.5rem;
		background: #2563eb;
		color: #fff;
		border: none;
		padding: 0.75rem 1.4rem;
		border-radius: 0.6rem;
		font-weight: 600;
		font-size: 1rem;
		cursor: pointer;
	}
	.submit:hover:not(:disabled) {
		background: #1d4ed8;
	}
	.submit:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.spinner {
		width: 1rem;
		height: 1rem;
		border: 2px solid rgba(255, 255, 255, 0.5);
		border-top-color: #fff;
		border-radius: 50%;
		animation: spin 0.7s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	.hint {
		color: #94a3b8;
		font-size: 0.85rem;
	}
	.error {
		color: #b91c1c;
		background: #fef2f2;
		border: 1px solid #fecaca;
		padding: 0.75rem 1rem;
		border-radius: 0.5rem;
	}
</style>
