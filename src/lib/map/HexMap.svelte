<script lang="ts">
	import { onMount } from 'svelte';
	import { HexMapRenderer } from './renderer';
	import type { HexView, LevelMeta } from '$lib/types';

	let {
		level,
		focus,
		hexes,
		showUnrevealed,
		selected = null,
		onHexClick,
		onHexHover
	}: {
		level: LevelMeta;
		focus: { q: number; r: number };
		hexes: HexView[];
		showUnrevealed: boolean;
		selected?: { q: number; r: number } | null;
		onHexClick?: (q: number, r: number) => void;
		onHexHover?: (hex: { q: number; r: number } | null) => void;
	} = $props();

	let canvas: HTMLCanvasElement;
	let renderer: HexMapRenderer | null = null;

	onMount(() => {
		renderer = new HexMapRenderer(canvas, {
			width: level.width,
			height: level.height,
			showUnrevealed,
			onHexClick: (q, r) => onHexClick?.(q, r),
			onHexHover: (hex) => onHexHover?.(hex)
		});
		renderer.focusOn(focus.q, focus.r);
		return () => {
			renderer?.destroy();
			renderer = null;
		};
	});

	$effect(() => {
		// snapshot strips the $state proxy so the renderer's per-frame
		// property reads don't go through proxy traps
		renderer?.setHexes($state.snapshot(hexes));
	});

	$effect(() => {
		renderer?.setSelected(selected);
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
