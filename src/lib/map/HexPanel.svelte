<script lang="ts">
	import { onDestroy } from 'svelte';
	import { goto } from '$app/navigation';
	import {
		canAddNotes,
		canDeleteHex,
		canEditDescriptions,
		canEditHexes,
		canManageMaps,
		canReveal,
		canSeePrivateDesc,
		type Role
	} from '$lib/roles';
	import { HEX_ICONS, ICON_NAMES } from '$lib/icons';
	import type { HexDetailView, HexView } from '$lib/types';

	let {
		mapId,
		role,
		q,
		r,
		detail,
		loading,
		unexplored,
		onUpdated,
		onPreview,
		onDeleted,
		onClose
	}: {
		mapId: string;
		role: Role;
		q: number;
		r: number;
		detail: HexDetailView | null;
		loading: boolean;
		unexplored: boolean;
		onUpdated: (d: HexDetailView) => void;
		onPreview: (view: HexView) => void;
		onDeleted: () => void;
		onClose: () => void;
	} = $props();

	const AUTOSAVE_IDLE_MS = 60_000;

	let deleteDialog = $state<HTMLDialogElement>();

	const PALETTE = [
		'#4a7c3a', // grassland
		'#2e5d2e', // forest
		'#c9b458', // plains
		'#d9c37e', // desert
		'#3f6e8c', // coast
		'#2b4a6f', // deep water
		'#8a7f6d', // hills
		'#8c8c94', // mountains
		'#6d8c6d', // swamp
		'#5a4a6f', // arcane
		'#8c3f3f', // danger
		'#4a4a52' // city
	];

	let title = $state('');
	let color = $state<string | null>(null);
	let icon = $state<string | null>(null);
	let publicDesc = $state('');
	let privateDesc = $state('');
	let revealed = $state(false);
	let saving = $state(false);
	let err = $state('');

	let noteBody = $state('');
	let noteVis = $state<'public' | 'private'>('public');

	let linkMode = $state<'closed' | 'create' | 'existing'>('closed');
	let newMapName = $state('');
	let newMapW = $state(30);
	let newMapH = $state(30);
	let myMaps = $state<Array<{ worldId: string; worldName: string; maps: Array<{ id: string; name: string }> }>>([]);
	let targetMapId = $state('');
	let targetQ = $state(0);
	let targetR = $state(0);

	const hexUrl = $derived(`/api/maps/${mapId}/hex/${q}/${r}`);
	const editor = $derived(canEditHexes(role));

	// This panel is re-created per hex (keyed by the parent), so seed the form
	// once when its detail first arrives.
	let seeded = $state(false);
	$effect(() => {
		if (seeded || !detail) return;
		title = detail.title ?? '';
		color = detail.color ?? null;
		icon = detail.icon ?? null;
		publicDesc = detail.publicDesc ?? '';
		privateDesc = detail.privateDesc ?? '';
		revealed = detail.revealed ?? false;
		seeded = true;
	});

	// has the form drifted from the last-saved values?
	const dirty = $derived(
		seeded &&
			((title.trim() || null) !== (detail?.title ?? null) ||
				color !== (detail?.color ?? null) ||
				icon !== (detail?.icon ?? null) ||
				(canEditDescriptions(role) &&
					((publicDesc.trim() || null) !== (detail?.publicDesc ?? null) ||
						(privateDesc.trim() || null) !== (detail?.privateDesc ?? null))) ||
				(canReveal(role) && revealed !== !!detail?.revealed))
	);

	// new player hexes are revealed on save; mirror that in the live preview
	const previewRevealed = $derived(detail?.id ? !!detail?.revealed : !canReveal(role));

	// push the current appearance onto the map as a live preview. Called from
	// the edit handlers (not a reactive effect) so it only fires on real user
	// edits and can't form a render loop.
	function emitPreview() {
		if (!editor) return;
		onPreview({
			q,
			r,
			title: title.trim() || null,
			color,
			icon,
			revealed: previewRevealed,
			link: detail?.link ?? null
		});
	}
	// autosave after a minute of no changes; the timer resets on every edit
	$effect(() => {
		void [title, color, icon, publicDesc, privateDesc, revealed];
		if (!dirty) return;
		const t = setTimeout(() => {
			if (dirty) save();
		}, AUTOSAVE_IDLE_MS);
		return () => clearTimeout(t);
	});

	// autosave when the hex is deselected / switched (this instance unmounts)
	onDestroy(() => {
		if (dirty) void fetch(hexUrl, jsonInit('PUT', buildBody()));
	});

	function buildBody(): Record<string, unknown> {
		const body: Record<string, unknown> = {
			title: title.trim() || null,
			color,
			icon
		};
		if (canEditDescriptions(role)) {
			body.publicDesc = publicDesc.trim() || null;
			body.privateDesc = privateDesc.trim() || null;
		}
		if (canReveal(role)) body.revealed = revealed;
		return body;
	}

	async function call(path: string, init?: RequestInit): Promise<unknown | null> {
		err = '';
		try {
			const res = await fetch(path, init);
			if (!res.ok) {
				const data = (await res.json().catch(() => null)) as { message?: string } | null;
				err = data?.message ?? `Request failed (${res.status})`;
				return null;
			}
			return await res.json();
		} catch {
			err = 'Network error.';
			return null;
		}
	}

	function jsonInit(method: string, body: unknown): RequestInit {
		return { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
	}

	async function refresh() {
		const d = (await call(hexUrl)) as HexDetailView | null;
		if (d) onUpdated(d);
	}

	async function save() {
		saving = true;
		const d = (await call(hexUrl, jsonInit('PUT', buildBody()))) as HexDetailView | null;
		saving = false;
		if (d) onUpdated(d);
	}

	async function toggleRevealed() {
		const d = (await call(hexUrl, jsonInit('PUT', { revealed: !revealed }))) as HexDetailView | null;
		if (d) onUpdated(d);
	}

	async function removeHex() {
		const ok = await call(hexUrl, { method: 'DELETE' });
		if (ok) {
			deleteDialog?.close();
			onDeleted();
		}
	}

	async function addNote() {
		if (!noteBody.trim()) return;
		const ok = await call(`${hexUrl}/notes`, jsonInit('POST', { visibility: noteVis, body: noteBody }));
		if (ok) {
			noteBody = '';
			await refresh();
		}
	}

	async function deleteNote(id: string) {
		const ok = await call(`/api/notes/${id}`, { method: 'DELETE' });
		if (ok) await refresh();
	}

	async function openExisting() {
		linkMode = 'existing';
		const data = (await call('/api/my-maps')) as { worlds: typeof myMaps } | null;
		if (data) {
			myMaps = data.worlds;
			targetMapId = myMaps[0]?.maps[0]?.id ?? '';
		}
	}

	async function createSubMap() {
		if (!newMapName.trim()) return;
		const ok = await call(
			`${hexUrl}/link`,
			jsonInit('POST', { mode: 'create', name: newMapName.trim(), width: newMapW, height: newMapH })
		);
		if (ok) {
			newMapName = '';
			await refresh();
		}
	}

	async function linkExisting() {
		if (!targetMapId) return;
		const ok = await call(
			`${hexUrl}/link`,
			jsonInit('POST', { mode: 'existing', targetMapId, targetQ, targetR })
		);
		if (ok) await refresh();
	}

	async function removeLink() {
		const ok = await call(`${hexUrl}/link`, { method: 'DELETE' });
		if (ok) await refresh();
	}

	function enterLink() {
		if (!detail?.link) return;
		goto(`/map/${detail.link.targetMapId}?q=${detail.link.targetQ}&r=${detail.link.targetR}`);
	}

	function formatTime(ms: number): string {
		return new Date(ms).toLocaleDateString();
	}
</script>

<div class="hex-panel">
	<header>
		<h2>Hex {q}, {r}</h2>
		<button class="close" onclick={onClose} aria-label="Close panel">×</button>
	</header>

	{#if err}
		<p class="error">{err}</p>
	{/if}

	{#if unexplored}
		<div class="unexplored">
			<p class="mist">Unexplored</p>
			<p class="muted">The mists have not parted here yet.</p>
		</div>
	{:else if loading}
		<p class="muted">Loading…</p>
	{:else if detail}
		{#if editor}
			<section>
				<label>
					Title
					<input
						bind:value={title}
						oninput={emitPreview}
						maxlength="120"
						placeholder="The Whispering Woods"
					/>
				</label>

				<span class="field-label">Color</span>
				<div class="swatches">
					<button
						class="swatch none"
						class:active={color === null}
						onclick={() => {
							color = null;
							emitPreview();
						}}
						title="No color"
						aria-label="No color"
					></button>
					{#each PALETTE as c (c)}
						<button
							class="swatch"
							class:active={color === c}
							style={`background:${c}`}
							onclick={() => {
								color = c;
								emitPreview();
							}}
							title={c}
							aria-label={`Color ${c}`}
						></button>
					{/each}
					<input
						class="custom-color"
						type="color"
						value={color ?? '#3a4053'}
						oninput={(e) => {
							color = e.currentTarget.value;
							emitPreview();
						}}
						title="Custom color"
					/>
				</div>

				<span class="field-label">Icon</span>
				<div class="icon-grid">
					<button
						class="icon-cell"
						class:active={icon === null}
						onclick={() => {
							icon = null;
							emitPreview();
						}}
						title="No icon"
					>
						—
					</button>
					{#each ICON_NAMES as name (name)}
						<button
							class="icon-cell"
							class:active={icon === name}
							onclick={() => {
								icon = name;
								emitPreview();
							}}
							title={name}
						>
							<svg viewBox="0 0 24 24">
								<path
									d={HEX_ICONS[name]}
									fill="none"
									stroke="currentColor"
									stroke-width="1.7"
									stroke-linecap="round"
									stroke-linejoin="round"
								/>
							</svg>
						</button>
					{/each}
				</div>

				{#if canEditDescriptions(role)}
					<label>
						Public description <span class="muted">(players see this)</span>
						<textarea bind:value={publicDesc} rows="4"></textarea>
					</label>
				{:else if detail.publicDesc}
					<span class="field-label">Description</span>
					<p class="desc">{detail.publicDesc}</p>
				{/if}

				{#if canSeePrivateDesc(role)}
					<label>
						Private description <span class="muted">(GM only)</span>
						<textarea bind:value={privateDesc} rows="4"></textarea>
					</label>
				{/if}

				{#if canReveal(role)}
					<label class="check">
						<input type="checkbox" bind:checked={revealed} />
						Revealed to players
					</label>
				{/if}

				<button onclick={save} disabled={saving}>{saving ? 'Saving…' : 'Save hex'}</button>
				{#if canReveal(role) && detail.id}
					<button class="secondary" onclick={toggleRevealed}>
						{revealed ? 'Hide from players' : 'Reveal to players'}
					</button>
				{/if}
				{#if detail.id && canDeleteHex(role)}
					<button class="danger" onclick={() => deleteDialog?.showModal()}>Delete hex</button>
				{/if}
			</section>
		{:else}
			<section class="read-view">
				{#if detail.title}<h3>{detail.title}</h3>{/if}
				{#if detail.publicDesc}
					<p class="desc">{detail.publicDesc}</p>
				{:else}
					<p class="muted">Nothing is written about this place yet.</p>
				{/if}
			</section>
		{/if}

		<section class="link-section">
			<h4>Travel</h4>
			{#if detail.link}
				<div class="link-row">
					<button onclick={enterLink}>
						Enter {detail.link.label ?? 'linked map'}
					</button>
					{#if canManageMaps(role)}
						<button class="danger small" onclick={removeLink}>Remove link</button>
					{/if}
				</div>
			{:else if canManageMaps(role)}
				{#if linkMode === 'closed'}
					<div class="link-row">
						<button class="secondary small" onclick={() => (linkMode = 'create')}>New sub-map</button>
						<button class="secondary small" onclick={openExisting}>Link existing map</button>
					</div>
				{:else if linkMode === 'create'}
					<label>
						New map name
						<input bind:value={newMapName} maxlength="80" placeholder="City of Brassgate" />
					</label>
					<div class="size-row">
						<label>Width <input type="number" bind:value={newMapW} min="1" max="100" /></label>
						<label>Height <input type="number" bind:value={newMapH} min="1" max="100" /></label>
					</div>
					<div class="link-row">
						<button class="small" onclick={createSubMap}>Create and link</button>
						<button class="secondary small" onclick={() => (linkMode = 'closed')}>Cancel</button>
					</div>
				{:else}
					<label>
						Target map
						<select bind:value={targetMapId}>
							{#each myMaps as w (w.worldId)}
								<optgroup label={w.worldName}>
									{#each w.maps as m (m.id)}
										<option value={m.id}>{m.name}</option>
									{/each}
								</optgroup>
							{/each}
						</select>
					</label>
					<div class="size-row">
						<label>Focus q <input type="number" bind:value={targetQ} /></label>
						<label>Focus r <input type="number" bind:value={targetR} /></label>
					</div>
					<div class="link-row">
						<button class="small" onclick={linkExisting}>Link</button>
						<button class="secondary small" onclick={() => (linkMode = 'closed')}>Cancel</button>
					</div>
				{/if}
			{:else}
				<p class="muted">No paths lead elsewhere from here.</p>
			{/if}
		</section>

		<section class="notes">
			<h4>Notes</h4>
			{#if detail.notes.length === 0}
				<p class="muted">No notes yet.</p>
			{/if}
			{#each detail.notes as note (note.id)}
				<div class="note" class:private={note.visibility === 'private'}>
					<div class="note-head">
						<span class="author">{note.author}</span>
						<span class="muted">{note.visibility === 'private' ? 'private · ' : ''}{formatTime(note.createdAt)}</span>
						{#if note.own || canSeePrivateDesc(role)}
							<button class="note-delete" onclick={() => deleteNote(note.id)} aria-label="Delete note">×</button>
						{/if}
					</div>
					<p>{note.body}</p>
				</div>
			{/each}

			{#if canAddNotes(role)}
				{#if detail.id}
					<textarea bind:value={noteBody} rows="3" placeholder="Write a note…"></textarea>
					<div class="link-row">
						<select bind:value={noteVis} class="vis-select">
							<option value="public">Public</option>
							<option value="private">Private (only you)</option>
						</select>
						<button class="small" onclick={addNote} disabled={!noteBody.trim()}>Add note</button>
					</div>
				{:else}
					<p class="muted">Save the hex first to attach notes.</p>
				{/if}
			{/if}
		</section>
	{/if}
	<dialog bind:this={deleteDialog} class="confirm-dialog">
		<h3>Delete this hex?</h3>
		<p class="muted">
			This removes its title, colour, icon, descriptions, any link, and all notes. It reverts to
			unexplored. This can't be undone.
		</p>
		<div class="dialog-actions">
			<button type="button" class="secondary" onclick={() => deleteDialog?.close()}>Cancel</button>
			<button type="button" class="danger" onclick={removeHex}>Delete hex</button>
		</div>
	</dialog>
</div>

<style>
	.hex-panel {
		padding: 16px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	h2 {
		margin: 0;
		font-size: 18px;
	}

	h4 {
		margin: 0 0 8px;
		font-size: 14px;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
	}

	.close {
		background: none;
		border: none;
		color: var(--muted);
		font-size: 22px;
		line-height: 1;
		padding: 2px 8px;
	}

	.close:hover {
		color: var(--text);
	}

	section {
		border-top: 1px solid var(--border);
		padding-top: 12px;
	}

	section:first-of-type {
		border-top: none;
		padding-top: 0;
	}

	.field-label {
		display: block;
		color: var(--muted);
		font-size: 14px;
		margin-bottom: 6px;
	}

	.swatches {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-bottom: 12px;
		align-items: center;
	}

	.swatch {
		width: 26px;
		height: 26px;
		border-radius: 6px;
		border: 2px solid transparent;
		padding: 0;
	}

	.swatch.none {
		background: var(--bg);
		border: 2px dashed var(--border);
	}

	.swatch.active {
		border-color: var(--accent);
	}

	.custom-color {
		width: 34px;
		height: 30px;
		padding: 0 2px;
		background: var(--bg);
	}

	.icon-grid {
		display: grid;
		grid-template-columns: repeat(6, 1fr);
		gap: 6px;
		margin-bottom: 12px;
	}

	.icon-cell {
		aspect-ratio: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: 6px;
		color: var(--text);
		padding: 4px;
	}

	.icon-cell.active {
		border-color: var(--accent);
		color: var(--accent);
	}

	.icon-cell svg {
		width: 100%;
		height: 100%;
	}

	.check {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--text);
	}

	.check input {
		width: auto;
	}

	.read-view h3 {
		margin: 0 0 8px;
	}

	.desc {
		white-space: pre-wrap;
	}

	.link-row {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
		align-items: center;
	}

	.size-row {
		display: flex;
		gap: 8px;
	}

	.small {
		padding: 4px 12px;
		font-size: 14px;
	}

	.note {
		background: var(--panel-2);
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 8px 10px;
		margin-bottom: 8px;
	}

	.note.private {
		border-style: dashed;
	}

	.note p {
		margin: 4px 0 0;
		white-space: pre-wrap;
	}

	.note-head {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
	}

	.author {
		font-weight: 600;
	}

	.note-delete {
		margin-left: auto;
		background: none;
		border: none;
		color: var(--muted);
		font-size: 16px;
		padding: 0 4px;
	}

	.note-delete:hover {
		color: var(--danger);
	}

	.vis-select {
		width: auto;
		font-size: 14px;
		padding: 4px 8px;
	}

	.notes textarea {
		margin-bottom: 8px;
	}

	.unexplored {
		text-align: center;
		padding: 32px 0;
	}

	.mist {
		font-size: 20px;
		font-weight: 600;
		margin-bottom: 4px;
	}

	.confirm-dialog {
		background: var(--panel);
		color: var(--text);
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 20px;
		width: min(340px, 92vw);
	}

	.confirm-dialog::backdrop {
		background: rgba(0, 0, 0, 0.5);
	}

	.confirm-dialog h3 {
		margin: 0 0 8px;
	}

	.dialog-actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 16px;
	}

	button {
		margin-right: 0;
	}
</style>
