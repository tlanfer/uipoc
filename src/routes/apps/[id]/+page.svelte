<script lang="ts">
	import AppRenderer from '$lib/AppRenderer.svelte';
	import TopBar from '$lib/components/TopBar.svelte';
	import AppSwitcher from '$lib/components/AppSwitcher.svelte';
	import EditPanel from '$lib/components/EditPanel.svelte';
	import VersionHistory from '$lib/components/VersionHistory.svelte';
	import { pushState } from '$app/navigation';
	import type { PageData } from './$types';
	import type { AppWithSource } from '$lib/types';

	let { data }: { data: PageData } = $props();

	let meta = $state<AppWithSource>(data.app);
	let apps = $state(data.apps);
	let compiled = $state(data.app.compiled);
	let viewingVersion = $state(data.app.version);
	let loadedId = $state(data.app.id);

	// Panels
	let switcherOpen = $state(false);
	let editOpen = $state(false);
	let historyOpen = $state(false);

	let editBusy = $state(false);
	let editError = $state('');
	let historyBusy = $state(false);
	let releaseBusy = $state(false);
	let releaseError = $state('');

	// Re-sync local state when navigating to a different app (component is reused).
	$effect(() => {
		if (data.app.id !== loadedId) {
			loadedId = data.app.id;
			meta = data.app;
			apps = data.apps;
			compiled = data.app.compiled;
			viewingVersion = data.app.version;
			switcherOpen = editOpen = historyOpen = false;
			editError = '';
			releaseError = '';
		}
	});

	// True when the user is on the released version but a newer current version exists.
	let isViewingReleased = $derived(
		meta.releasedVersion !== undefined &&
			viewingVersion === meta.releasedVersion &&
			viewingVersion !== meta.currentVersion
	);
	// True when the user is previewing any version that is neither current nor the released default.
	let isPreviewing = $derived(viewingVersion !== meta.currentVersion && !isViewingReleased);
	let hasUnreleasedChanges = $derived(meta.currentVersion !== (meta.releasedVersion ?? 0));

	let versionLabel = $derived(
		isPreviewing
			? `v${viewingVersion} (preview)`
			: isViewingReleased
				? `v${viewingVersion} (released)`
				: `v${meta.currentVersion}`
	);

	async function reloadCurrent() {
		const res = await fetch(`/api/apps/${meta.id}`);
		if (!res.ok) throw new Error('Failed to reload app.');
		const app: AppWithSource = await res.json();
		meta = app;
		compiled = app.compiled;
		viewingVersion = app.version;
		// Keep the switcher list in sync (name/description/version may have changed).
		apps = apps.map((a) =>
			a.id === app.id
				? {
						...a,
						name: app.name,
						shortDescription: app.shortDescription,
						currentVersion: app.currentVersion,
						updatedAt: app.updatedAt
					}
				: a
		);
	}

	async function applyEdit(changeRequest: string) {
		editBusy = true;
		editError = '';
		try {
			const res = await fetch(`/api/apps/${meta.id}/versions`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ changeRequest })
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.message || `Update failed (${res.status}).`);
			}
			await reloadCurrent();
			editOpen = false;
			setVersionParam(meta.currentVersion);
		} catch (e) {
			editError = e instanceof Error ? e.message : String(e);
		} finally {
			editBusy = false;
		}
	}

	function setVersionParam(n: number | null) {
		const url = new URL(location.href);
		if (n === null) {
			url.searchParams.delete('v');
		} else {
			url.searchParams.set('v', String(n));
		}
		pushState(url.toString(), {});
	}

	async function preview(n: number) {
		if (n === viewingVersion) return;
		const res = await fetch(`/api/apps/${meta.id}/versions/${n}`);
		if (!res.ok) return;
		const data = await res.json();
		compiled = data.compiled;
		viewingVersion = data.version;
		setVersionParam(n === meta.currentVersion ? null : n);
	}

	async function restore(n: number) {
		historyBusy = true;
		try {
			const res = await fetch(`/api/apps/${meta.id}/restore`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ n })
			});
			if (!res.ok) return;
			await reloadCurrent();
			historyOpen = false;
			setVersionParam(meta.currentVersion);
		} finally {
			historyBusy = false;
		}
	}

	// Fetch and display the current (latest) version. Uses the API rather than meta.compiled
	// because the server load returns the released version's compiled code, not necessarily current.
	async function backToCurrent() {
		await preview(meta.currentVersion);
	}

	async function release() {
		releaseBusy = true;
		releaseError = '';
		try {
			const res = await fetch(`/api/apps/${meta.id}/release`, { method: 'POST' });
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.message || `Release failed (${res.status}).`);
			}
			await reloadCurrent();
		} catch (e) {
			releaseError = e instanceof Error ? e.message : String(e);
		} finally {
			releaseBusy = false;
		}
	}
