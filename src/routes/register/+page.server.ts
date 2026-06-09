import { fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { users } from '$lib/server/db/schema';
import { hashPassword, createSession, setSessionCookie } from '$lib/server/auth';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (locals.user) redirect(302, '/');
};

export const actions: Actions = {
	default: async ({ request, cookies }) => {
		const form = await request.formData();
		const username = String(form.get('username') ?? '').trim();
		const password = String(form.get('password') ?? '');

		if (!/^[a-zA-Z0-9_]{3,32}$/.test(username)) {
			return fail(400, {
				username,
				error: 'Username must be 3–32 characters: letters, digits or underscore.'
			});
		}
		if (password.length < 8) {
			return fail(400, { username, error: 'Password must be at least 8 characters.' });
		}
		const existing = db.select({ id: users.id }).from(users).where(eq(users.username, username)).get();
		if (existing) {
			return fail(400, { username, error: 'That username is already taken.' });
		}

		const id = crypto.randomUUID();
		db.insert(users)
			.values({ id, username, passwordHash: hashPassword(password), createdAt: new Date() })
			.run();
		const { token, expiresAt } = createSession(id);
		setSessionCookie(cookies, token, expiresAt);
		redirect(302, '/');
	}
};
