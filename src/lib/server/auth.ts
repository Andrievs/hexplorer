import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Cookies } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { db } from './db';
import { sessions, users, type User } from './db/schema';

const SESSION_LIFETIME_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

export function hashPassword(password: string): string {
	const salt = randomBytes(16);
	const hash = scryptSync(password.normalize('NFKC'), salt, 64);
	return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
	const [saltHex, hashHex] = stored.split(':');
	if (!saltHex || !hashHex) return false;
	const hash = scryptSync(password.normalize('NFKC'), Buffer.from(saltHex, 'hex'), 64);
	return timingSafeEqual(hash, Buffer.from(hashHex, 'hex'));
}

function tokenToSessionId(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
	const token = randomBytes(32).toString('base64url');
	const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);
	await db.insert(sessions).values({ id: tokenToSessionId(token), userId, expiresAt });
	return { token, expiresAt };
}

export async function validateSessionToken(token: string): Promise<User | null> {
	const id = tokenToSessionId(token);
	const row = (
		await db
			.select({ session: sessions, user: users })
			.from(sessions)
			.innerJoin(users, eq(sessions.userId, users.id))
			.where(eq(sessions.id, id))
	)[0];
	if (!row) return null;
	if (row.session.expiresAt.getTime() < Date.now()) {
		await db.delete(sessions).where(eq(sessions.id, id));
		return null;
	}
	// sliding expiry: extend the session when it is past half its lifetime
	if (row.session.expiresAt.getTime() - Date.now() < SESSION_LIFETIME_MS / 2) {
		await db
			.update(sessions)
			.set({ expiresAt: new Date(Date.now() + SESSION_LIFETIME_MS) })
			.where(eq(sessions.id, id));
	}
	return row.user;
}

export async function invalidateSession(token: string): Promise<void> {
	await db.delete(sessions).where(eq(sessions.id, tokenToSessionId(token)));
}

export function setSessionCookie(cookies: Cookies, token: string, expiresAt: Date): void {
	cookies.set('session', token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: !dev,
		expires: expiresAt
	});
}

export function clearSessionCookie(cookies: Cookies): void {
	cookies.delete('session', { path: '/' });
}
