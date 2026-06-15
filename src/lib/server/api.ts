import { error } from '@sveltejs/kit';
import type { Role } from '$lib/roles';
import type { MapRow, User, World } from './db/schema';
import { getMapAccess } from './worlds';

// Narrow an optionally-null user to a guaranteed one, or reject as unauthorized.
export function requireUser(user: User | null): User {
	if (!user) error(401, 'Not logged in');
	return user;
}

// Common guard for all hex API endpoints: logged in, map exists, member of
// the map's world. Anything else is a 401/404 before any data is touched.
export async function requireMapAccess(
	mapId: string,
	maybeUser: User | null
): Promise<{ map: MapRow; world: World; role: Role; user: User }> {
	const user = requireUser(maybeUser);
	const access = await getMapAccess(mapId, user.id);
	if (!access) error(404, 'Map not found');
	return { ...access, user };
}

export function parseAxial(qStr: string, rStr: string): { q: number; r: number } {
	const q = Number(qStr);
	const r = Number(rStr);
	if (!Number.isInteger(q) || !Number.isInteger(r)) error(400, 'Invalid hex coordinates');
	return { q, r };
}
