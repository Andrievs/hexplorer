<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();
</script>

<svelte:head><title>Your worlds — Hexplorer</title></svelte:head>

<div class="page">
	<h1>Your worlds</h1>

	{#if data.worlds.length === 0}
		<p class="muted">No worlds yet. Create your first one below.</p>
	{:else}
		<ul class="world-list">
			{#each data.worlds as world (world.id)}
				<li class="card">
					<a class="world-name" href={`/world/${world.id}`}>{world.name}</a>
					<span class="role">{world.role}</span>
				</li>
			{/each}
		</ul>
	{/if}

	<div class="card new-world">
		<h2>New world</h2>
		{#if form?.error}
			<p class="error">{form.error}</p>
		{/if}
		<form method="POST" action="?/createWorld" use:enhance>
			<label>
				World name
				<input name="name" required maxlength="80" placeholder="The Shattered Realms" />
			</label>
			<button>Create world</button>
		</form>
		<p class="muted">
			Every world starts with a 100×100 hex level. You can add more levels (regions, cities,
			other planes) from any hex on the map.
		</p>
	</div>
</div>

<style>
	.world-list {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.world-list li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 12px 16px;
	}

	.world-name {
		font-weight: 600;
		font-size: 18px;
		text-decoration: none;
	}

	.role {
		font-size: 13px;
		color: var(--muted);
		border: 1px solid var(--border);
		border-radius: 99px;
		padding: 2px 10px;
	}

	.new-world {
		margin-top: 24px;
		max-width: 420px;
	}

	.new-world h2 {
		margin-top: 0;
	}
</style>
