import { displayName } from '$lib/server/identity';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	return {
		user: locals.user
			? { id: locals.user.id, username: locals.user.username, name: displayName(locals.user) }
			: null
	};
};
