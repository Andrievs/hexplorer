// Canvas2D hex map renderer. Performance rules that keep this fast on old
// phones:
//  - draws only when something changed (no animation loop)
//  - draws only hexes that intersect the viewport (culling)
//  - level-of-detail: titles and icons are skipped when hexes are tiny
//  - the cloud (fog) hex is pre-rendered to an offscreen sprite once per
//    zoom bucket and stamped with drawImage, not re-drawn path by path

import { axialToPixel, hexDistance, inBounds, mapBounds, pixelToAxial, SQRT3, type Axial } from '$lib/hex';
import { HEX_ICONS } from '$lib/icons';
import { formatDistance, type MapScale } from '$lib/scale';
import type { HexView } from '$lib/types';

export type MapMode = 'normal' | 'measure' | 'reveal' | 'ping';

export interface RendererOptions {
	width: number; // level width in hexes
	height: number; // level height in hexes
	showUnrevealed: boolean; // GM view (sees unrevealed hexes)
	onHexClick?: (q: number, r: number) => void;
	onHexHover?: (hex: Axial | null) => void;
	onContextMenu?: () => void; // right-click (used to clear measurements)
	// reveal-brush paint stroke (reveal mode): start, each hex dragged over, end
	onPaintStart?: (q: number, r: number) => void;
	onPaint?: (q: number, r: number) => void;
	onPaintEnd?: () => void;
}

const HEX_SIZE = 36; // hex corner radius in world units
const MIN_ZOOM = 0.25; // hard floor; the real limit scales with the level size
const MAX_ZOOM = 4;
const ICON_MIN_PX = 13; // smallest on-screen hex radius that still draws icons
const TITLE_MIN_PX = 22;
// below this on-screen hex radius the renderer switches to "far mode": fog
// and grid become two flat pattern fills and only stored hexes are iterated,
// so panning cost no longer grows with how many cells are visible
const FOG_DETAIL_MIN_PX = 22;
const FOG_TILE = 512; // world units covered by one cloud tile
const FOG_OVERSAMPLE = 2; // tile pixels per world unit, for sharpness

const COLORS = {
	defaultFill: '#3a4053',
	stroke: '#11131a',
	cloudBase: '#272b38',
	cloudPuff: '#343a4d',
	cloudWisp: '#3d4459',
	fogGrid: 'rgba(62, 68, 89, 0.85)',
	title: '#e8e6df',
	titleHalo: 'rgba(10, 12, 18, 0.75)',
	icon: 'rgba(232, 230, 223, 0.9)',
	selected: '#d9a441',
	hover: 'rgba(232, 230, 223, 0.45)',
	link: '#7fa7e0',
	measure: '#e8e6df',
	measureLabelBg: 'rgba(10, 12, 18, 0.8)',
	// reveal brush (only shown while the tool is active): state is shown with
	// luminance + an opaque ring, not a hue tint, so it stays legible over any
	// hex colour. Hidden hexes darken; revealed ones get a bright ring.
	revealHiddenWash: 'rgba(8, 10, 16, 0.58)',
	revealMark: '#ffd24a'
};

const PING_MS = 1100; // ping ring lifetime
const PING_MAX_R = 2.6; // peak ring radius, in hex-size units

const iconPaths = new Map<string, Path2D>();
function iconPath(name: string): Path2D | null {
	if (!HEX_ICONS[name]) return null;
	let p = iconPaths.get(name);
	if (!p) {
		p = new Path2D(HEX_ICONS[name]);
		iconPaths.set(name, p);
	}
	return p;
}

// numeric map key — avoids allocating a string per cell per frame.
// Safe while |r| < 4096, far beyond the 500-hex level size cap.
function hexKey(q: number, r: number): number {
	return q * 8192 + r;
}

// hex corner offsets from the center, precomputed so the per-frame path
// building allocates nothing
const CORNER_DX: number[] = [];
const CORNER_DY: number[] = [];
for (let i = 0; i < 6; i++) {
	CORNER_DX.push(HEX_SIZE * Math.cos((Math.PI / 3) * i));
	CORNER_DY.push(HEX_SIZE * Math.sin((Math.PI / 3) * i));
}

export class HexMapRenderer {
	private canvas: HTMLCanvasElement;
	private ctx: CanvasRenderingContext2D;
	private opts: RendererOptions;

	private hexByKey = new Map<number, HexView>();
	private selected: { q: number; r: number } | null = null;
	private selectedColor: string = COLORS.selected; // the current user's colour
	private hovered: Axial | null = null;
	// other players' current selections, outlined in each player's colour
	private peers: Array<{ q: number; r: number; color: string }> = [];

	// measuring tool: a polyline of hexes with per-segment distance labels
	private mode: MapMode = 'normal';
	private measurePoints: Axial[] = [];
	private measureScale: MapScale | null = null;

	// reveal brush: active stroke and the last hex painted (to fire once per cell)
	private painting = false;
	private lastPaintKey = 0;

	// active ping rings (world centre + colour + start time); animated separately
	private pings: Array<{ x: number; y: number; color: string; start: number }> = [];
	private pingRAF = false;

	// camera: world point at the canvas center, and zoom factor
	private camX = 0;
	private camY = 0;
	private zoom = 1;

