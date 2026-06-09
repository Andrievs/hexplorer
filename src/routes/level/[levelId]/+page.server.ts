import { error, redirect } from '@sveltejs/kit';
import { getLevelAccess } from '$lib/server/worlds';
import { inBounds } from '$lib/hex';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, url }) => {
	if (!locals.user) redirect(302, '/login');
	const access = getLevelAccess(params.levelId, locals.user.id);
	if (!access) error(404, 'Level not found');
	const { level, world, role } = access;

	// portals may override the level's default focus via ?q=&r=
	let focusQ = level.focusQ;
	let focusR = level.focusR;
	const qParam = Number(url.searchParams.get('q'));
	const rParam = Number(url.searchParams.get('r'));
	if (
		Number.isInteger(qParam) &&
		Number.isInteger(rParam) &&
		url.searchParams.has('q') &&
		inBounds(qParam, rParam, level.width, level.height)
	) {
		focusQ = qParam;
		focusR = rParam;
	}

	return {
		level: {
			id: level.id,
			worldId: level.worldId,
			name: level.name,
			width: level.width,
			height: level.height,
			focusQ: level.focusQ,
			focusR: level.focusR
		},
		world: { id: world.id, name: world.name, rootLevelId: world.rootLevelId },
		role,
		focus: { q: focusQ, r: focusR }
	};
};
