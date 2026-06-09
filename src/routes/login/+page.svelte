<script lang="ts">
	import { enhance } from '$app/forms';

	let { form } = $props();
</script>

<svelte:head><title>Log in — Hexplorer</title></svelte:head>

<div class="page auth">
	<div class="card">
		<h1>Log in</h1>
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
</style>
