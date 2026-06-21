import type { RequestHandler } from './$types';
import { env } from '$env/dynamic/private';
import { randomBytes } from 'node:crypto';
import { dev } from '$app/environment';
import { redirect, error } from '@sveltejs/kit';

export const GET: RequestHandler = ({ url, cookies }) => {
    const clientId = env.DISCORD_CLIENT_ID;
    const DISCORD_AUTHORIZE = 'https://discord.com/oauth2/authorize';
    if (!clientId) error(500, 'Discord login is not configured');

    const state = randomBytes(32).toString('base64url');
    const params = new URLSearchParams({
        client_id: clientId,
        response_type: 'code',
        scope: 'identify',
        state,
        redirect_uri: `${url.origin}/auth/discord/callback`
    });
    

    cookies.set('discord_oauth_state', state, {
            path: '/',
            httpOnly: true,
            sameSite: 'lax',
            maxAge: 600,
            secure: !dev
        });

    redirect(302, `${DISCORD_AUTHORIZE}?${params}`);
};

