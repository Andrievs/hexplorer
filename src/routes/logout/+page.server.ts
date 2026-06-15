import { redirect } from '@sveltejs/kit';
import { invalidateSession, clearSessionCookie } from '$lib/server/auth';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	redirect(302, '/');
};

export const actions: Actions = {
	default: async ({ cookies }) => {
		const token = cookies.get('session');
		if (token) await invalidateSession(token);
		clearSessionCookie(cookies);
		redirect(302, '/login');
	}
};
