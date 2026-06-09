import { error } from '@sveltejs/kit';
import type { Role } from '$lib/roles';
import type { Level, User, World } from './db/schema';
import { getLevelAccess } from './worlds';

// Common guard for all hex API endpoints: logged in, level exists, member of
// the level's world. Anything else is a 401/404 before any data is touched.
export function requireLevelAccess(
	levelId: string,
	user: User | null
): { level: Level; world: World; role: Role; user: User } {
	if (!user) error(401, 'Not logged in');
	const access = getLevelAccess(levelId, user.id);
	if (!access) error(404, 'Level not found');
	return { ...access, user };
}

export function parseAxial(qStr: string, rStr: string): { q: number; r: number } {
	const q = Number(qStr);
	const r = Number(rStr);
	if (!Number.isInteger(q) || !Number.isInteger(r)) error(400, 'Invalid hex coordinates');
	return { q, r };
}
