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
export function createResetToken(userId: string): { token: string; expiresAt: Date } {
	db.delete(passwordResets)
		.where(and(eq(passwordResets.userId, userId), isNull(passwordResets.usedAt)))
		.run();
	const token = randomBytes(32).toString('base64url');
	const now = new Date();
	const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);
	db.insert(passwordResets)
		.values({ id: tokenToId(token), userId, createdAt: now, expiresAt })
		.run();
	return { token, expiresAt };
}

// A usable reset: exists, unused, unexpired.
export function findValidReset(token: string): PasswordReset | null {
	if (!token) return null;
	const row = db.select().from(passwordResets).where(eq(passwordResets.id, tokenToId(token))).get();
	if (!row || row.usedAt) return null;
	if (row.expiresAt.getTime() < Date.now()) return null;
	return row;
}

// Set a new password from a reset token, atomically: re-check the token, set
// the hash, mark the token used, and kill every existing session for that
// user (so a leaked old session can't outlive the reset). Returns false if
// the token was claimed or expired in the meantime.
export function resetPassword(token: string, newPassword: string): boolean {
	const id = tokenToId(token);
	let ok = false;
	db.transaction((tx) => {
		const row = tx.select().from(passwordResets).where(eq(passwordResets.id, id)).get();
		if (!row || row.usedAt || row.expiresAt.getTime() < Date.now()) return;
		tx.update(users).set({ passwordHash: hashPassword(newPassword) }).where(eq(users.id, row.userId)).run();
		tx.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.id, id)).run();
		tx.delete(sessions).where(eq(sessions.userId, row.userId)).run();
		ok = true;
	});
	return ok;
}
