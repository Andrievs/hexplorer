// Roles and their capabilities. Shared by client (to show/hide UI) and
// server (to actually enforce — the client checks are cosmetic only).
//
// owner  — can do anything (incl. delete maps/worlds, transfer ownership).
// gm     — like owner, but cannot delete maps/worlds or transfer ownership.
// player — can edit hex appearance (title, colour, icon) and add notes.
// viewer — read-only: explore maps and hexes and travel via links.

export const ROLES = ['owner', 'gm', 'player', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

function isOwner(role: Role): boolean {
	return role === 'owner';
}

// "GM-level": owner or gm. Most build/manage permissions sit here.
function isGM(role: Role): boolean {
	return role === 'owner' || role === 'gm';
}

// Change a hex's appearance: title, colour, icon. Players may too.
export function canEditHexes(role: Role): boolean {
	return isGM(role) || role === 'player';
}

// Edit the public and private descriptions (GM lore). Not players.
export function canEditDescriptions(role: Role): boolean {
	return isGM(role);
}

// See hexes that have not been revealed yet (full builder view).
export function canSeeUnrevealed(role: Role): boolean {
	return isGM(role);
}

// See (and edit) the private description.
export function canSeePrivateDesc(role: Role): boolean {
	return isGM(role);
}

// Toggle the revealed flag on hexes.
export function canReveal(role: Role): boolean {
	return isGM(role);
}

// Delete a hex (also removes its link and notes).
export function canDeleteHex(role: Role): boolean {
	return isGM(role);
}

// Add/remove members and change roles (gm/player/viewer; never owner).
export function canManageMembers(role: Role): boolean {
	return isGM(role);
}

// Create maps and hex links (portals / sub-maps), rename maps, and set the
// starting map.
export function canManageMaps(role: Role): boolean {
	return isGM(role);
}

// Delete a map. Owner only — GMs cannot.
export function canDeleteMaps(role: Role): boolean {
	return isOwner(role);
}

// Write notes on hexes (private always, public ones everyone sees).
export function canAddNotes(role: Role): boolean {
	return role !== 'viewer';
}