	private dpr = 1;
	private cssWidth = 0;
	private cssHeight = 0;

	private renderQueued = false;
	private destroyed = false;

	// seamless cloud tile, rendered once and pattern-filled over the fog
	private fogPattern: CanvasPattern | null = null;
	// scratch matrix for pattern transforms, reused to avoid per-frame allocs
	private patternMatrix = new DOMMatrix();
	// far-mode hex grid tile, rebuilt when the zoom bucket changes
	private gridPattern: CanvasPattern | null = null;
	private gridPatternZoom = 0;
	private gridPatternDpr = 0;
	private gridTileW = 0;
	private gridTileH = 0;

	private resizeObserver: ResizeObserver;

	// pointer state for pan / pinch / click detection
	private pointers = new Map<number, { x: number; y: number }>();
	private pinchStartDist = 0;
	private pinchStartZoom = 1;
	private downAt: { x: number; y: number } | null = null;
	private dragging = false;

	constructor(canvas: HTMLCanvasElement, opts: RendererOptions) {
		this.canvas = canvas;
		this.opts = opts;
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('Canvas 2D context unavailable');
		this.ctx = ctx;

		this.resizeObserver = new ResizeObserver(() => this.handleResize());
		this.resizeObserver.observe(canvas);
		this.handleResize();

		canvas.style.touchAction = 'none';
		canvas.style.cursor = 'grab';
		canvas.addEventListener('pointerdown', this.onPointerDown);
		canvas.addEventListener('pointermove', this.onPointerMove);
		canvas.addEventListener('pointerup', this.onPointerUp);
		canvas.addEventListener('pointercancel', this.onPointerUp);
		canvas.addEventListener('pointerleave', this.onPointerLeave);
		canvas.addEventListener('wheel', this.onWheel, { passive: false });
		canvas.addEventListener('contextmenu', this.onContextMenu);
	}

	destroy() {
		this.destroyed = true;
		this.resizeObserver.disconnect();
		this.canvas.removeEventListener('pointerdown', this.onPointerDown);
		this.canvas.removeEventListener('pointermove', this.onPointerMove);
		this.canvas.removeEventListener('pointerup', this.onPointerUp);
		this.canvas.removeEventListener('pointercancel', this.onPointerUp);
		this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
		this.canvas.removeEventListener('wheel', this.onWheel);
		this.canvas.removeEventListener('contextmenu', this.onContextMenu);
	}

	private onContextMenu = (e: MouseEvent) => {
		e.preventDefault();
		this.opts.onContextMenu?.();
	};

	setMode(mode: MapMode) {
		this.mode = mode;
		if (this.painting) {
			this.painting = false;
			this.opts.onPaintEnd?.();
		}
		this.canvas.style.cursor =
			mode === 'measure' || mode === 'ping' ? 'crosshair' : mode === 'reveal' ? 'cell' : 'grab';
		this.requestRender(); // toggle the reveal tints on/off
	}

	// queue a ping ring centred on a hex; drives a short animation loop
	addPing(q: number, r: number, color: string) {
		const c = axialToPixel(q, r, HEX_SIZE);
		this.pings.push({ x: c.x, y: c.y, color, start: performance.now() });
		if (!this.pingRAF) {
			this.pingRAF = true;
			requestAnimationFrame(this.animatePings);
		}
	}

	private animatePings = () => {
		if (this.destroyed) {
			this.pingRAF = false;
			return;
		}
		const now = performance.now();
		this.pings = this.pings.filter((p) => now - p.start < PING_MS);
		this.render();
		if (this.pings.length > 0) {
			requestAnimationFrame(this.animatePings);
		} else {
			this.pingRAF = false;
		}
	};

	setMeasure(points: Axial[], scale: MapScale | null) {
		this.measurePoints = points;
		this.measureScale = scale;
		this.requestRender();
	}

	setHexes(hexes: HexView[]) {
		this.hexByKey = new Map(hexes.map((h) => [hexKey(h.q, h.r), h]));
		this.requestRender();
	}

	upsertHex(hex: HexView) {
		this.hexByKey.set(hexKey(hex.q, hex.r), hex);
		this.requestRender();
	}

	setSelected(sel: { q: number; r: number } | null, color?: string) {
		this.selected = sel;
		if (color) this.selectedColor = color;
		this.requestRender();
	}

	setPeers(peers: Array<{ q: number; r: number; color: string }>) {
		this.peers = peers;
		this.requestRender();
	}

	focusOn(q: number, r: number) {
		const p = axialToPixel(q, r, HEX_SIZE);
		this.camX = p.x;
		this.camY = p.y;
		this.clampCamera();
		this.requestRender();
	}

	// ---- coordinate transforms -------------------------------------------

	private worldToScreen(wx: number, wy: number): { x: number; y: number } {
		return {
			x: (wx - this.camX) * this.zoom + this.cssWidth / 2,
			y: (wy - this.camY) * this.zoom + this.cssHeight / 2
		};
	}

	private screenToWorld(sx: number, sy: number): { x: number; y: number } {
		return {
			x: (sx - this.cssWidth / 2) / this.zoom + this.camX,
			y: (sy - this.cssHeight / 2) / this.zoom + this.camY
		};
	}

	// ---- camera limits ----------------------------------------------------

