import type { User } from './db/schema';

// distinct, dark-bg-readable colours; users without a chosen colour get a
// stable one derived from their id
const PALETTE = [
	'#e0566f', // rose
	'#e08a3c', // orange
	'#e0c23c', // gold
	'#6ec05a', // green
	'#3cc0a0', // teal
	'#4aa3e0', // blue
	'#7f77dd', // indigo
	'#b06ad8', // violet
	'#d86aa8', // pink
	'#8a9bb0', // slate
	'#56c0d8', // cyan
	'#c0903c' // bronze
];

export function displayName(user: Pick<User, 'username' | 'nickname'>): string {
	return user.nickname?.trim() || user.username;
}

function hashId(id: string): number {
	let h = 0;
	for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0;
	return h >>> 0;
}

// the user's chosen colour, or a stable palette colour from their id
export function userColor(user: Pick<User, 'id' | 'color'>): string {
	return user.color || PALETTE[hashId(user.id) % PALETTE.length];
}
