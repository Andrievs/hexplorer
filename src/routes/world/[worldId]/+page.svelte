<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { canDeleteMaps, canManageMaps, canManageMembers } from '$lib/roles';
	import { SCALE_UNITS, scaleLabel, type ScaleUnit } from '$lib/scale';

	let { data, form } = $props();

	const manager = $derived(canManageMaps(data.role));
	const canDelete = $derived(canDeleteMaps(data.role));
	// which map row is showing its rename input / actions menu
	let renaming = $state<string | null>(null);
	let openMenuId = $state<string | null>(null);

	let createDialog = $state<HTMLDialogElement>();
	let createError = $state('');
	function openCreate() {
		createError = '';
		createDialog?.showModal();
	}

	let deleteDialog = $state<HTMLDialogElement>();
	let deleteTarget = $state<{ id: string; name: string } | null>(null);
	let deleteError = $state('');
	function askDelete(map: { id: string; name: string }) {
		openMenuId = null;
		deleteError = '';
		deleteTarget = { id: map.id, name: map.name };
		deleteDialog?.showModal();
	}

	let scaleDialog = $state<HTMLDialogElement>();
	let scaleTarget = $state<{ id: string; name: string } | null>(null);
	let scaleAmount = $state('');
	let scaleUnit = $state<ScaleUnit>('mi');
	let scaleError = $state('');
	function askScale(map: { id: string; name: string; scaleAmount: number | null; scaleUnit: ScaleUnit | null }) {
		openMenuId = null;
		scaleError = '';
		scaleTarget = { id: map.id, name: map.name };
		scaleAmount = map.scaleAmount != null ? String(map.scaleAmount) : '';
		scaleUnit = map.scaleUnit ?? 'mi';
		scaleDialog?.showModal();
	}

	function toggleMenu(id: string, e: MouseEvent) {
		e.stopPropagation();
		openMenuId = openMenuId === id ? null : id;
	}

	// set the world's starting map via a direct action call, so it does not
	// depend on a <form> that the closing menu would tear out of the DOM
	async function setStart(mapId: string) {
		openMenuId = null;
		const body = new FormData();
		body.set('mapId', mapId);
		await fetch('?/setStart', { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } });
		await invalidateAll();
	}
</script>

<svelte:window onclick={() => (openMenuId = null)} />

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
					{#if map.scaleAmount != null && map.scaleUnit}
						<span class="badge scale">{scaleLabel(map.scaleAmount, map.scaleUnit)}</span>
					{/if}
					{#if map.isStart}
						<span class="badge start">starting map</span>
					{/if}
					<div class="spacer"></div>
					<a class="btn small" href={`/map/${map.id}`}>Open</a>
					{#if manager}
						<div class="menu-wrap">
							<button
								class="gear"
								aria-label="Map actions"
								aria-haspopup="true"
								aria-expanded={openMenuId === map.id}
								onclick={(e) => toggleMenu(map.id, e)}
							>
								<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
									<circle cx="12" cy="12" r="3" />
									<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
								</svg>
							</button>
							{#if openMenuId === map.id}
								<div class="menu-list">
									<button onclick={() => { openMenuId = null; renaming = map.id; }}>Rename</button>
									<button onclick={() => askScale(map)}>Set scale…</button>
									{#if !map.isStart}
										<button onclick={() => setStart(map.id)}>Set as starting map</button>
									{/if}
									{#if canDelete}
										<button class="danger-item" onclick={() => askDelete(map)}>Delete map</button>
									{/if}
								</div>
							{/if}
						</div>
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

		<dialog bind:this={deleteDialog} class="map-dialog">
			<h2>Delete map?</h2>
			{#if deleteError}
				<p class="error">{deleteError}</p>
			{/if}
			<p class="muted">
				Delete “{deleteTarget?.name}”? This removes the map, all its hexes and notes, and any link
				pointing to it. This can't be undone.
			</p>
			<form
				method="POST"
				action="?/deleteMap"
				use:enhance={() => {
					return async ({ result, update }) => {
						if (result.type === 'success') {
							deleteDialog?.close();
							await update();
						} else if (result.type === 'failure') {
							deleteError = (result.data as { error?: string })?.error ?? 'Could not delete the map.';
						}
					};
				}}
			>
				<input type="hidden" name="mapId" value={deleteTarget?.id} />
				<div class="dialog-actions">
					<button type="button" class="secondary" onclick={() => deleteDialog?.close()}>Cancel</button>
					<button class="danger">Delete map</button>
				</div>
			</form>
		</dialog>

		<dialog bind:this={scaleDialog} class="map-dialog">
			<form
				method="POST"
				action="?/setScale"
				use:enhance={() => {
					return async ({ result, update }) => {
						if (result.type === 'success') {
							scaleDialog?.close();
							await update();
						} else if (result.type === 'failure') {
							scaleError = (result.data as { error?: string })?.error ?? 'Could not set the scale.';
						}
					};
				}}
			>
				<h2>Map scale</h2>
				{#if scaleError}
					<p class="error">{scaleError}</p>
				{/if}
				<p class="muted">Distance between adjacent hex centers on “{scaleTarget?.name}”.</p>
				<input type="hidden" name="mapId" value={scaleTarget?.id} />
				<div class="scale-row">
					<input
						name="amount"
						type="number"
						step="any"
						min="0"
						bind:value={scaleAmount}
						placeholder="6"
					/>
					<select name="unit" bind:value={scaleUnit}>
						{#each SCALE_UNITS as u (u)}
							<option value={u}>{u}</option>
						{/each}
					</select>
					<span class="muted">/ hex</span>
				</div>
				<p class="muted hint">Leave the amount empty to remove the scale.</p>
				<div class="dialog-actions">
					<button type="button" class="secondary" onclick={() => scaleDialog?.close()}>Cancel</button>
					<button>Save scale</button>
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

	.badge.scale {
		font-size: 12px;
		color: var(--muted);
		border: 1px solid var(--border);
		border-radius: 99px;
		padding: 1px 10px;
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

	.menu-wrap {
		position: relative;
	}

	.gear {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		padding: 0;
		background: var(--panel-2);
		color: var(--text);
		border: 1px solid var(--border);
		border-radius: 6px;
	}

	.gear svg {
		width: 18px;
		height: 18px;
	}

	.menu-list {
		position: absolute;
		top: calc(100% + 4px);
		right: 0;
		z-index: 10;
		display: flex;
		flex-direction: column;
		min-width: 170px;
		padding: 4px;
		background: var(--panel-2);
		border: 1px solid var(--border);
		border-radius: 8px;
	}

	.menu-list button {
		background: none;
		border: none;
		color: var(--text);
		text-align: left;
		padding: 8px 10px;
		border-radius: 6px;
		font: inherit;
		font-weight: 400;
		width: 100%;
	}

	.menu-list button:hover {
		background: var(--bg);
	}

	.menu-list .danger-item {
		color: var(--danger);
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

	.scale-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.scale-row input {
		width: 90px;
	}

	.scale-row select {
		width: auto;
	}

	.hint {
		font-size: 13px;
		margin-top: 6px;
	}
</style>
