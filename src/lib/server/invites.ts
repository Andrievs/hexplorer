import { randomBytes, createHash } from 'node:crypto';
import { and, count, desc, eq, isNotNull } from 'drizzle-orm';
import { INVITE_TTL_MS, MAX_INVITES_PER_USER } from '$lib/limits';
import { db } from './db';
import { invites, users, type Invite } from './db/schema';

// the transaction handle drizzle hands to db.transaction((tx) => …)
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function tokenToId(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

// how many of a user's invites have actually been redeemed (the quota spend)
export async function redeemedCount(userId: string): Promise<number> {
	return (
		await db
			.select({ n: count() })
			.from(invites)
			.where(and(eq(invites.inviterId, userId), isNotNull(invites.redeemedByUserId)))
	)[0]?.n ?? 0;
}

// invites a user has left; null means unlimited (admins)
export async function invitesRemaining(user: { id: string; isAdmin: boolean }): Promise<number | null> {
	if (user.isAdmin) return null;
	return Math.max(0, MAX_INVITES_PER_USER - (await redeemedCount(user.id)));
}

// Create an invite and return the one-time token (only shown now; the DB
// stores only its hash). Returns null when a non-admin is out of credits.
export async function createInvite(
	user: { id: string; isAdmin: boolean }
): Promise<{ token: string; expiresAt: Date } | null> {
	const remaining = await invitesRemaining(user);
	if (remaining !== null && remaining <= 0) return null;
	const token = randomBytes(32).toString('base64url');
	const now = new Date();
	const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);
	await db.insert(invites).values({ id: tokenToId(token), inviterId: user.id, createdAt: now, expiresAt });
	return { token, expiresAt };
}

// A redeemable invite: exists, unredeemed, and unexpired.
export async function findRedeemableInvite(token: string): Promise<Invite | null> {
	if (!token) return null;
	const row = (await db.select().from(invites).where(eq(invites.id, tokenToId(token))))[0];
	if (!row || row.redeemedByUserId) return null;
	if (row.expiresAt.getTime() < Date.now()) return null;
	return row;
}

// Mark an invite redeemed inside the registration transaction. Re-checks
// redeemability and the inviter's quota atomically; returns false if either
// fails (the caller must roll back the new account).
export async function redeemInvite(tx: Tx, inviteId: string, newUserId: string): Promise<boolean> {
	const row = (await tx.select().from(invites).where(eq(invites.id, inviteId)))[0];
	if (!row || row.redeemedByUserId) return false;
	if (row.expiresAt.getTime() < Date.now()) return false;

	const inviter = (await tx.select().from(users).where(eq(users.id, row.inviterId)))[0];
	if (!inviter) return false;
	if (!inviter.isAdmin) {
		const used =
			(
				await tx
					.select({ n: count() })
					.from(invites)
					.where(and(eq(invites.inviterId, inviter.id), isNotNull(invites.redeemedByUserId)))
			)[0]?.n ?? 0;
		if (used >= MAX_INVITES_PER_USER) return false;
	}

	await tx
		.update(invites)
		.set({ redeemedByUserId: newUserId, redeemedAt: new Date() })
		.where(eq(invites.id, inviteId));
	return true;
}

export interface InviteSummary {
	createdAt: number;
	expiresAt: number;
	status: 'active' | 'redeemed' | 'expired';
}

// The user's own invites, newest first, for display in settings.
export async function listInvites(userId: string): Promise<InviteSummary[]> {
	const rows = await db
		.select()
		.from(invites)
		.where(eq(invites.inviterId, userId))
		.orderBy(desc(invites.createdAt));
	const now = Date.now();
	return rows.map((row) => ({
		createdAt: row.createdAt.getTime(),
		expiresAt: row.expiresAt.getTime(),
		status: row.redeemedByUserId
			? 'redeemed'
			: row.expiresAt.getTime() < now
				? 'expired'
				: 'active'
	}));
}

// True when no account exists yet — lets the very first registration through
// without an invite (and that user becomes the admin).
export async function noUsersYet(): Promise<boolean> {
	return ((await db.select({ n: count() }).from(users))[0]?.n ?? 0) === 0;
}
