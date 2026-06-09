import { and, eq } from 'drizzle-orm';
import type { Role } from '$lib/roles';
import { db } from './db';
import { levels, worldMembers, worlds, type Level, type World } from './db/schema';

export function getMembership(worldId: string, userId: string): Role | null {
	const row = db
		.select({ role: worldMembers.role })
		.from(worldMembers)
		.where(and(eq(worldMembers.worldId, worldId), eq(worldMembers.userId, userId)))
		.get();
	return row?.role ?? null;
}

// Resolve a level together with the requesting user's role in its world.
// Returns null when the level does not exist or the user is not a member —
// callers treat both the same way (404), so non-members cannot even probe
// which level ids exist.
export function getLevelAccess(
	levelId: string,
	userId: string
): { level: Level; world: World; role: Role } | null {
	const row = db
		.select({ level: levels, world: worlds })
		.from(levels)
		.innerJoin(worlds, eq(levels.worldId, worlds.id))
		.where(eq(levels.id, levelId))
		.get();
	if (!row) return null;
	const role = getMembership(row.world.id, userId);
	if (!role) return null;
	return { level: row.level, world: row.world, role };
}

export function createWorld(name: string, ownerId: string): World {
	return db.transaction((tx) => {
		const now = new Date();
		const worldId = crypto.randomUUID();
		const levelId = crypto.randomUUID();
		tx.insert(worlds)
			.values({ id: worldId, name, ownerId, rootLevelId: levelId, createdAt: now })
			.run();
		tx.insert(levels)
			.values({ id: levelId, worldId, name, width: 100, height: 100, createdAt: now })
			.run();
		tx.insert(worldMembers)
			.values({ worldId, userId: ownerId, role: 'owner', createdAt: now })
			.run();
		return db.select().from(worlds).where(eq(worlds.id, worldId)).get()!;
	});
}
