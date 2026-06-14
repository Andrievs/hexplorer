// Shared limits, used by both server enforcement and client hints.

export const MAX_WORLDS_PER_USER = 3; // worlds a user may own (not be a member of)
export const MAX_MAPS_PER_WORLD = 15;
export const MAX_MAP_SIZE = 100; // largest allowed map width/height, in hexes
export const DEFAULT_MAP_SIZE = 30;

// registration invites a non-admin user may have redeemed (admins: unlimited)
export const MAX_INVITES_PER_USER = 3;
// how long a freshly created invite link stays valid
export const INVITE_TTL_MS = 1000 * 60 * 60; // 1 hour
// how long a password reset link stays valid
export const PASSWORD_RESET_TTL_MS = 1000 * 60 * 60; // 1 hour
