// Canvas2D hex map renderer. Performance rules that keep this fast on old
// phones:
//  - draws only when something changed (no animation loop)
//  - draws only hexes that intersect the viewport (culling)
//  - level-of-detail: titles and icons are skipped when hexes are tiny
//  - the cloud (fog) hex is pre-rendered to an offscreen sprite once per
//    zoom bucket and stamped with drawImage, not re-drawn path by path

import {
	axialToPixel,
	axialsInRect,
	hexCorners,
	inBounds,
	levelBounds,
	pixelToAxial,
	SQRT3,
	type Axial
} from '$lib/hex';
import { HEX_ICONS } from '$lib/icons';
import type { HexView } from '$lib/types';

export interface RendererOptions {
	width: number; // level width in hexes
	height: number; // level height in hexes
	showUnrevealed: boolean; // GM/editor view
	onHexClick?: (q: number, r: number) => void;
	onHexHover?: (hex: Axial | null) => void;
}

const HEX_SIZE = 36; // hex corner radius in world units
const MIN_ZOOM = 0.05; // hard floor; the real limit fits the level to the viewport
const MAX_ZOOM = 4;
const ICON_MIN_PX = 13; // smallest on-screen hex radius that still draws icons
const TITLE_MIN_PX = 22;
// fog texture: 'rhombus' = rhombille (tumbling blocks) layout, repetition is
// hard to spot; 'square' = plain square tile (the earlier look)
const FOG_STYLE: 'rhombus' | 'square' = 'square';
const FOG_TILE = 512; // square style: world units covered by one cloud tile
const RHOMB_R = 180; // rhombus style: hexagon circumradius in world units
const FOG_OVERSAMPLE = 2; // square tile pixels per world unit, for sharpness when zoomed in
const RHOMB_OVERSAMPLE = 1.5; // rhombus tile is larger, trade a little sharpness for memory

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
	link: '#7fa7e0'
};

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

function hexKey(q: number, r: number): string {
	return `${q},${r}`;
}

export class HexMapRenderer {
	private canvas: HTMLCanvasElement;
	private ctx: CanvasRenderingContext2D;
	private opts: RendererOptions;

