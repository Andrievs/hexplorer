// Built-in vector icons for hexes. Each is an SVG path in a 24x24 box,
// drawn as strokes (no fills) so they stay crisp at any zoom — the canvas
// renderer turns them into Path2D objects and scales them to the hex size.

export const HEX_ICONS: Record<string, string> = {
	mountain: 'M2 20 L8 7 L11.5 14 M9.5 17 L14 8 L21 20',
	forest: 'M12 4 L7 12 H10 L6 18 H11 M12 4 L17 12 H14 L18 18 H13 M12 18 V21',
	water: 'M3 10 Q6 7 9 10 T15 10 T21 10 M3 15 Q6 12 9 15 T15 15 T21 15',
	city: 'M3 20 H21 M5 20 V10 H10 V20 M10 14 V6 H16 V20 M16 11 H19 V20 M7 13 H8 M12 9 H14 M12 12 H14',
	town: 'M3 20 H21 M5 20 V13 L9 9 L13 13 V20 M13 20 V15 L16 12 L19 15 V20',
	castle: 'M5 20 V7 M5 9 H9 M9 7 V9 M9 9 H11 M13 9 H15 M15 7 V9 M15 9 H19 M19 20 V7 M5 7 V9 M19 7 V9 M5 20 H19 M10 20 V15 A2 2 0 0 1 14 15 V20 M5 7 H7 M9 7 H15 M17 7 H19',
	dungeon: 'M4 20 V12 A8 8 0 0 1 20 12 V20 M4 20 H20 M9 20 V13 M12 20 V12 M15 20 V13',
	portal: 'M12 3 A7 9 0 1 0 12 21 A7 9 0 1 0 12 3 M12 7 A3 4 0 1 0 12 15',
	camp: 'M3 20 L12 5 L21 20 M8 20 L12 12.5 L16 20 M3 20 H21',
	ruins: 'M4 20 V10 M7 20 V12 M4 10 L8 8 M11 20 V9 L15 7 M18 20 V12 L21 11 M2 20 H22',
	cave: 'M3 20 A9 9 0 0 1 21 20 M8 20 A4 4 0 0 1 16 20 M3 20 H21',
	swamp: 'M4 16 H9 M6 12 H11 M13 12 H18 M15 16 H20 M8 12 V7 M16 12 V5 M3 20 Q7 18 12 20 T21 20',
	desert: 'M2 17 Q7 10 12 16 Q16 11 22 16 M5 20 H19 M15 6 A2 2 0 1 0 15 10 A2 2 0 1 0 15 6',
	ship: 'M4 14 H20 L17 19 H7 Z M12 14 V4 M12 4 L18 10 H12 M6 11 H10',
	star: 'M12 4 L14 10 L20 10 L15 13.5 L17 20 L12 16 L7 20 L9 13.5 L4 10 L10 10 Z',
	skull:
		'M7 17 A8 8 0 1 1 17 17 L16 20 L14.5 21 L13 20 L12 21 L11 20 L9.5 21 L8 20 Z M6.2 10 a2.3 2.3 0 1 0 4.6 0 a2.3 2.3 0 1 0 -4.6 0 M13.2 10 a2.3 2.3 0 1 0 4.6 0 a2.3 2.3 0 1 0 -4.6 0 M11 13.5 L12 15 L13 13.5'
};

export const ICON_NAMES = Object.keys(HEX_ICONS);

export function isValidIcon(name: string): boolean {
	return Object.prototype.hasOwnProperty.call(HEX_ICONS, name);
}
