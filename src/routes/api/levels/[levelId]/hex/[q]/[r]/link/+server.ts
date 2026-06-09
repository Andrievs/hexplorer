import { error, json } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { hexes, hexLinks, levels, type Hex } from '$lib/server/db/schema';
import { requireLevelAccess, parseAxial } from '$lib/server/api';
import { getLevelAccess } from '$lib/server/worlds';
import { canManageLevels } from '$lib/roles';
import { inBounds } from '$lib/hex';
import type { RequestHandler } from './$types';

function getOrCreateHex(levelId: string, q: number, r: number): Hex {
	const existing = db
		.select()
		.from(hexes)
		.where(and(eq(hexes.levelId, levelId), eq(hexes.q, q), eq(hexes.r, r)))
		.get();
	if (existing) return existing;
	const now = new Date();
	const id = crypto.randomUUID();
	db.insert(hexes).values({ id, levelId, q, r, createdAt: now, updatedAt: now }).run();
	return db.select().from(hexes).where(eq(hexes.id, id)).get()!;
}

// Create or replace the link on a hex. Either creates a brand-new level in
// the same world, or points at an existing level the requester also manages
// (which is how portals between worlds work).
export const POST: RequestHandler = async ({ params, locals, request }) => {
	const { level, world, role, user } = requireLevelAccess(params.levelId, locals.user);
	const { q, r } = parseAxial(params.q, params.r);
	if (!canManageLevels(role)) error(403, 'Only the owner and GMs can create links');
	if (!inBounds(q, r, level.width, level.height)) error(400, 'Hex is outside the level bounds');

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body) error(400, 'Invalid JSON body');

	const label =
		body.label === undefined || body.label === null
			? null
			: typeof body.label === 'string' && body.label.length <= 80
				? body.label || null
				: undefined;
	if (label === undefined) error(400, 'Invalid label');

	let targetLevelId: string;
	let targetQ = 0;
	let targetR = 0;

	if (body.mode === 'create') {
		const name = typeof body.name === 'string' ? body.name.trim() : '';
		if (name.length < 1 || name.length > 80) error(400, 'Level name must be 1–80 characters');
		const width = body.width === undefined ? 100 : Number(body.width);
		const height = body.height === undefined ? 100 : Number(body.height);
		if (
			!Number.isInteger(width) ||
			!Number.isInteger(height) ||
			width < 1 ||
			height < 1 ||
			width > 500 ||
			height > 500
		) {
			error(400, 'Level size must be between 1×1 and 500×500');
		}
		targetLevelId = crypto.randomUUID();
		db.insert(levels)
			.values({ id: targetLevelId, worldId: world.id, name, width, height, createdAt: new Date() })
			.run();
	} else if (body.mode === 'existing') {
		if (typeof body.targetLevelId !== 'string') error(400, 'Missing target level');
		const target = getLevelAccess(body.targetLevelId, user.id);
		if (!target || !canManageLevels(target.role)) {
			error(403, 'You must be owner or GM of the target level');
		}
		targetLevelId = target.level.id;
		targetQ = Number(body.targetQ ?? 0);
		targetR = Number(body.targetR ?? 0);
		if (!Number.isInteger(targetQ) || !Number.isInteger(targetR)) {
			error(400, 'Invalid target coordinates');
		}
		if (!inBounds(targetQ, targetR, target.level.width, target.level.height)) {
			error(400, 'Target focus is outside the target level bounds');
		}
	} else {
		error(400, 'mode must be "create" or "existing"');
	}

	const hex = getOrCreateHex(level.id, q, r);
	db.delete(hexLinks).where(eq(hexLinks.hexId, hex.id)).run();
	db.insert(hexLinks)
		.values({ id: crypto.randomUUID(), hexId: hex.id, targetLevelId, targetQ, targetR, label })
		.run();

	return json({ ok: true, targetLevelId });
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
	const { level, role } = requireLevelAccess(params.levelId, locals.user);
	const { q, r } = parseAxial(params.q, params.r);
	if (!canManageLevels(role)) error(403, 'Only the owner and GMs can remove links');

	const hex = db
		.select()
		.from(hexes)
		.where(and(eq(hexes.levelId, level.id), eq(hexes.q, q), eq(hexes.r, r)))
		.get();
	if (hex) db.delete(hexLinks).where(eq(hexLinks.hexId, hex.id)).run();
	return json({ ok: true });
};
