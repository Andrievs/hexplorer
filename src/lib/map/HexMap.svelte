<script lang="ts">
	import { onMount } from 'svelte';
	import { HexMapRenderer, type MapMode } from './renderer';
	import type { HexView, MapMeta } from '$lib/types';
	import type { Axial } from '$lib/hex';
	import type { MapScale } from '$lib/scale';

	let {
		map,
		focus,
		hexes,
		showUnrevealed,
		selected = null,
		selectedColor,
		peers = [],
		mode = 'normal',
		measurePoints = [],
		scale = null,
		onHexClick,
		onHexHover,
		onContextMenu,
		onPaintStart,
		onPaint,
		onPaintEnd
	}: {
		map: MapMeta;
		focus: { q: number; r: number };
		hexes: HexView[];
		showUnrevealed: boolean;
		selected?: { q: number; r: number } | null;
		selectedColor: string;
		peers?: Array<{ q: number; r: number; color: string }>;
		mode?: MapMode;
		measurePoints?: Axial[];
		scale?: MapScale | null;
		onHexClick?: (q: number, r: number) => void;
		onHexHover?: (hex: { q: number; r: number } | null) => void;
		onContextMenu?: () => void;
		onPaintStart?: (q: number, r: number) => void;
		onPaint?: (q: number, r: number) => void;
		onPaintEnd?: () => void;
	} = $props();

	// called by the parent when a ping arrives over SSE
	export function addPing(q: number, r: number, color: string) {
		renderer?.addPing(q, r, color);
	}

	let canvas: HTMLCanvasElement;
	let renderer: HexMapRenderer | null = null;

	onMount(() => {
		renderer = new HexMapRenderer(canvas, {
			width: map.width,
			height: map.height,
			showUnrevealed,
			onHexClick: (q, r) => onHexClick?.(q, r),
			onHexHover: (hex) => onHexHover?.(hex),
			onContextMenu: () => onContextMenu?.(),
			onPaintStart: (q, r) => onPaintStart?.(q, r),
			onPaint: (q, r) => onPaint?.(q, r),
			onPaintEnd: () => onPaintEnd?.()
		});
		renderer.focusOn(focus.q, focus.r);
		return () => {
			renderer?.destroy();
			renderer = null;
		};
	});

	$effect(() => {
		renderer?.setHexes($state.snapshot(hexes));
	});

	$effect(() => {
		renderer?.setSelected(selected, selectedColor);
	});

	$effect(() => {
		renderer?.setPeers($state.snapshot(peers) as Array<{ q: number; r: number; color: string }>);
	});

	$effect(() => {
		renderer?.setMode(mode);
	});

	$effect(() => {
		renderer?.setMeasure($state.snapshot(measurePoints) as Axial[], scale);
	});
</script>

<canvas bind:this={canvas}></canvas>

<style>
	canvas {
		display: block;
		width: 100%;
		height: 100%;
		background: var(--bg);
	}
</style>
