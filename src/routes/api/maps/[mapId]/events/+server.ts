import { requireMapAccess } from '$lib/server/api';
import { displayName, userColor } from '$lib/server/identity';
import { join, leave, type RealtimeClient } from '$lib/server/realtime';
import type { PresenceView } from '$lib/types';
import type { RequestHandler } from './$types';

// Live event stream for a map: presence updates and hex-changed notifications.
export const GET: RequestHandler = async ({ params, locals }) => {
	const { map, user } = await requireMapAccess(params.mapId, locals.user);
	const mapId = map.id;
	const who: PresenceView = {
		userId: user.id,
		nickname: displayName(user),
		color: userColor(user),
		q: null,
		r: null
	};

	const enc = new TextEncoder();
	let client: RealtimeClient;
	let heartbeat: ReturnType<typeof setInterval>;

	const stream = new ReadableStream({
		start(controller) {
			client = { enqueue: (s) => controller.enqueue(enc.encode(s)) };
			// joining broadcasts presence to everyone here, including this client
			join(mapId, client, who);
			heartbeat = setInterval(() => {
				try {
					controller.enqueue(enc.encode(': ping\n\n'));
				} catch {
					// connection closed; cancel() will clean up
				}
			}, 25000);
		},
		cancel() {
			clearInterval(heartbeat);
			leave(mapId, client, user.id);
		}
	});

	return new Response(stream, {
		headers: {
			'content-type': 'text/event-stream',
			'cache-control': 'no-cache',
			connection: 'keep-alive'
		}
	});
};
