<script lang="ts">
	import type { AppVersion } from '$lib/types';

	interface Props {
		open: boolean;
		versions: AppVersion[];
		currentVersion: number;
		releasedVersion: number | undefined;
		viewingVersion: number;
		busy: boolean;
		onClose: () => void;
		onPreview: (n: number) => void;
		onRestore: (n: number) => void;
	}
	let {
		open,
		versions,
		currentVersion,
		releasedVersion,
		viewingVersion,
		busy,
		onClose,
		onPreview,
		onRestore
	}: Props = $props();

	// Show all versions and prompts, or only released + current.
	let showAll = $state(false);

	// Newest first; filtered to released + current unless showAll is set.
	let ordered = $derived(
		[...versions]
			.sort((a, b) => b.n - a.n)
			.filter((v) => showAll || v.released || v.n === currentVersion)
	);
</script>

{#if open}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="backdrop" onclick={() => !busy && onClose()}></div>
	<aside class="panel">
		<div class="head">
			<span>Version history</span>
			<button class="close" aria-label="Close" onclick={onClose} disabled={busy}>✕</button>
		</div>
		<p class="lede">Preview any version, then restore it to make it the current one.</p>
		<label class="toggle">
			<input type="checkbox" bind:checked={showAll} />
			Show all versions &amp; prompts
		</label>
		<ul>
			{#each ordered as v (v.n)}
				<li class:viewing={v.n === viewingVersion}>
					<button class="row" onclick={() => onPreview(v.n)} disabled={busy}>
						<span class="vnum">v{v.n}</span>
						<span class="info">
							{#if showAll}<span class="prompt">{v.prompt}</span>{/if}
							<span class="date">{new Date(v.createdAt).toLocaleString()}</span>
						</span>
						{#if v.n === currentVersion}<span class="badge current">current</span>{/if}
						{#if v.n === releasedVersion}<span class="badge released">released</span>{/if}
						{#if v.n === viewingVersion && v.n !== currentVersion}<span class="badge viewing-badge">previewing</span>{/if}
					</button>
					{#if v.changelog}
						<div class="changelog">
							{#each v.changelog.split('\n').filter(l => l.trim()) as line}
								<p>{line}</p>
							{/each}
						</div>
					{/if}
					{#if v.n === viewingVersion && v.n !== currentVersion}
						<button class="restore" onclick={() => onRestore(v.n)} disabled={busy}>
							{busy ? 'Restoring…' : `Restore v${v.n}`}
						</button>
					{/if}
				</li>
			{/each}
		</ul>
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
		width: 24rem;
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
		font-size: 0.85rem;
		margin: 0.6rem 0 0.5rem;
	}
	.toggle {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.8rem;
		color: #64748b;
		margin-bottom: 0.85rem;
		cursor: pointer;
		user-select: none;
	}
	.toggle input {
		cursor: pointer;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		overflow-y: auto;
	}
	li {
		border-radius: 0.6rem;
		margin-bottom: 0.4rem;
	}
	li.viewing {
		background: #eff6ff;
		box-shadow: inset 0 0 0 1px #bfdbfe;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.65rem;
		width: 100%;
		text-align: left;
		background: transparent;
		border: none;
		padding: 0.6rem 0.65rem;
		cursor: pointer;
		border-radius: 0.6rem;
	}
	.row:hover:not(:disabled) {
		background: #f1f5f9;
	}
	.vnum {
		font-weight: 700;
		color: #2563eb;
		flex-shrink: 0;
	}
	.info {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
	}
	.prompt {
		font-size: 0.85rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.date {
		font-size: 0.72rem;
		color: #94a3b8;
	}
	.badge {
		font-size: 0.65rem;
		padding: 0.1rem 0.4rem;
		border-radius: 999px;
		flex-shrink: 0;
	}
	.current {
		background: #dcfce7;
		color: #166534;
	}
	.released {
		background: #bbf7d0;
		color: #14532d;
	}
	.viewing-badge {
		background: #dbeafe;
		color: #1e40af;
	}
	.changelog {
		margin: 0 0.65rem 0.5rem;
		padding: 0.5rem 0.65rem;
		background: #f8fafc;
		border-left: 2px solid #bbf7d0;
		border-radius: 0 0.4rem 0.4rem 0;
	}
	.changelog p {
		margin: 0.15rem 0;
		font-size: 0.78rem;
		color: #475569;
		line-height: 1.4;
	}
	.restore {
		margin: 0 0.65rem 0.6rem;
		background: #2563eb;
		color: #fff;
		border: none;
		padding: 0.45rem 0.9rem;
		border-radius: 0.5rem;
		font-weight: 600;
		font-size: 0.82rem;
		cursor: pointer;
	}
	.restore:hover:not(:disabled) {
		background: #1d4ed8;
	}
	.restore:disabled {
		opacity: 0.6;
		cursor: default;
	}
</style>
