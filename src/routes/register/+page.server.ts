import { fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { users } from '$lib/server/db/schema';
import { hashPassword, createSession, setSessionCookie } from '$lib/server/auth';
import { findRedeemableInvite, noUsersYet, redeemInvite } from '$lib/server/invites';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.user) redirect(302, '/');

	// the very first account bootstraps the instance (becomes admin); after
	// that, registration is invite-only.
	if (await noUsersYet()) {
		return { canRegister: true, bootstrap: true, token: null, inviteError: null };
	}

	const token = url.searchParams.get('invite');
	const invite = token ? await findRedeemableInvite(token) : null;
	return {
		canRegister: !!invite,
		bootstrap: false,
		token: invite ? token : null,
		inviteError: invite
			? null
			: token
				? 'This invite link is invalid or has expired.'
				: 'Registration is invite-only. Ask someone for an invite link.'
	};
};

export const actions: Actions = {
	default: async ({ request, cookies, locals }) => {
		if (locals.user) redirect(302, '/');
		const form = await request.formData();
		const username = String(form.get('username') ?? '').trim();
		const password = String(form.get('password') ?? '');
		const token = String(form.get('invite') ?? '');

		if (!/^[a-zA-Z0-9_]{3,32}$/.test(username)) {
			return fail(400, {
				username,
				error: 'Username must be 3–32 characters: letters, digits or underscore.'
			});
		}
		if (password.length < 8) {
			return fail(400, { username, error: 'Password must be at least 8 characters.' });
		}

		const bootstrap = await noUsersYet();
		const invite = bootstrap ? null : await findRedeemableInvite(token);
		if (!bootstrap && !invite) {
			return fail(400, {
				username,
				error: 'You need a valid invite to register. Ask whoever invited you for a fresh link.'
			});
		}

		const existing = (await db.select({ id: users.id }).from(users).where(eq(users.username, username)))[0];
		if (existing) {
			return fail(400, { username, error: 'That username is already taken.' });
		}

		// insert the account and consume the invite together — if the invite was
		// claimed or the inviter ran out of credits in the meantime, roll back.
		const id = crypto.randomUUID();
		let ok = false;
		try {
			await db.transaction(async (tx) => {
				await tx.insert(users).values({
					id,
					username,
					passwordHash: hashPassword(password),
					isAdmin: bootstrap,
					createdAt: new Date()
				});
				if (invite && !(await redeemInvite(tx, invite.id, id))) throw new Error('invite-unavailable');
				ok = true;
			});
		} catch {
			ok = false;
		}
		if (!ok) {
			return fail(400, { username, error: 'That invite was just used up. Ask for a new link.' });
		}

		const { token: sessionToken, expiresAt } = await createSession(id);
		setSessionCookie(cookies, sessionToken, expiresAt);
		redirect(302, '/');
	}
};