</script>

<svelte:head>
	<title>{meta.name}</title>
</svelte:head>

<div class="shell">
	<TopBar
		appName={meta.name}
		{versionLabel}
		{hasUnreleasedChanges}
		releaseBusy={releaseBusy}
		onBurger={() => (switcherOpen = true)}
		onEdit={() => (editOpen = true)}
		onHistory={() => (historyOpen = true)}
		onRelease={release}
	/>

	{#if releaseError}
		<div class="error-banner">
			<span>Release failed: {releaseError}</span>
			<button class="link" onclick={() => (releaseError = '')}>Dismiss</button>
		</div>
	{/if}

	{#if isViewingReleased}
		<div class="released-banner">
			<span>Showing released version <strong>v{viewingVersion}</strong>. {meta.currentVersion - viewingVersion} unreleased edit{meta.currentVersion - viewingVersion === 1 ? '' : 's'} since this release.</span>
			<button class="link" onclick={backToCurrent}>View latest (v{meta.currentVersion})</button>
		</div>
	{:else if isPreviewing}
		<div class="preview-banner">
			<span>Previewing <strong>v{viewingVersion}</strong> (read-only). Current is v{meta.currentVersion}.</span>
			<span class="banner-actions">
				<button onclick={() => restore(viewingVersion)} disabled={historyBusy}>Restore this version</button>
				<button class="link" onclick={backToCurrent}>Back to current</button>
			</span>
		</div>
	{/if}

	<main class="content">
		{#key meta.id}
			<AppRenderer {compiled} appId={meta.id} version={viewingVersion} />
		{/key}
	</main>
</div>

<AppSwitcher open={switcherOpen} {apps} currentId={meta.id} onClose={() => (switcherOpen = false)} />

<EditPanel
	open={editOpen}
	busy={editBusy}
	errorMessage={editError}
	onClose={() => (editOpen = false)}
	onSubmit={applyEdit}
/>

<VersionHistory
	open={historyOpen}
	versions={meta.versions}
	currentVersion={meta.currentVersion}
	releasedVersion={meta.releasedVersion}
	{viewingVersion}
	busy={historyBusy}
	onClose={() => (historyOpen = false)}
	onPreview={preview}
	onRestore={restore}
/>

<style>
	.shell {
		display: flex;
		flex-direction: column;
		height: 100vh;
		background: #fff;
	}
	.content {
		flex: 1;
		min-height: 0;
		overflow: auto;
	}
	.released-banner,
	.preview-banner,
	.error-banner {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		flex-wrap: wrap;
		padding: 0.5rem 1rem;
		font-size: 0.85rem;
	}
	.released-banner {
		background: #eff6ff;
		color: #1e40af;
		border-bottom: 1px solid #bfdbfe;
	}
	.preview-banner {
		background: #fef9c3;
		color: #854d0e;
		border-bottom: 1px solid #fde68a;
	}
	.error-banner {
		background: #fef2f2;
		color: #991b1b;
		border-bottom: 1px solid #fecaca;
	}
	.banner-actions {
		display: flex;
		gap: 0.75rem;
		align-items: center;
	}
	.preview-banner button,
	.released-banner button,
	.error-banner button {
		background: currentColor;
		color: #fff;
		border: none;
		padding: 0.3rem 0.7rem;
		border-radius: 0.4rem;
		cursor: pointer;
		font-size: 0.8rem;
	}
	.preview-banner button {
		background: #854d0e;
	}
	.released-banner button {
		background: #1e40af;
	}
	.error-banner button {
		background: #991b1b;
	}
	.preview-banner button.link,
	.released-banner button.link,
	.error-banner button.link {
		background: transparent;
		color: inherit;
		text-decoration: underline;
		padding: 0.3rem 0;
	}
	.preview-banner button:disabled {
		opacity: 0.6;
		cursor: default;
	}
</style>
