<script lang="ts">
	import type { AppMeta } from '$lib/types';

	interface Props {
		open: boolean;
		apps: AppMeta[];
		currentId: string;
		onClose: () => void;
	}
	let { open, apps, currentId, onClose }: Props = $props();
</script>

{#if open}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="backdrop" onclick={onClose}></div>
	<aside class="drawer">
		<div class="head">
			<span>Your apps</span>
			<button class="close" aria-label="Close" onclick={onClose}>✕</button>
		</div>
		<a class="new" href="/new">+ New app</a>
		<nav>
			{#each apps as app (app.id)}
				<a class="item" class:active={app.id === currentId} href="/apps/{app.id}">
					<span class="name">{app.name}</span>
					<span class="desc">{app.shortDescription}</span>
				</a>
			{/each}
		</nav>
	</aside>
{/if}

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		background: rgba(2, 6, 23, 0.4);
		z-index: 40;
	}
	.drawer {
		position: fixed;
		top: 0;
		left: 0;
		bottom: 0;
		width: 20rem;
		max-width: 85vw;
		background: #fff;
		z-index: 50;
		display: flex;
		flex-direction: column;
		box-shadow: 2px 0 16px rgba(2, 6, 23, 0.15);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 1rem;
		font-weight: 600;
		border-bottom: 1px solid #e2e8f0;
	}
	.close {
		background: transparent;
		border: none;
		font-size: 1rem;
		cursor: pointer;
		color: #64748b;
	}
	.new {
		margin: 0.75rem 1rem;
		text-align: center;
		background: #2563eb;
		color: #fff;
		text-decoration: none;
		padding: 0.5rem;
		border-radius: 0.5rem;
		font-weight: 600;
	}
	.new:hover {
		background: #1d4ed8;
	}
	nav {
		overflow-y: auto;
		padding: 0 0.5rem 1rem;
	}
	.item {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		padding: 0.6rem 0.65rem;
		border-radius: 0.5rem;
		text-decoration: none;
		color: inherit;
	}
	.item:hover {
		background: #f1f5f9;
	}
	.item.active {
		background: #eff6ff;
		box-shadow: inset 0 0 0 1px #bfdbfe;
	}
	.item .name {
		font-weight: 600;
		font-size: 0.92rem;
	}
	.item .desc {
		font-size: 0.78rem;
		color: #64748b;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
