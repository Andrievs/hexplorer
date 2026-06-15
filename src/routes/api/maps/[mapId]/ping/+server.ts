import { error, json } from '@sveltejs/kit';
import { requireMapAccess } from '$lib/server/api';
import { userColor } from '$lib/server/identity';
import { broadcast } from '$lib/server/realtime';
import { inBounds } from '$lib/hex';
import type { RequestHandler } from './$types';

// Ping a hex: everyone on the map sees an expanding ring in the pinger's
// colour. Transient — nothing is persisted.
export const POST: RequestHandler = async ({ params, locals, request }) => {
	const { map, user } = await requireMapAccess(params.mapId, locals.user);
	const body = (await request.json().catch(() => null)) as { q?: unknown; r?: unknown } | null;
	if (!body || !Number.isInteger(body.q) || !Number.isInteger(body.r)) {
		error(400, 'Invalid coordinates');
	}
	const q = body.q as number;
	const r = body.r as number;
	if (!inBounds(q, r, map.width, map.height)) error(400, 'Hex is outside the map bounds');

	broadcast(map.id, 'ping', { q, r, color: userColor(user) });
	return json({ ok: true });
};
