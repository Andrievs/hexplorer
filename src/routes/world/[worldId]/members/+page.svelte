<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();

	const assignable = ['gm', 'player', 'viewer'];
</script>

<svelte:head><title>Members — {data.world.name}</title></svelte:head>

<div class="page">
	<p><a href={`/world/${data.world.id}`}>← Back to {data.world.name}</a></p>
	<h1>Members</h1>

	{#if form?.error}
		<p class="error">{form.error}</p>
	{/if}

	<ul class="member-list">
		{#each data.members as member (member.userId)}
			<li class="card">
				<span class="name">{member.username}</span>
				{#if member.role === 'owner'}
					<span class="role muted">owner</span>
				{:else}
					<form class="row-form" method="POST" action="?/setRole" use:enhance>
						<input type="hidden" name="userId" value={member.userId} />
						<select name="role">
							{#each assignable as role (role)}
								<option value={role} selected={role === member.role}>{role}</option>
							{/each}
						</select>
						<button class="secondary small">Update</button>
					</form>
					<form method="POST" action="?/remove" use:enhance>
						<input type="hidden" name="userId" value={member.userId} />
						<button class="danger small">Remove</button>
					</form>
				{/if}
			</li>
		{/each}
	</ul>

	<div class="card add-member">
		<h2>Add member</h2>
		<form method="POST" action="?/add" use:enhance>
			<label>
				Username
				<input name="username" required placeholder="Their exact username" />
			</label>
			<label>
				Role
				<select name="role">
					{#each assignable as role (role)}
						<option value={role} selected={role === 'player'}>{role}</option>
					{/each}
				</select>
			</label>
			<button>Add</button>
		</form>
		<p class="muted">
			GMs see everything and manage the world (but can't delete maps or transfer ownership).
			Players explore, edit hex colour/icon/title, and take notes. Viewers can only look and
			travel.
		</p>
	</div>
</div>

<style>
	.member-list {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.member-list li {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 16px;
	}

	.name {
		flex: 1;
		font-weight: 600;
	}

	.row-form {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.row-form select {
		width: auto;
	}

	.small {
		padding: 4px 12px;
		font-size: 14px;
	}

	.add-member {
		margin-top: 24px;
		max-width: 420px;
	}

	.add-member h2 {
		margin-top: 0;
	}
</style>
