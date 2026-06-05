<script lang="ts">
	interface Props {
		open: boolean;
		busy: boolean;
		errorMessage: string;
		onClose: () => void;
		onSubmit: (changeRequest: string) => void;
	}
	let { open, busy, errorMessage, onClose, onSubmit }: Props = $props();

	let changeRequest = $state('');

	function submit() {
		const text = changeRequest.trim();
		if (!text || busy) return;
		onSubmit(text);
	}

	// Clear the textarea whenever the panel is freshly opened.
	$effect(() => {
		if (open) changeRequest = '';
	});
</script>

{#if open}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="backdrop" onclick={() => !busy && onClose()}></div>
	<aside class="panel">
		<div class="head">
			<span>Change this app</span>
			<button class="close" aria-label="Close" onclick={onClose} disabled={busy}>✕</button>
		</div>
		<p class="lede">Describe what you'd like to change. This creates a new version — you can
			always go back.</p>
		<textarea
			bind:value={changeRequest}
			rows="6"
			placeholder="e.g. Add a filter by region, and show totals at the bottom of each column."
			disabled={busy}
		></textarea>
		{#if errorMessage}
			<p class="error">{errorMessage}</p>
		{/if}
		<div class="actions">
			<button class="cancel" onclick={onClose} disabled={busy}>Cancel</button>
			<button class="apply" onclick={submit} disabled={busy || !changeRequest.trim()}>
				{#if busy}
					<span class="spinner"></span> Applying…
				{:else}
					Apply change
				{/if}
			</button>
		</div>
	</aside>
{/if}

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		background: rgba(2, 6, 23, 0.4);
		z-index: 40;
	}
	.panel {
		position: fixed;
		top: 0;
		right: 0;
		bottom: 0;
		width: 26rem;
		max-width: 90vw;
		background: #fff;
		z-index: 50;
		display: flex;
		flex-direction: column;
		padding: 1.25rem;
		box-shadow: -2px 0 16px rgba(2, 6, 23, 0.15);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-weight: 600;
		font-size: 1.05rem;
	}
	.close {
		background: transparent;
		border: none;
		font-size: 1rem;
		cursor: pointer;
		color: #64748b;
	}
	.lede {
		color: #64748b;
		font-size: 0.88rem;
		margin: 0.75rem 0 1rem;
	}
	textarea {
		width: 100%;
		padding: 0.85rem;
		border: 1px solid #cbd5e1;
		border-radius: 0.6rem;
		font: inherit;
		resize: vertical;
	}
	textarea:focus {
		outline: 2px solid #93c5fd;
		border-color: #93c5fd;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.6rem;
		margin-top: 1rem;
	}
	.cancel {
		background: #f1f5f9;
		border: 1px solid #e2e8f0;
		padding: 0.55rem 1rem;
		border-radius: 0.5rem;
		cursor: pointer;
	}
	.apply {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		background: #2563eb;
		color: #fff;
		border: none;
		padding: 0.55rem 1.1rem;
		border-radius: 0.5rem;
		font-weight: 600;
		cursor: pointer;
	}
	.apply:disabled,
	.cancel:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.apply:hover:not(:disabled) {
		background: #1d4ed8;
	}
	.error {
		color: #b91c1c;
		background: #fef2f2;
		border: 1px solid #fecaca;
		padding: 0.6rem 0.8rem;
		border-radius: 0.5rem;
		font-size: 0.85rem;
		margin-top: 0.75rem;
	}
	.spinner {
		width: 0.9rem;
		height: 0.9rem;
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
</style>
