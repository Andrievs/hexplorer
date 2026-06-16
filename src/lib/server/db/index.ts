import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { building } from '$app/environment';
import { env } from '$env/dynamic/private';
import * as schema from './schema';

// `vite build` imports this module (route analysis) with no database and no
// env, so everything that needs DATABASE_URL is guarded behind `!building`.
const url = env.DATABASE_URL;
if (!building && !url) throw new Error('DATABASE_URL is not set');

if (!building) {
	// apply pending migrations on startup using a dedicated single-use connection
	const migrationClient = postgres(url!, { max: 1 });
	await migrate(drizzle(migrationClient), { migrationsFolder: 'drizzle' });
	await migrationClient.end();
}

// the app's pooled query client (the placeholder is only ever used during
// build, where it is created lazily and never queried)
const queryClient = postgres(url ?? 'postgres://localhost');
export const db = drizzle(queryClient, { schema });
