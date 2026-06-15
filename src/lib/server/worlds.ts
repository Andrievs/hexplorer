import { and, count, eq } from 'drizzle-orm';
import type { Role } from '$lib/roles';
import { DEFAULT_MAP_SIZE } from '$lib/limits';
import { db } from './db';
import { maps, worldMembers, worlds, type MapRow, type World } from './db/schema';

export async function getMembership(worldId: string, userId: string): Promise<Role | null> {
	const row = (
		await db
			.select({ role: worldMembers.role })
			.from(worldMembers)
			.where(and(eq(worldMembers.worldId, worldId), eq(worldMembers.userId, userId)))
	)[0];
	return row?.role ?? null;
}

// Resolve a map together with the requesting user's role in its world.
// Returns null when the map does not exist or the user is not a member —
// callers treat both the same way (404), so non-members cannot even probe
// which map ids exist.
export async function getMapAccess(
	mapId: string,
	userId: string
): Promise<{ map: MapRow; world: World; role: Role } | null> {
	const row = (
		await db
			.select({ map: maps, world: worlds })
			.from(maps)
			.innerJoin(worlds, eq(maps.worldId, worlds.id))
			.where(eq(maps.id, mapId))
	)[0];
	if (!row) return null;
	const role = await getMembership(row.world.id, userId);
	if (!role) return null;
	return { map: row.map, world: row.world, role };
}

// number of worlds this user owns (caps how many they can create)
export async function countOwnedWorlds(userId: string): Promise<number> {
	return (await db.select({ n: count() }).from(worlds).where(eq(worlds.ownerId, userId)))[0]?.n ?? 0;
}

// number of maps in a world (caps how many can be created)
export async function countMaps(worldId: string): Promise<number> {
	return (await db.select({ n: count() }).from(maps).where(eq(maps.worldId, worldId)))[0]?.n ?? 0;
}

export async function createWorld(name: string, ownerId: string): Promise<World> {
	return db.transaction(async (tx) => {
		const now = new Date();
		const worldId = crypto.randomUUID();
		const mapId = crypto.randomUUID();
		await tx.insert(worlds).values({ id: worldId, name, ownerId, startMapId: mapId, createdAt: now });
		await tx
			.insert(maps)
			.values({ id: mapId, worldId, name, width: DEFAULT_MAP_SIZE, height: DEFAULT_MAP_SIZE, createdAt: now });
		await tx.insert(worldMembers).values({ worldId, userId: ownerId, role: 'owner', createdAt: now });
		return (await tx.select().from(worlds).where(eq(worlds.id, worldId)))[0]!;
	});
}
