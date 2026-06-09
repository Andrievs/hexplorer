import { error, json } from '@sveltejs/kit';
import { eq, inArray } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { levels, worldMembers, worlds } from '$lib/server/db/schema';
import { canManageLevels } from '$lib/roles';
import type { RequestHandler } from './$types';

// Levels the user could link a hex to: every level in every world where
// they are owner or GM. Grouped by world for the link picker UI.
export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) error(401, 'Not logged in');
	const memberships = db
		.select({ worldId: worldMembers.worldId, role: worldMembers.role, name: worlds.name })
		.from(worldMembers)
		.innerJoin(worlds, eq(worldMembers.worldId, worlds.id))
		.where(eq(worldMembers.userId, locals.user.id))
		.all()
		.filter((m) => canManageLevels(m.role));

	if (memberships.length === 0) return json({ worlds: [] });

	const levelRows = db
		.select({ id: levels.id, worldId: levels.worldId, name: levels.name })
		.from(levels)
		.where(
			inArray(
				levels.worldId,
				memberships.map((m) => m.worldId)
			)
		)
		.all();

	return json({
		worlds: memberships.map((m) => ({
			worldId: m.worldId,
			worldName: m.name,
			levels: levelRows.filter((l) => l.worldId === m.worldId).map(({ id, name }) => ({ id, name }))
		}))
	});
};
