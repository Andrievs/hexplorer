import { fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { worldMembers, worlds } from '$lib/server/db/schema';
import { countOwnedWorlds, createWorld } from '$lib/server/worlds';
import { MAX_WORLDS_PER_USER } from '$lib/limits';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) redirect(302, '/login');
	const rows = await db
		.select({ id: worlds.id, name: worlds.name, role: worldMembers.role })
		.from(worldMembers)
		.innerJoin(worlds, eq(worldMembers.worldId, worlds.id))
		.where(eq(worldMembers.userId, locals.user.id));
	return { worlds: rows };
};

export const actions: Actions = {
	createWorld: async ({ request, locals }) => {
		if (!locals.user) redirect(302, '/login');
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		if (name.length < 1 || name.length > 80) {
			return fail(400, { error: 'World name must be 1–80 characters.' });
		}
		if ((await countOwnedWorlds(locals.user.id)) >= MAX_WORLDS_PER_USER) {
			return fail(400, { error: `You can own at most ${MAX_WORLDS_PER_USER} worlds.` });
		}
		const world = await createWorld(name, locals.user.id);
		redirect(302, `/world/${world.id}`);
	}
};
