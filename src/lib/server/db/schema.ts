import { sqliteTable, text, integer, real, uniqueIndex, index } from 'drizzle-orm/sqlite-core';
// relative import (not $lib) so drizzle-kit can load this file outside Vite
import { ROLES } from '../../roles';

export const users = sqliteTable('users', {
	id: text('id').primaryKey(),
	username: text('username').notNull().unique(),
	passwordHash: text('password_hash').notNull(),
	// optional display name and a chosen hex colour (used to mark this user's
	// selection and presence on a map); both fall back to derived values
	nickname: text('nickname'),
	color: text('color'),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
});

export const sessions = sqliteTable('sessions', {
	// id is the SHA-256 hash of the token held in the cookie, so a DB leak
	// does not expose usable session tokens
	id: text('id').primaryKey(),
	userId: text('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull()
});

export const worlds = sqliteTable('worlds', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	ownerId: text('owner_id')
		.notNull()
		.references(() => users.id),
	// the map shown when a world is opened without a specific map
	startMapId: text('start_map_id'),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
});

export const worldMembers = sqliteTable(
	'world_members',
	{
		worldId: text('world_id')
			.notNull()
			.references(() => worlds.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		role: text('role', { enum: ROLES }).notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [uniqueIndex('world_members_world_user').on(t.worldId, t.userId)]
);

// A map is one hex grid within a world (a region, a city, another plane…).
// Maps link to each other via hex_links, forming a graph, not a hierarchy.
export const maps = sqliteTable('maps', {
	id: text('id').primaryKey(),
	worldId: text('world_id')
		.notNull()
		.references(() => worlds.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	// grid bounds in offset columns/rows, centered on hex (0,0):
	// a 30x30 map spans cols [-15, 14] and rows [-15, 14]
	width: integer('width').notNull().default(30),
	height: integer('height').notNull().default(30),
	// where the camera starts when entering this map directly
	focusQ: integer('focus_q').notNull().default(0),
	focusR: integer('focus_r').notNull().default(0),
	// real-world distance between adjacent hex centers (e.g. 6 mi/hex); null
	// when the map has no scale set
	scaleAmount: real('scale_amount'),
	scaleUnit: text('scale_unit', { enum: ['mi', 'ft', 'km', 'm'] }),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
});

export const hexes = sqliteTable(
	'hexes',
	{
		id: text('id').primaryKey(),
		mapId: text('map_id')
			.notNull()
			.references(() => maps.id, { onDelete: 'cascade' }),
		// axial coordinates; the third cube coordinate is always s = -q - r
		q: integer('q').notNull(),
		r: integer('r').notNull(),
		title: text('title'),
		color: text('color'),
		icon: text('icon'),
		publicDesc: text('public_desc'),
		privateDesc: text('private_desc'),
		revealed: integer('revealed', { mode: 'boolean' }).notNull().default(false),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [
		uniqueIndex('hexes_map_q_r').on(t.mapId, t.q, t.r),
		index('hexes_map').on(t.mapId)
	]
);

export const hexLinks = sqliteTable('hex_links', {
	id: text('id').primaryKey(),
	hexId: text('hex_id')
		.notNull()
		.references(() => hexes.id, { onDelete: 'cascade' }),
	targetMapId: text('target_map_id')
		.notNull()
		.references(() => maps.id, { onDelete: 'cascade' }),
	targetQ: integer('target_q').notNull().default(0),
	targetR: integer('target_r').notNull().default(0),
	label: text('label')
});

export const notes = sqliteTable(
	'notes',
	{
		id: text('id').primaryKey(),
		hexId: text('hex_id')
			.notNull()
			.references(() => hexes.id, { onDelete: 'cascade' }),
		authorId: text('author_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		// public: every member sees it; private: only the author sees it
		visibility: text('visibility', { enum: ['public', 'private'] }).notNull(),
		body: text('body').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [index('notes_hex').on(t.hexId)]
);

export type User = typeof users.$inferSelect;
export type World = typeof worlds.$inferSelect;
export type WorldMember = typeof worldMembers.$inferSelect;
// "Map" is a JS builtin, so the row type is MapRow
export type MapRow = typeof maps.$inferSelect;
export type Hex = typeof hexes.$inferSelect;
export type HexLink = typeof hexLinks.$inferSelect;
export type Note = typeof notes.$inferSelect;
