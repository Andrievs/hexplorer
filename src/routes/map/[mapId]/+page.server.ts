import { error, redirect } from '@sveltejs/kit';
import { getMapAccess } from '$lib/server/worlds';
import { userColor } from '$lib/server/identity';
import { inBounds } from '$lib/hex';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, url }) => {
	if (!locals.user) redirect(302, '/login');
	const access = await getMapAccess(params.mapId, locals.user.id);
	if (!access) error(404, 'Map not found');
	const { map, world, role } = access;

	// portals may override the map's default focus via ?q=&r=
	let focusQ = map.focusQ;
	let focusR = map.focusR;
	const qParam = Number(url.searchParams.get('q'));
	const rParam = Number(url.searchParams.get('r'));
	if (
		Number.isInteger(qParam) &&
		Number.isInteger(rParam) &&
		url.searchParams.has('q') &&
		inBounds(qParam, rParam, map.width, map.height)
	) {
		focusQ = qParam;
		focusR = rParam;
	}

	return {
		map: {
			id: map.id,
			worldId: map.worldId,
			name: map.name,
			width: map.width,
			height: map.height,
			focusQ: map.focusQ,
			focusR: map.focusR,
			scaleAmount: map.scaleAmount,
			scaleUnit: map.scaleUnit
		},
		world: { id: world.id, name: world.name, startMapId: world.startMapId },
		role,
		userId: locals.user.id,
		userColor: userColor(locals.user),
		focus: { q: focusQ, r: focusR }
	};
};
