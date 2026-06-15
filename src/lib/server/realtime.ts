// In-memory pub/sub for live map updates. Single-process only; running more
// than one app instance would need external pub/sub (e.g. Redis) to share it.
import type { PresenceView } from '$lib/types';

// a connected SSE client; identified by object reference
export interface RealtimeClient {
	enqueue: (chunk: string) => void;
}

interface Presence extends PresenceView {
	conns: number; // number of open connections for this user on this map
}

const clientsByMap = new Map<string, Set<RealtimeClient>>();
const presenceByMap = new Map<string, Map<string, Presence>>();

function sseChunk(event: string, data: unknown): string {
	return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

// send an event to every client watching a map
export function broadcast(mapId: string, event: string, data: unknown) {
	const set = clientsByMap.get(mapId);
	if (!set) return;
	const chunk = sseChunk(event, data);
	for (const client of set) {
		try {
			client.enqueue(chunk);
		} catch {
			set.delete(client); // closed connection
		}
	}
}

export function presenceList(mapId: string): PresenceView[] {
	const m = presenceByMap.get(mapId);
	if (!m) return [];
	return [...m.values()].map(({ userId, nickname, color, q, r }) => ({ userId, nickname, color, q, r }));
}

function broadcastPresence(mapId: string) {
	broadcast(mapId, 'presence', presenceList(mapId));
}

// register a client + the user's presence, then tell everyone who's here
export function join(mapId: string, client: RealtimeClient, who: PresenceView) {
	let set = clientsByMap.get(mapId);
	if (!set) {
		set = new Set();
		clientsByMap.set(mapId, set);
	}
	set.add(client);

	let pm = presenceByMap.get(mapId);
	if (!pm) {
		pm = new Map();
		presenceByMap.set(mapId, pm);
	}
	const existing = pm.get(who.userId);
	if (existing) existing.conns++;
	else pm.set(who.userId, { ...who, conns: 1 });

	broadcastPresence(mapId);
}

export function leave(mapId: string, client: RealtimeClient, userId: string) {
	const set = clientsByMap.get(mapId);
	if (set) {
		set.delete(client);
		if (set.size === 0) clientsByMap.delete(mapId);
	}
	const pm = presenceByMap.get(mapId);
	if (pm) {
		const p = pm.get(userId);
		if (p && --p.conns <= 0) pm.delete(userId);
		if (pm.size === 0) presenceByMap.delete(mapId);
	}
	broadcastPresence(mapId);
}

// update which hex a user has selected and tell everyone
export function setSelection(mapId: string, userId: string, q: number | null, r: number | null) {
	const p = presenceByMap.get(mapId)?.get(userId);
	if (!p) return;
	p.q = q;
	p.r = r;
	broadcastPresence(mapId);
}
