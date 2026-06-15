import { error, json } from '@sveltejs/kit';
import { and, eq, or } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { hexes, hexLinks, notes, users, type Hex } from '$lib/server/db/schema';
import { requireMapAccess, parseAxial } from '$lib/server/api';
import { broadcast } from '$lib/server/realtime';
import {
	canDeleteHex,
	canEditDescriptions,
	canEditHexes,
	canReveal,
	canSeePrivateDesc,
	canSeeUnrevealed,
	type Role
} from '$lib/roles';
import { inBounds } from '$lib/hex';
import { isValidIcon } from '$lib/icons';
import type { HexDetailView } from '$lib/types';
import type { RequestHandler } from './$types';

async function getHexRow(mapId: string, q: number, r: number): Promise<Hex | undefined> {
	return (
		await db
			.select()
			.from(hexes)
			.where(and(eq(hexes.mapId, mapId), eq(hexes.q, q), eq(hexes.r, r)))
	)[0];
}

async function buildDetail(
	hex: Hex | undefined,
	q: number,
	r: number,
	role: Role,
	userId: string
): Promise<HexDetailView> {
	if (!hex) {
		return {
			id: null,
			q,
			r,
			title: null,
			color: null,
			icon: null,
			revealed: false,
			link: null,
			publicDesc: null,
			privateDesc: null,
			notes: []
		};
	}
	const link = (await db.select().from(hexLinks).where(eq(hexLinks.hexId, hex.id)))[0];
	// Only public notes, plus the requester's own private notes — other users'
	// private notes are excluded in SQL so they never load into memory.
	const noteRows = await db
		.select({ note: notes, username: users.username })
		.from(notes)
		.innerJoin(users, eq(notes.authorId, users.id))
		.where(and(eq(notes.hexId, hex.id), or(eq(notes.visibility, 'public'), eq(notes.authorId, userId))));
	return {
		id: hex.id,
		q: hex.q,
		r: hex.r,
		title: hex.title,
		color: hex.color,
		icon: hex.icon,
		revealed: hex.revealed,
		link: link
			? {
					targetMapId: link.targetMapId,
					targetQ: link.targetQ,
					targetR: link.targetR,
					label: link.label
				}
			: null,
		publicDesc: hex.publicDesc,
		privateDesc: canSeePrivateDesc(role) ? hex.privateDesc : null,
		notes: noteRows
			.map(({ note, username }) => ({
				id: note.id,
				author: username,
				visibility: note.visibility,
				body: note.body,
				createdAt: note.createdAt.getTime(),
				own: note.authorId === userId
			}))
	};
}

export const GET: RequestHandler = async ({ params, locals }) => {
	const { map, role, user } = await requireMapAccess(params.mapId, locals.user);
	const { q, r } = parseAxial(params.q, params.r);
	const hex = await getHexRow(map.id, q, r);

	if (!canSeeUnrevealed(role) && !hex?.revealed) {
		error(404, 'Unexplored hex');
	}
	return json(await buildDetail(hex, q, r, role, user.id));
};

// Upsert hex content. Only fields present in the body are changed, and each
// privileged field is permission-checked separately.
export const PUT: RequestHandler = async ({ params, locals, request }) => {
	const { map, role, user } = await requireMapAccess(params.mapId, locals.user);
	const { q, r } = parseAxial(params.q, params.r);
	if (!canEditHexes(role)) error(403, 'Your role cannot edit hexes');
	if (!inBounds(q, r, map.width, map.height)) error(400, 'Hex is outside the map bounds');

	const existing = await getHexRow(map.id, q, r);
	// players (anyone who can't see unrevealed) must not touch a hex a GM has
	// placed but not revealed — it's hidden lore
	if (existing && !existing.revealed && !canSeeUnrevealed(role)) {
		error(409, 'Something is already here — ask your GM to reveal it.');
	}

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body || typeof body !== 'object') error(400, 'Invalid JSON body');

	const patch: Partial<typeof hexes.$inferInsert> = {};

	if ('title' in body) {
		const v = body.title;
		if (v !== null && (typeof v !== 'string' || v.length > 120)) error(400, 'Invalid title');
		patch.title = (v as string | null) || null;
	}
	if ('color' in body) {
		const v = body.color;
		if (v !== null && (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v))) {
			error(400, 'Color must be a #rrggbb value');
		}
		patch.color = v as string | null;
	}
	if ('icon' in body) {
		const v = body.icon;
		if (v !== null && (typeof v !== 'string' || !isValidIcon(v))) error(400, 'Unknown icon');
		patch.icon = v as string | null;
	}
	if ('publicDesc' in body) {
		if (!canEditDescriptions(role)) error(403, 'Only the owner and GMs can edit descriptions');
		const v = body.publicDesc;
		if (v !== null && (typeof v !== 'string' || v.length > 20000)) error(400, 'Invalid description');
		patch.publicDesc = (v as string | null) || null;
	}
	if ('privateDesc' in body) {
		if (!canEditDescriptions(role)) error(403, 'Only the owner and GMs can edit descriptions');
		const v = body.privateDesc;
		if (v !== null && (typeof v !== 'string' || v.length > 20000)) error(400, 'Invalid description');
		patch.privateDesc = (v as string | null) || null;
	}
	if ('revealed' in body) {
		if (!canReveal(role)) error(403, 'Only the owner and GMs can reveal hexes');
		if (typeof body.revealed !== 'boolean') error(400, 'Invalid revealed flag');
		patch.revealed = body.revealed;
	}

	const now = new Date();
	if (existing) {
		await db
			.update(hexes)
			.set({ ...patch, updatedAt: now })
			.where(eq(hexes.id, existing.id));
	} else {
		// a player can't reveal, so their newly created hexes are revealed by
		// default — their content is meant to be visible to the table
		const revealed = canReveal(role) ? (patch.revealed ?? false) : true;
		await db.insert(hexes).values({
			id: crypto.randomUUID(),
			mapId: map.id,
			q,
			r,
			createdAt: now,
			updatedAt: now,
			...patch,
			revealed
		});
	}

	// notify others on the map; each client refetches via the role-filtered GET
	broadcast(map.id, 'hex', { q, r });
	return json(await buildDetail(await getHexRow(map.id, q, r), q, r, role, user.id));
};

// Delete a hex entirely; FK cascade removes its link and notes. The hex
// reverts to unexplored fog on the map.
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const { map, role } = await requireMapAccess(params.mapId, locals.user);
	const { q, r } = parseAxial(params.q, params.r);
	if (!canDeleteHex(role)) error(403, 'Your role cannot delete hexes');
	const hex = await getHexRow(map.id, q, r);
	if (hex) await db.delete(hexes).where(eq(hexes.id, hex.id));
	broadcast(map.id, 'hex', { q, r });
	return json({ ok: true });
};
