import { error, json } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { hexes, hexLinks, maps, type Hex } from '$lib/server/db/schema';
import { requireMapAccess, parseAxial } from '$lib/server/api';
import { countMaps, getMapAccess } from '$lib/server/worlds';
import { broadcast } from '$lib/server/realtime';
import { canManageMaps } from '$lib/roles';
import { DEFAULT_MAP_SIZE, MAX_MAP_SIZE, MAX_MAPS_PER_WORLD } from '$lib/limits';
import { inBounds } from '$lib/hex';
import type { RequestHandler } from './$types';

async function getOrCreateHex(mapId: string, q: number, r: number): Promise<Hex> {
	const existing = (
		await db
			.select()
			.from(hexes)
			.where(and(eq(hexes.mapId, mapId), eq(hexes.q, q), eq(hexes.r, r)))
	)[0];
	if (existing) return existing;
	const now = new Date();
	const id = crypto.randomUUID();
	await db.insert(hexes).values({ id, mapId, q, r, createdAt: now, updatedAt: now });
	return (await db.select().from(hexes).where(eq(hexes.id, id)))[0]!;
}

// Create or replace the link on a hex. Either creates a brand-new map in the
// same world, or points at an existing map the requester also manages (which
// is how portals between worlds work).
export const POST: RequestHandler = async ({ params, locals, request }) => {
	const { map, world, role, user } = await requireMapAccess(params.mapId, locals.user);
	const { q, r } = parseAxial(params.q, params.r);
	if (!canManageMaps(role)) error(403, 'Only the owner and GMs can create links');
	if (!inBounds(q, r, map.width, map.height)) error(400, 'Hex is outside the map bounds');

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body) error(400, 'Invalid JSON body');

	const label =
		body.label === undefined || body.label === null
			? null
			: typeof body.label === 'string' && body.label.length <= 80
				? body.label || null
				: undefined;
	if (label === undefined) error(400, 'Invalid label');

	let targetMapId: string;
	let targetQ = 0;
	let targetR = 0;

	if (body.mode === 'create') {
		const name = typeof body.name === 'string' ? body.name.trim() : '';
		if (name.length < 1 || name.length > 80) error(400, 'Map name must be 1–80 characters');
		const width = body.width === undefined ? DEFAULT_MAP_SIZE : Number(body.width);
		const height = body.height === undefined ? DEFAULT_MAP_SIZE : Number(body.height);
		if (
			!Number.isInteger(width) ||
			!Number.isInteger(height) ||
			width < 1 ||
			height < 1 ||
			width > MAX_MAP_SIZE ||
			height > MAX_MAP_SIZE
		) {
			error(400, `Map size must be between 1×1 and ${MAX_MAP_SIZE}×${MAX_MAP_SIZE}`);
		}
		if ((await countMaps(world.id)) >= MAX_MAPS_PER_WORLD) {
			error(400, `A world can have at most ${MAX_MAPS_PER_WORLD} maps`);
		}
		targetMapId = crypto.randomUUID();
		await db
			.insert(maps)
			.values({ id: targetMapId, worldId: world.id, name, width, height, createdAt: new Date() });
	} else if (body.mode === 'existing') {
		if (typeof body.targetMapId !== 'string') error(400, 'Missing target map');
		const target = await getMapAccess(body.targetMapId, user.id);
		if (!target || !canManageMaps(target.role)) {
			error(403, 'You must be owner or GM of the target map');
		}
		targetMapId = target.map.id;
		targetQ = Number(body.targetQ ?? 0);
		targetR = Number(body.targetR ?? 0);
		if (!Number.isInteger(targetQ) || !Number.isInteger(targetR)) {
			error(400, 'Invalid target coordinates');
		}
		if (!inBounds(targetQ, targetR, target.map.width, target.map.height)) {
			error(400, 'Target focus is outside the target map bounds');
		}
	} else {
		error(400, 'mode must be "create" or "existing"');
	}

	const hex = await getOrCreateHex(map.id, q, r);
	await db.delete(hexLinks).where(eq(hexLinks.hexId, hex.id));
	await db
		.insert(hexLinks)
		.values({ id: crypto.randomUUID(), hexId: hex.id, targetMapId, targetQ, targetR, label });

	broadcast(map.id, 'hex', { q, r });
	return json({ ok: true, targetMapId });
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
	const { map, role } = await requireMapAccess(params.mapId, locals.user);
	const { q, r } = parseAxial(params.q, params.r);
	if (!canManageMaps(role)) error(403, 'Only the owner and GMs can remove links');

	const hex = (
		await db
			.select()
			.from(hexes)
			.where(and(eq(hexes.mapId, map.id), eq(hexes.q, q), eq(hexes.r, r)))
	)[0];
	if (hex) await db.delete(hexLinks).where(eq(hexLinks.hexId, hex.id));
	broadcast(map.id, 'hex', { q, r });
	return json({ ok: true });
};
