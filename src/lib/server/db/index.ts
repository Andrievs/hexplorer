import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { building } from '$app/environment';
import { env } from '$env/dynamic/private';
import * as schema from './schema';

const url = env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');

// apply pending migrations on startup using a dedicated single-use connection.
// skipped during `vite build`, which imports this module but has no database.
if (!building) {
	const migrationClient = postgres(url, { max: 1 });
	await migrate(drizzle(migrationClient), { migrationsFolder: 'drizzle' });
	await migrationClient.end();
}

// the app's pooled query client
const queryClient = postgres(url);
export const db = drizzle(queryClient, { schema });