	private clampCamera() {
		const b = mapBounds(this.opts.width, this.opts.height);
		const margin = HEX_SIZE * 4;
		const minX = b.colMin * HEX_SIZE * 1.5 - margin;
		const maxX = b.colMax * HEX_SIZE * 1.5 + margin;
		const minY = b.rowMin * HEX_SIZE * SQRT3 - margin;
		const maxY = b.rowMax * HEX_SIZE * SQRT3 + margin;
		this.camX = Math.min(maxX, Math.max(minX, this.camX));
		this.camY = Math.min(maxY, Math.max(minY, this.camY));
	}

	// zooming out stops at roughly half the level span on screen, and never
	// below an absolute floor (small levels stop at 100%)
	private minZoom(): number {
		if (this.cssWidth === 0 || this.cssHeight === 0) return MIN_ZOOM;
		const b = mapBounds(this.opts.width, this.opts.height);
		const mapW = (b.colMax - b.colMin + 2) * HEX_SIZE * 1.5;
		const mapH = (b.rowMax - b.rowMin + 2) * HEX_SIZE * SQRT3;
		const fit = Math.min(this.cssWidth / mapW, this.cssHeight / mapH) * 0.95;
		return Math.min(1, Math.max(MIN_ZOOM, fit * 2));
	}

	private setZoom(next: number, pivotX: number, pivotY: number) {
		const z = Math.min(MAX_ZOOM, Math.max(this.minZoom(), next));
		if (z === this.zoom) return;
		// keep the world point under the pivot fixed while zooming
		const before = this.screenToWorld(pivotX, pivotY);
		this.zoom = z;
		const after = this.screenToWorld(pivotX, pivotY);
		this.camX += before.x - after.x;
		this.camY += before.y - after.y;
		this.clampCamera();
		this.requestRender();
	}

	// ---- input ------------------------------------------------------------

	// hex under a screen point, or null when outside the level bounds
	private hexAt(sx: number, sy: number): Axial | null {
		const w = this.screenToWorld(sx, sy);
		const a = pixelToAxial(w.x, w.y, HEX_SIZE);
		return inBounds(a.q, a.r, this.opts.width, this.opts.height) ? a : null;
	}

