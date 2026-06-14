import { fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { users } from '$lib/server/db/schema';
import { userColor } from '$lib/server/identity';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) redirect(302, '/login');
	return {
		username: locals.user.username,
		nickname: locals.user.nickname ?? '',
		color: locals.user.color ?? '', // '' means auto
		autoColor: userColor({ id: locals.user.id, color: null })
	};
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		if (!locals.user) redirect(302, '/login');
		const form = await request.formData();
		const nickname = String(form.get('nickname') ?? '').trim();
		const color = String(form.get('color') ?? '').trim();
		if (nickname.length > 32) {
			return fail(400, { error: 'Nickname must be 32 characters or fewer.' });
		}
		if (color !== '' && !/^#[0-9a-fA-F]{6}$/.test(color)) {
			return fail(400, { error: 'Colour must be a #rrggbb value.' });
		}
		db.update(users)
			.set({ nickname: nickname || null, color: color || null })
			.where(eq(users.id, locals.user.id))
			.run();
		return { ok: true };
	}
};
