<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();

	// presets to choose from; '' = auto (a colour derived from the user id)
	const SWATCHES = [
		'#e0566f',
		'#e08a3c',
		'#e0c23c',
		'#6ec05a',
		'#3cc0a0',
		'#4aa3e0',
		'#7f77dd',
		'#b06ad8',
		'#d86aa8',
		'#56c0d8'
	];

	// seeded once from load data (which is static while on this page)
	// svelte-ignore state_referenced_locally
	let nickname = $state(data.nickname);
	// svelte-ignore state_referenced_locally
	let color = $state(data.color); // '' = auto
	const effectiveColor = $derived(color || data.autoColor);
	// svelte-ignore state_referenced_locally
	let email = $state(data.email);

	function fmtDate(ms: number) {
		return new Date(ms).toLocaleDateString();
	}
</script>

<svelte:head><title>Settings — Hexplorer</title></svelte:head>

<div class="page">
	<h1>Settings</h1>

	{#if form?.error}
		<p class="error">{form.error}</p>
	{:else if form?.ok}
		<p class="ok">Saved.</p>
	{/if}

	<div class="card">
		<form method="POST" action="?/saveProfile" use:enhance>
			<p class="muted">Signed in as <strong>{data.username}</strong>.</p>

			<label>
				Nickname <span class="muted">(shown to others; defaults to your username)</span>
				<input name="nickname" bind:value={nickname} maxlength="32" placeholder={data.username} />
			</label>

			<span class="field-label">
				Colour
				<span class="muted">— marks your selection and presence on the map</span>
			</span>
			<div class="swatches">
				<button
					type="button"
					class="swatch auto"
					class:active={color === ''}
					onclick={() => (color = '')}
					title="Auto"
					aria-label="Automatic colour"
				>
					<span class="auto-dot" style={`background:${data.autoColor}`}></span>
				</button>
				{#each SWATCHES as c (c)}
					<button
						type="button"
						class="swatch"
						class:active={color === c}
						style={`background:${c}`}
						onclick={() => (color = c)}
						title={c}
						aria-label={`Colour ${c}`}
					></button>
				{/each}
				<input
					class="custom-color"
					type="color"
					value={effectiveColor}
					oninput={(e) => (color = e.currentTarget.value)}
					title="Custom colour"
				/>
			</div>

			<div class="preview">
				<span class="chip" style={`border-color:${effectiveColor}`}>{nickname.trim() || data.username}</span>
				<span class="muted">{color === '' ? 'auto' : effectiveColor}</span>
			</div>

			<label>
				Email <span class="muted">(optional — for account recovery only)</span>
				<input name="email" type="email" bind:value={email} maxlength="254" placeholder="you@example.com" />
			</label>

			<input type="hidden" name="color" value={color} />
			<button>Save</button>
		</form>
	</div>

	<div class="card">
		<h2>Discord</h2>
		{#if data.discordLinked}
		<p class="muted">Linked.</p>
		<form method="POST" action="?/unlinkDiscord" use:enhance>
			<button class="secondary">Unlink Discord</button>
		</form>
		{:else}
			<a class="btn discord" href="/auth/discord">
				<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
					<path d="M20.317 4.369a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.009c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.331c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
				</svg>
				Link Discord
			</a>
		{/if}
	</div>

	<div class="card">
		<h2>Invites</h2>
		<p class="muted">
			One-time registration links.
			{#if data.invitesRemaining === null}
				You have <strong>unlimited</strong> invites (admin).
			{:else}
				You have <strong>{data.invitesRemaining}</strong> invite{data.invitesRemaining === 1 ? '' : 's'} left
				(used when someone registers, not when a link is made).
			{/if}
		</p>

		{#if form?.inviteError}
			<p class="error">{form.inviteError}</p>
		{/if}

		{#if form?.inviteUrl}
			<label>
				New invite link <span class="muted">— copy it now; it won't be shown again</span>
				<input class="invite-link" value={form.inviteUrl} readonly onfocus={(e) => e.currentTarget.select()} />
			</label>
		{/if}

		<form method="POST" action="?/createInvite" use:enhance>
			<button disabled={data.invitesRemaining === 0}>Generate invite link</button>
		</form>

		{#if data.invites.length > 0}
			<ul class="invite-list">
				{#each data.invites as inv, i (i)}
					<li>
						<span class={`badge ${inv.status}`}>{inv.status}</span>
						<span class="muted">created {fmtDate(inv.createdAt)} · expires {fmtDate(inv.expiresAt)}</span>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>

<style>
	.page {
		max-width: 520px;
	}

	.card {
		margin-top: 12px;
	}

	.ok {
		color: var(--ok);
	}

	h2 {
		margin: 0 0 8px;
		font-size: 16px;
	}

	.invite-link {
		font-family: ui-monospace, monospace;
		font-size: 13px;
	}

	.invite-list {
		list-style: none;
		padding: 0;
		margin: 12px 0 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.invite-list li {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
	}

	.badge {
		text-transform: capitalize;
		font-size: 12px;
		border-radius: 99px;
		padding: 1px 8px;
		border: 1px solid var(--border);
		color: var(--muted);
	}

	.badge.active {
		color: var(--ok);
		border-color: color-mix(in srgb, var(--ok) 50%, var(--border));
	}

	.badge.redeemed {
		color: var(--accent);
		border-color: color-mix(in srgb, var(--accent) 50%, var(--border));
	}

	.field-label {
		display: block;
		color: var(--muted);
		font-size: 14px;
		margin: 12px 0 6px;
	}

	.swatches {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
	}

	.swatch {
		width: 28px;
		height: 28px;
		border-radius: 6px;
		border: 2px solid transparent;
		padding: 0;
	}

	.swatch.active {
		border-color: var(--text);
	}

	.swatch.auto {
		background: var(--bg);
		border: 2px dashed var(--border);
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.swatch.auto.active {
		border-color: var(--text);
	}

	.auto-dot {
		width: 14px;
		height: 14px;
		border-radius: 99px;
	}

	.custom-color {
		width: 36px;
		height: 30px;
		padding: 0 2px;
		background: var(--bg);
	}

	.preview {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 14px 0;
	}

	.chip {
		border: 2px solid var(--border);
		border-radius: 99px;
		padding: 2px 12px;
		font-weight: 600;
	}
</style>
