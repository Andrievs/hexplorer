import { error, json } from '@sveltejs/kit';
import { requireMapAccess } from '$lib/server/api';
import { setSelection } from '$lib/server/realtime';
import type { RequestHandler } from './$types';

// Update which hex the current user has selected on this map, then broadcast
// presence to everyone watching. {q,r} or null to clear.
export const POST: RequestHandler = async ({ params, locals, request }) => {
	const { map, user } = await requireMapAccess(params.mapId, locals.user);
	const body = (await request.json().catch(() => null)) as { q?: unknown; r?: unknown } | null;

	let q: number | null = null;
	let r: number | null = null;
	if (body && body.q != null && body.r != null) {
		if (!Number.isInteger(body.q) || !Number.isInteger(body.r)) error(400, 'Invalid coordinates');
		q = body.q as number;
		r = body.r as number;
	}

	setSelection(map.id, user.id, q, r);
	return json({ ok: true });
};
