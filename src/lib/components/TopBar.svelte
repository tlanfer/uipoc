<script lang="ts">
	interface Props {
		appName: string;
		versionLabel: string;
		hasUnreleasedChanges: boolean;
		releaseBusy: boolean;
		onBurger: () => void;
		onEdit: () => void;
		onHistory: () => void;
		onRelease: () => void;
	}
	let { appName, versionLabel, hasUnreleasedChanges, releaseBusy, onBurger, onEdit, onHistory, onRelease }: Props = $props();
</script>

<header class="topbar">
	<button class="icon-btn" aria-label="Switch apps" onclick={onBurger}>
		<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
			<line x1="3" y1="6" x2="21" y2="6" />
			<line x1="3" y1="12" x2="21" y2="12" />
			<line x1="3" y1="18" x2="21" y2="18" />
		</svg>
	</button>

	<div class="title">
		<span class="name">{appName}</span>
		<button class="version" onclick={onHistory} title="Version history">{versionLabel}</button>
	</div>

	<div class="actions">
		<button class="ghost" onclick={onHistory}>History</button>
		{#if hasUnreleasedChanges}
			<button class="release" onclick={onRelease} disabled={releaseBusy}>
				{releaseBusy ? 'Releasing…' : 'Release'}
			</button>
		{/if}
		<button class="edit" onclick={onEdit}>Edit app</button>
	</div>
</header>

<style>
	.topbar {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		height: 3.25rem;
		padding: 0 0.75rem;
		background: #0f172a;
		color: #f8fafc;
		flex-shrink: 0;
	}
	.icon-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 2.25rem;
		height: 2.25rem;
		border: none;
		background: transparent;
		color: inherit;
		border-radius: 0.5rem;
		cursor: pointer;
	}
	.icon-btn:hover {
		background: rgba(255, 255, 255, 0.12);
	}
	.title {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		flex: 1;
		min-width: 0;
	}
	.name {
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.version {
		background: rgba(255, 255, 255, 0.12);
		border: none;
		color: #cbd5e1;
		font-size: 0.72rem;
		padding: 0.1rem 0.45rem;
		border-radius: 999px;
		cursor: pointer;
		flex-shrink: 0;
	}
	.version:hover {
		background: rgba(255, 255, 255, 0.22);
	}
	.actions {
		display: flex;
		gap: 0.5rem;
		flex-shrink: 0;
	}
	.ghost {
		background: transparent;
		border: 1px solid rgba(255, 255, 255, 0.25);
		color: #e2e8f0;
		padding: 0.4rem 0.8rem;
		border-radius: 0.5rem;
		cursor: pointer;
		font-size: 0.85rem;
	}
	.ghost:hover {
		background: rgba(255, 255, 255, 0.1);
	}
	.release {
		background: #16a34a;
		border: none;
		color: #fff;
		padding: 0.4rem 0.9rem;
		border-radius: 0.5rem;
		cursor: pointer;
		font-weight: 600;
		font-size: 0.85rem;
	}
	.release:hover:not(:disabled) {
		background: #15803d;
	}
	.release:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.edit {
		background: #2563eb;
		border: none;
		color: #fff;
		padding: 0.4rem 0.9rem;
		border-radius: 0.5rem;
		cursor: pointer;
		font-weight: 600;
		font-size: 0.85rem;
	}
	.edit:hover {
		background: #1d4ed8;
	}
</style>
