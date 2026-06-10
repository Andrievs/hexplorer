import { and, eq } from 'drizzle-orm';
import type { Role } from '$lib/roles';
import { db } from './db';
import { maps, worldMembers, worlds, type MapRow, type World } from './db/schema';

export function getMembership(worldId: string, userId: string): Role | null {
	const row = db
		.select({ role: worldMembers.role })
		.from(worldMembers)
		.where(and(eq(worldMembers.worldId, worldId), eq(worldMembers.userId, userId)))
		.get();
	return row?.role ?? null;
}

// Resolve a map together with the requesting user's role in its world.
// Returns null when the map does not exist or the user is not a member —
// callers treat both the same way (404), so non-members cannot even probe
// which map ids exist.
export function getMapAccess(
	mapId: string,
	userId: string
): { map: MapRow; world: World; role: Role } | null {
	const row = db
		.select({ map: maps, world: worlds })
		.from(maps)
		.innerJoin(worlds, eq(maps.worldId, worlds.id))
		.where(eq(maps.id, mapId))
		.get();
	if (!row) return null;
	const role = getMembership(row.world.id, userId);
	if (!role) return null;
	return { map: row.map, world: row.world, role };
}

export function createWorld(name: string, ownerId: string): World {
	return db.transaction((tx) => {
		const now = new Date();
		const worldId = crypto.randomUUID();
		const mapId = crypto.randomUUID();
		tx.insert(worlds)
			.values({ id: worldId, name, ownerId, startMapId: mapId, createdAt: now })
			.run();
		tx.insert(maps)
			.values({ id: mapId, worldId, name, width: 100, height: 100, createdAt: now })
			.run();
		tx.insert(worldMembers)
			.values({ worldId, userId: ownerId, role: 'owner', createdAt: now })
			.run();
		return db.select().from(worlds).where(eq(worlds.id, worldId)).get()!;
	});
}
