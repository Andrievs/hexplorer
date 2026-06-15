import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { maps, worlds } from '$lib/server/db/schema';
import { countMaps, getMembership } from '$lib/server/worlds';
import { canDeleteMaps, canManageMaps } from '$lib/roles';
import { DEFAULT_MAP_SIZE, MAX_MAP_SIZE, MAX_MAPS_PER_WORLD } from '$lib/limits';
import { SCALE_UNITS, type ScaleUnit } from '$lib/scale';
import type { Actions, PageServerLoad } from './$types';

async function requireWorld(worldId: string, userId: string | undefined) {
	if (!userId) redirect(302, '/login');
	const world = (await db.select().from(worlds).where(eq(worlds.id, worldId)))[0];
	const role = world ? await getMembership(world.id, userId) : null;
	if (!world || !role) error(404, 'World not found');
	return { world, role };
}

// require a manager (owner/gm) AND that the map belongs to this world
async function requireManagedMap(worldId: string, userId: string | undefined, mapId: string) {
	const { world, role } = await requireWorld(worldId, userId);
	if (!canManageMaps(role)) error(403, 'Only the owner and GMs can manage maps');
	const map = (await db.select().from(maps).where(eq(maps.id, mapId)))[0];
	if (!map || map.worldId !== world.id) error(404, 'Map not found');
	return { world, map };
}

export const load: PageServerLoad = async ({ params, locals }) => {
	const { world, role } = await requireWorld(params.worldId, locals.user?.id);
	const rows = await db
		.select({
			id: maps.id,
			name: maps.name,
			width: maps.width,
			height: maps.height,
			scaleAmount: maps.scaleAmount,
			scaleUnit: maps.scaleUnit
		})
		.from(maps)
		.where(eq(maps.worldId, world.id));
	return {
		world: { id: world.id, name: world.name, startMapId: world.startMapId },
		role,
		maps: rows.map((m) => ({ ...m, isStart: m.id === world.startMapId }))
	};
};

export const actions: Actions = {
	create: async ({ params, request, locals }) => {
		const { world, role } = await requireWorld(params.worldId, locals.user?.id);
		if (!canManageMaps(role)) error(403, 'Only the owner and GMs can create maps');
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		const widthRaw = form.get('width');
		const heightRaw = form.get('height');
		const width = widthRaw == null || widthRaw === '' ? DEFAULT_MAP_SIZE : Number(widthRaw);
		const height = heightRaw == null || heightRaw === '' ? DEFAULT_MAP_SIZE : Number(heightRaw);
		if (name.length < 1 || name.length > 80) {
			return fail(400, { error: 'Map name must be 1–80 characters.' });
		}
		if (
			!Number.isInteger(width) ||
			!Number.isInteger(height) ||
			width < 1 ||
			height < 1 ||
			width > MAX_MAP_SIZE ||
			height > MAX_MAP_SIZE
		) {
			return fail(400, { error: `Map size must be between 1×1 and ${MAX_MAP_SIZE}×${MAX_MAP_SIZE}.` });
		}
		if ((await countMaps(world.id)) >= MAX_MAPS_PER_WORLD) {
			return fail(400, { error: `A world can have at most ${MAX_MAPS_PER_WORLD} maps.` });
		}
		await db
			.insert(maps)
			.values({ id: crypto.randomUUID(), worldId: world.id, name, width, height, createdAt: new Date() });
		return { ok: true };
	},

	rename: async ({ params, request, locals }) => {
		const form = await request.formData();
		const mapId = String(form.get('mapId') ?? '');
		const name = String(form.get('name') ?? '').trim();
		const { map } = await requireManagedMap(params.worldId, locals.user?.id, mapId);
		if (name.length < 1 || name.length > 80) {
			return fail(400, { error: 'Map name must be 1–80 characters.' });
		}
		await db.update(maps).set({ name }).where(eq(maps.id, map.id));
		return { ok: true };
	},

	setStart: async ({ params, request, locals }) => {
		const form = await request.formData();
		const mapId = String(form.get('mapId') ?? '');
		const { world, map } = await requireManagedMap(params.worldId, locals.user?.id, mapId);
		await db.update(worlds).set({ startMapId: map.id }).where(eq(worlds.id, world.id));
		return { ok: true };
	},

	setScale: async ({ params, request, locals }) => {
		const form = await request.formData();
		const mapId = String(form.get('mapId') ?? '');
		const { map } = await requireManagedMap(params.worldId, locals.user?.id, mapId);
		// empty amount clears the scale
		const amountRaw = String(form.get('amount') ?? '').trim();
		if (amountRaw === '') {
			await db.update(maps).set({ scaleAmount: null, scaleUnit: null }).where(eq(maps.id, map.id));
			return { ok: true };
		}
		const amount = Number(amountRaw);
		const unit = String(form.get('unit') ?? '') as ScaleUnit;
		if (!Number.isFinite(amount) || amount <= 0) {
			return fail(400, { error: 'Scale must be a positive number.' });
		}
		if (!SCALE_UNITS.includes(unit)) {
			return fail(400, { error: 'Invalid scale unit.' });
		}
		await db.update(maps).set({ scaleAmount: amount, scaleUnit: unit }).where(eq(maps.id, map.id));
		return { ok: true };
	},

	deleteMap: async ({ params, request, locals }) => {
		const { world, role } = await requireWorld(params.worldId, locals.user?.id);
		if (!canDeleteMaps(role)) error(403, 'Only the owner can delete maps');
		const form = await request.formData();
		const mapId = String(form.get('mapId') ?? '');
		const map = (await db.select().from(maps).where(eq(maps.id, mapId)))[0];
		if (!map || map.worldId !== world.id) error(404, 'Map not found');
		// the starting map must always exist; require reassigning it first
		if (map.id === world.startMapId) {
			return fail(400, { error: 'Set another map as the starting map before deleting this one.' });
		}
		// FK cascade removes the map's hexes, their notes, and every link
		// pointing to this map
		await db.delete(maps).where(eq(maps.id, map.id));
		return { ok: true };
	}
};
