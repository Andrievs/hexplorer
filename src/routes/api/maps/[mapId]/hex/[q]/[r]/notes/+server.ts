import { error, json } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { hexes, notes } from '$lib/server/db/schema';
import { requireMapAccess, parseAxial } from '$lib/server/api';
import { canAddNotes, canSeeUnrevealed } from '$lib/roles';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, locals, request }) => {
	const { map, role, user } = await requireMapAccess(params.mapId, locals.user);
	const { q, r } = parseAxial(params.q, params.r);
	if (!canAddNotes(role)) error(403, 'Viewers cannot add notes');

	const hex = (
		await db
			.select()
			.from(hexes)
			.where(and(eq(hexes.mapId, map.id), eq(hexes.q, q), eq(hexes.r, r)))
	)[0];
	// you can only note hexes you can see
	if (!hex || (!hex.revealed && !canSeeUnrevealed(role))) error(404, 'Unexplored hex');

	const body = (await request.json().catch(() => null)) as {
		visibility?: unknown;
		body?: unknown;
	} | null;
	const visibility = body?.visibility;
	const text = body?.body;
	if (visibility !== 'public' && visibility !== 'private') error(400, 'Invalid visibility');
	if (typeof text !== 'string' || text.trim().length === 0 || text.length > 5000) {
		error(400, 'Note must be 1–5000 characters');
	}

	await db.insert(notes).values({
		id: crypto.randomUUID(),
		hexId: hex.id,
		authorId: user.id,
		visibility,
		body: text.trim(),
		createdAt: new Date()
	});

	return json({ ok: true });
};
