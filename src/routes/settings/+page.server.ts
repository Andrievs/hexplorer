import { fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { users } from '$lib/server/db/schema';
import { userColor } from '$lib/server/identity';
import { createInvite, invitesRemaining, listInvites } from '$lib/server/invites';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) redirect(302, '/login');
	const u = locals.user;
	return {
		username: u.username,
		nickname: u.nickname ?? '',
		color: u.color ?? '', // '' means auto
		autoColor: userColor({ id: u.id, color: null }),
		email: u.email ?? '',
		discordLinked: !!u.discordId,
		isAdmin: u.isAdmin,
		invitesRemaining: await invitesRemaining(u), // number, or null for unlimited
		invites: await listInvites(u.id)
	};
};

export const actions: Actions = {
	// update display name, colour and recovery email
	saveProfile: async ({ locals, request }) => {
		if (!locals.user) redirect(302, '/login');
		const form = await request.formData();
		const nickname = String(form.get('nickname') ?? '').trim();
		const color = String(form.get('color') ?? '').trim();
		const email = String(form.get('email') ?? '').trim();
		if (nickname.length > 32) {
			return fail(400, { error: 'Nickname must be 32 characters or fewer.' });
		}
		if (color !== '' && !/^#[0-9a-fA-F]{6}$/.test(color)) {
			return fail(400, { error: 'Colour must be a #rrggbb value.' });
		}
		if (email !== '' && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
			return fail(400, { error: 'Enter a valid email address or leave it blank.' });
		}
		await db
			.update(users)
			.set({ nickname: nickname || null, color: color || null, email: email || null })
			.where(eq(users.id, locals.user.id));
		return { ok: true };
	},

	// mint a one-time, time-limited registration link (shown once)
	createInvite: async ({ locals, url }) => {
		if (!locals.user) redirect(302, '/login');
		const created = await createInvite(locals.user);
		if (!created) {
			return fail(400, { inviteError: 'You have used all of your invites.' });
		}
		return {
			inviteUrl: `${url.origin}/register?invite=${created.token}`,
			inviteExpires: created.expiresAt.getTime()
		};
	},

	unlinkDiscord: async ({ locals }) => {
		if (!locals.user) redirect(302, '/login');
		await db.update(users).set({ discordId: null }).where(eq(users.id, locals.user.id));
		return { ok: true};
	}
};
