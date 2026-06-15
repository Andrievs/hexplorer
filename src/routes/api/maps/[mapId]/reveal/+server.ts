import { error, json } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { hexes } from '$lib/server/db/schema';
import { requireMapAccess } from '$lib/server/api';
import { broadcast } from '$lib/server/realtime';
import { canReveal } from '$lib/roles';
import { inBounds } from '$lib/hex';
import type { RequestHandler } from './$types';

const MAX_BRUSH = 4000; // generous cap for a single drag stroke

// Reveal or hide a batch of hexes in one stroke (the GM reveal brush).
// Only flips the `revealed` flag on hexes that already exist — an empty fog
// cell has nothing to reveal, so it is left untouched (no row is created).
export const POST: RequestHandler = async ({ params, locals, request }) => {
	const { map, role } = await requireMapAccess(params.mapId, locals.user);
	if (!canReveal(role)) error(403, 'Only the owner and GMs can reveal hexes');

	const body = (await request.json().catch(() => null)) as {
		revealed?: unknown;
		hexes?: unknown;
	} | null;
	if (!body || typeof body.revealed !== 'boolean' || !Array.isArray(body.hexes)) {
		error(400, 'Expected { revealed: boolean, hexes: [{q,r}] }');
	}
	if (body.hexes.length > MAX_BRUSH) error(400, 'Too many hexes in one stroke');

	const revealed = body.revealed;
	const coords: Array<{ q: number; r: number }> = [];
	for (const raw of body.hexes) {
		const c = raw as { q?: unknown; r?: unknown };
		if (!Number.isInteger(c.q) || !Number.isInteger(c.r)) error(400, 'Invalid coordinates');
		const q = c.q as number;
		const r = c.r as number;
		if (inBounds(q, r, map.width, map.height)) coords.push({ q, r });
	}

	const now = new Date();
	const changed: Array<{ q: number; r: number }> = [];
	await db.transaction(async (tx) => {
		for (const { q, r } of coords) {
			const existing = (
				await tx
					.select()
					.from(hexes)
					.where(and(eq(hexes.mapId, map.id), eq(hexes.q, q), eq(hexes.r, r)))
			)[0];
			if (!existing) continue; // empty fog cell — nothing here to reveal or hide
			if (existing.revealed === revealed) continue; // already in the wanted state
			await tx.update(hexes).set({ revealed, updatedAt: now }).where(eq(hexes.id, existing.id));
			changed.push({ q, r });
		}
	});

	// notify everyone; each client refetches via the role-filtered GET so a
	// revealed hex appears and a hidden one disappears for players
	for (const c of changed) broadcast(map.id, 'hex', c);
	return json({ ok: true, changed: changed.length });
};
