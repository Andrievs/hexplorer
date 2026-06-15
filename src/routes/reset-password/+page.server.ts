import { fail, redirect } from '@sveltejs/kit';
import { findValidReset, resetPassword } from '$lib/server/recovery';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.user) redirect(302, '/');
	const token = url.searchParams.get('token') ?? '';
	const valid = !!(await findValidReset(token));
	return { valid, token: valid ? token : null };
};

export const actions: Actions = {
	default: async ({ request }) => {
		const form = await request.formData();
		const token = String(form.get('token') ?? '');
		const password = String(form.get('password') ?? '');
		if (password.length < 8) {
			return fail(400, { error: 'Password must be at least 8 characters.' });
		}
		if (!(await resetPassword(token, password))) {
			return fail(400, { error: 'This reset link is invalid or has expired. Request a new one.' });
		}
		// password changed and all old sessions cleared — send them to log in
		redirect(303, '/login?reset=1');
	}
};
