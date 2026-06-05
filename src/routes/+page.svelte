<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	async function deleteApp(id: string, name: string) {
		if (!confirm(`Delete "${name}"? This cannot be undone.`)) return;
		await fetch(`/api/apps/${id}`, { method: 'DELETE' });
		await invalidateAll();
	}
</script>

<div class="page">
	<header class="hero">
		<div>
			<h1>Your apps</h1>
			<p>Describe what you need and we'll build a working app from your data.</p>
		</div>
		<a class="new-btn" href="/new">+ New app</a>
	</header>

	{#if data.apps.length === 0}
		<div class="empty">
			<h2>No apps yet</h2>
			<p>Create your first app — for example a reporting portal, a planning tool, or a
				data-entry form.</p>
			<a class="new-btn" href="/new">+ Create your first app</a>
		</div>
	{:else}
		<div class="grid">
			{#each data.apps as app (app.id)}
				<div class="card-wrap">
					<a class="card" href="/apps/{app.id}">
						<h3>{app.name}</h3>
						<p>{app.shortDescription}</p>
						<span class="meta">v{app.currentVersion} · updated {new Date(
								app.updatedAt
							).toLocaleDateString()}</span>
					</a>
					<button class="delete-btn" onclick={() => deleteApp(app.id, app.name)} title="Delete app">×</button>
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	.page {
		max-width: 64rem;
		margin: 0 auto;
		padding: 3rem 1.5rem;
	}
	.hero {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 1rem;
		margin-bottom: 2rem;
	}
	.hero h1 {
		margin: 0 0 0.25rem;
		font-size: 1.75rem;
	}
	.hero p {
		margin: 0;
		color: #64748b;
	}
	.new-btn {
		flex-shrink: 0;
		display: inline-block;
		background: #2563eb;
		color: #fff;
		text-decoration: none;
		padding: 0.6rem 1.1rem;
		border-radius: 0.6rem;
		font-weight: 600;
		box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
	}
	.new-btn:hover {
		background: #1d4ed8;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
		gap: 1rem;
	}
	.card-wrap {
		position: relative;
	}
	.card-wrap:hover .delete-btn {
		opacity: 1;
	}
	.delete-btn {
		position: absolute;
		top: 0.5rem;
		right: 0.5rem;
		opacity: 0;
		transition: opacity 0.15s;
		background: #fee2e2;
		color: #dc2626;
		border: none;
		border-radius: 0.4rem;
		width: 1.6rem;
		height: 1.6rem;
		font-size: 1.1rem;
		line-height: 1;
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.delete-btn:hover {
		background: #fecaca;
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		padding: 1.25rem;
		background: #fff;
		border: 1px solid #e2e8f0;
		border-radius: 0.75rem;
		text-decoration: none;
		color: inherit;
		transition:
			border-color 0.15s,
			box-shadow 0.15s,
			transform 0.15s;
	}
	.card:hover {
		border-color: #93c5fd;
		box-shadow: 0 4px 12px rgba(2, 6, 23, 0.08);
		transform: translateY(-2px);
	}
	.card h3 {
		margin: 0;
		font-size: 1.1rem;
	}
	.card p {
		margin: 0;
		color: #475569;
		font-size: 0.9rem;
		flex: 1;
	}
	.card .meta {
		color: #94a3b8;
		font-size: 0.78rem;
	}
	.empty {
		text-align: center;
		padding: 4rem 1rem;
		background: #fff;
		border: 1px dashed #cbd5e1;
		border-radius: 1rem;
	}
	.empty h2 {
		margin: 0 0 0.5rem;
	}
	.empty p {
		margin: 0 0 1.5rem;
		color: #64748b;
	}
</style>
