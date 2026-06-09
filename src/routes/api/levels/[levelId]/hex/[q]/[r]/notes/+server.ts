import { error, json } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { hexes, notes } from '$lib/server/db/schema';
import { requireLevelAccess, parseAxial } from '$lib/server/api';
import { canAddNotes, canSeeUnrevealed } from '$lib/roles';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, locals, request }) => {
	const { level, role, user } = requireLevelAccess(params.levelId, locals.user);
	const { q, r } = parseAxial(params.q, params.r);
	if (!canAddNotes(role)) error(403, 'Viewers cannot add notes');

	const hex = db
		.select()
		.from(hexes)
		.where(and(eq(hexes.levelId, level.id), eq(hexes.q, q), eq(hexes.r, r)))
		.get();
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

	db.insert(notes)
		.values({
			id: crypto.randomUUID(),
			hexId: hex.id,
			authorId: user.id,
			visibility,
			body: text.trim(),
			createdAt: new Date()
		})
		.run();

	return json({ ok: true });
};
