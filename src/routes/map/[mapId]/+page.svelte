<script lang="ts">
	import HexMap from '$lib/map/HexMap.svelte';
	import HexPanel from '$lib/map/HexPanel.svelte';
	import { canEditHexes, canManageMembers, canSeeUnrevealed } from '$lib/roles';
	import type { MapMode } from '$lib/map/renderer';
	import type { Axial } from '$lib/hex';
	import type { MapScale } from '$lib/scale';
	import type { HexDetailView, HexView, PresenceView } from '$lib/types';

	// a blank detail so editors can create content on an unexplored hex
	function emptyDetail(q: number, r: number): HexDetailView {
		return {
			id: null,
			q,
			r,
			title: null,
			color: null,
			icon: null,
			revealed: false,
			link: null,
			publicDesc: null,
			privateDesc: null,
			notes: []
		};
	}

	let { data } = $props();

	let hexes = $state<HexView[]>([]);
	let selected = $state<{ q: number; r: number } | null>(null);
	let hovered = $state<{ q: number; r: number } | null>(null);
	let detail = $state<HexDetailView | null>(null);
	let detailLoading = $state(false);
	let unexplored = $state(false);
	let loadError = $state('');

	let mode = $state<MapMode>('normal');
	let measurePoints = $state<Axial[]>([]);

	// other players present on this map (their selection + colour), pushed over SSE
	let peers = $state<PresenceView[]>([]);
	// outlines drawn on the map: skip ourselves and anyone without a selection
	const peerOutlines = $derived(
		peers
			.filter((p) => p.userId !== data.userId && p.q !== null && p.r !== null)
			.map((p) => ({ q: p.q as number, r: p.r as number, color: p.color }))
	);
	const scale = $derived<MapScale | null>(
		data.map.scaleAmount != null && data.map.scaleUnit
			? { amount: data.map.scaleAmount, unit: data.map.scaleUnit }
			: null
	);

	function setMode(next: MapMode) {
		mode = next;
		measurePoints = []; // switching modes clears measurements
		if (next === 'measure') closePanel();
	}

	function clearMeasure() {
		measurePoints = [];
	}

	async function loadHexes(mapId: string) {
		loadError = '';
		const res = await fetch(`/api/maps/${mapId}/hexes`);
		if (res.ok) {
			hexes = (await res.json()).hexes;
		} else {
			loadError = 'Could not load the map. Try reloading the page.';
		}
	}

	// reload everything when navigating between maps (portals)
	$effect(() => {
		const mapId = data.map.id;
		selected = null;
		detail = null;
		unexplored = false;
		peers = [];
		loadHexes(mapId);
	});

	// a hex changed on the server (revealed, edited, linked, deleted). Refetch
	// it through the role-filtered GET so visibility stays enforced in one
	// place: present → update the tile, 404/forbidden → revert it to fog.
	async function refreshHex(mapId: string, q: number, r: number) {
		const res = await fetch(`/api/maps/${mapId}/hex/${q}/${r}`);
		if (res.ok) {
			const d: HexDetailView = await res.json();
			const view: HexView = {
				q: d.q,
				r: d.r,
				title: d.title,
				color: d.color,
				icon: d.icon,
				revealed: d.revealed,
				link: d.link
			};
			const idx = hexes.findIndex((h) => h.q === q && h.r === r);
			if (idx >= 0) hexes[idx] = view;
			else hexes.push(view);
		} else if (res.status === 404 || res.status === 403) {
			hexes = hexes.filter((h) => !(h.q === q && h.r === r));
		}
	}

	// live updates: subscribe to this map's event stream while it's open
	$effect(() => {
		const mapId = data.map.id;
		const es = new EventSource(`/api/maps/${mapId}/events`);
		es.addEventListener('hex', (e) => {
			const { q, r } = JSON.parse((e as MessageEvent).data);
			refreshHex(mapId, q, r);
		});
		es.addEventListener('presence', (e) => {
			peers = JSON.parse((e as MessageEvent).data) as PresenceView[];
		});
		return () => es.close();
	});

	// tell other players which hex we have selected (or that we've cleared it)
	async function postSelection(mapId: string, q: number | null, r: number | null) {
		try {
			await fetch(`/api/maps/${mapId}/presence`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ q, r })
			});
		} catch {
			// presence is best-effort; ignore network hiccups
		}
	}

	$effect(() => {
		const sel = selected;
		postSelection(data.map.id, sel?.q ?? null, sel?.r ?? null);
	});

	async function handleHexClick(q: number, r: number) {
		if (mode === 'measure') {
			// add a point to the measuring polyline (ignore a repeat of the last)
			const last = measurePoints[measurePoints.length - 1];
			if (!last || last.q !== q || last.r !== r) measurePoints = [...measurePoints, { q, r }];
			return;
		}
		if (selected && selected.q === q && selected.r === r) {
			closePanel();
			return;
		}
		selected = { q, r };
		detail = null;
		unexplored = false;

		const known = hexes.find((h) => h.q === q && h.r === r);
		if (!known && !canSeeUnrevealed(data.role)) {
			// an editor (player+) can create here; a viewer just sees fog.
			// If a GM has secretly placed a hidden hex, the server rejects the
			// save with an "ask your GM" message.
			if (canEditHexes(data.role)) detail = emptyDetail(q, r);
			else unexplored = true;
			return;
		}
		detailLoading = true;
		try {
			const res = await fetch(`/api/maps/${data.map.id}/hex/${q}/${r}`);
			if (res.ok) {
				detail = await res.json();
			} else if (res.status === 404) {
				unexplored = true;
			}
		} finally {
			detailLoading = false;
		}
	}

	// after any edit the API returns the fresh detail; mirror it onto the map
	function applyDetail(d: HexDetailView) {
		detail = d;
		const view: HexView = {
			q: d.q,
			r: d.r,
			title: d.title,
			color: d.color,
			icon: d.icon,
			revealed: d.revealed,
			link: d.link
		};
		const idx = hexes.findIndex((h) => h.q === d.q && h.r === d.r);
		if (idx >= 0) hexes[idx] = view;
		else hexes.push(view);
	}

	// live preview: reflect in-progress appearance edits on the map immediately
	function handlePreview(view: HexView) {
		const idx = hexes.findIndex((h) => h.q === view.q && h.r === view.r);
		if (idx >= 0) hexes[idx] = view;
		else hexes.push(view);
	}

	// hex was deleted on the server: drop it from the map (reverts to fog)
	function handleDeleted() {
		if (selected) {
			const { q, r } = selected;
			hexes = hexes.filter((h) => !(h.q === q && h.r === r));
		}
		closePanel();
	}

	function closePanel() {
		selected = null;
		detail = null;
		unexplored = false;
	}
