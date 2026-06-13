// A map's scale: the real-world distance between adjacent hex centers.
// Used to label measured distances and shown on the world hub.

export const SCALE_UNITS = ['mi', 'ft', 'km', 'm'] as const;
export type ScaleUnit = (typeof SCALE_UNITS)[number];

export interface MapScale {
	amount: number;
	unit: ScaleUnit;
}

// trim to at most 2 decimals without trailing zeros (1.50 → "1.5", 18 → "18")
function fmt(n: number): string {
	return Number(n.toFixed(2)).toString();
}

// short label for a map's scale, e.g. "6 mi/hex"
export function scaleLabel(amount: number, unit: ScaleUnit): string {
	return `${fmt(amount)} ${unit}/hex`;
}

// distance spanning `hexes` steps, e.g. 3 hexes at 6 mi/hex → "18 mi".
// With no scale, falls back to a hex count ("3 hex").
export function formatDistance(hexes: number, scale: MapScale | null): string {
	if (!scale) return `${hexes} hex`;
	return `${fmt(hexes * scale.amount)} ${scale.unit}`;
}
