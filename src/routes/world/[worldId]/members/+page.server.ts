import { error, fail, redirect } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { users, worldMembers, worlds } from '$lib/server/db/schema';
import { getMembership } from '$lib/server/worlds';
import { canManageMembers, type Role } from '$lib/roles';
import type { Actions, PageServerLoad } from './$types';

// roles that can be granted via this page ('owner' is only ever the creator)
const ASSIGNABLE: Role[] = ['gm', 'player', 'viewer'];

async function requireManager(worldId: string, userId: string | undefined) {
	if (!userId) redirect(302, '/login');
	const world = (await db.select().from(worlds).where(eq(worlds.id, worldId)))[0];
	const role = world ? await getMembership(worldId, userId) : null;
	if (!world || !role) error(404, 'World not found');
	if (!canManageMembers(role)) error(403, 'Only the owner and GMs can manage members');
	return world;
}

export const load: PageServerLoad = async ({ params, locals }) => {
	const world = await requireManager(params.worldId, locals.user?.id);
	const members = await db
		.select({ userId: worldMembers.userId, username: users.username, role: worldMembers.role })
		.from(worldMembers)
		.innerJoin(users, eq(worldMembers.userId, users.id))
		.where(eq(worldMembers.worldId, world.id));
	return { world: { id: world.id, name: world.name }, members };
};

export const actions: Actions = {
	add: async ({ params, request, locals }) => {
		const world = await requireManager(params.worldId, locals.user?.id);
		const form = await request.formData();
		const username = String(form.get('username') ?? '').trim();
		const role = String(form.get('role') ?? '') as Role;
		if (!ASSIGNABLE.includes(role)) return fail(400, { error: 'Invalid role.' });
		const user = (await db.select().from(users).where(eq(users.username, username)))[0];
		if (!user) return fail(400, { error: `No user named "${username}".` });
		const existing = await getMembership(world.id, user.id);
		if (existing) return fail(400, { error: `${username} is already a member.` });
		await db
			.insert(worldMembers)
			.values({ worldId: world.id, userId: user.id, role, createdAt: new Date() });
		return { ok: true };
	},

	setRole: async ({ params, request, locals }) => {
		const world = await requireManager(params.worldId, locals.user?.id);
		const form = await request.formData();
		const userId = String(form.get('userId') ?? '');
		const role = String(form.get('role') ?? '') as Role;
		if (!ASSIGNABLE.includes(role)) return fail(400, { error: 'Invalid role.' });
		if ((await getMembership(world.id, userId)) === 'owner') {
			return fail(400, { error: 'The owner role cannot be changed.' });
		}
		await db
			.update(worldMembers)
			.set({ role })
			.where(and(eq(worldMembers.worldId, world.id), eq(worldMembers.userId, userId)));
		return { ok: true };
	},

	remove: async ({ params, request, locals }) => {
		const world = await requireManager(params.worldId, locals.user?.id);
		const form = await request.formData();
		const userId = String(form.get('userId') ?? '');
		if ((await getMembership(world.id, userId)) === 'owner') {
			return fail(400, { error: 'The owner cannot be removed.' });
		}
		await db
			.delete(worldMembers)
			.where(and(eq(worldMembers.worldId, world.id), eq(worldMembers.userId, userId)));
		return { ok: true };
	}
};
