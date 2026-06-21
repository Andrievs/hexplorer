import type { RequestHandler } from './$types';
import { env } from '$env/dynamic/private';
import { db } from '$lib/server/db';
import { users } from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';
import { redirect, error } from '@sveltejs/kit';
import { createSession, setSessionCookie } from '$lib/server/auth';

export const GET: RequestHandler = async ({ url, cookies, locals }) => {
    const code = url.searchParams.get('code');
    if (!code) error(400, 'Missing authorization code');
    const state = url.searchParams.get('state');
    const discord_oauth_state = cookies.get('discord_oauth_state');
    if (state !== discord_oauth_state) error(400, 'Invalid OAuth state');

    cookies.delete('discord_oauth_state', { path: '/' })

    const clientId = env.DISCORD_CLIENT_ID;
    const clientSecret = env.DISCORD_CLIENT_SECRET;

    if (!clientId || !clientSecret) error(500, 'Discord login is not configured');
    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            grant_type: 'authorization_code',
            code,
            redirect_uri: `${url.origin}/auth/discord/callback`
        })
    });

    if (!tokenRes.ok) error(502, 'Discord token exchange failed');
    const { access_token } = (await tokenRes.json()) as { access_token: string };

    const userRes = await fetch('https://discord.com/api/users/@me', {
        headers: { Authorization: `Bearer ${access_token}` }
    });
    if (!userRes.ok) error(502, 'Failed to fetch Discord user');
    const discordUser = (await userRes.json()) as { id: string; username: string };

    if (locals.user) {
        const existing = (await db.select().from(users).where(eq(users.discordId, discordUser.id)))[0];
        if (existing && existing.id !== locals.user.id) error(409, 'That Discord account is already linked to another user.');

        await db.update(users).set({ discordId: discordUser.id }).where(eq(users.id, locals.user.id));

        redirect(302, '/settings');
    } else
    {
        const user = (await db.select().from(users).where(eq(users.discordId, discordUser.id)))[0];
        if (!user) 
        {
            redirect(302, '/login')
        }
        else
        {
            const { token, expiresAt } = await createSession(user.id);
            setSessionCookie(cookies, token, expiresAt);
            redirect(302, '/');
        }
    }
}

