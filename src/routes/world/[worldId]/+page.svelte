<script lang="ts">
	import { enhance } from '$app/forms';
	import { canManageMaps, canManageMembers } from '$lib/roles';

	let { data, form } = $props();

	const manager = $derived(canManageMaps(data.role));
	// which map row is currently showing its rename input
	let renaming = $state<string | null>(null);

	let createDialog = $state<HTMLDialogElement>();
	let createError = $state('');
	function openCreate() {
		createError = '';
		createDialog?.showModal();
	}
</script>

<svelte:head><title>{data.world.name} — Hexplorer</title></svelte:head>

<div class="page">
	<header class="hub-head">
		<div>
			<p class="muted"><a href="/">← Worlds</a></p>
			<h1>{data.world.name}</h1>
		</div>
		<div class="head-right">
			<span class="role-badge">{data.role}</span>
			{#if canManageMembers(data.role)}
				<a class="btn secondary small" href={`/world/${data.world.id}/members`}>Members</a>
			{/if}
		</div>
	</header>

	{#if form?.error}
		<p class="error">{form.error}</p>
	{/if}

	<h2>Maps</h2>
	<ul class="map-list">
		{#each data.maps as map (map.id)}
			<li class="card">
				{#if renaming === map.id}
					<form
						class="rename-form"
						method="POST"
						action="?/rename"
						use:enhance={() => {
							return ({ update }) => {
								renaming = null;
								return update({ reset: false });
							};
						}}
					>
						<input type="hidden" name="mapId" value={map.id} />
						<input name="name" value={map.name} required maxlength="80" />
						<button class="small">Save</button>
						<button type="button" class="secondary small" onclick={() => (renaming = null)}>
							Cancel
						</button>
					</form>
				{:else}
					<a class="map-name" href={`/map/${map.id}`}>{map.name}</a>
					<span class="size muted">{map.width}×{map.height}</span>
					{#if map.isStart}
						<span class="badge start">starting map</span>
					{/if}
					<div class="spacer"></div>
					<a class="btn small" href={`/map/${map.id}`}>Open</a>
					{#if manager}
						<button class="secondary small" onclick={() => (renaming = map.id)}>Rename</button>
						{#if !map.isStart}
							<form method="POST" action="?/setStart" use:enhance>
								<input type="hidden" name="mapId" value={map.id} />
								<button class="secondary small">Set as start</button>
							</form>
						{/if}
					{/if}
				{/if}
			</li>
		{/each}
	</ul>

	{#if manager}
		<button class="secondary new-map-btn" onclick={openCreate}>+ New map</button>

		<dialog bind:this={createDialog} class="map-dialog">
			<form
				method="POST"
				action="?/create"
				use:enhance={() => {
					return async ({ result, update }) => {
						if (result.type === 'success') {
							createDialog?.close();
							await update({ reset: true });
						} else if (result.type === 'failure') {
							createError = (result.data as { error?: string })?.error ?? 'Could not create the map.';
						}
					};
				}}
			>
				<h2>New map</h2>
				{#if createError}
					<p class="error">{createError}</p>
				{/if}
				<label>
					Name
					<input name="name" required maxlength="80" placeholder="The Sunless Citadel" />
				</label>
				<div class="size-row">
					<label>Width <input type="number" name="width" value="30" min="1" max="500" /></label>
					<label>Height <input type="number" name="height" value="30" min="1" max="500" /></label>
				</div>
				<div class="dialog-actions">
					<button type="button" class="secondary" onclick={() => createDialog?.close()}>Cancel</button>
					<button>Create map</button>
				</div>
			</form>
		</dialog>
	{/if}
</div>

<style>
	.hub-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 16px;
	}

	.hub-head h1 {
		margin: 4px 0 0;
	}

	.hub-head p {
		margin: 0;
	}

	.head-right {
		display: flex;
		align-items: center;
		gap: 10px;
		padding-top: 4px;
	}

	.role-badge {
		font-size: 13px;
		color: var(--muted);
		border: 1px solid var(--border);
		border-radius: 99px;
		padding: 1px 10px;
	}

	.map-list {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.map-list li {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px 16px;
		flex-wrap: wrap;
	}

	.map-name {
		font-weight: 600;
		font-size: 18px;
		text-decoration: none;
	}

	.size {
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}

	.badge.start {
		font-size: 12px;
		color: var(--accent);
		border: 1px solid var(--accent);
		border-radius: 99px;
		padding: 1px 10px;
	}

	.spacer {
		flex: 1;
	}

	.rename-form {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
	}

	.rename-form input[name='name'] {
		flex: 1;
		max-width: 320px;
	}

	.small {
		padding: 4px 12px;
		font-size: 14px;
	}

	.new-map-btn {
		margin-top: 16px;
	}

	.map-dialog {
		background: var(--panel);
		color: var(--text);
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 20px;
		width: min(380px, 92vw);
	}

	.map-dialog::backdrop {
		background: rgba(0, 0, 0, 0.5);
	}

	.map-dialog h2 {
		margin: 0 0 12px;
	}

	.dialog-actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 8px;
	}

	.size-row {
		display: flex;
		gap: 8px;
	}
</style>
