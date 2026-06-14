<script lang="ts">
	import '../app.css';
	import favicon from '$lib/assets/favicon.svg';

	let { data, children } = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div class="shell">
	<nav>
		<a class="brand" href="/">Hexplorer</a>
		<div class="nav-right">
			{#if data.user}
				<a class="muted who" href="/settings">{data.user.name}</a>
				<form method="POST" action="/logout">
					<button class="secondary small">Log out</button>
				</form>
			{:else}
				<a href="/login">Log in</a>
				<a class="btn small" href="/register">Register</a>
			{/if}
		</div>
	</nav>

	<main>
		{@render children()}
	</main>
</div>

<style>
	.shell {
		display: flex;
		flex-direction: column;
		height: 100dvh;
	}

	nav {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		padding: 8px 16px;
		background: var(--panel);
		border-bottom: 1px solid var(--border);
		flex: 0 0 auto;
	}

	.brand {
		font-weight: 700;
		color: var(--accent);
		text-decoration: none;
		font-size: 18px;
	}

	.nav-right {
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.who {
		text-decoration: none;
	}

	.who:hover {
		color: var(--text);
	}

	.small {
		padding: 4px 12px;
		font-size: 14px;
	}

	main {
		flex: 1 1 auto;
		min-height: 0;
		overflow: auto;
	}
</style>
