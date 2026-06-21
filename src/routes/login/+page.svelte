<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();
</script>

<svelte:head><title>Log in — Hexplorer</title></svelte:head>

<div class="page auth">
	<div class="card">
		<h1>Log in</h1>
		{#if data.justReset}
			<p class="ok">Password updated — log in with your new password.</p>
		{/if}
		{#if form?.error}
			<p class="error">{form.error}</p>
		{/if}
		<form method="POST" use:enhance>
			<label>
				Username
				<input name="username" value={form?.username ?? ''} required autocomplete="username" />
			</label>
			<label>
				Password
				<input type="password" name="password" required autocomplete="current-password" />
			</label>
			<button>Log in</button>
		</form>
		<a href="/auth/discord">Sign in with Discord</a>
		<p class="muted">
			<a href="/forgot-password">Forgot password?</a>
		</p>
		<p class="muted">No account yet? <a href="/register">Register</a></p>
	</div>
</div>

<style>
	.auth {
		max-width: 380px;
		padding-top: 10vh;
	}

	h1 {
		margin-top: 0;
	}

	.ok {
		color: var(--ok);
	}
</style>
