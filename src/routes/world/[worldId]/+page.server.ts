import { error, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { worlds } from '$lib/server/db/schema';
import { getMembership } from '$lib/server/worlds';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	if (!locals.user) redirect(302, '/login');
	const world = db.select().from(worlds).where(eq(worlds.id, params.worldId)).get();
	const role = world ? getMembership(world.id, locals.user.id) : null;
	if (!world || !role) error(404, 'World not found');
	redirect(302, `/level/${world.rootLevelId}`);
};