</script>

<svelte:head><title>{data.map.name} — {data.world.name}</title></svelte:head>

<div class="map-page">
	<header class="toolbar">
		<div class="crumbs">
			<a href="/">Worlds</a>
			<span class="sep">/</span>
			<a href={`/world/${data.world.id}`}>{data.world.name}</a>
			<span class="sep">/</span>
			<strong>{data.map.name}</strong>
		</div>
		<div class="toolbar-right">
			<span class="role-badge">{data.role}</span>
			{#if canManageMembers(data.role)}
				<a class="btn secondary small" href={`/world/${data.world.id}/members`}>Members</a>
			{/if}
		</div>
	</header>

	{#if loadError}
		<p class="error map-error">{loadError}</p>
	{/if}

	<div class="map-area">
		{#key data.map.id}
			<HexMap
				map={data.map}
				focus={data.focus}
				{hexes}
				showUnrevealed={canSeeUnrevealed(data.role)}
				selected={mode === 'measure' ? null : selected}
				selectedColor={data.userColor}
				peers={peerOutlines}
				{mode}
				{measurePoints}
				{scale}
				onHexClick={handleHexClick}
				onHexHover={(hex) => (hovered = hex)}
				onContextMenu={clearMeasure}
			/>
		{/key}

		{#if hovered}
			<div class="coords">{hovered.q}, {hovered.r}</div>
		{/if}

		{#if peers.length > 0}
			<div class="presence">
				{#each peers as p (p.userId)}
					<div class="peer" title={p.userId === data.userId ? `${p.nickname} (you)` : p.nickname}>
						<span class="avatar" style={`border-color:${p.color}`}>
							<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
								<circle cx="12" cy="8" r="4" />
								<path d="M4 21a8 8 0 0 1 16 0Z" />
							</svg>
						</span>
						<span class="peer-name">{p.nickname}</span>
					</div>
				{/each}
			</div>
		{/if}

		<div class="tools" class:shifted={!!selected}>
			<button
				class="tool"
				class:active={mode === 'normal'}
				aria-label="Normal mode"
				aria-pressed={mode === 'normal'}
				title="Normal mode"
				onclick={() => setMode('normal')}
			>
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
					<path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2 2 2 0 0 0-2-2 2 2 0 0 0-2 2v0a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8" />
					<path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2" />
					<path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8" />
					<path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
				</svg>
			</button>
			<button
				class="tool"
				class:active={mode === 'measure'}
				aria-label="Measure mode"
				aria-pressed={mode === 'measure'}
				title="Measure distance — click hexes to chain a line; right-click to clear"
				onclick={() => setMode('measure')}
			>
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
					<path d="M21.3 15.3 8.7 2.7a1 1 0 0 0-1.4 0L2.7 7.3a1 1 0 0 0 0 1.4l12.6 12.6a1 1 0 0 0 1.4 0l4.6-4.6a1 1 0 0 0 0-1.4Z" />
					<path d="m7.5 10.5 2 2" />
					<path d="m10.5 7.5 2 2" />
					<path d="m13.5 4.5 2 2" />
					<path d="m4.5 13.5 2 2" />
				</svg>
			</button>
		</div>

		{#if selected}
			<aside class="panel">
				{#key `${selected.q},${selected.r}`}
					<HexPanel
						mapId={data.map.id}
						role={data.role}
						q={selected.q}
						r={selected.r}
						{detail}
						loading={detailLoading}
						{unexplored}
						onUpdated={applyDetail}
						onPreview={handlePreview}
						onDeleted={handleDeleted}
						onClose={closePanel}
					/>
				{/key}
			</aside>
		{/if}
	</div>
</div>

<style>
	.map-page {
		display: flex;
		flex-direction: column;
		height: 100%;
	}

	.toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 6px 16px;
		background: var(--panel);
		border-bottom: 1px solid var(--border);
		flex: 0 0 auto;
	}

	.crumbs {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.sep {
		color: var(--muted);
	}

	.toolbar-right {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.role-badge {
		font-size: 13px;
		color: var(--muted);
		border: 1px solid var(--border);
		border-radius: 99px;
		padding: 1px 10px;
	}

	.small {
		padding: 4px 12px;
		font-size: 14px;
	}

	.map-error {
		margin: 8px 16px;
	}

	.map-area {
		position: relative;
		flex: 1 1 auto;
		min-height: 0;
	}

	.coords {
		position: absolute;
		left: 8px;
		top: 8px;
		padding: 2px 10px;
		background: color-mix(in srgb, var(--panel) 80%, transparent);
		border: 1px solid var(--border);
		border-radius: 6px;
		font-size: 13px;
		font-variant-numeric: tabular-nums;
		color: var(--muted);
		pointer-events: none;
	}

	.tools {
		position: absolute;
		right: 8px;
		bottom: 8px;
		display: flex;
		gap: 6px;
	}

	/* keep the tools clear of the detail panel (right edge) while it's open */
	.tools.shifted {
		right: calc(min(360px, 100%) + 16px);
	}

	.presence {
		position: absolute;
		left: 8px;
		bottom: 8px;
		display: flex;
		gap: 10px;
		max-width: calc(100% - 100px);
		flex-wrap: wrap;
		pointer-events: none;
	}

	.peer {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 3px;
		width: 52px;
	}

	.avatar {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 40px;
		height: 40px;
		border-radius: 99px;
		border: 2px solid var(--border);
		background: color-mix(in srgb, var(--panel) 88%, transparent);
		overflow: hidden;
	}

	.avatar svg {
		width: 30px;
		height: 30px;
		color: var(--muted);
		margin-top: 4px;
	}

	.peer-name {
		max-width: 52px;
		font-size: 11px;
		line-height: 1.2;
		text-align: center;
		color: var(--text);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-shadow: 0 1px 2px var(--bg);
	}

	.tool {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		padding: 0;
		background: color-mix(in srgb, var(--panel) 88%, transparent);
		color: var(--text);
		border: 1px solid var(--border);
		border-radius: 8px;
	}

	.tool svg {
		width: 20px;
		height: 20px;
	}

	.tool.active {
		color: var(--accent);
		border-color: var(--accent);
	}

	.panel {
		position: absolute;
		top: 0;
		right: 0;
		bottom: 0;
		width: min(360px, 100%);
		background: var(--panel);
		border-left: 1px solid var(--border);
		overflow-y: auto;
	}

	@media (max-width: 600px) {
		.panel {
			top: 40%;
			width: 100%;
			border-left: none;
			border-top: 1px solid var(--border);
		}

		/* the panel is a bottom sheet here, not a right rail — don't shift */
		.tools.shifted {
			right: 8px;
		}
	}
</style>
