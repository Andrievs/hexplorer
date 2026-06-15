import { json } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { hexes, hexLinks } from '$lib/server/db/schema';
import { requireMapAccess } from '$lib/server/api';
import { canSeeUnrevealed } from '$lib/roles';
import type { HexView } from '$lib/types';
import type { RequestHandler } from './$types';

// All stored hexes of a map the requester is allowed to see. Hexes are
// sparse (only edited ones have rows), so this stays small; the renderer
// culls to the viewport client-side.
export const GET: RequestHandler = async ({ params, locals }) => {
	const { map, role } = await requireMapAccess(params.mapId, locals.user);

	const where = canSeeUnrevealed(role)
		? eq(hexes.mapId, map.id)
		: and(eq(hexes.mapId, map.id), eq(hexes.revealed, true));
	const rows = await db.select().from(hexes).where(where);

	const links = await db
		.select({ link: hexLinks })
		.from(hexLinks)
		.innerJoin(hexes, eq(hexLinks.hexId, hexes.id))
		.where(eq(hexes.mapId, map.id));
	const linkByHex = new Map(links.map(({ link }) => [link.hexId, link]));

	const out: HexView[] = rows.map((h) => {
		const link = linkByHex.get(h.id);
		return {
			q: h.q,
			r: h.r,
			title: h.title,
			color: h.color,
			icon: h.icon,
			revealed: h.revealed,
			link: link
				? {
						targetMapId: link.targetMapId,
						targetQ: link.targetQ,
						targetR: link.targetR,
						label: link.label
					}
				: null
		};
	});

	return json({ hexes: out });
};
