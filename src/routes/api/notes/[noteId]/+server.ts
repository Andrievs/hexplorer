import { error, json } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { hexes, levels, notes } from '$lib/server/db/schema';
import { getMembership } from '$lib/server/worlds';
import { canManageMembers } from '$lib/roles';
import type { RequestHandler } from './$types';

// Authors can delete their own notes; owner/GM can moderate any note.
export const DELETE: RequestHandler = async ({ params, locals }) => {
	if (!locals.user) error(401, 'Not logged in');
	const row = db
		.select({ note: notes, worldId: levels.worldId })
		.from(notes)
		.innerJoin(hexes, eq(notes.hexId, hexes.id))
		.innerJoin(levels, eq(hexes.levelId, levels.id))
		.where(eq(notes.id, params.noteId))
		.get();
	if (!row) error(404, 'Note not found');
	const role = getMembership(row.worldId, locals.user.id);
	if (!role) error(404, 'Note not found');
	const isAuthor = row.note.authorId === locals.user.id;
	if (!isAuthor && !canManageMembers(role)) error(403, 'Not your note');

	db.delete(notes).where(eq(notes.id, row.note.id)).run();
	return json({ ok: true });
};
