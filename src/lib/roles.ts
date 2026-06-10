// Roles and their capabilities. Shared by client (to show/hide UI) and
// server (to actually enforce — the client checks are cosmetic only).

export const ROLES = ['owner', 'gm', 'editor', 'player', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

// Can change hex content (title, color, icon, public description).
export function canEditHexes(role: Role): boolean {
	return role === 'owner' || role === 'gm' || role === 'editor';
}

// Can see unrevealed hexes (world builders need to see the whole map).
export function canSeeUnrevealed(role: Role): boolean {
	return canEditHexes(role);
}

// Can see and edit private hex descriptions (GM secrets).
export function canSeePrivateDesc(role: Role): boolean {
	return role === 'owner' || role === 'gm';
}

// Can toggle the revealed flag on hexes.
export function canReveal(role: Role): boolean {
	return role === 'owner' || role === 'gm';
}

// Can add/remove members and change roles.
export function canManageMembers(role: Role): boolean {
	return role === 'owner' || role === 'gm';
}

// Can create maps and hex links (portals / sub-maps) and rename/set the
// starting map.
export function canManageMaps(role: Role): boolean {
	return role === 'owner' || role === 'gm';
}

// Can write notes on hexes (private always, public ones everyone sees).
export function canAddNotes(role: Role): boolean {
	return role !== 'viewer';
}
