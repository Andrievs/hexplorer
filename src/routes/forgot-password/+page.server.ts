import { redirect } from '@sveltejs/kit';
import { eq, or } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { users } from '$lib/server/db/schema';
import { createResetToken } from '$lib/server/recovery';
import { sendMail } from '$lib/server/mailer';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (locals.user) redirect(302, '/');
};

export const actions: Actions = {
	default: async ({ request, url }) => {
		const form = await request.formData();
		const identifier = String(form.get('identifier') ?? '').trim();

		// Look up by username or email and email a reset link if the account has
		// an email on file. We never reveal whether it matched — same response
		// either way — so this can't be used to probe which accounts exist.
		if (identifier) {
			const user = (
				await db
					.select()
					.from(users)
					.where(or(eq(users.username, identifier), eq(users.email, identifier)))
			)[0];
			if (user?.email) {
				const { token } = await createResetToken(user.id);
				const link = `${url.origin}/reset-password?token=${token}`;
				await sendMail({
					to: user.email,
					subject: 'Reset your Hexplorer password',
					text: `Open this link to set a new password (valid for 1 hour):\n\n${link}\n\nIf you didn't request this, you can ignore this email.`
				});
			}
		}

		return { sent: true };
	}
};
