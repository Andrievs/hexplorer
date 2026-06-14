import { error, json } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { hexes, maps, notes } from '$lib/server/db/schema';
import { getMembership } from '$lib/server/worlds';
import { requireUser } from '$lib/server/api';
import { canManageMembers } from '$lib/roles';
import type { RequestHandler } from './$types';

// Authors can delete their own notes; owner/GM can moderate any note.
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const user = requireUser(locals.user);
	const row = db
		.select({ note: notes, worldId: maps.worldId })
		.from(notes)
		.innerJoin(hexes, eq(notes.hexId, hexes.id))
		.innerJoin(maps, eq(hexes.mapId, maps.id))
		.where(eq(notes.id, params.noteId))
		.get();
	if (!row) error(404, 'Note not found');
	const role = getMembership(row.worldId, user.id);
	if (!role) error(404, 'Note not found');
	const isAuthor = row.note.authorId === user.id;
	if (!isAuthor && !canManageMembers(role)) error(403, 'Not your note');

	db.delete(notes).where(eq(notes.id, row.note.id)).run();
	return json({ ok: true });
};
