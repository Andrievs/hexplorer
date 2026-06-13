<script lang="ts">
	import HexMap from '$lib/map/HexMap.svelte';
	import HexPanel from '$lib/map/HexPanel.svelte';
	import { canEditHexes, canManageMembers, canSeeUnrevealed } from '$lib/roles';
	import type { HexDetailView, HexView } from '$lib/types';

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
		loadHexes(mapId);
	});

	async function handleHexClick(q: number, r: number) {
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
				{selected}
				onHexClick={handleHexClick}
				onHexHover={(hex) => (hovered = hex)}
			/>
		{/key}

		{#if hovered}
			<div class="coords">{hovered.q}, {hovered.r}</div>
		{/if}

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
		bottom: 8px;
		padding: 2px 10px;
		background: color-mix(in srgb, var(--panel) 80%, transparent);
		border: 1px solid var(--border);
		border-radius: 6px;
		font-size: 13px;
		font-variant-numeric: tabular-nums;
		color: var(--muted);
		pointer-events: none;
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
	}
</style>