	private onPointerDown = (e: PointerEvent) => {
		try {
			this.canvas.setPointerCapture(e.pointerId);
		} catch {
			// synthetic events have no active pointer; capture is best-effort
		}
		this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });

		// reveal brush: a single-finger drag paints instead of panning
		if (this.mode === 'reveal' && this.pointers.size === 1) {
			this.downAt = null;
			const a = this.hexAt(e.offsetX, e.offsetY);
			this.painting = !!a;
			if (a) {
				this.lastPaintKey = hexKey(a.q, a.r);
				this.opts.onPaintStart?.(a.q, a.r);
			}
			return;
		}

		if (this.pointers.size === 1) {
			this.downAt = { x: e.offsetX, y: e.offsetY };
			this.dragging = false;
		} else if (this.pointers.size === 2) {
			this.painting = false; // a second finger means pan/zoom, not paint
			const [a, b] = [...this.pointers.values()];
			this.pinchStartDist = Math.hypot(a.x - b.x, a.y - b.y);
			this.pinchStartZoom = this.zoom;
			this.downAt = null; // a second finger means it is not a click
		}
	};

	// which hex is under the cursor; null when out of level bounds
	private updateHover(sx: number, sy: number) {
		const w = this.screenToWorld(sx, sy);
		const a = pixelToAxial(w.x, w.y, HEX_SIZE);
		const next = inBounds(a.q, a.r, this.opts.width, this.opts.height) ? a : null;
		const changed = next?.q !== this.hovered?.q || next?.r !== this.hovered?.r;
		if (changed) {
			this.hovered = next;
			this.opts.onHexHover?.(next);
			this.requestRender();
		}
	}

	private onPointerLeave = () => {
		if (this.hovered) {
			this.hovered = null;
			this.opts.onHexHover?.(null);
			this.requestRender();
		}
	};

	private onPointerMove = (e: PointerEvent) => {
		const prev = this.pointers.get(e.pointerId);

		// reveal brush: report each new hex the drag enters, once per cell
		if (this.mode === 'reveal' && this.painting && this.pointers.size === 1) {
			this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
			this.updateHover(e.offsetX, e.offsetY);
			const a = this.hexAt(e.offsetX, e.offsetY);
			if (a) {
				const k = hexKey(a.q, a.r);
				if (k !== this.lastPaintKey) {
					this.lastPaintKey = k;
					this.opts.onPaint?.(a.q, a.r);
				}
			}
			return;
		}

		if (!prev) {
			// no buttons down: plain mouse hover
			this.updateHover(e.offsetX, e.offsetY);
			return;
		}
		const cur = { x: e.offsetX, y: e.offsetY };
		this.pointers.set(e.pointerId, cur);

		if (this.pointers.size === 1) {
			if (this.downAt && Math.hypot(cur.x - this.downAt.x, cur.y - this.downAt.y) > 5) {
				this.dragging = true;
			}
			if (this.dragging) {
				this.camX -= (cur.x - prev.x) / this.zoom;
				this.camY -= (cur.y - prev.y) / this.zoom;
				this.clampCamera();
				this.requestRender();
			}
		} else if (this.pointers.size === 2) {
			const [a, b] = [...this.pointers.values()];
			const dist = Math.hypot(a.x - b.x, a.y - b.y);
			if (this.pinchStartDist > 0) {
				const midX = (a.x + b.x) / 2;
				const midY = (a.y + b.y) / 2;
				this.setZoom((this.pinchStartZoom * dist) / this.pinchStartDist, midX, midY);
			}
		}
	};

	private onPointerUp = (e: PointerEvent) => {
		this.pointers.delete(e.pointerId);
		if (this.pointers.size < 2) this.pinchStartDist = 0;

		// finishing a reveal-brush stroke: flush it once all fingers are up
		if (this.painting && this.pointers.size === 0) {
			this.painting = false;
			this.downAt = null;
			this.opts.onPaintEnd?.();
			return;
		}

		if (this.downAt && !this.dragging && this.pointers.size === 0) {
			const w = this.screenToWorld(e.offsetX, e.offsetY);
			const { q, r } = pixelToAxial(w.x, w.y, HEX_SIZE);
			// ignore clicks on the empty area outside the map bounds
			if (inBounds(q, r, this.opts.width, this.opts.height)) this.opts.onHexClick?.(q, r);
		}
		if (this.pointers.size === 0) {
			this.downAt = null;
			this.dragging = false;
		}
	};

	private onWheel = (e: WheelEvent) => {
		e.preventDefault();
		const factor = Math.exp(-e.deltaY * 0.0015);
		this.setZoom(this.zoom * factor, e.offsetX, e.offsetY);
		// zooming changes which hex sits under the cursor
		this.updateHover(e.offsetX, e.offsetY);
	};

	// ---- rendering ----------------------------------------------------------

	private handleResize() {
		const rect = this.canvas.getBoundingClientRect();
		if (rect.width === 0 || rect.height === 0) return;
		this.dpr = Math.min(window.devicePixelRatio || 1, 2);
		this.cssWidth = rect.width;
		this.cssHeight = rect.height;
		this.canvas.width = Math.round(rect.width * this.dpr);
		this.canvas.height = Math.round(rect.height * this.dpr);
		this.zoom = Math.max(this.zoom, this.minZoom());
		this.requestRender();
	}

	requestRender() {
		if (this.renderQueued || this.destroyed) return;
		this.renderQueued = true;
		requestAnimationFrame(() => {
			this.renderQueued = false;
			if (!this.destroyed) this.render();
		});
	}

	private render() {
		const ctx = this.ctx;
		ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
		ctx.clearRect(0, 0, this.cssWidth, this.cssHeight);

		// world-space rectangle currently on screen
		const tl = this.screenToWorld(0, 0);
		const br = this.screenToWorld(this.cssWidth, this.cssHeight);

		const screenHexR = HEX_SIZE * this.zoom;
		const drawIcons = screenHexR >= ICON_MIN_PX;
		const drawTitles = screenHexR >= TITLE_MIN_PX;
		const reveal = this.mode === 'reveal'; // tint cells by revealed state
		// titles are collected during pass 1 and drawn last, on top of every
		// border — otherwise neighbouring strokes and the selection outline
		// paint over the text
		const titles: Array<{ x: number; y: number; text: string; hasIcon: boolean }> = [];

		if (screenHexR < FOG_DETAIL_MIN_PX) {
			// far mode: fog and grid are two flat pattern fills, then only the
			// stored hexes are drawn on top — per-frame cost is independent of
			// how many cells are on screen, so panning stays smooth
			this.drawFogFar(tl, br);

			const b = mapBounds(this.opts.width, this.opts.height);
			const colLo = Math.max(b.colMin, Math.floor(tl.x / (HEX_SIZE * 1.5)) - 1);
			const colHi = Math.min(b.colMax, Math.ceil(br.x / (HEX_SIZE * 1.5)) + 1);
			const rowLo = Math.max(b.rowMin, Math.floor(tl.y / (HEX_SIZE * SQRT3)) - 1);
			const rowHi = Math.min(b.rowMax, Math.ceil(br.y / (HEX_SIZE * SQRT3)) + 1);
			for (const hex of this.hexByKey.values()) {
				// inline axialToOffset, allocation-free
				const col = hex.q;
				const row = hex.r + (hex.q - (hex.q & 1)) / 2;
				if (col < colLo || col > colHi || row < rowLo || row > rowHi) continue;
				this.drawContentHex(hex, screenHexR, drawIcons, drawTitles, titles);
			}
		} else {
			// near mode: walk every visible cell (allocation-free, mirrors the
			// axialsInRect math); unexplored cells accumulate into one path
			// that gets a single pattern fill and grid stroke
			const pad = HEX_SIZE;
			const b = mapBounds(this.opts.width, this.opts.height);
			const colLo = Math.max(b.colMin, Math.floor((tl.x - pad) / (HEX_SIZE * 1.5)) - 1);
			const colHi = Math.min(b.colMax, Math.ceil((br.x + pad) / (HEX_SIZE * 1.5)) + 1);
			const rowLo = Math.max(b.rowMin, Math.floor((tl.y - pad) / (HEX_SIZE * SQRT3)) - 1);
			const rowHi = Math.min(b.rowMax, Math.ceil((br.y + pad) / (HEX_SIZE * SQRT3)) + 1);

			const fogPath = new Path2D();
			let fogCount = 0;
			for (let col = colLo; col <= colHi; col++) {
				const rOff = (col - (col & 1)) / 2;
				for (let row = rowLo; row <= rowHi; row++) {
					const q = col;
					const r = row - rOff;
					const hex = this.hexByKey.get(hexKey(q, r));
					if (!hex) {
						this.addHexToPath(fogPath, q, r);
						fogCount++;
						continue;
					}
					this.drawContentHex(hex, screenHexR, drawIcons, drawTitles, titles);
				}
			}

			if (fogCount > 0) {
				const pattern = this.getFogPattern();
				if (pattern) {
					// the fog pans with the map but does not scale with zoom —
					// clouds keep their on-screen size at every zoom level
					const origin = this.worldToScreen(0, 0);
					const s = 1 / FOG_OVERSAMPLE;
					pattern.setTransform(this.setMatrix(s, s, origin.x, origin.y));
					ctx.fillStyle = pattern;
					ctx.fill(fogPath);
				} else {
					ctx.fillStyle = COLORS.cloudBase;
					ctx.fill(fogPath);
				}
				ctx.strokeStyle = COLORS.fogGrid;
				ctx.lineWidth = Math.max(1, this.zoom * 0.8);
				ctx.stroke(fogPath);
				// fog is hidden by definition — darken it with the reveal brush
				if (reveal) {
					ctx.fillStyle = COLORS.revealHiddenWash;
					ctx.fill(fogPath);
				}
			}
		}

		// selection outline width, shared by the local selection and peers so
		// every player's ring is the same size
		const selectWidth = Math.max(2, 3 * this.zoom * 0.75);

		// pass 2: other players' selections, outlined in each player's colour.
		// Drawn before the local selection so that when we share a hex, our own
		// colour (same size) paints over theirs.
		if (this.peers.length > 0) {
			ctx.lineWidth = selectWidth;
			for (const peer of this.peers) {
				this.tracePolygon(peer.q, peer.r);
				ctx.strokeStyle = peer.color;
				ctx.stroke();
			}
		}

		// hover and selection outlines above the hex borders
		if (
			this.hovered &&
			!(this.hovered.q === this.selected?.q && this.hovered.r === this.selected?.r)
		) {
			this.tracePolygon(this.hovered.q, this.hovered.r);
			ctx.strokeStyle = COLORS.hover;
			ctx.lineWidth = Math.max(1.5, 2 * this.zoom * 0.75);
			ctx.stroke();
		}
		if (this.selected) {
			this.tracePolygon(this.selected.q, this.selected.r);
			ctx.strokeStyle = this.selectedColor;
			ctx.lineWidth = selectWidth;
			ctx.stroke();
		}

		// pass 3: titles, always above every border
		if (titles.length > 0) {
			const fontPx = Math.max(10, Math.min(15, screenHexR * 0.26));
			ctx.font = `600 ${fontPx}px system-ui, sans-serif`;
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			const maxW = screenHexR * 1.6;
			for (const t of titles) {
				const text = this.ellipsize(ctx, t.text, maxW);
				const ty = t.y + (t.hasIcon ? screenHexR * 0.55 : 0);
				ctx.lineWidth = 3;
				ctx.strokeStyle = COLORS.titleHalo;
				ctx.strokeText(text, t.x, ty);
				ctx.fillStyle = COLORS.title;
				ctx.fillText(text, t.x, ty);
			}
		}

		this.drawMeasure();
		this.drawPings();
	}

	// expanding rings from each active ping's hex centre, fading as they grow
	private drawPings() {
		if (this.pings.length === 0) return;
		const ctx = this.ctx;
		const now = performance.now();
		const maxR = HEX_SIZE * PING_MAX_R * this.zoom;
		for (const p of this.pings) {
			const t = (now - p.start) / PING_MS;
			if (t < 0 || t >= 1) continue;
			const s = this.worldToScreen(p.x, p.y);
			// two rings, the second trailing, both easing outward and fading
			ctx.strokeStyle = p.color;
			for (const lag of [0, 0.18]) {
				const tt = t - lag;
				if (tt <= 0) continue;
				const eased = 1 - (1 - tt) * (1 - tt); // ease-out
				ctx.globalAlpha = (1 - tt) * 0.9;
				ctx.lineWidth = Math.max(2, 3 * this.zoom * 0.75) * (1 - tt);
				ctx.beginPath();
				ctx.arc(s.x, s.y, Math.max(1, eased * maxR), 0, Math.PI * 2);
				ctx.stroke();
			}
		}
		ctx.globalAlpha = 1;
	}

	// the measuring polyline: a line through the clicked hex centers, dots at
	// each point, and a distance label on each segment
	private drawMeasure() {
		const pts = this.measurePoints;
		if (pts.length === 0) return;
		const ctx = this.ctx;
		const screen = pts.map((p) => {
			const c = axialToPixel(p.q, p.r, HEX_SIZE);
			return this.worldToScreen(c.x, c.y);
		});

		const hov = this.hovered;
		let hoverScreen: { x: number; y: number } | null = null;
		if (hov) {
			const c = axialToPixel(hov.q, hov.r, HEX_SIZE);
			hoverScreen = this.worldToScreen(c.x, c.y);
		}

		ctx.strokeStyle = COLORS.measure;
		ctx.lineWidth = Math.max(2, 2.5 * this.zoom * 0.75);
		ctx.lineJoin = 'round';
		ctx.lineCap = 'round';
		ctx.beginPath();
		screen.forEach((s, i) => (i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y)));
		if (hoverScreen != null)
		{
			ctx.lineTo(hoverScreen.x, hoverScreen.y);
		}
		ctx.stroke();

		const dotR = Math.max(3, 3.5 * this.zoom * 0.6);
		ctx.fillStyle = COLORS.measure;
		for (const s of screen) {
			ctx.beginPath();
			ctx.arc(s.x, s.y, dotR, 0, Math.PI * 2);
			ctx.fill();
		}

		ctx.font = '600 12px system-ui, sans-serif';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		for (let i = 0; i < pts.length - 1; i++) {
			const label = formatDistance(hexDistance(pts[i], pts[i + 1]), this.measureScale);
			const mx = (screen[i].x + screen[i + 1].x) / 2;
			const my = (screen[i].y + screen[i + 1].y) / 2;
			const w = ctx.measureText(label).width + 12;
			ctx.fillStyle = COLORS.measureLabelBg;
			ctx.fillRect(mx - w / 2, my - 9, w, 18);
			ctx.fillStyle = COLORS.measure;
			ctx.fillText(label, mx, my);
		}

		if (hov && hoverScreen != null)
		{
			const label = formatDistance(hexDistance(pts[pts.length - 1], hov), this.measureScale);
			const mx = (screen[pts.length - 1].x + hoverScreen.x) / 2;
			const my = (screen[pts.length - 1].y + hoverScreen.y) / 2;
			const w = ctx.measureText(label).width + 12;
			ctx.fillStyle = COLORS.measureLabelBg;
			ctx.fillRect(mx - w / 2, my - 9, w, 18);
			ctx.fillStyle = COLORS.measure;
			ctx.fillText(label, mx, my);
		}
	}

	// trace a hex outline; `scale` < 1 insets the polygon toward its center
	private tracePolygon(q: number, r: number, scale = 1) {
		const ctx = this.ctx;
		const k = this.zoom;
		const ox = this.cssWidth / 2 - this.camX * k;
		const oy = this.cssHeight / 2 - this.camY * k;
		const cx = HEX_SIZE * 1.5 * q;
		const cy = HEX_SIZE * (SQRT3 * 0.5 * q + SQRT3 * r);
		ctx.beginPath();
		ctx.moveTo((cx + CORNER_DX[0] * scale) * k + ox, (cy + CORNER_DY[0] * scale) * k + oy);
		for (let i = 1; i < 6; i++) {
			ctx.lineTo((cx + CORNER_DX[i] * scale) * k + ox, (cy + CORNER_DY[i] * scale) * k + oy);
		}
		ctx.closePath();
	}

	private ellipsize(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
		if (ctx.measureText(text).width <= maxW) return text;
		let lo = 0;
		let hi = text.length;
		while (lo < hi) {
			const mid = Math.ceil((lo + hi) / 2);
			if (ctx.measureText(text.slice(0, mid) + '…').width <= maxW) lo = mid;
			else hi = mid - 1;
		}
		return lo === 0 ? '' : text.slice(0, lo) + '…';
	}

	// readable icon color for light hex fills
	private iconColor(fill: string | null): string {
		if (!fill) return COLORS.icon;
		const n = parseInt(fill.slice(1), 16);
		const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
		return lum > 140 ? 'rgba(20, 22, 30, 0.85)' : COLORS.icon;
	}

	// fill style for a hex with no colour: the same cloud motif as the fog,
	// world-anchored and zoom-independent so it blends seamlessly with the
	// surrounding unexplored hexes
	private fogFill(): string | CanvasPattern {
		const pattern = this.getFogPattern();
		if (!pattern) return COLORS.cloudBase;
		const origin = this.worldToScreen(0, 0);
		const s = 1 / FOG_OVERSAMPLE;
		pattern.setTransform(this.setMatrix(s, s, origin.x, origin.y));
		return pattern;
	}

	// one hex with data: fill, border, icon, link ring, GM veil; titles are
	// collected by the caller and drawn last
	private drawContentHex(
		hex: HexView,
		screenHexR: number,
		drawIcons: boolean,
		drawTitles: boolean,
		titles: Array<{ x: number; y: number; text: string; hasIcon: boolean }>
	) {
		const ctx = this.ctx;
		// inline center transform, allocation-free
		const k = this.zoom;
		const sx = HEX_SIZE * 1.5 * hex.q * k + (this.cssWidth / 2 - this.camX * k);
		const sy =
			HEX_SIZE * (SQRT3 * 0.5 * hex.q + SQRT3 * hex.r) * k +
			(this.cssHeight / 2 - this.camY * k);
		const s = { x: sx, y: sy };

		this.tracePolygon(hex.q, hex.r);
		// no colour → render the cloud motif so the hex blends with the fog
		ctx.fillStyle = hex.color ?? this.fogFill();
		ctx.fill();
		ctx.strokeStyle = COLORS.stroke;
		ctx.lineWidth = Math.max(1, this.zoom);
		ctx.stroke();

		if (drawIcons && hex.icon) {
			const p = iconPath(hex.icon);
			if (p) {
				ctx.save();
				// icon paths live in a 24x24 box; center and scale to the hex
				const iconScale = (screenHexR * 1.1) / 24;
				ctx.translate(s.x - 12 * iconScale, s.y - 12 * iconScale - (drawTitles ? screenHexR * 0.12 : 0));
				ctx.scale(iconScale, iconScale);
				ctx.strokeStyle = this.iconColor(hex.color);
				ctx.lineWidth = 1.7;
				ctx.lineCap = 'round';
				ctx.lineJoin = 'round';
				ctx.stroke(p);
				ctx.restore();
			}
		}

		if (drawTitles && hex.title) {
			titles.push({ x: s.x, y: s.y, text: hex.title, hasIcon: !!hex.icon });
		}

		// link indicator: small ring in the top-right corner
		if (hex.link && screenHexR >= ICON_MIN_PX) {
			ctx.beginPath();
			ctx.arc(s.x + screenHexR * 0.52, s.y - screenHexR * 0.52, screenHexR * 0.16, 0, Math.PI * 2);
			ctx.strokeStyle = COLORS.link;
			ctx.lineWidth = Math.max(1.5, screenHexR * 0.06);
			ctx.stroke();
		}

		// reveal brush active: show state with luminance + an opaque ring so it
		// reads over any hex colour. Hidden hexes darken; revealed ones keep
		// their colour and get a bright inset ring.
		if (this.mode === 'reveal') {
			if (hex.revealed) {
				this.tracePolygon(hex.q, hex.r, 0.8);
				ctx.strokeStyle = COLORS.revealMark;
				ctx.lineWidth = Math.max(2, 2.5 * this.zoom * 0.75);
				ctx.stroke();
			} else {
				this.tracePolygon(hex.q, hex.r);
				ctx.fillStyle = COLORS.revealHiddenWash;
				ctx.fill();
			}
		} else if (this.opts.showUnrevealed && !hex.revealed) {
			// GM view: hex exists but players still see fog — drape a veil
			this.tracePolygon(hex.q, hex.r);
			ctx.fillStyle = 'rgba(160, 170, 200, 0.22)';
			ctx.fill();
		}
	}

	// far mode: clip the viewport to the level's world rectangle and lay
	// down two pattern fills — clouds (fixed screen size) and the hex grid
	private drawFogFar(tl: { x: number; y: number }, br: { x: number; y: number }) {
		const ctx = this.ctx;
		const b = mapBounds(this.opts.width, this.opts.height);
		// world-space bounding box of the level, including hex corners and
		// the odd-column vertical offset
		const xMin = b.colMin * HEX_SIZE * 1.5 - HEX_SIZE;
		const xMax = b.colMax * HEX_SIZE * 1.5 + HEX_SIZE;
		const yMin = b.rowMin * HEX_SIZE * SQRT3 - (HEX_SIZE * SQRT3) / 2;
		const yMax = (b.rowMax + 1) * HEX_SIZE * SQRT3;

		const x0 = Math.max(xMin, tl.x);
		const y0 = Math.max(yMin, tl.y);
		const x1 = Math.min(xMax, br.x);
		const y1 = Math.min(yMax, br.y);
		if (x0 >= x1 || y0 >= y1) return;

		const p0 = this.worldToScreen(x0, y0);
		const p1 = this.worldToScreen(x1, y1);
		const origin = this.worldToScreen(0, 0);

		const cloud = this.getFogPattern();
		if (cloud) {
			const s = 1 / FOG_OVERSAMPLE;
			cloud.setTransform(this.setMatrix(s, s, origin.x, origin.y));
			ctx.fillStyle = cloud;
		} else {
			ctx.fillStyle = COLORS.cloudBase;
		}
		ctx.fillRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);

		const grid = this.getGridPattern();
		if (grid) {
			// stretch the bucketed tile to the exact current zoom so the grid
			// stays aligned with hex positions across the whole viewport
			const sx = (HEX_SIZE * 3 * this.zoom) / this.gridTileW;
			const sy = (HEX_SIZE * SQRT3 * this.zoom) / this.gridTileH;
			grid.setTransform(this.setMatrix(sx, sy, origin.x, origin.y));
			ctx.fillStyle = grid;
			ctx.fillRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
		}

		// far-mode reveal brush: darken the hidden area (revealed content hexes
		// keep their colour and get a ring on top in drawContentHex)
		if (this.mode === 'reveal') {
			ctx.fillStyle = COLORS.revealHiddenWash;
			ctx.fillRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
		}
	}

	// setTransform copies the values out, so one scratch matrix serves every
	// pattern in the frame
	private setMatrix(a: number, d: number, e: number, f: number): DOMMatrix {
		const m = this.patternMatrix;
		m.a = a;
		m.b = 0;
		m.c = 0;
		m.d = d;
		m.e = e;
		m.f = f;
		return m;
	}

	// one lattice period of hex grid lines (two columns), stroked into a
	// small tile and repeated as a pattern. Rebuilt only when the zoom
	// bucket or device pixel ratio changes.
	private getGridPattern(): CanvasPattern | null {
		const bucket = Math.max(0.02, Math.round(this.zoom * 50) / 50);
		if (this.gridPattern && this.gridPatternZoom === bucket && this.gridPatternDpr === this.dpr) {
			return this.gridPattern;
		}

		const periodW = HEX_SIZE * 3;
		const periodH = HEX_SIZE * SQRT3;
		const w = Math.max(2, Math.round(periodW * bucket * this.dpr));
		const h = Math.max(2, Math.round(periodH * bucket * this.dpr));
		const tile = document.createElement('canvas');
		tile.width = w;
		tile.height = h;
		const g = tile.getContext('2d');
		if (!g) return null;
		// draw in world units, scaled so the tile spans exactly one period
		g.scale(w / periodW, h / periodH);
		g.strokeStyle = COLORS.fogGrid;
		// the tile is displayed scaled by ~zoom, so pre-divide to land at the
		// same on-screen width the near-mode grid stroke uses
		g.lineWidth = Math.max(1, this.zoom * 0.8) / this.zoom;

		for (let col = -1; col <= 2; col++) {
			for (let row = -1; row <= 1; row++) {
				const cx = col * HEX_SIZE * 1.5;
				const cy = row * HEX_SIZE * SQRT3 + (((col % 2) + 2) % 2) * ((HEX_SIZE * SQRT3) / 2);
				g.beginPath();
				for (let i = 0; i < 6; i++) {
					const a = (Math.PI / 3) * i;
					const x = cx + HEX_SIZE * Math.cos(a);
					const y = cy + HEX_SIZE * Math.sin(a);
					if (i === 0) g.moveTo(x, y);
					else g.lineTo(x, y);
				}
				g.closePath();
				g.stroke();
			}
		}

		this.gridPattern = this.ctx.createPattern(tile, 'repeat');
		this.gridPatternZoom = bucket;
		this.gridPatternDpr = this.dpr;
		this.gridTileW = w;
		this.gridTileH = h;
		return this.gridPattern;
	}

	// like tracePolygon, but appends into a shared Path2D
	private addHexToPath(path: Path2D, q: number, r: number) {
		const k = this.zoom;
		const ox = this.cssWidth / 2 - this.camX * k;
		const oy = this.cssHeight / 2 - this.camY * k;
		const cx = HEX_SIZE * 1.5 * q;
		const cy = HEX_SIZE * (SQRT3 * 0.5 * q + SQRT3 * r);
		path.moveTo((cx + CORNER_DX[0]) * k + ox, (cy + CORNER_DY[0]) * k + oy);
		for (let i = 1; i < 6; i++) {
			path.lineTo((cx + CORNER_DX[i]) * k + ox, (cy + CORNER_DY[i]) * k + oy);
		}
		path.closePath();
	}

	// One seamless cloud tile, rendered once and pattern-filled over the
	// fog. Cloud clusters are placed, scaled and rotated by a seeded
	// generator (same look every load), and every cloud is drawn again at
	// the eight wrap-around offsets so the tile tessellates without seams.
	private getFogPattern(): CanvasPattern | null {
		if (this.fogPattern) return this.fogPattern;

		const px = FOG_TILE * FOG_OVERSAMPLE;
		const tile = document.createElement('canvas');
		tile.width = px;
		tile.height = px;
		const g = tile.getContext('2d');
		if (!g) return null;

		g.fillStyle = COLORS.cloudBase;
		g.fillRect(0, 0, px, px);

		// small deterministic PRNG (LCG) so the fog looks identical everywhere
		let seed = 0x2f6e2b1;
		const rnd = () => {
			seed = (seed * 1664525 + 1013904223) >>> 0;
			return seed / 0x100000000;
		};

		const layers: Array<{ count: number; color: string; scale: number }> = [
			{ count: 38, color: COLORS.cloudPuff, scale: 1 },
			{ count: 22, color: COLORS.cloudWisp, scale: 0.6 }
		];
		for (const layer of layers) {
			g.fillStyle = layer.color;
			for (let i = 0; i < layer.count; i++) {
				const x = rnd() * px;
				const y = rnd() * px;
				const scale = (0.7 + rnd() * 0.8) * layer.scale * FOG_OVERSAMPLE;
				const rot = rnd() * Math.PI * 2;
				// draw at the eight wrap-around offsets too, so edges tile
				for (const dx of [-px, 0, px]) {
					for (const dy of [-px, 0, px]) {
						this.drawCloud(g, x + dx, y + dy, scale, rot);
					}
				}
			}
		}

		this.fogPattern = this.ctx.createPattern(tile, 'repeat');
		return this.fogPattern;
	}

	// a lumpy cloud silhouette: overlapping circles around an off-center
	// spine, so rotation actually changes its look
	private drawCloud(g: CanvasRenderingContext2D, x: number, y: number, scale: number, rot: number) {
		g.save();
		g.translate(x, y);
		g.rotate(rot);
		g.scale(scale, scale);
		g.beginPath();
		g.arc(-22, 4, 14, 0, Math.PI * 2);
		g.arc(-8, -8, 18, 0, Math.PI * 2);
		g.arc(10, -2, 15, 0, Math.PI * 2);
		g.arc(22, 8, 11, 0, Math.PI * 2);
		g.arc(-2, 8, 16, 0, Math.PI * 2);
		g.fill();
		g.restore();
	}
}