	private hexByKey = new Map<string, HexView>();
	private selected: { q: number; r: number } | null = null;
	private hovered: Axial | null = null;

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
	private fogPxPerUnit = FOG_OVERSAMPLE; // tile pixels per world unit, set by the tile builder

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
		canvas.addEventListener('pointerdown', this.onPointerDown);
		canvas.addEventListener('pointermove', this.onPointerMove);
		canvas.addEventListener('pointerup', this.onPointerUp);
		canvas.addEventListener('pointercancel', this.onPointerUp);
		canvas.addEventListener('pointerleave', this.onPointerLeave);
		canvas.addEventListener('wheel', this.onWheel, { passive: false });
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
	}

	setHexes(hexes: HexView[]) {
		this.hexByKey = new Map(hexes.map((h) => [hexKey(h.q, h.r), h]));
		this.requestRender();
	}

	upsertHex(hex: HexView) {
		this.hexByKey.set(hexKey(hex.q, hex.r), hex);
		this.requestRender();
	}

	setSelected(sel: { q: number; r: number } | null) {
		this.selected = sel;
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
		const b = levelBounds(this.opts.width, this.opts.height);
		const margin = HEX_SIZE * 4;
		const minX = b.colMin * HEX_SIZE * 1.5 - margin;
		const maxX = b.colMax * HEX_SIZE * 1.5 + margin;
		const minY = b.rowMin * HEX_SIZE * SQRT3 - margin;
		const maxY = b.rowMax * HEX_SIZE * SQRT3 + margin;
		this.camX = Math.min(maxX, Math.max(minX, this.camX));
		this.camY = Math.min(maxY, Math.max(minY, this.camY));
	}

	// zooming out stops once the whole level fits on screen (small levels
	// stop at 100% — beyond that there is nothing more to see)
	private minZoom(): number {
		if (this.cssWidth === 0 || this.cssHeight === 0) return MIN_ZOOM;
		const b = levelBounds(this.opts.width, this.opts.height);
		const levelW = (b.colMax - b.colMin + 2) * HEX_SIZE * 1.5;
		const levelH = (b.rowMax - b.rowMin + 2) * HEX_SIZE * SQRT3;
		const fit = Math.min(this.cssWidth / levelW, this.cssHeight / levelH) * 0.95;
		return Math.min(1, Math.max(MIN_ZOOM, fit));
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

	private onPointerDown = (e: PointerEvent) => {
		try {
			this.canvas.setPointerCapture(e.pointerId);
		} catch {
			// synthetic events have no active pointer; capture is best-effort
		}
		this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
		if (this.pointers.size === 1) {
			this.downAt = { x: e.offsetX, y: e.offsetY };
			this.dragging = false;
		} else if (this.pointers.size === 2) {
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
		if (this.downAt && !this.dragging && this.pointers.size === 0) {
			const w = this.screenToWorld(e.offsetX, e.offsetY);
			const { q, r } = pixelToAxial(w.x, w.y, HEX_SIZE);
			this.opts.onHexClick?.(q, r);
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
		const pad = HEX_SIZE;
		const visible = axialsInRect(
			tl.x - pad,
			tl.y - pad,
			br.x + pad,
			br.y + pad,
			HEX_SIZE,
			this.opts.width,
			this.opts.height
		);

		const screenHexR = HEX_SIZE * this.zoom;
		const drawIcons = screenHexR >= ICON_MIN_PX;
		const drawTitles = screenHexR >= TITLE_MIN_PX;
		// titles are collected during pass 1 and drawn last, on top of every
		// border — otherwise neighbouring strokes and the selection outline
		// paint over the text
		const titles: Array<{ x: number; y: number; text: string; hasIcon: boolean }> = [];
		// all unexplored hexes accumulate into one path, then get a single
		// pattern fill (the tessellating cloud) and one grid stroke
		const fogPath = new Path2D();
		let fogCount = 0;

		// pass 1: hex bodies
		for (const { q, r } of visible) {
			const hex = this.hexByKey.get(hexKey(q, r));
			const center = axialToPixel(q, r, HEX_SIZE);
			const s = this.worldToScreen(center.x, center.y);

			if (!hex) {
				this.addHexToPath(fogPath, q, r);
				fogCount++;
				continue;
			}

			this.tracePolygon(q, r);
			ctx.fillStyle = hex.color ?? COLORS.defaultFill;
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

			// GM view: hex exists but players still see fog — drape a veil
			if (this.opts.showUnrevealed && !hex.revealed) {
				this.tracePolygon(q, r);
				ctx.fillStyle = 'rgba(160, 170, 200, 0.22)';
				ctx.fill();
			}
		}

		// fog: one tessellating pattern fill across all unexplored hexes,
		// anchored in world space so it pans and zooms with the map, with the
		// empty hex grid stroked on top
		if (fogCount > 0) {
			const pattern = this.getFogPattern();
			if (pattern) {
				// the fog pans with the map but does not scale with zoom —
				// clouds keep their on-screen size at every zoom level
				const origin = this.worldToScreen(0, 0);
				const s = 1 / this.fogPxPerUnit;
				pattern.setTransform(new DOMMatrix([s, 0, 0, s, origin.x, origin.y]));
				ctx.fillStyle = pattern;
				ctx.fill(fogPath);
			} else {
				ctx.fillStyle = COLORS.cloudBase;
				ctx.fill(fogPath);
			}
			ctx.strokeStyle = COLORS.fogGrid;
			ctx.lineWidth = Math.max(1, this.zoom * 0.8);
			ctx.stroke(fogPath);
		}

		// pass 2: hover and selection outlines above the hex borders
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
			ctx.strokeStyle = COLORS.selected;
			ctx.lineWidth = Math.max(2, 3 * this.zoom * 0.75);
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
	}

	private tracePolygon(q: number, r: number) {
		const ctx = this.ctx;
		const corners = hexCorners(q, r, HEX_SIZE);
		ctx.beginPath();
		corners.forEach((c, i) => {
			const s = this.worldToScreen(c.x, c.y);
			if (i === 0) ctx.moveTo(s.x, s.y);
			else ctx.lineTo(s.x, s.y);
		});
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

	// like tracePolygon, but appends into a shared Path2D
	private addHexToPath(path: Path2D, q: number, r: number) {
		const corners = hexCorners(q, r, HEX_SIZE);
		corners.forEach((c, i) => {
			const s = this.worldToScreen(c.x, c.y);
			if (i === 0) path.moveTo(s.x, s.y);
			else path.lineTo(s.x, s.y);
		});
		path.closePath();
	}

	// The fog texture is rendered once into a seamless tile and pattern-
	// filled. Two builders exist — switch with FOG_STYLE above:
	//  - 'rhombus': rhombille ("tumbling blocks") layout; one cloud cell is
	//    stamped per rhombus in 3 rotations × flips × content variants, so
	//    the repetition is much harder for the eye to lock onto
	//  - 'square': plain square tile of scattered clouds
	private getFogPattern(): CanvasPattern | null {
		if (this.fogPattern) return this.fogPattern;
		const tile = FOG_STYLE === 'rhombus' ? this.buildRhombusTile() : this.buildSquareTile();
		if (!tile) return null;
		this.fogPattern = this.ctx.createPattern(tile, 'repeat');
		return this.fogPattern;
	}

	// small deterministic PRNG (LCG) so the fog looks identical everywhere
	private static makeRnd(seed: number): () => number {
		let s = seed >>> 0;
		return () => {
			s = (s * 1664525 + 1013904223) >>> 0;
			return s / 0x100000000;
		};
	}

	private buildSquareTile(): HTMLCanvasElement | null {
		this.fogPxPerUnit = FOG_OVERSAMPLE;
		const px = FOG_TILE * FOG_OVERSAMPLE;
		const tile = document.createElement('canvas');
		tile.width = px;
		tile.height = px;
		const g = tile.getContext('2d');
		if (!g) return null;

		g.fillStyle = COLORS.cloudBase;
		g.fillRect(0, 0, px, px);

		const rnd = HexMapRenderer.makeRnd(0x2f6e2b1);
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
		return tile;
	}

	// Rhombille layout: hexagons of circumradius RHOMB_R, each split into
	// three 60°/120° rhombi meeting at the hexagon center (connect the
	// center to every other corner). All rhombi are one canonical cell in
	// different rotations, so cloud content authored once per variant can be
	// stamped into every slot with a per-slot rotation, 180° flip and
	// variant choice. Slot choices are hashed from the wrapped grid indices,
	// which keeps opposite tile edges identical (seamless repeat).
	private buildRhombusTile(): HTMLCanvasElement | null {
		this.fogPxPerUnit = RHOMB_OVERSAMPLE;
		const R = RHOMB_R;
		const COLS = 4; // hexagon columns per tile — must be even to wrap
		const ROWS = 3;
		const w = 1.5 * R * COLS;
		const h = SQRT3 * R * ROWS;
		const tile = document.createElement('canvas');
		tile.width = Math.round(w * RHOMB_OVERSAMPLE);
		tile.height = Math.round(h * RHOMB_OVERSAMPLE);
		const g = tile.getContext('2d');
		if (!g) return null;
		g.scale(RHOMB_OVERSAMPLE, RHOMB_OVERSAMPLE);

		g.fillStyle = COLORS.cloudBase;
		g.fillRect(0, 0, w, h);

		const rnd = HexMapRenderer.makeRnd(0x51d3a7);

		// per-slot deterministic choice that survives index wrapping
		const hash = (a: number, b: number, c: number) => {
			let s = (Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263) ^ Math.imul(c + 1, 974711)) >>> 0;
			s = Math.imul(s ^ (s >>> 13), 1274126177) >>> 0;
			return ((s ^ (s >>> 16)) >>> 0) / 0x100000000;
		};

		// author a few cloud cells in rhombus-local (s, t) coordinates;
		// clusters stay inside the cell so rotated stamps never tear
		const variants: Array<Array<{ s: number; t: number; scale: number; rot: number; wisp: boolean }>> = [];
		for (let v = 0; v < 3; v++) {
			const clouds = [];
			const n = 18 + Math.floor(rnd() * 5);
			for (let i = 0; i < n; i++) {
				// keep the cluster inside the cell: the closer to an edge,
				// the smaller it must be (edge distance ≈ min margin × cell height)
				const s = 0.14 + rnd() * 0.72;
				const t = 0.14 + rnd() * 0.72;
				const margin = Math.min(s, 1 - s, t, 1 - t) * SQRT3 * 0.5 * RHOMB_R;
				clouds.push({
					s,
					t,
					scale: Math.min(0.34 + rnd() * 0.46, margin / 42),
					rot: rnd() * Math.PI * 2,
					wisp: rnd() < 0.35
				});
			}
			variants.push(clouds);
		}

		// rhombus basis: A = corner at 0°, B = corner at 120°; cell center
		// sits at (A + B) / 2 from the hexagon center
		for (let col = -1; col <= COLS; col++) {
			for (let row = -1; row <= ROWS; row++) {
				const cx = col * 1.5 * R;
				const cy = row * SQRT3 * R + (((col % 2) + 2) % 2) * (SQRT3 / 2) * R;
				const wc = ((col % COLS) + COLS) % COLS;
				const wr = ((row % ROWS) + ROWS) % ROWS;
				for (let k = 0; k < 3; k++) {
					const variant = variants[Math.floor(hash(wc, wr, k) * variants.length)];
					const flip = hash(wc, wr, k + 7) < 0.5;
					g.save();
					g.translate(cx, cy);
					g.rotate((k * 2 * Math.PI) / 3);
					g.translate(R / 4, (SQRT3 / 4) * R);
					if (flip) g.rotate(Math.PI);
					for (const cl of variant) {
						g.fillStyle = cl.wisp ? COLORS.cloudWisp : COLORS.cloudPuff;
						const lx = (cl.s - 0.5) * R + (cl.t - 0.5) * (-R / 2);
						const ly = (cl.t - 0.5) * ((SQRT3 / 2) * R);
						this.drawCloud(g, lx, ly, cl.scale, cl.rot);
					}
					g.restore();
				}
			}
		}

		// sparse small wisps across the whole tile (wrap-around) to soften
		// the cloud-free channels along the rhombus edges
		for (let i = 0; i < 90; i++) {
			const x = rnd() * w;
			const y = rnd() * h;
			const scale = 0.16 + rnd() * 0.22;
			const rot = rnd() * Math.PI * 2;
			g.fillStyle = rnd() < 0.5 ? COLORS.cloudPuff : COLORS.cloudWisp;
			for (const dx of [-w, 0, w]) {
				for (const dy of [-h, 0, h]) {
					this.drawCloud(g, x + dx, y + dy, scale, rot);
				}
			}
		}

		return tile;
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
