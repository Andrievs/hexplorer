// Data shapes the API sends to the browser. The server builds these from DB
// rows after applying role-based filtering, so "what the client can see" is
// decided in exactly one place.

import type { Role } from './roles';
import type { ScaleUnit } from './scale';

export interface HexLinkView {
	targetMapId: string;
	targetQ: number;
	targetR: number;
	label: string | null;
}

// One hex as it appears on the map. Hexes the viewer is not allowed to see
// are simply absent from the response (they render as clouds).
export interface HexView {
	q: number;
	r: number;
	title: string | null;
	color: string | null;
	icon: string | null;
	revealed: boolean;
	link: HexLinkView | null;
}

export interface NoteView {
	id: string;
	author: string;
	visibility: 'public' | 'private';
	body: string;
	createdAt: number;
	own: boolean;
}

// Full detail for the side panel, opened on click.
export interface HexDetailView extends HexView {
	id: string | null;
	publicDesc: string | null;
	privateDesc: string | null;
	notes: NoteView[];
}

export interface MapMeta {
	id: string;
	worldId: string;
	name: string;
	width: number;
	height: number;
	focusQ: number;
	focusR: number;
	scaleAmount: number | null;
	scaleUnit: ScaleUnit | null;
}

export interface MemberView {
	userId: string;
	username: string;
	role: Role;
}

// A user currently present on a map (via the live SSE connection), with the
// hex they have selected (if any). Broadcast to everyone on the map.
export interface PresenceView {
	userId: string;
	nickname: string;
	color: string;
	q: number | null;
	r: number | null;
}
