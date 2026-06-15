import { json } from '@sveltejs/kit';
import { eq, inArray } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { maps, worldMembers, worlds } from '$lib/server/db/schema';
import { requireUser } from '$lib/server/api';
import { canManageMaps } from '$lib/roles';
import type { RequestHandler } from './$types';

// Maps the user could link a hex to: every map in every world where they are
// owner or GM. Grouped by world for the link picker UI.
export const GET: RequestHandler = async ({ locals }) => {
	const user = requireUser(locals.user);
	const memberships = (
		await db
			.select({ worldId: worldMembers.worldId, role: worldMembers.role, name: worlds.name })
			.from(worldMembers)
			.innerJoin(worlds, eq(worldMembers.worldId, worlds.id))
			.where(eq(worldMembers.userId, user.id))
	).filter((m) => canManageMaps(m.role));

	if (memberships.length === 0) return json({ worlds: [] });

	const mapRows = await db
		.select({ id: maps.id, worldId: maps.worldId, name: maps.name })
		.from(maps)
		.where(
			inArray(
				maps.worldId,
				memberships.map((m) => m.worldId)
			)
		);

	return json({
		worlds: memberships.map((m) => ({
			worldId: m.worldId,
			worldName: m.name,
			maps: mapRows.filter((mp) => mp.worldId === m.worldId).map(({ id, name }) => ({ id, name }))
		}))
	});
};
