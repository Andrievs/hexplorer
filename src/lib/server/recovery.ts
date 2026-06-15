import { randomBytes, createHash } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { PASSWORD_RESET_TTL_MS } from '$lib/limits';
import { db } from './db';
import { passwordResets, sessions, users, type PasswordReset } from './db/schema';
import { hashPassword } from './auth';

function tokenToId(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

// Issue a reset token for a user. Any earlier unused tokens for that user are
// dropped so only the newest link works.
export async function createResetToken(userId: string): Promise<{ token: string; expiresAt: Date }> {
	await db
		.delete(passwordResets)
		.where(and(eq(passwordResets.userId, userId), isNull(passwordResets.usedAt)));
	const token = randomBytes(32).toString('base64url');
	const now = new Date();
	const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);
	await db.insert(passwordResets).values({ id: tokenToId(token), userId, createdAt: now, expiresAt });
	return { token, expiresAt };
}

// A usable reset: exists, unused, unexpired.
export async function findValidReset(token: string): Promise<PasswordReset | null> {
	if (!token) return null;
	const row = (await db.select().from(passwordResets).where(eq(passwordResets.id, tokenToId(token))))[0];
	if (!row || row.usedAt) return null;
	if (row.expiresAt.getTime() < Date.now()) return null;
	return row;
}

// Set a new password from a reset token, atomically: re-check the token, set
// the hash, mark the token used, and kill every existing session for that
// user (so a leaked old session can't outlive the reset). Returns false if
// the token was claimed or expired in the meantime.
export async function resetPassword(token: string, newPassword: string): Promise<boolean> {
	const id = tokenToId(token);
	let ok = false;
	await db.transaction(async (tx) => {
		const row = (await tx.select().from(passwordResets).where(eq(passwordResets.id, id)))[0];
		if (!row || row.usedAt || row.expiresAt.getTime() < Date.now()) return;
		await tx.update(users).set({ passwordHash: hashPassword(newPassword) }).where(eq(users.id, row.userId));
		await tx.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.id, id));
		await tx.delete(sessions).where(eq(sessions.userId, row.userId));
		ok = true;
	});
	return ok;
}
