<script lang="ts">
	import { enhance } from '$app/forms';

	let { form } = $props();
</script>

<svelte:head><title>Register — Hexplorer</title></svelte:head>

<div class="page auth">
	<div class="card">
		<h1>Create account</h1>
		{#if form?.error}
			<p class="error">{form.error}</p>
		{/if}
		<form method="POST" use:enhance>
			<label>
				Username
				<input name="username" value={form?.username ?? ''} required autocomplete="username" />
			</label>
			<label>
				Password (at least 8 characters)
				<input type="password" name="password" required autocomplete="new-password" />
			</label>
			<button>Register</button>
		</form>
		<p class="muted">Already have an account? <a href="/login">Log in</a></p>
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
